"""S3 精确对象键、历史版本及目录树投影。"""

from contextvars import ContextVar
from datetime import datetime, timedelta, timezone
from urllib.parse import parse_qsl, quote, unquote
import hashlib

from sqlalchemy import select, update
from starlette.concurrency import run_in_threadpool

from app.modules.files.conditions import 文件记录ETag, IfModifiedSince未修改
from app.modules.files.errors import FileError
from app.modules.files.filesystem import (
    文件入口, 保存文件内容, 确保路径目录, 解析资源, 构建目录条目, 校验写入条件,
    查找同级文件夹, 查找同级文件, 创建文件夹资源,
)
from app.modules.files.locking import 锁定文件事务
from app.modules.files.maintenance import 安排对象清理, 预登记上传对象, 标记对象已发布
from app.modules.files.models import File, FileFolder, FileNode, FileSpace, S3ObjectVersion, S3内部写入
from app.modules.files.s3_auth import S3Error
from app.modules.files.s3_protocol import 对象路径, 校验对象键
from app.shared.db.timestamps import utcnow
from app.shared.kernel.logger import get_logger
from app.shared.storage.client import 上传文件路径
from app.utils.uuid import generate_uuid7

logger = get_logger(__name__)
允许绕过治理 = ContextVar("s3_bypass_governance", default=False)
存储类型 = {
    "STANDARD", "REDUCED_REDUNDANCY", "STANDARD_IA", "ONEZONE_IA", "INTELLIGENT_TIERING",
    "GLACIER", "DEEP_ARCHIVE", "GLACIER_IR", "EXPRESS_ONEZONE",
}
归档类型 = {"GLACIER", "DEEP_ARCHIVE"}


def 解析时间(value):
    """严格解析带时区的对象保留时间。"""
    try:
        result = datetime.fromisoformat(value.replace("Z", "+00:00"))
        if result.tzinfo is None:
            raise ValueError()
        return result.astimezone(timezone.utc)
    except (ValueError, TypeError, AttributeError) as exc:
        raise S3Error("InvalidArgument", "时间需要使用带时区的 ISO 8601 格式") from exc


def 校验标签(tags, *, maximum=10):
    """按 S3 限制校验大小写敏感的对象标签。"""
    if len(tags) > maximum or any(not key or len(key) > 128 or len(value) > 256 or key.startswith("aws:") for key, value in tags.items()):
        raise S3Error("InvalidTag", f"最多 {maximum} 个标签，键长 1 至 128，值长不超过 256，且不能使用 aws: 前缀")
    return tags


def 校验保留(version, *, bypass=False):
    """合规保留和法律保留不可绕过，治理保留需要显式授权。"""
    if version is None:
        return
    options = version.options
    retention = options.get("retention", {})
    protected = retention.get("until") and 解析时间(retention["until"]) > utcnow()
    if options.get("legal_hold") == "ON" or (protected and (retention.get("mode") == "COMPLIANCE" or not bypass)):
        raise S3Error("AccessDenied", "对象处于保留期或法律保留状态", 403)


