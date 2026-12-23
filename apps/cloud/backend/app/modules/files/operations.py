"""文件与文件夹操作。"""

from __future__ import annotations

from uuid import UUID

from fastapi import HTTPException, UploadFile
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.modules.files.filesystem import 创建文件夹资源, 保存文件内容, 移动节点
from app.modules.files.uploads import 接收页面上传, 删除临时文件
from app.shared.kernel.config import settings
from app.modules.users.models import 用户
from app.modules.files.archive import (
    ArchiveEntry,
    构建归档字节,
    构建归档根名称映射,
    构建动态图片归档路径,
    构建常规文件归档路径,
    收集子孙文件夹ID,
)
from app.modules.files.folders import (
    get_folder_or_404,
    列出用户文件夹,
)
from app.modules.files.models import File, FileFolder, FileSpace
from app.modules.files.presentation import 构建文件读取, 构建动态图片文件读取
from app.modules.files.schemas import FileRead
from app.modules.files.system_folders import 文件夹是否公开缓存
from app.modules.files.trash import 移入回收站文件记录, 移入回收站文件夹子树
from app.modules.files.upload_preparation import 按内容类型规范化文件名
from app.modules.moments.models import 动态, 动态图片

最大上传字节数 = 10 * 1024 * 1024
普通文件存储目录 = "files"


async def 构建归档载荷(
    db: AsyncSession,
    user: 用户,
    *,
    folder_ids: list[UUID],
    file_ids: list[UUID],
) -> bytes:
    """构造打包下载的 ZIP 内容。"""
    folders = await 列出用户文件夹(db, user)
    folder_map = {folder.id: folder for folder in folders}

    selected_folder_ids = set(folder_ids)
    for folder_id in selected_folder_ids:
        if folder_id not in folder_map:
            raise HTTPException(status_code=404, detail="存在无效的文件夹选择")

    selected_files: list[File] = []
    if file_ids:
        file_result = await db.execute(
            select(File).where(
                File.is_deleted.is_(False),
                File.id.in_(file_ids),
            )
        )
        selected_files = list(file_result.scalars().all())
    selected_moment_images: list[动态图片] = []
    if file_ids:
        moment_image_result = await db.execute(
            select(动态图片)
            .join(动态, 动态图片.moment_id == 动态.id)
            .where(
                动态.is_deleted.is_(False),
                动态图片.id.in_(file_ids),
            )
            .options(selectinload(动态图片.moment))
        )
        selected_moment_images = list(moment_image_result.scalars().all())
    if len(selected_files) + len(selected_moment_images) != len(set(file_ids)):
        raise HTTPException(status_code=404, detail="存在无效的文件选择")

    descendant_folder_ids = 收集子孙文件夹ID(folder_map, selected_folder_ids)
    folder_file_records: list[File] = []
    if descendant_folder_ids:
        folder_file_result = await db.execute(
            select(File).where(
                File.is_deleted.is_(False),
                File.folder_id.in_(descendant_folder_ids),
            )
        )
        folder_file_records = list(folder_file_result.scalars().all())

    if not selected_folder_ids and not file_ids:
        raise HTTPException(status_code=400, detail="请至少选择一个文件或文件夹")

    selected_root_folders = [folder_map[folder_id] for folder_id in folder_ids if folder_id in folder_map]
    archive_root_name_map = 构建归档根名称映射(selected_root_folders)
    archive_entries = [
        ArchiveEntry(
            id=record.id,
            original_name=record.original_name,
            storage_key=record.storage_key,
            archive_parts=构建常规文件归档路径(
                record,
                descendant_folder_ids=descendant_folder_ids,
                archive_root_name_map=archive_root_name_map,
                folder_map=folder_map,
            ),
        )
        for record in [*selected_files, *folder_file_records]
    ]
    archive_entries.extend(
        ArchiveEntry(
            id=record.id,
            original_name=record.original_name,
            storage_key=record.storage_key,
            archive_parts=构建动态图片归档路径(record),
        )
        for record in selected_moment_images
    )

    return 构建归档字节(
        selected_root_folders=selected_root_folders,
        descendant_folder_ids=descendant_folder_ids,
        folder_map=folder_map,
        archive_root_name_map=archive_root_name_map,
        archive_entries=archive_entries,
    )


async def 创建文件夹(
    db: AsyncSession,
    user: 用户,
    *,
    name: str,
    parent_id: UUID | None,
    commit: bool = True,
) -> FileFolder:
    """创建文件夹。"""
    return await 创建文件夹资源(db, user, name=name, parent_id=parent_id, commit=commit)


async def 重命名文件夹(
    db: AsyncSession,
    user: 用户,
    *,
    folder_id: UUID,
    name: str,
    commit: bool = True,
) -> FileFolder:
    """重命名文件夹。"""
    folder = await get_folder_or_404(db, user, folder_id)
    if folder.system_key is not None:
        raise HTTPException(409, "系统分类文件夹不能重命名")
    if await db.scalar(select(FileSpace.id).where(FileSpace.root_folder_id == folder_id).limit(1)):
        raise HTTPException(409, "S3 存储桶入口目录不能重命名")
    await 移动节点(db, folder, parent_id=folder.parent_id, name=name, commit=commit)
    return folder


