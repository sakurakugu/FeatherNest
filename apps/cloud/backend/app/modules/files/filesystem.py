"""文件 与现有文件模块之间的数据操作。"""

from __future__ import annotations

import functools
import hashlib
import unicodedata
from collections import deque
from collections.abc import AsyncIterator
from dataclasses import dataclass
from uuid import UUID

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession
from starlette.concurrency import run_in_threadpool

from app.modules.files.models import File, FileFolder, FilePurpose, StorageCleanup
from app.modules.files.errors import FileError
from app.modules.files.maintenance import 预登记上传对象, 标记对象已发布
from app.modules.files.locking import 锁定文件事务, 校验节点写权限

from app.modules.files.trash import 移入回收站文件记录, 移入回收站文件夹子树
from app.modules.files.upload_preparation import 推断内容类型, 规范化内容类型
from app.modules.users.models import 用户
from app.shared.db.timestamps import utcnow
from app.shared.kernel.logger import get_logger
from app.shared.storage.client import (
    上传文件路径,
    尽力删除对象,
    尽力删除多个对象,
    复制对象,
    构建存储键,
)

普通文件存储目录 = "files"

logger = get_logger(__name__)

文件夹最大名称长度 = 500
文件最大名称长度 = 500


class 父路径不存在(FileError):
    """父目录不存在或不是文件夹。"""


class 目标已存在(FileError):
    """目标路径已存在资源。"""


class 目标名称冲突(FileError):
    """目标目录下存在同名资源。"""


class 非法移动(FileError):
    """非法的移动或复制目标。"""


def 校验资源名称(name: str) -> None:
    """统一限制目录树中每个名称片段。"""
    if not name or not name.strip() or name in {".", ".."} or len(name) > 500:
        raise 目标名称冲突("资源名称不能为空、点路径或超过 500 字符")
    if any(char in name for char in ("/", chr(92))) or any(
        ord(char) < 32 or ord(char) == 127 for char in name
    ):
        raise 目标名称冲突("资源名称包含路径分隔符或控制字符")
    if unicodedata.normalize("NFC", name) != name:
        raise 目标名称冲突("资源名称需要使用 Unicode NFC 格式")


async def 校验父目录有效(db: AsyncSession, parent_id: UUID | None) -> None:
    """保证写入位置的整条父链仍是有效目录。"""
    visited = set()
    while parent_id is not None:
        if parent_id in visited:
            raise 非法移动("目录存在循环引用")
        visited.add(parent_id)
        folder = await db.scalar(
            select(FileFolder).where(FileFolder.id == parent_id, FileFolder.is_deleted.is_(False))
        )
        if folder is None:
            raise 父路径不存在("父目录不存在或已被删除")
        parent_id = folder.parent_id