def 读取写入选项(request, principal):
    """收集需要随版本或上传会话保存的标准对象属性。"""
    configuration = principal.space.configuration
    storage_class = request.headers.get("x-amz-storage-class", "STANDARD")
    if storage_class not in 存储类型:
        raise S3Error("InvalidStorageClass", "存储类型无效")
    pairs = parse_qsl(request.headers.get("x-amz-tagging", ""), keep_blank_values=True)
    if len(dict(pairs)) != len(pairs):
        raise S3Error("InvalidTag", "标签键重复")
    options = {"storage_class": storage_class, "tags": 校验标签(dict(pairs))}
    headers = {}
    for name in ("cache-control", "content-disposition", "content-encoding", "content-language", "expires", "x-amz-website-redirect-location"):
        if request.headers.get(name):
            value = request.headers[name]
            if name == "content-encoding":
                value = ",".join(part.strip() for part in value.split(",") if part.strip() != "aws-chunked")
            if value:
                headers[name] = value
    options["headers"] = headers
    if request.headers.get("x-amz-acl"):
        options["canned_acl"] = request.headers["x-amz-acl"]
    mode = request.headers.get("x-amz-object-lock-mode")
    until = request.headers.get("x-amz-object-lock-retain-until-date")
    legal_hold = request.headers.get("x-amz-object-lock-legal-hold")
    lock = configuration.get("object-lock", {})
    if (mode or until or legal_hold) and lock.get("enabled") != "Enabled":
        raise S3Error("InvalidRequest", "需要先开启存储桶对象锁")
    if mode or until:
        if mode not in {"GOVERNANCE", "COMPLIANCE"} or not until or 解析时间(until) <= utcnow():
            raise S3Error("InvalidArgument", "对象保留模式或期限无效")
        options["retention"] = {"mode": mode, "until": 解析时间(until).isoformat()}
    elif lock.get("default"):
        rule = lock["default"]
        options["retention"] = {"mode": rule["mode"], "until": (utcnow() + timedelta(days=rule.get("days", rule.get("years", 0) * 365))).isoformat()}
    if legal_hold:
        if legal_hold not in {"ON", "OFF"}:
            raise S3Error("InvalidArgument", "法律保留状态无效")
        options["legal_hold"] = legal_hold
    return options


async def 当前版本(db, space_id, key, version_id=None):
    """精确按 UTF-8 原始 Key 查找当前或指定版本。"""
    query = select(S3ObjectVersion).where(S3ObjectVersion.space_id == space_id, S3ObjectVersion.object_key == key)
    query = query.where(S3ObjectVersion.is_current.is_(True)) if version_id is None else query.where(S3ObjectVersion.version_id == version_id)
    return await db.scalar(query)


async def 撤下当前版本(db, space, key, *, bypass=False):
    """根据版本控制状态保留历史或替换 null 版本。"""
    existing = await 当前版本(db, space.id, key)
    mode = space.configuration.get("versioning")
    if existing is not None:
        if mode != "Enabled":
            校验保留(existing, bypass=bypass)
        existing.is_current = False
        await db.flush()
    if mode != "Enabled":
        null_version = await 当前版本(db, space.id, key, "null")
        if null_version:
            校验保留(null_version, bypass=bypass)
            await 安排对象清理(db, [null_version.storage_key])
            await db.delete(null_version)
            await db.flush()
    return existing


async def 添加版本(db, space, key, *, node=None, storage_key=None, size=0, mime_type="application/octet-stream", etag=None, metadata=None, options=None, delete_marker=False, bypass=False):
    """在同一事务中切换唯一当前版本，历史内容保持不可变。"""
    await 撤下当前版本(db, space, key, bypass=bypass)
    version = S3ObjectVersion(
        space_id=space.id, object_key=key,
        version_id=str(generate_uuid7()) if space.configuration.get("versioning") == "Enabled" else "null",
        node_id=node.id if node else None, storage_key=storage_key, size=size, mime_type=mime_type,
        etag=etag, object_metadata=dict(metadata or {}), options=dict(options or {}), delete_marker=delete_marker,
    )
    db.add(version)
    await db.flush()
    return version


