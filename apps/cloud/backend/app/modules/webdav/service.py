"""WebDAV 与现有文件模块之间的数据操作。"""

from __future__ import annotations

import functools
import os
import tempfile
from dataclasses import dataclass
from uuid import UUID

from fastapi import HTTPException
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession
from starlette.concurrency import run_in_threadpool

from app.modules.files.models import File, FileFolder, FilePurpose
from app.modules.files.operations import 创建文件夹, 普通文件存储目录
from app.modules.files.trash import 移入回收站文件记录, 移入回收站文件夹子树
from app.modules.files.upload_preparation import 推断内容类型, 规范化内容类型
from app.modules.users.models import 用户
from app.shared.db.timestamps import utcnow
from app.shared.kernel.logger import get_logger
from app.shared.storage.client import (
    上传文件路径,
    尽力删除对象,
    复制对象,
    构建存储键,
)

logger = get_logger(__name__)

文件夹最大名称长度 = 120
文件最大名称长度 = 500


class 父路径不存在(Exception):
    """父目录不存在或不是文件夹。"""


class 目标已存在(Exception):
    """目标路径已存在资源。"""


class 目标名称冲突(Exception):
    """目标目录下存在同名资源。"""


class 非法移动(Exception):
    """非法的移动或复制目标。"""


@dataclass(frozen=True, slots=True)
class WebDAV根:
    """WebDAV 请求的路径命名空间根。"""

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
        return not segments or (
            len(segments) == 1 and 入口名称匹配(self.folder, segments[0])
        )