def 计算内容ETag(temp_path: str) -> str:
    """以流式方式计算内容标签，供客户端比较上传结果。"""
    digest = hashlib.md5(usedforsecurity=False)
    with open(temp_path, "rb") as source:
        for chunk in iter(lambda: source.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def 校验写入条件(record, if_match=None, if_none_match=None, if_unmodified_since=None) -> None:
    """在写事务中统一校验条件，避免检查和提交间发生覆盖。"""
    from app.modules.files.conditions import (
        文件记录ETag,
        IfMatch通过,
        IfNoneMatch通过,
        IfUnmodifiedSince通过,
    )

    etag = 文件记录ETag(record) if record is not None else None
    updated_at = record.updated_at if record is not None else None
    if (
        not IfMatch通过(if_match, etag)
        or not IfNoneMatch通过(if_none_match, etag)
        or not IfUnmodifiedSince通过(if_unmodified_since, updated_at)
    ):
        raise FileError("文件写入条件未满足", 412)


async def 确保路径目录(db: AsyncSession, segments: tuple[str, ...], *, 根: 文件入口) -> UUID | None:
    """为 S3 对象路径创建缺失目录，随对象发布事务一并提交。"""
    await 锁定文件事务(db)
    parent_id = 根.folder.id if 根.folder else None
    for name in segments:
        folder = await 查找同级文件夹(db, parent_id, name)
        if folder is None:
            folder = await 创建文件夹资源(db, None, parent_id=parent_id, name=name, commit=False)
        parent_id = folder.id
    return parent_id


@dataclass(frozen=True, slots=True)
class 文件入口:
    """文件 请求的路径命名空间根。"""

    # 绑定的入口文件夹；为 None 时表示主账号可访问全部文件。
    folder: FileFolder | None = None
    # 为 True 时入口文件夹作为根目录下的第一层显示；为 False 时入口文件夹本身就是根目录。
    exposed: bool = True

    def 在入口范围内(self, segments: tuple[str, ...]) -> bool:
        """判断路径是否落在入口文件夹命名空间内。"""
        if self.folder is None or not self.exposed:
            return True
        if not segments:
            return True
        return 入口名称匹配(self.folder, segments[0])

    def 是根路径(self, segments: tuple[str, ...]) -> bool:
        """判断路径是否指向不可覆盖、删除或移动的根／入口文件夹本身。"""
        if self.folder is None:
            return not segments
        if not self.exposed:
            return not segments
        return not segments or (len(segments) == 1 and 入口名称匹配(self.folder, segments[0]))


@dataclass
class 文件资源:
    """路径解析结果。"""

    folder: FileFolder | None
    file: File | None
    parent_id: UUID | None
    exists: bool
    is_root: bool = False
    is_entry_root: bool = False

    @property
    def is_collection(self) -> bool:
        """当前资源是否为集合。"""
        return self.is_root or self.folder is not None


@dataclass
class 目录条目:
    """PROPFIND 返回的单个资源条目。"""

    segments: tuple[str, ...]
    folder: FileFolder | None
    file: File | None
    is_root: bool = False

    @property
    def is_collection(self) -> bool:
        """当前条目是否为集合。"""
        return self.is_root or self.folder is not None

    @property
    def name(self) -> str:
        """返回资源展示名称。"""
        if self.is_root:
            return "FeatherNest"
        if self.folder is not None:
            return self.folder.name
        return self.file.original_name if self.file is not None else ""


def _目录条件(model, parent_id: UUID | None):
    """构造文件夹父级条件。"""
    return model.parent_id.is_(None) if parent_id is None else model.parent_id == parent_id


async def 查找同级文件夹(
    db: AsyncSession,
    parent_id: UUID | None,
    name: str,
) -> FileFolder | None:
    """按大小写敏感名称查找同级文件夹。"""
    query = (
        select(FileFolder)
        .where(FileFolder.is_deleted.is_(False))
        .where(FileFolder.name == name)
        .where(_目录条件(FileFolder, parent_id))
        .order_by(FileFolder.created_at.asc())
        .limit(1)
    )
    result = await db.execute(query)
    return result.scalar_one_or_none()


async def 查找同级文件(
    db: AsyncSession,
    folder_id: UUID | None,
    name: str,
    *,
    exclude_file_id: UUID | None = None,
) -> File | None:
    """按大小写敏感名称查找同级普通文件。"""
    query = (
        select(File)
        .where(File.is_deleted.is_(False))
        .where(File.original_name == name)
        .where(File.folder_id.is_(None) if folder_id is None else File.folder_id == folder_id)
    )
    if exclude_file_id is not None:
        query = query.where(File.id != exclude_file_id)
    query = query.order_by(File.updated_at.desc(), File.created_at.desc()).limit(1)
    result = await db.execute(query)
    return result.scalar_one_or_none()


def 入口名称匹配(root_folder: FileFolder, segment: str) -> bool:
    """判断路径第一层是否指向绑定的入口文件夹。"""
    return segment == root_folder.name


def 路径在入口范围内(根: 文件入口, segments: tuple[str, ...]) -> bool:
    """判断路径是否落在绑定入口文件夹范围内。"""
    return 根.在入口范围内(segments)


async def 解析父目录(
    db: AsyncSession,
    segments: tuple[str, ...],
    *,
    根: 文件入口,
) -> UUID | None:
    """解析父目录 ID，任意父级缺失时抛出异常。"""
    if 根.folder is None:
        parent_id: UUID | None = None
        rest_segments = segments
    elif 根.exposed:
        if not segments or not 入口名称匹配(根.folder, segments[0]):
            raise 父路径不存在("父路径不存在")
        parent_id = 根.folder.id
        rest_segments = segments[1:]
    else:
        parent_id = 根.folder.id
        rest_segments = segments
    for segment in rest_segments:
        folder = await 查找同级文件夹(db, parent_id, segment)
        if folder is None:
            raise 父路径不存在("父路径不存在")
        parent_id = folder.id
    return parent_id


async def _解析入口内片段(
    db: AsyncSession,
    segments: tuple[str, ...],
    start_parent_id: UUID | None,
) -> 文件资源:
    """从指定父目录开始解析剩余路径片段。"""
    if not segments:
        return 文件资源(
            folder=None, file=None, parent_id=start_parent_id, exists=True, is_root=True
        )
    parent_id = start_parent_id
    last_index = len(segments) - 1
    for index, segment in enumerate(segments):
        folder = await 查找同级文件夹(db, parent_id, segment)
        if folder is not None:
            if index == last_index:
                return 文件资源(folder=folder, file=None, parent_id=parent_id, exists=True)
            parent_id = folder.id
            continue

        if index == last_index:
            record = await 查找同级文件(db, parent_id, segment)
            return 文件资源(
                folder=None,
                file=record,
                parent_id=parent_id,
                exists=record is not None,
            )
        return 文件资源(folder=None, file=None, parent_id=parent_id, exists=False)
    return 文件资源(folder=None, file=None, parent_id=parent_id, exists=False)


async def 解析资源(
    db: AsyncSession,
    segments: tuple[str, ...],
    *,
    根: 文件入口,
) -> 文件资源:
    """解析 文件 路径对应的文件或文件夹。"""
    if 根.folder is None:
        return await _解析入口内片段(db, segments, None)

    if not segments:
        if 根.exposed:
            return 文件资源(folder=None, file=None, parent_id=None, exists=True, is_root=True)
        return 文件资源(
            folder=根.folder,
            file=None,
            parent_id=根.folder.parent_id,
            exists=True,
            is_root=True,
            is_entry_root=True,
        )

    if 根.exposed:
        if not 入口名称匹配(根.folder, segments[0]):
            return 文件资源(folder=None, file=None, parent_id=None, exists=False)
        rest_segments = segments[1:]
        if not rest_segments:
            return 文件资源(
                folder=根.folder,
                file=None,
                parent_id=根.folder.parent_id,
                exists=True,
                is_entry_root=True,
            )
        return await _解析入口内片段(db, rest_segments, 根.folder.id)

    return await _解析入口内片段(db, segments, 根.folder.id)


def _目录查询(folder_id: UUID | None, *, recursive: bool):
    """生成同级或可见子树内的目录和普通文件查询。"""
    folder_query = select(FileFolder).where(FileFolder.is_deleted.is_(False))
    file_query = select(File).where(File.is_deleted.is_(False))
    if not recursive:
        folder_query = folder_query.where(_目录条件(FileFolder, folder_id))
        file_query = file_query.where(File.folder_id == folder_id)
    elif folder_id is not None:
        subtree = (
            select(FileFolder.id)
            .where(FileFolder.id == folder_id, FileFolder.is_deleted.is_(False))
            .cte("dav_folders", recursive=True)
        )
        subtree = subtree.union_all(
            select(FileFolder.id)
            .join(subtree, FileFolder.parent_id == subtree.c.id)
            .where(FileFolder.is_deleted.is_(False), FileFolder.id != folder_id)
        )
        folder_query = folder_query.join(subtree, FileFolder.id == subtree.c.id).where(
            FileFolder.id != folder_id
        )
        file_query = file_query.join(subtree, File.folder_id == subtree.c.id)

    return (
        folder_query.order_by(func.lower(FileFolder.name), FileFolder.created_at.asc()),
        file_query.order_by(
            File.folder_id.asc().nullsfirst(),
            func.lower(File.original_name),
            File.updated_at.desc(),
            File.created_at.desc(),
        ),
    )


async def _读取目录内容(db: AsyncSession, folder_id: UUID, *, recursive: bool):
    """按父目录分组读取复制源。"""
    folder_query, file_query = _目录查询(folder_id, recursive=recursive)
    folders = await db.scalars(folder_query)
    folder_children: dict[UUID | None, list[FileFolder]] = {}
    for folder in folders:
        folder_children.setdefault(folder.parent_id, []).append(folder)

    files = await db.scalars(file_query)
    file_children: dict[UUID | None, list[File]] = {}
    for record in files:
        file_children.setdefault(record.folder_id, []).append(record)
    return folder_children, file_children


async def 构建目录条目(
    db: AsyncSession,
    *,
    segments: tuple[str, ...],
    resource: 文件资源,
    depth: str,
    根: 文件入口,
) -> AsyncIterator[目录条目]:
    """先返回目录路径，再通过数据库游标分批输出文件。"""
    yield 目录条目(segments, resource.folder, resource.file, is_root=resource.is_root)
    if not resource.exists or not resource.is_collection or depth == "0":
        return
    recursive = depth == "infinity"
    if 根.folder is not None and 根.exposed and resource.is_root:
        segments = (根.folder.name,)
        yield 目录条目(segments, 根.folder, None)
        if not recursive:
            return
        target_folder_id = 根.folder.id
    else:
        target_folder_id = resource.folder.id if resource.folder is not None else None

    folder_query, file_query = _目录查询(target_folder_id, recursive=recursive)
    children: dict[UUID | None, list[FileFolder]] = {}
    for folder in await db.scalars(folder_query):
        children.setdefault(folder.parent_id, []).append(folder)
    paths = {target_folder_id: segments}
    pending = deque([target_folder_id])
    while pending:
        parent_id = pending.popleft()
        for folder in children.pop(parent_id, []):
            path = (*paths[parent_id], folder.name)
            yield 目录条目(path, folder, None)
            if recursive:
                paths[folder.id] = path
                pending.append(folder.id)

    files = await db.stream_scalars(file_query.execution_options(yield_per=256))
    try:
        async for record in files:
            parent = paths.get(record.folder_id)
            if parent is None:
                continue
            yield 目录条目((*parent, record.original_name), None, record)
    finally:
        await files.close()


async def 保存文件内容(
    db: AsyncSession,
    user: 用户,
    *,
    parent_id: UUID | None,
    name: str,
    mime_type: str | None,
    temp_path: str,
    size: int,
    overwrite: bool = True,
    etag: str | None = None,
    object_metadata: dict | None = None,
    is_executable: bool | None = None,
    if_match: str | None = None,
    if_none_match: str | None = None,
    if_unmodified_since: str | None = None,
    commit: bool = True,
    自动重命名: bool = False,
) -> tuple[File, bool]:
    """将临时文件保存为普通文件记录，返回记录及是否新建。"""
    校验资源名称(name)
    await 锁定文件事务(db)
    await 校验父目录有效(db, parent_id)
    if 自动重命名:
        from app.modules.files.system_folders import 生成唯一文件名

        name = await 生成唯一文件名(db, parent_id, name)
    await 校验节点写权限(db, parent_id, name)

    sibling_folder = await 查找同级文件夹(db, parent_id, name)
    if sibling_folder is not None:
        raise 目标名称冲突("同级目录下已存在同名文件夹")

    existing = await 查找同级文件(db, parent_id, name)
    if existing is not None:
        await db.refresh(existing)
        if not overwrite:
            raise 目标名称冲突("同级目录下已存在同名文件")
    from app.modules.files.s3_objects import 记录节点覆盖前版本, 记录节点覆盖后版本

    await 记录节点覆盖前版本(db, existing)
    校验写入条件(existing, if_match, if_none_match, if_unmodified_since)
    declared_mime_type = (mime_type or "").split(";", 1)[0].strip()
    content_type = 推断内容类型(规范化内容类型(declared_mime_type), name)
    new_storage_key = 构建存储键(user.id, name, directory=普通文件存储目录)
    await 预登记上传对象(db, new_storage_key)

    now = utcnow()
    old_storage_key: str | None = None
    try:
        await run_in_threadpool(
            functools.partial(
                上传文件路径,
                storage_key=new_storage_key,
                file_path=temp_path,
                content_type=content_type,
            )
        )
        if existing is not None:
            old_storage_key = existing.storage_key
            existing.storage_key = new_storage_key
            existing.size = size
            existing.mime_type = content_type
            existing.original_name = name
            existing.updated_at = now
            record = existing
            created = False
        else:
            record = File(
                folder_id=parent_id,
                purpose=FilePurpose.file,
                original_name=name,
                storage_key=new_storage_key,
                size=size,
                mime_type=content_type,
                created_at=now,
                updated_at=now,
            )
            db.add(record)
            created = True
        # 未声明可执行位的入口覆盖文件时沿用原值，新文件默认不可执行。
        if is_executable is not None:
            record.is_executable = is_executable
        record.etag = etag or await run_in_threadpool(计算内容ETag, temp_path)
        record.object_metadata = object_metadata or {}
        if old_storage_key:
            db.add(StorageCleanup(storage_key=old_storage_key))
        await 标记对象已发布(db, new_storage_key)
        await 记录节点覆盖后版本(db, record)
        if commit:
            await db.commit()
        else:
            await db.flush()
    except Exception:
        await db.rollback()
        await run_in_threadpool(尽力删除对象, new_storage_key)
        raise

    logger.info(
        "文件内容已保存：name=%s size=%s created=%s",
        name,
        size,
        created,
    )
    return record, created


async def 创建文件夹资源(
    db: AsyncSession,
    user: 用户,
    *,
    parent_id: UUID | None,
    name: str,
    commit: bool = True,
) -> FileFolder:
    """创建目录，统一检查跨类型重名和写锁。"""
    校验资源名称(name)
    await 锁定文件事务(db)
    await 校验父目录有效(db, parent_id)
    await 校验节点写权限(db, parent_id, name)
    if await 查找同级文件夹(db, parent_id, name) is not None:
        raise 目标已存在("目标文件夹已存在")
    if await 查找同级文件(db, parent_id, name) is not None:
        raise 目标名称冲突("同级目录下已存在同名文件")
    folder = FileFolder(name=name, parent_id=parent_id)
    db.add(folder)
    if commit:
        await db.commit()
    else:
        await db.flush()
    return folder


async def 移入回收站资源(db: AsyncSession, user: 用户, resource: 文件资源, *, commit: bool) -> None:
    """把路径对应的资源移入回收站，不提交事务。"""
    if resource.folder is not None:
        await 移入回收站文件夹子树(db, user, resource.folder.id, commit=commit)
        return
    if resource.file is not None:
        await 移入回收站文件记录(db, user, resource.file.id, commit=commit)
        return
    raise 父路径不存在("资源不存在")


async def _校验目标父目录下的名称(
    db: AsyncSession,
    *,
    parent_id: UUID | None,
    name: str,
    exclude_file_id: UUID | None = None,
    exclude_folder_id: UUID | None = None,
) -> None:
    """检查目标位置是否存在其他同名资源。"""
    folder = await 查找同级文件夹(db, parent_id, name)
    if folder is not None and folder.id != exclude_folder_id:
        raise 目标名称冲突("目标目录下已存在同名文件夹")
    record = await 查找同级文件(db, parent_id, name, exclude_file_id=exclude_file_id)
    if record is not None and record.id != exclude_file_id:
        raise 目标名称冲突("目标目录下已存在同名文件")


def _是否为同一资源(source: 文件资源, target: 文件资源) -> bool:
    """判断源和目标是否指向同一记录（按节点标识比较）。"""
    if source.file is not None and target.file is not None:
        return source.file.id == target.file.id
    if source.folder is not None and target.folder is not None:
        return source.folder.id == target.folder.id
    return False


async def _准备写入目标(
    db: AsyncSession,
    user: 用户,
    *,
    source_segments: tuple[str, ...],
    source: 文件资源,
    destination: tuple[str, ...],
    overwrite: bool,
    根: 文件入口,
    is_move: bool,
) -> tuple[UUID | None, bool]:
    """在同一事务内校验目标并将被覆盖的资源移入回收站。"""
    await 锁定文件事务(db)
    校验资源名称(destination[-1])
    if source.is_root or source.is_entry_root or not source.exists:
        raise 父路径不存在("源资源不存在")
    if is_move and source.folder is not None and source.folder.system_key is not None:
        raise 非法移动("系统分类文件夹不能移动")
    if 根.是根路径(destination):
        raise 非法移动("不能覆盖 文件 根目录")
    if not 路径在入口范围内(根, destination):
        raise 非法移动("目标路径超出 文件 访问范围")
    if source_segments == destination:
        raise 非法移动("源路径与目标路径相同")

    # 暴露的入口已按绑定文件夹匹配，其余各级按同级名称查询规则比较。
    offset = 1 if 根.folder is not None and 根.exposed else 0
    src = source_segments[offset:]
    dest = destination[offset:]
    if len(dest) > len(src) and dest[: len(src)] == src:
        raise 非法移动("目标路径位于源路径内部")
    if len(dest) < len(src) and src[: len(dest)] == dest:
        raise 非法移动("目标路径是源路径的上级目录")

    name = destination[-1]
    if source.folder is not None and len(name) > 文件夹最大名称长度:
        raise 目标名称冲突("文件夹名称过长")
    if source.file is not None and len(name) > 文件最大名称长度:
        raise 目标名称冲突("文件名称过长")
    parent_id = await 解析父目录(db, destination[:-1], 根=根)
    await 校验父目录有效(db, parent_id)
    await 校验节点写权限(db, parent_id, name, recursive=True)
    node = source.file or source.folder
    if is_move and node is not None:
        await 校验节点写权限(db, node.parent_id, node.name, recursive=True)
    target = await _解析入口内片段(db, (name,), parent_id)
    same = _是否为同一资源(source, target)
    if same and not is_move:
        raise 非法移动("源路径与目标路径相同")
    overwritten = target.exists and not same
    if overwritten:
        if not overwrite:
            raise 目标已存在("目标路径已存在资源")
        await 移入回收站资源(db, user, target, commit=False)

    # 覆盖或仅变更大小写时，原名称下可能还存在被遮挡的同名记录。
    if target.exists:
        await _校验目标父目录下的名称(
            db,
            parent_id=parent_id,
            name=name,
            exclude_file_id=source.file.id if same and source.file is not None else None,
            exclude_folder_id=source.folder.id if same and source.folder is not None else None,
        )
    return parent_id, overwritten


async def 移动资源(
    db: AsyncSession,
    user: 用户,
    *,
    source_segments: tuple[str, ...],
    source: 文件资源,
    destination: tuple[str, ...],
    overwrite: bool,
    根: 文件入口,
) -> bool:
    """移动文件或文件夹，返回是否覆盖了已有资源。"""
    from app.modules.files.s3_objects import 同步全部空间

    await 同步全部空间(db)
    try:
        parent_id, overwritten = await _准备写入目标(
            db,
            user,
            source_segments=source_segments,
            source=source,
            destination=destination,
            overwrite=overwrite,
            根=根,
            is_move=True,
        )
        if source.file is not None:
            source.file.folder_id = parent_id
            source.file.original_name = destination[-1]
            source.file.updated_at = utcnow()
        else:
            assert source.folder is not None
            source.folder.parent_id = parent_id
            source.folder.name = destination[-1]
            source.folder.updated_at = utcnow()
        await 同步全部空间(db)
        await db.commit()
    except Exception:
        await db.rollback()
        raise
    return overwritten


async def _复制单个文件(
    db: AsyncSession,
    user: 用户,
    *,
    source: File,
    parent_id: UUID | None,
    name: str,
    created_keys: list[str],
) -> File:
    """复制单个文件记录及对象。"""
    new_storage_key = 构建存储键(user.id, name, directory=普通文件存储目录)
    await 预登记上传对象(db, new_storage_key)
    await run_in_threadpool(
        functools.partial(
            复制对象,
            source_key=source.storage_key,
            dest_key=new_storage_key,
        )
    )
    created_keys.append(new_storage_key)
    now = utcnow()
    record = File(
        folder_id=parent_id,
        purpose=source.purpose,
        article_id=source.article_id,
        original_name=name,
        storage_key=new_storage_key,
        size=source.size,
        mime_type=source.mime_type,
        is_executable=source.is_executable,
        etag=source.etag,
        object_metadata=dict(source.object_metadata),
        created_at=now,
        updated_at=now,
    )
    db.add(record)
    await 标记对象已发布(db, new_storage_key)
    return record


async def 复制资源(
    db: AsyncSession,
    user: 用户,
    *,
    source_segments: tuple[str, ...],
    source: 文件资源,
    destination: tuple[str, ...],
    overwrite: bool,
    depth: str,
    根: 文件入口,
) -> bool:
    """复制文件或文件夹，返回是否覆盖了已有资源。"""
    created_keys: list[str] = []
    try:
        target_parent_id, overwritten = await _准备写入目标(
            db,
            user,
            source_segments=source_segments,
            source=source,
            destination=destination,
            overwrite=overwrite,
            根=根,
            is_move=False,
        )
        target_name = destination[-1]
        if source.file is not None:
            await _复制单个文件(
                db,
                user,
                source=source.file,
                parent_id=target_parent_id,
                name=target_name,
                created_keys=created_keys,
            )
            await db.commit()
            return overwritten

        assert source.folder is not None
        new_root = FileFolder(parent_id=target_parent_id, name=target_name)
        db.add(new_root)
        if depth.strip() == "0":
            await db.commit()
            return overwritten

        await db.flush()
        folder_children, file_children = await _读取目录内容(db, source.folder.id, recursive=True)
        queue = deque([(source.folder.id, new_root.id)])
        while queue:
            current_source_id, current_target_id = queue.popleft()
            for child_folder in folder_children.get(current_source_id, []):
                now = utcnow()
                new_child = FileFolder(
                    parent_id=current_target_id,
                    name=child_folder.name,
                    created_at=now,
                    updated_at=now,
                )
                db.add(new_child)
                await db.flush()
                queue.append((child_folder.id, new_child.id))
            for record in file_children.get(current_source_id, []):
                await _复制单个文件(
                    db,
                    user,
                    source=record,
                    parent_id=current_target_id,
                    name=record.original_name,
                    created_keys=created_keys,
                )
        await db.commit()
        return overwritten
    except Exception:
        await db.rollback()
        if created_keys:
            logger.warning("文件复制回滚，清理已复制对象：count=%s", len(created_keys))
            await run_in_threadpool(尽力删除多个对象, created_keys)
        raise


async def 删除资源(
    db: AsyncSession, user: 用户, resource: 文件资源, *, commit: bool = True
) -> None:
    """删除路径对应资源（移入回收站）。"""
    if resource.is_root or resource.is_entry_root or not resource.exists:
        raise 父路径不存在("资源不存在")
    await 移入回收站资源(db, user, resource, commit=commit)


async def 移动节点(
    db: AsyncSession, node, *, parent_id: UUID | None, name: str, commit: bool = True
) -> None:
    """按节点执行页面重命名与移动，共用名称、循环引用和写锁检查。"""
    await 锁定文件事务(db)
    await db.refresh(node)
    if isinstance(node, FileFolder) and node.system_key is not None:
        raise 非法移动("系统分类文件夹不能重命名或移动")
    校验资源名称(name)
    await 校验父目录有效(db, parent_id)
    await 校验节点写权限(db, node.parent_id, node.name, recursive=True)
    await 校验节点写权限(db, parent_id, name, recursive=True)
    cursor = parent_id
    while cursor is not None:
        if cursor == node.id:
            raise 非法移动("目录不能移动到自身或其子目录")
        folder = await db.get(FileFolder, cursor)
        cursor = folder.parent_id if folder else None
    await _校验目标父目录下的名称(
        db,
        parent_id=parent_id,
        name=name,
        exclude_file_id=node.id if isinstance(node, File) else None,
        exclude_folder_id=node.id if isinstance(node, FileFolder) else None,
    )
    from app.modules.files.s3_objects import 同步全部空间

    await 同步全部空间(db)
    node.parent_id = parent_id
    node.name = name
    node.updated_at = utcnow()
    await 同步全部空间(db)
    if commit:
        await db.commit()
    else:
        await db.flush()
    logger.info("文件节点已移动：id=%s parent_id=%s name=%s", node.id, parent_id, name)


__all__ = [
    "目录条目",
    "文件入口",
    "文件资源",
    "删除资源",
    "创建文件夹资源",
    "复制资源",
    "移动资源",
    "路径在入口范围内",
    "解析父目录",
    "解析资源",
    "保存文件内容",
    "构建目录条目",
    "父路径不存在",
    "目标名称冲突",
    "目标已存在",
    "非法移动",
]