async def 同步目录索引(db, principal):
    """将页面和 WebDAV 的最新目录变更纳入 S3，已有历史版本不受影响。"""
    await 锁定文件事务(db)
    # 认证时读到的空间可能早于上一次写入提交。持锁后重新检查，失败时随事务回滚。
    space_id = principal.space.id
    dirty = await db.scalar(
        update(FileSpace)
        .where(FileSpace.id == space_id, FileSpace.index_dirty.is_(True))
        .values(index_dirty=False)
        .returning(FileSpace.id)
        .execution_options(synchronize_session=False)
    )
    if dirty is None:
        return
    logger.debug("刷新 S3 目录索引：space_id=%s", space_id)
    scope = 文件入口(folder=principal.root, exposed=False)
    resource = await 解析资源(db, (), 根=scope)
    currents = {version.object_key: version for version in await db.scalars(select(S3ObjectVersion).where(S3ObjectVersion.space_id == principal.space.id, S3ObjectVersion.is_current.is_(True)))}
    projections = {version.node_id: version for version in currents.values() if version.options.get("flat_projection") and version.node_id}
    flat_folder = principal.space.configuration.get("flat_folder_name")
    flat_folder_id = principal.space.configuration.get("flat_folder_id")
    visible = set()
    async for entry in 构建目录条目(db, segments=(), resource=resource, depth="infinity", 根=scope):
        entry_node = entry.file or entry.folder
        if not entry.segments or (flat_folder_id and entry_node and str(entry_node.id) == flat_folder_id) or (flat_folder and entry.segments[0] == flat_folder and not flat_folder_id):
            continue
        node = entry.file or entry.folder
        if node.id in projections:
            continue
        key = "/".join(entry.segments) + ("/" if entry.folder else "")
        if len(key.encode()) > 1024:
            continue
        visible.add(key)
        current = currents.get(key)
        storage_key = entry.file.storage_key if entry.file else None
        # 目录由子对象自动生成，已有显式标记时只更新关联。
        if current and not current.delete_marker and (current.storage_key == storage_key or (entry.folder and current.node_id == node.id)):
            if current.node_id != node.id:
                current.node_id = node.id
            continue
        if entry.folder and current and current.delete_marker and current.options.get("hidden_node_id") == str(node.id):
            continue
        await 添加版本(
            db, principal.space, key, node=node, storage_key=storage_key,
            size=entry.file.size if entry.file else 0,
            mime_type=entry.file.mime_type if entry.file else "application/x-directory",
            etag=entry.file.etag or 文件记录ETag(entry.file).strip('"') if entry.file else "d41d8cd98f00b204e9800998ecf8427e",
            metadata=entry.file.object_metadata if entry.file else {},
            options=current.options if current and not current.delete_marker else {},
        )
    for key, current in currents.items():
        if not current.node_id or key in visible or current.options.get("flat_projection"):
            continue
        if current.delete_marker:
            continue
        await 添加版本(db, principal.space, key, delete_marker=True)
    # 扁平投影仅使用独立显示名称，原始 Key 始终来自索引。
    for node_id, current in projections.items():
        node = await db.get(File, node_id)
        if node and not node.is_deleted:
            if node.storage_key != current.storage_key:
                await 添加版本(db, principal.space, current.object_key, node=node, storage_key=node.storage_key, size=node.size, mime_type=node.mime_type, etag=node.etag, metadata=node.object_metadata, options=current.options)
        else:
            await 添加版本(db, principal.space, current.object_key, delete_marker=True)
    await db.flush()


async def 读取对象版本(db, principal, key, version_id=None):
    """读取对象并区分不存在、当前删除标记和显式删除标记。"""
    校验对象键(key)
    version = await 当前版本(db, principal.space.id, key, version_id)
    if version is None:
        raise S3Error("NoSuchVersion" if version_id is not None else "NoSuchKey", "对象版本不存在", 404)
    if version.delete_marker:
        error = S3Error("MethodNotAllowed" if version_id is not None else "NoSuchKey", "该版本是删除标记", 405 if version_id is not None else 404)
        error.headers = {"x-amz-delete-marker": "true", "x-amz-version-id": version.version_id}
        raise error
    return version