@dataclass
class WebDAV资源:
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
class WebDAV条目:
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
    """按名称大小写不敏感查找同级文件夹。"""
    query = (
        select(FileFolder)
        .where(FileFolder.is_deleted.is_(False))
        .where(func.lower(FileFolder.name) == name.lower())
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
    """按名称大小写不敏感查找同级普通文件。"""
    query = (
        select(File)
        .where(File.purpose == FilePurpose.file)
        .where(File.is_deleted.is_(False))
        .where(func.lower(File.original_name) == name.lower())
        .where(File.folder_id.is_(None) if folder_id is None else File.folder_id == folder_id)
    )
    if exclude_file_id is not None:
        query = query.where(File.id != exclude_file_id)
    query = query.order_by(File.updated_at.desc(), File.created_at.desc()).limit(1)
    result = await db.execute(query)
    return result.scalar_one_or_none()


def 入口名称匹配(root_folder: FileFolder, segment: str) -> bool:
    """判断路径第一层是否指向绑定的入口文件夹。"""
    return segment.casefold() == root_folder.name.casefold()


def 路径在入口范围内(根: WebDAV根, segments: tuple[str, ...]) -> bool:
    """判断路径是否落在绑定入口文件夹范围内。"""
    return 根.在入口范围内(segments)


async def 解析父目录(
    db: AsyncSession,
    segments: tuple[str, ...],
    *,
    根: WebDAV根,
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
) -> WebDAV资源:
    """从指定父目录开始解析剩余路径片段。"""
    if not segments:
        return WebDAV资源(folder=None, file=None, parent_id=start_parent_id, exists=True, is_root=True)
    parent_id = start_parent_id
    last_index = len(segments) - 1
    for index, segment in enumerate(segments):
        folder = await 查找同级文件夹(db, parent_id, segment)
        if folder is not None:
            if index == last_index:
                return WebDAV资源(folder=folder, file=None, parent_id=parent_id, exists=True)
            parent_id = folder.id
            continue

        if index == last_index:
            record = await 查找同级文件(db, parent_id, segment)
            return WebDAV资源(
                folder=None,
                file=record,
                parent_id=parent_id,
                exists=record is not None,
            )
        return WebDAV资源(folder=None, file=None, parent_id=parent_id, exists=False)
    return WebDAV资源(folder=None, file=None, parent_id=parent_id, exists=False)


async def 解析资源(
    db: AsyncSession,
    segments: tuple[str, ...],
    *,
    根: WebDAV根,
) -> WebDAV资源:
    """解析 WebDAV 路径对应的文件或文件夹。"""
    if 根.folder is None:
        return await _解析入口内片段(db, segments, None)

    if not segments:
        if 根.exposed:
            return WebDAV资源(folder=None, file=None, parent_id=None, exists=True, is_root=True)
        return WebDAV资源(
            folder=根.folder,
            file=None,
            parent_id=根.folder.parent_id,
            exists=True,
            is_root=True,
            is_entry_root=True,
        )

    if 根.exposed:
        if not 入口名称匹配(根.folder, segments[0]):
            return WebDAV资源(folder=None, file=None, parent_id=None, exists=False)
        rest_segments = segments[1:]
        if not rest_segments:
            return WebDAV资源(
                folder=根.folder,
                file=None,
                parent_id=根.folder.parent_id,
                exists=True,
                is_entry_root=True,
            )
        return await _解析入口内片段(db, rest_segments, 根.folder.id)

    return await _解析入口内片段(db, segments, 根.folder.id)


async def 列出目录子项(
    db: AsyncSession,
    folder_id: UUID | None,
) -> tuple[list[FileFolder], list[File]]:
    """读取目录下的文件夹和普通文件，跳过与文件夹同名的文件。"""
    folder_query = (
        select(FileFolder)
        .where(FileFolder.is_deleted.is_(False))
        .where(_目录条件(FileFolder, folder_id))
        .order_by(func.lower(FileFolder.name), FileFolder.created_at.asc())
    )
    folder_result = await db.execute(folder_query)
    folders = list(folder_result.scalars().all())

    file_query = (
        select(File)
        .where(File.purpose == FilePurpose.file)
        .where(File.is_deleted.is_(False))
        .where(File.folder_id.is_(None) if folder_id is None else File.folder_id == folder_id)
        .order_by(func.lower(File.original_name), File.updated_at.desc(), File.created_at.desc())
    )
    file_result = await db.execute(file_query)
    files = list(file_result.scalars().all())

    folder_name_set = {folder.name.lower() for folder in folders}
    seen_file_names: set[str] = set()
    filtered_files: list[File] = []
    for record in files:
        key = record.original_name.lower()
        if key in folder_name_set or key in seen_file_names:
            continue
        seen_file_names.add(key)
        filtered_files.append(record)
    return folders, filtered_files


async def 构建目录条目(
    db: AsyncSession,
    *,
    segments: tuple[str, ...],
    resource: WebDAV资源,
    depth: str,
    根: WebDAV根,
) -> list[WebDAV条目]:
    """构造 PROPFIND 响应中的条目列表。"""
    entries: list[WebDAV条目] = [
        WebDAV条目(
            segments=segments,
            folder=resource.folder,
            file=resource.file,
            is_root=resource.is_root,
        )
    ]
    if not resource.exists or not resource.is_collection:
        return entries

    normalized_depth = depth.strip().lower()
    if normalized_depth == "0":
        return entries

    # 暴露入口文件夹时，虚拟根目录下只展示这一个文件夹作为第一层。
    if 根.folder is not None and 根.exposed and resource.is_root:
        entry_segments = (根.folder.name,)
        entries.append(WebDAV条目(segments=entry_segments, folder=根.folder, file=None))
        if normalized_depth == "1":
            return entries
        return await _展开无限深度条目(
            db,
            entries=entries,
            queue=[(根.folder.id, entry_segments)],
        )

    target_folder_id = resource.folder.id if resource.folder is not None else None
    if normalized_depth == "1":
        folders, files = await 列出目录子项(db, target_folder_id)
        for folder in folders:
            entries.append(WebDAV条目(segments=(*segments, folder.name), folder=folder, file=None))
        for record in files:
            entries.append(WebDAV条目(segments=(*segments, record.original_name), folder=None, file=record))
        return entries

    return await _展开无限深度条目(
        db,
        entries=entries,
        queue=[(target_folder_id, segments)],
    )


async def _展开无限深度条目(
    db: AsyncSession,
    *,
    entries: list[WebDAV条目],
    queue: list[tuple[UUID | None, tuple[str, ...]]],
) -> list[WebDAV条目]:
    """广度优先展开 Depth: infinity 的全部子项。"""
    folder_result = await db.execute(
        select(FileFolder)
        .where(FileFolder.is_deleted.is_(False))
        .order_by(func.lower(FileFolder.name), FileFolder.created_at.asc())
    )
    all_folders = list(folder_result.scalars().all())
    folder_children: dict[UUID | None, list[FileFolder]] = {}
    for folder in all_folders:
        folder_children.setdefault(folder.parent_id, []).append(folder)

    file_result = await db.execute(
        select(File)
        .where(File.purpose == FilePurpose.file)
        .where(File.is_deleted.is_(False))
        .order_by(func.lower(File.original_name), File.updated_at.desc(), File.created_at.desc())
    )
    all_files = list(file_result.scalars().all())
    file_children: dict[UUID | None, list[File]] = {}
    for record in all_files:
        file_children.setdefault(record.folder_id, []).append(record)

    pending = list(queue)
    while pending:
        current_folder_id, current_segments = pending.pop(0)
        child_folders = folder_children.get(current_folder_id, [])
        folder_names = {folder.name.lower() for folder in child_folders}
        for folder in child_folders:
            child_segments = (*current_segments, folder.name)
            entries.append(WebDAV条目(segments=child_segments, folder=folder, file=None))
            pending.append((folder.id, child_segments))
        seen_names: set[str] = set()
        for record in file_children.get(current_folder_id, []):
            key = record.original_name.lower()
            if key in folder_names or key in seen_names:
                continue
            seen_names.add(key)
            entries.append(
                WebDAV条目(
                    segments=(*current_segments, record.original_name),
                    folder=None,
                    file=record,
                )
            )
    return entries


async def 接收上传临时文件(request, *, max_bytes: int) -> tuple[str, int]:
    """将请求体流式写入临时文件，返回临时路径与字节数。"""
    declared_length = request.headers.get("content-length")
    if declared_length:
        try:
            if int(declared_length) > max_bytes:
                raise HTTPException(status_code=413, detail="文件过大")
        except ValueError:
            pass

    temp_file = tempfile.NamedTemporaryFile(prefix="webdav-", suffix=".upload", delete=False)
    temp_path = temp_file.name
    size = 0
    try:
        async for chunk in request.stream():
            if not chunk:
                continue
            size += len(chunk)
            if size > max_bytes:
                raise HTTPException(status_code=413, detail="文件过大")
            temp_file.write(chunk)
        temp_file.close()
    except Exception:
        temp_file.close()
        try:
            os.unlink(temp_path)
        except OSError:
            pass
        raise
    return temp_path, size


def 删除临时文件(temp_path: str) -> None:
    """清理临时上传文件。"""
    try:
        os.unlink(temp_path)
    except OSError:
        pass


async def 保存WebDAV文件(
    db: AsyncSession,
    user: 用户,
    *,
    parent_id: UUID | None,
    name: str,
    mime_type: str | None,
    temp_path: str,
    size: int,
) -> tuple[File, bool]:
    """将临时文件保存为普通文件记录，返回记录及是否新建。"""
    if len(name) > 文件最大名称长度:
        raise 目标名称冲突("文件名称过长")

    sibling_folder = await 查找同级文件夹(db, parent_id, name)
    if sibling_folder is not None:
        raise 目标名称冲突("同级目录下已存在同名文件夹")

    existing = await 查找同级文件(db, parent_id, name)
    declared_mime_type = (mime_type or "").split(";", 1)[0].strip()
    content_type = 推断内容类型(规范化内容类型(declared_mime_type), name)
    new_storage_key = 构建存储键(user.id, name, directory=普通文件存储目录)

    await run_in_threadpool(
        functools.partial(
            上传文件路径,
            storage_key=new_storage_key,
            file_path=temp_path,
            content_type=content_type,
        )
    )

    now = utcnow()
    old_storage_key: str | None = None
    try:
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
        await db.commit()
        await db.refresh(record)
    except Exception:
        await db.rollback()
        await run_in_threadpool(尽力删除对象, new_storage_key)
        raise

    if old_storage_key:
        await run_in_threadpool(尽力删除对象, old_storage_key)
    logger.info(
        "WebDAV 文件保存：name=%s size=%s created=%s",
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
) -> FileFolder:
    """创建 WebDAV 文件夹。"""
    if len(name) > 文件夹最大名称长度:
        raise 目标名称冲突("文件夹名称过长")
    if await 查找同级文件夹(db, parent_id, name) is not None:
        raise 目标已存在("目标文件夹已存在")
    if await 查找同级文件(db, parent_id, name) is not None:
        raise 目标名称冲突("同级目录下已存在同名文件")
    return await 创建文件夹(db, user, name=name, parent_id=parent_id)


async def 移入回收站资源(db: AsyncSession, user: 用户, resource: WebDAV资源, *, commit: bool) -> None:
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


def _是否为同一资源(source: WebDAV资源, target: WebDAV资源) -> bool:
    """判断源和目标是否指向同一记录（忽略大小写差异）。"""
    if source.file is not None and target.file is not None:
        return source.file.id == target.file.id
    if source.folder is not None and target.folder is not None:
        return source.folder.id == target.folder.id
    return False


def _检查目标不在源目录内部(source_segments: tuple[str, ...], destination: tuple[str, ...]) -> None:
    """禁止把资源移动到/复制到自身或自身子路径。"""
    if source_segments == destination:
        raise 非法移动("源路径与目标路径相同")
    if len(destination) >= len(source_segments) and destination[: len(source_segments)] == source_segments:
        raise 非法移动("目标路径位于源路径内部")


async def 移动资源(
    db: AsyncSession,
    user: 用户,
    *,
    source_segments: tuple[str, ...],
    source: WebDAV资源,
    destination: tuple[str, ...],
    overwrite: bool,
    根: WebDAV根,
) -> bool:
    """移动文件或文件夹，返回是否覆盖了已有资源。"""
    if source.is_root or source.is_entry_root or not source.exists:
        raise 父路径不存在("源资源不存在")
    _检查目标不在源目录内部(source_segments, destination)

    if 根.是根路径(destination):
        raise 非法移动("不能覆盖 WebDAV 根目录")
    if not 路径在入口范围内(根, destination):
        raise 非法移动("目标路径超出 WebDAV 访问范围")
    target_parent_id = await 解析父目录(db, destination[:-1], 根=根)
    target_name = destination[-1]
    existing_target = await 解析资源(db, destination, 根=根)
    same_resource = _是否为同一资源(source, existing_target)
    if existing_target.exists and not same_resource and not overwrite:
        raise 目标已存在("目标路径已存在资源")
    overwritten = existing_target.exists and not same_resource

    # 目标路径是源路径的祖先时，覆盖目标会连带删除源资源。
    if len(destination) < len(source_segments) and source_segments[: len(destination)] == destination:
        raise 非法移动("目标路径是源路径的上级目录")

    if overwritten:
        await 移入回收站资源(db, user, existing_target, commit=False)

    try:
        if source.file is not None:
            _校验目标父目录下的名称(
                db,
                parent_id=target_parent_id,
                name=target_name,
                exclude_file_id=source.file.id,
            )
            source.file.folder_id = target_parent_id
            source.file.original_name = target_name
            source.file.updated_at = utcnow()
            await db.flush()
            await db.commit()
            await db.refresh(source.file)
        else:
            assert source.folder is not None
            folder_id = source.folder.id
            all_folders_result = await db.execute(
                select(FileFolder).where(FileFolder.is_deleted.is_(False))
            )
            all_folders = list(all_folders_result.scalars().all())
            folder_map = {item.id: item for item in all_folders}
            cursor = folder_map.get(target_parent_id) if target_parent_id is not None else None
            visited: set[UUID] = set()
            while cursor is not None and cursor.id not in visited:
                visited.add(cursor.id)
                if cursor.id == folder_id:
                    raise 非法移动("文件夹不能移动到自身子目录中")
                cursor = folder_map.get(cursor.parent_id) if cursor.parent_id is not None else None
            if target_parent_id == folder_id:
                raise 非法移动("文件夹不能移动到自身子目录中")

            _校验目标父目录下的名称(
                db,
                parent_id=target_parent_id,
                name=target_name,
                exclude_folder_id=folder_id,
            )
            source.folder.parent_id = target_parent_id
            source.folder.name = target_name
            source.folder.updated_at = utcnow()
            await db.flush()
            await db.commit()
            await db.refresh(source.folder)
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
        purpose=FilePurpose.file,
        original_name=name,
        storage_key=new_storage_key,
        size=source.size,
        mime_type=source.mime_type,
        created_at=now,
        updated_at=now,
    )
    db.add(record)
    await db.flush()
    return record