async def 移动文件夹(
    db: AsyncSession,
    user: 用户,
    *,
    folder_id: UUID,
    parent_id: UUID | None,
    commit: bool = True,
) -> FileFolder:
    """移动文件夹。"""
    folder = await get_folder_or_404(db, user, folder_id)
    if folder.system_key is not None:
        raise HTTPException(409, "系统分类文件夹不能移动")
    if await db.scalar(select(FileSpace.id).where(FileSpace.root_folder_id == folder_id).limit(1)):
        raise HTTPException(409, "S3 存储桶入口目录不能移动")
    await 移动节点(db, folder, parent_id=parent_id, name=folder.name, commit=commit)
    return folder


async def 删除文件夹(
    db: AsyncSession,
    user: 用户,
    *,
    folder_id: UUID,
    commit: bool = True,
) -> None:
    """将文件夹移入回收站。"""
    folder = await get_folder_or_404(db, user, folder_id)
    if folder.system_key is not None:
        raise HTTPException(409, "系统分类文件夹不能移入回收站")
    await 移入回收站文件夹子树(db, user, folder_id, commit=commit)


async def 上传文件(
    db: AsyncSession,
    user: 用户,
    file: UploadFile,
    *,
    folder_id: UUID | None = None,
) -> FileRead:
    """上传普通文件并持久化元数据。"""
    temp_path, size = await 接收页面上传(file, max_bytes=settings.FILE_MAX_UPLOAD_BYTES)
    try:
        record, _ = await 保存文件内容(
            db, user, parent_id=folder_id, name=file.filename or "file",
            mime_type=file.content_type, temp_path=temp_path, size=size, overwrite=False,
            自动重命名=True,
        )
        return 构建文件读取(record, 公开可缓存=await 文件夹是否公开缓存(db, record.folder_id))
    finally:
        删除临时文件(temp_path)


async def 移动文件(
    db: AsyncSession,
    user: 用户,
    *,
    file_id: UUID,
    folder_id: UUID | None,
    commit: bool = True,
) -> FileRead:
    """移动统一文件节点中的文件。"""
    result = await db.execute(
        select(File).where(
            File.id == file_id,
            File.is_deleted.is_(False),
        )
    )
    record = result.scalar_one_or_none()
    if record is None:
        raise HTTPException(status_code=404, detail="文件不存在")

    await 移动节点(db, record, parent_id=folder_id, name=record.name, commit=commit)
    return 构建文件读取(record, 公开可缓存=await 文件夹是否公开缓存(db, record.folder_id))


async def 重命名文件(
    db: AsyncSession,
    user: 用户,
    *,
    file_id: UUID,
    original_name: str,
    commit: bool = True,
) -> FileRead:
    """重命名统一文件节点，动态图片沿用旧模型逻辑。"""
    result = await db.execute(
        select(File).where(
            File.id == file_id,
            File.is_deleted.is_(False),
        )
    )
    record = result.scalar_one_or_none()
    if record is not None:
        await 移动节点(db, record, parent_id=record.parent_id, name=original_name, commit=commit)
        return 构建文件读取(record, 公开可缓存=await 文件夹是否公开缓存(db, record.folder_id))

    moment_image_result = await db.execute(
        select(动态图片)
        .join(动态, 动态图片.moment_id == 动态.id)
        .where(
            动态图片.id == file_id,
            动态.is_deleted.is_(False),
        )
        .options(selectinload(动态图片.moment))
    )
    moment_image = moment_image_result.scalar_one_or_none()
    if moment_image is None:
        raise HTTPException(status_code=404, detail="文件不存在")

    moment_image.original_name = 按内容类型规范化文件名(original_name, moment_image.mime_type)
    if commit:
        await db.commit()
        await db.refresh(moment_image)
    else:
        await db.flush()
    return 构建动态图片文件读取(moment_image)


async def 删除文件(db: AsyncSession, user: 用户, file_id: UUID, *, commit: bool = True) -> None:
    """将统一文件节点移入回收站，动态图片沿用旧限制。"""
    result = await db.execute(
        select(File).where(
            File.id == file_id,
            File.is_deleted.is_(False),
        )
    )
    record = result.scalar_one_or_none()
    if record is not None:
        await 移入回收站文件记录(db, user, file_id, commit=commit)
        return

    moment_image_result = await db.execute(
        select(动态图片)
        .join(动态, 动态图片.moment_id == 动态.id)
        .where(
            动态图片.id == file_id,
            动态.is_deleted.is_(False),
        )
    )
    moment_image = moment_image_result.scalar_one_or_none()
    if moment_image is None:
        raise HTTPException(status_code=404, detail="文件不存在")

    raise HTTPException(status_code=400, detail="动态图片请在动态编辑器中管理")