async def 投影位置(db, principal, key, size):
    """普通 Key 显示为原目录，冲突及特殊 Key 使用可访问的独立投影目录。"""
    scope = 文件入口(folder=principal.root, exposed=False)
    try:
        segments = 对象路径(key)
        parent_id = principal.root.id
        valid = True
        for segment in segments[:-1]:
            if await 查找同级文件(db, parent_id, segment):
                valid = False
                break
            folder = await 查找同级文件夹(db, parent_id, segment)
            if folder is None:
                break
            parent_id = folder.id
        if valid and not key.endswith("/"):
            try:
                parent = await 确保路径目录(db, segments[:-1], 根=scope)
                if await 查找同级文件夹(db, parent, segments[-1]) is None:
                    return parent, segments[-1], False
            except FileError:
                pass
        if valid and key.endswith("/") and size == 0:
            try:
                folder_id = await 确保路径目录(db, segments, 根=scope)
                return folder_id, "", False
            except FileError:
                pass
    except (FileError, S3Error):
        pass
    name = principal.space.configuration.get("flat_folder_name", "S3 对象 " + str(principal.space.id)[:8])
    folder = await 查找同级文件夹(db, principal.root.id, name)
    if folder is None:
        folder = await 创建文件夹资源(db, None, parent_id=principal.root.id, name=name, commit=False)
    principal.space.configuration = {**principal.space.configuration, "flat_folder_name": name, "flat_folder_id": str(folder.id)}
    display = quote(key, safe="")
    suffix = " · " + hashlib.sha256(key.encode()).hexdigest()[:16]
    return folder.id, display[:480] + suffix, True


async def 发布对象(db, principal, user, key, path, size, etag, metadata, options, *, mime_type=None, request=None, commit=True):
    """上传不可变内容、更新目录投影与当前版本，并把事件一并提交。"""
    校验对象键(key)
    await 锁定文件事务(db)
    previous = await 当前版本(db, principal.space.id, key)
    effective = previous if previous and not previous.delete_marker else None
    if request:
        校验写入条件(effective, request.headers.get("if-match"), request.headers.get("if-none-match"), request.headers.get("if-unmodified-since"))
    bypass = bool(request and request.headers.get("x-amz-bypass-governance-retention") == "true")
    if principal.space.configuration.get("versioning") != "Enabled":
        校验保留(previous, bypass=bypass)
    if previous and previous.options.get("flat_projection") and previous.node_id:
        node = await db.get(File, previous.node_id)
        if node and not node.is_deleted:
            parent_id, name, flat = node.parent_id, node.name, True
        else:
            parent_id, name, flat = await 投影位置(db, principal, key, size)
    else:
        parent_id, name, flat = await 投影位置(db, principal, key, size)
    token = S3内部写入.set(principal.space.id)
    try:
        if name:
            node, _ = await 保存文件内容(
                db, user, parent_id=parent_id, name=name, mime_type=mime_type,
                temp_path=path, size=size, etag=etag, object_metadata=metadata, commit=False,
            )
            storage_key = node.storage_key
        else:
            node = await db.get(FileFolder, parent_id)
            storage_key = "_s3/" + str(generate_uuid7())
            await 预登记上传对象(db, storage_key)
            await run_in_threadpool(上传文件路径, storage_key=storage_key, file_path=path, content_type=mime_type or "application/octet-stream")
            await 标记对象已发布(db, storage_key)
        options = {**options, "flat_projection": flat}
        version = await 添加版本(
            db, principal.space, key, node=node, storage_key=storage_key, size=size,
            mime_type=mime_type or (node.mime_type if isinstance(node, File) else "application/x-directory"),
            etag=etag, metadata=metadata, options=options, bypass=bypass,
        )
        from app.modules.files.s3_tasks import 记录对象事件

        await 记录对象事件(db, principal, version, getattr(request.state, "s3_event_name", "ObjectCreated:Put") if request else "ObjectCreated:Put", request)
        if commit:
            await db.commit()
        else:
            await db.flush()
    finally:
        S3内部写入.reset(token)
    logger.info("S3 对象已发布：bucket=%s key=%s version=%s size=%s", principal.space.name, key, version.version_id, size)
    return version


