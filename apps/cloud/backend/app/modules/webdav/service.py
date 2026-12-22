"""WebDAV 与现有文件模块之间的数据操作。"""

from __future__ import annotations

import functools
import os
import tempfile
from collections import deque
from collections.abc import AsyncIterator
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
    尽力删除多个对象,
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


def _目录查询(folder_id: UUID | None, *, recursive: bool):
    """生成同级或可见子树内的目录和普通文件查询。"""
    folder_query = select(FileFolder).where(FileFolder.is_deleted.is_(False))
    file_query = select(File).where(File.purpose == FilePurpose.file, File.is_deleted.is_(False))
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
        folder_query = folder_query.join(subtree, FileFolder.id == subtree.c.id).where(FileFolder.id != folder_id)
        file_query = file_query.join(subtree, File.folder_id == subtree.c.id)

    return (
        folder_query.order_by(func.lower(FileFolder.name), FileFolder.created_at.asc()),
        file_query.order_by(File.folder_id.asc().nullsfirst(), func.lower(File.original_name), File.updated_at.desc(), File.created_at.desc()),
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
    resource: WebDAV资源,
    depth: str,
    根: WebDAV根,
) -> AsyncIterator[WebDAV条目]:
    """先返回目录路径，再通过数据库游标分批输出文件。"""
    yield WebDAV条目(segments, resource.folder, resource.file, is_root=resource.is_root)
    if not resource.exists or not resource.is_collection or depth == "0":
        return
    recursive = depth == "infinity"
    if 根.folder is not None and 根.exposed and resource.is_root:
        segments = (根.folder.name,)
        yield WebDAV条目(segments, 根.folder, None)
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
    folder_names = set()
    pending = deque([target_folder_id])
    while pending:
        parent_id = pending.popleft()
        for folder in children.pop(parent_id, []):
            folder_names.add((parent_id, folder.name.lower()))
            path = (*paths[parent_id], folder.name)
            yield WebDAV条目(path, folder, None)
            if recursive:
                paths[folder.id] = path
                pending.append(folder.id)

    # 同一目录下同名文件相邻，按更新时间保留最新记录。
    previous = None
    files = await db.stream_scalars(file_query.execution_options(yield_per=256))
    try:
        async for record in files:
            parent = paths.get(record.folder_id)
            key = (record.folder_id, record.original_name.lower())
            if parent is None or key in folder_names or key == previous:
                continue
            previous = key
            yield WebDAV条目((*parent, record.original_name), None, record)
    finally:
        await files.close()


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


async def _准备写入目标(
    db: AsyncSession,
    user: 用户,
    *,
    source_segments: tuple[str, ...],
    source: WebDAV资源,
    destination: tuple[str, ...],
    overwrite: bool,
    根: WebDAV根,
    is_move: bool,
) -> tuple[UUID | None, bool]:
    """在同一事务内校验目标并将被覆盖的资源移入回收站。"""
    if source.is_root or source.is_entry_root or not source.exists:
        raise 父路径不存在("源资源不存在")
    if 根.是根路径(destination):
        raise 非法移动("不能覆盖 WebDAV 根目录")
    if not 路径在入口范围内(根, destination):
        raise 非法移动("目标路径超出 WebDAV 访问范围")
    if source_segments == destination:
        raise 非法移动("源路径与目标路径相同")

    # 暴露的入口已按绑定文件夹匹配，其余各级按同级名称查询规则比较。
    offset = 1 if 根.folder is not None and 根.exposed else 0
    src = tuple(part.lower() for part in source_segments[offset:])
    dest = tuple(part.lower() for part in destination[offset:])
    if len(dest) > len(src) and dest[:len(src)] == src:
        raise 非法移动("目标路径位于源路径内部")
    if len(dest) < len(src) and src[:len(dest)] == dest:
        raise 非法移动("目标路径是源路径的上级目录")

    name = destination[-1]
    if source.folder is not None and len(name) > 文件夹最大名称长度:
        raise 目标名称冲突("文件夹名称过长")
    if source.file is not None and len(name) > 文件最大名称长度:
        raise 目标名称冲突("文件名称过长")
    parent_id = await 解析父目录(db, destination[:-1], 根=根)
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
    source: WebDAV资源,
    destination: tuple[str, ...],
    overwrite: bool,
    根: WebDAV根,
) -> bool:
    """移动文件或文件夹，返回是否覆盖了已有资源。"""
    try:
        parent_id, overwritten = await _准备写入目标(
            db, user, source_segments=source_segments, source=source, destination=destination,
            overwrite=overwrite, 根=根, is_move=True,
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
    created_keys: list[str] = []
    try:
        target_parent_id, overwritten = await _准备写入目标(
            db, user, source_segments=source_segments, source=source, destination=destination,
            overwrite=overwrite, 根=根, is_move=False,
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
            logger.warning("WebDAV 复制回滚，清理已复制对象：count=%s", len(created_keys))
            await run_in_threadpool(尽力删除多个对象, created_keys)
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