async def 复制资源(
    db: AsyncSession,
    user: 用户,
    *,
    source_segments: tuple[str, ...],
    source: WebDAV资源,
    destination: tuple[str, ...],
    overwrite: bool,
    depth: str,
    根: WebDAV根,
) -> bool:
    """复制文件或文件夹，返回是否覆盖了已有资源。"""
    if source.is_root or source.is_entry_root or not source.exists:
        raise 父路径不存在("源资源不存在")
    _检查目标不在源目录内部(source_segments, destination)

    if 根.是根路径(destination):
        raise 非法移动("不能覆盖 WebDAV 根目录")
    if not 路径在入口范围内(根, destination):
        raise 非法移动("目标路径超出 WebDAV 访问范围")
    target_parent_id = await 解析父目录(db, destination[:-1], 根=根)
    target_name = destination[-1]
    existing_target = await 解析资源(db, destination, 根=根)
    if _是否为同一资源(source, existing_target):
        raise 非法移动("源路径与目标路径相同")
    if existing_target.exists and not overwrite:
        raise 目标已存在("目标路径已存在资源")
    overwritten = existing_target.exists
    if overwritten:
        await 移入回收站资源(db, user, existing_target, commit=False)

    created_keys: list[str] = []
    try:
        if source.file is not None:
            _校验目标父目录下的名称(
                db,
                parent_id=target_parent_id,
                name=target_name,
            )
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
        source_folder_id = source.folder.id

        # 收集源目录子树。
        folder_result = await db.execute(
            select(FileFolder)
            .where(FileFolder.is_deleted.is_(False))
            .order_by(func.lower(FileFolder.name), FileFolder.created_at.asc())
        )
        all_folders = list(folder_result.scalars().all())
        folder_children: dict[UUID | None, list[FileFolder]] = {}
        for folder in all_folders:
            folder_children.setdefault(folder.parent_id, []).append(folder)

        file_result = await db.execute(
            select(File)
            .where(File.purpose == FilePurpose.file)
            .where(File.is_deleted.is_(False))
            .order_by(func.lower(File.original_name), File.updated_at.desc())
        )
        all_files = list(file_result.scalars().all())
        file_children: dict[UUID | None, list[File]] = {}
        for record in all_files:
            file_children.setdefault(record.folder_id, []).append(record)

        _校验目标父目录下的名称(
            db,
            parent_id=target_parent_id,
            name=target_name,
            exclude_folder_id=source_folder_id,
        )

        if depth.strip().lower() == "0":
            new_folder = FileFolder(
                parent_id=target_parent_id,
                name=target_name,
                created_at=utcnow(),
                updated_at=utcnow(),
            )
            db.add(new_folder)
            await db.flush()
            await db.commit()
            return overwritten

        new_root = FileFolder(
            parent_id=target_parent_id,
            name=target_name,
            created_at=utcnow(),
            updated_at=utcnow(),
        )
        db.add(new_root)
        await db.flush()
        folder_id_map: dict[UUID, UUID] = {source_folder_id: new_root.id}
        queue: list[UUID] = [source_folder_id]
        while queue:
            current_source_id = queue.pop(0)
            current_target_id = folder_id_map[current_source_id]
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
                folder_id_map[child_folder.id] = new_child.id
                queue.append(child_folder.id)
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
            await run_in_threadpool(尽力删除对象, created_keys)
        raise


async def 删除资源(db: AsyncSession, user: 用户, resource: WebDAV资源) -> None:
    """删除路径对应资源（移入回收站）。"""
    if resource.is_root or resource.is_entry_root or not resource.exists:
        raise 父路径不存在("资源不存在")
    await 移入回收站资源(db, user, resource, commit=True)


__all__ = [
    "WebDAV条目",
    "WebDAV根",
    "WebDAV资源",
    "删除临时文件",
    "删除资源",
    "创建文件夹资源",
    "复制资源",
    "接收上传临时文件",
    "移动资源",
    "路径在入口范围内",
    "解析父目录",
    "解析资源",
    "保存WebDAV文件",
    "构建目录条目",
    "父路径不存在",
    "目标名称冲突",
    "目标已存在",
    "非法移动",
]