async def 删除对象版本(db, principal, key, *, version_id=None, bypass=False, commit=True, request=None):
    """删除指定版本或写入删除标记，删除当前版本后恢复前一版本。"""
    from app.modules.files.trash import 应用文件删除状态, 应用文件夹删除状态

    校验对象键(key)
    await 锁定文件事务(db)
    version = await 当前版本(db, principal.space.id, key, version_id)
    if version and version.is_current and version.node_id:
        from app.modules.files.locking import 校验节点写权限
        node = await db.get(FileNode, version.node_id)
        if node is not None:
            await 校验节点写权限(db, node.parent_id, node.name)
    if version_id is not None and version is None:
        return {"x-amz-version-id": version_id}
    if version_id is None and principal.space.configuration.get("versioning") in {"Enabled", "Suspended"}:
        node = await db.get(FileNode, version.node_id) if version and version.node_id else None
        marker = await 添加版本(db, principal.space, key, node=node, delete_marker=True, bypass=bypass, options={"hidden_node_id": str(node.id)} if node else {})
        if isinstance(node, File):
            应用文件删除状态(node, now=utcnow())
        headers = {"x-amz-delete-marker": "true", "x-amz-version-id": marker.version_id}
        event_version = marker
    elif version:
        校验保留(version, bypass=bypass)
        current = version.is_current
        node = await db.get(FileNode, version.node_id) if version.node_id else None
        headers = {"x-amz-version-id": version.version_id}
        if version.delete_marker:
            headers["x-amz-delete-marker"] = "true"
        event_version = version
        await 安排对象清理(db, [version.storage_key])
        await db.delete(version)
        await db.flush()
        if current:
            previous = await db.scalar(select(S3ObjectVersion).where(S3ObjectVersion.space_id == principal.space.id, S3ObjectVersion.object_key == key).order_by(S3ObjectVersion.created_at.desc(), S3ObjectVersion.id.desc()).limit(1))
            if previous:
                previous.is_current = True
                if not previous.delete_marker:
                    await 恢复版本投影(db, principal, previous, node)
                elif isinstance(node, File):
                    应用文件删除状态(node, now=utcnow())
            elif isinstance(node, File):
                应用文件删除状态(node, now=utcnow())
            elif isinstance(node, FileFolder):
                child = await db.scalar(select(FileNode.id).where(FileNode.parent_id == node.id, FileNode.is_deleted.is_(False)).limit(1))
                if child is None:
                    应用文件夹删除状态(node, now=utcnow())
    else:
        headers = {}
        event_version = None
    if event_version:
        from app.modules.files.s3_tasks import 记录对象事件

        await 记录对象事件(db, principal, event_version, "ObjectRemoved:DeleteMarkerCreated" if headers.get("x-amz-delete-marker") and version_id is None else "ObjectRemoved:Delete", request)
    if commit:
        await db.commit()
    return headers


async def 恢复版本投影(db, principal, version, current_node):
    """恢复已有内容引用，处理回收站节点及名称冲突。"""
    from app.modules.files.trash import 应用文件删除状态, 恢复文件删除状态

    if isinstance(current_node, File) and not current_node.is_deleted:
        应用文件删除状态(current_node, now=utcnow())
        await db.flush()
    if version.storage_key is None or (version.object_key.endswith("/") and version.size == 0):
        folder_id, name, flat = await 投影位置(db, principal, version.object_key, version.size)
        version.node_id = folder_id
        return
    owner = await db.scalar(select(File).where(File.storage_key == version.storage_key))
    parent_id, name, flat = await 投影位置(db, principal, version.object_key, version.size)
    occupied = await 查找同级文件(db, parent_id, name)
    if occupied is not None and occupied is not owner:
        应用文件删除状态(occupied, now=utcnow())
        await db.flush()
    if owner is None:
        owner = File(parent_id=parent_id, name=name, storage_key=version.storage_key, size=version.size, mime_type=version.mime_type, etag=version.etag, object_metadata=dict(version.object_metadata))
        db.add(owner)
    else:
        owner.parent_id, owner.name = parent_id, name
        owner.size, owner.mime_type, owner.etag = version.size, version.mime_type, version.etag
        owner.object_metadata = dict(version.object_metadata)
        恢复文件删除状态(owner)
    await db.flush()
    version.node_id = owner.id
    version.options = {**version.options, "flat_projection": flat}


async def 读取复制源(request, db, principal):
    """解析带版本号的复制源，防止把编码后的问号误解为查询参数。"""
    raw = request.headers.get("x-amz-copy-source", "")
    path, _, query = raw.partition("?")
    bucket, separator, key = unquote(path).lstrip("/").partition("/")
    if bucket != principal.space.name or not separator:
        raise S3Error("AccessDenied", "复制源需要位于当前授权存储桶", 403)
    version_id = dict(parse_qsl(query)).get("versionId")
    version = await 读取对象版本(db, principal, key, version_id)
    from app.modules.files.s3_access import 校验授权

    校验授权(request, principal, "s3:GetObjectVersion" if version_id else "s3:GetObject", key, version)
    校验写入条件(version, request.headers.get("x-amz-copy-source-if-match"), request.headers.get("x-amz-copy-source-if-none-match"), request.headers.get("x-amz-copy-source-if-unmodified-since"))
    if IfModifiedSince未修改(request.headers.get("x-amz-copy-source-if-modified-since"), version.created_at):
        raise S3Error("PreconditionFailed", "复制源未发生修改", 412)
    if version.options.get("storage_class") in 归档类型 and (not version.options.get("restore_until") or 解析时间(version.options["restore_until"]) <= utcnow()):
        raise S3Error("InvalidObjectState", "归档对象需要先恢复", 403)
    return version


async def 记录节点覆盖前版本(db, record):
    """页面覆盖前固定已有内容引用，防止旧版本被清理。"""
    if record is None or S3内部写入.get():
        return
    await 同步全部空间(db)
    versions = list(await db.scalars(select(S3ObjectVersion).where(S3ObjectVersion.node_id == record.id, S3ObjectVersion.is_current.is_(True))))
    for version in versions:
        space = await db.get(FileSpace, version.space_id)
        if space.configuration.get("versioning") != "Enabled":
            校验保留(version)


async def 记录节点覆盖后版本(db, record):
    """让页面和 WebDAV 覆盖也进入同一版本历史。"""
    if S3内部写入.get():
        return
    versions = list(await db.scalars(select(S3ObjectVersion).where(S3ObjectVersion.node_id == record.id, S3ObjectVersion.is_current.is_(True))))
    for version in versions:
        space = await db.get(FileSpace, version.space_id)
        options = {name: value for name, value in version.options.items() if name not in {"encryption", "checksums", "checksum_type"}}
        await 添加版本(db, space, version.object_key, node=record, storage_key=record.storage_key, size=record.size, mime_type=record.mime_type, etag=record.etag, metadata=record.object_metadata, options=options)


async def 同步全部空间(db):
    """在页面和 WebDAV 变更事务内同步已发布的空间。"""
    if S3内部写入.get():
        return
    from app.modules.files.s3_auth import S3Principal

    for space in list(await db.scalars(select(FileSpace))):
        root = await db.get(FileFolder, space.root_folder_id)
        if root is not None and not root.is_deleted:
            await 同步目录索引(db, S3Principal(None, space, root))


async def 记录节点移除(db, nodes):
    """软删除前固定版本，并让目录索引同步记录删除标记。"""
    if S3内部写入.get():
        return
    await 同步全部空间(db)
    ids = [node.id for node in nodes]
    versions = list(await db.scalars(select(S3ObjectVersion).where(S3ObjectVersion.node_id.in_(ids), S3ObjectVersion.is_current.is_(True), S3ObjectVersion.delete_marker.is_(False))))
    for version in versions:
        space = await db.get(FileSpace, version.space_id)
        if space.configuration.get("versioning") != "Enabled":
            校验保留(version)
        await 添加版本(db, space, version.object_key, delete_marker=True, options={"hidden_node_id": str(version.node_id)})
