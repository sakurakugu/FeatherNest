"""资源管理器查询。"""

from __future__ import annotations

from uuid import UUID

from fastapi import HTTPException
from sqlalchemy import func, literal, or_, select, union_all
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import contains_eager

from app.shared.db.sorting import 中文自然排序
from app.modules.users.models import 用户
from app.modules.files.folders import (
    get_folder_or_404,
    构建文件夹面包屑,
    构建文件夹完整路径,
    构建文件夹树节点,
    列出用户文件夹,
)
from app.modules.files.models import File, FileFolder, FilePurpose
from app.modules.files.presentation import (
    构建文件读取,
    构建动态图片文件读取,
    构建动态图片搜索读取,
    构建搜索文件读取,
    构建文娱资源文件读取,
    构建文娱资源搜索读取,
    排序资源管理器文件,
)
from app.modules.files.schemas import 文件视图, 文件排序, FilePageRead, FileExplorerRead, FileFolderRead, FileFolderSearchRead, FileSearchRead
from app.modules.files.system_folders import 获取公开缓存目录ID集合
from app.modules.articles.models import 文章
from app.modules.media.models import 文娱条目, 文娱资源
from app.modules.moments.models import 动态, 动态图片


async def 获取资源管理器数据(
    db: AsyncSession,
    user: 用户,
    *,
    folder_id: UUID | None,
    folders_only: bool = False,
) -> FileExplorerRead:
    """读取资源管理器所需的目录树与当前目录内容。"""
    folders = await 列出用户文件夹(db, user)
    folder_map = {folder.id: folder for folder in folders}
    current_folder = folder_map.get(folder_id) if folder_id is not None else None
    if folder_id is not None and current_folder is None:
        raise HTTPException(status_code=404, detail="文件夹不存在")

    child_folders = [folder for folder in folders if folder.parent_id == folder_id]
    explorer_files = [] if folders_only else await _读取全部目录文件(db, folder_id)
    return FileExplorerRead(
        current_folder=FileFolderRead.model_validate(current_folder) if current_folder is not None else None,
        breadcrumbs=构建文件夹面包屑(folder_map, current_folder),
        tree=构建文件夹树节点(folders),
        folders=[FileFolderRead.model_validate(folder) for folder in child_folders],
        files=排序资源管理器文件(explorer_files),
    )


async def _读取全部目录文件(db: AsyncSession, folder_id: UUID | None):
    """供需要整个目录的调用方读取当前目录文件与根部的虚拟汇总视图。"""
    views: list[文件视图] = ["files"]
    if folder_id is None:
        views.extend(["moment-images", "media-assets"])
    files = []
    public_folder_ids = await 获取公开缓存目录ID集合(db)
    for view in views:
        query, model, _, _, build = _视图文件查询(view, folder_id)
        records = await db.scalars(query.order_by(model.created_at.desc()))
        if view in {"files", "article-images"}:
            files.extend(
                build(record, 公开可缓存=record.folder_id in public_folder_ids)
                for record in records
            )
        else:
            files.extend(build(record) for record in records)
    return files


def _视图文件查询(view: 文件视图, folder_id: UUID | None):
    """返回各视图的查询、模型、展示名称、大小及响应构造函数。"""
    if view == "files":
        query = select(File).where(
            File.is_deleted.is_(False), File.folder_id == folder_id,
        )
        return query, File, File.original_name, File.size, 构建文件读取
    if view == "article-images":
        not_deleted_articles = select(文章.id).where(文章.is_deleted.is_(False))
        query = select(File).where(
            File.purpose == FilePurpose.article_image,
            File.is_deleted.is_(False),
            File.article_id.in_(not_deleted_articles),
        )
        return query, File, File.original_name, File.size, 构建文件读取
    if view == "moment-images":
        query = select(动态图片).join(动态图片.moment).where(动态.is_deleted.is_(False))
        query = query.options(contains_eager(动态图片.moment).load_only(动态.content))
        return query, 动态图片, 动态图片.original_name, 动态图片.size, 构建动态图片文件读取
    query = select(文娱资源).join(文娱资源.media_item).where(文娱条目.is_deleted.is_(False))
    name = func.coalesce(func.nullif(文娱资源.original_name, ""), 文娱条目.title + "-" + 文娱资源.asset_type)
    query = query.options(contains_eager(文娱资源.media_item).load_only(文娱条目.title))
    return query, 文娱资源, name, func.coalesce(文娱资源.size, 0), 构建文娱资源文件读取


async def 读取资源分页(
    db: AsyncSession, user: 用户, *, view: 文件视图, folder_id: UUID | None,
    sort: 文件排序, keyword: str, offset: int, limit: int,
) -> FilePageRead:
    """先分页轻量索引，再按页加载模型，避免为目录内所有文件生成签名。"""
    if folder_id is not None:
        if view != "files":
            raise HTTPException(status_code=400, detail="内容图片视图仅支持根目录")
        await get_folder_or_404(db, user, folder_id)
    query, model, name, size, build = _视图文件查询(view, folder_id)
    files = query.with_only_columns(
        model.id, literal(False).label("folder"), name.label("name"),
        size.label("size"), model.created_at.label("time"),
    )
    if view == "files":
        folders = select(
            FileFolder.id, literal(True), FileFolder.name, literal(0), FileFolder.updated_at,
        ).where(FileFolder.is_deleted.is_(False), FileFolder.parent_id == folder_id)
        items = union_all(files, folders).subquery()
    else:
        items = files.subquery()
    columns = items.c
    title = 中文自然排序(columns.name)
    folder_first = columns.folder.desc()
    if sort.startswith("size"):
        order = [folder_first, columns.size.desc() if sort == "size-desc" else columns.size, title]
    elif sort.startswith("time"):
        order = [columns.time.desc() if sort == "time-desc" else columns.time, folder_first, title]
    else:
        order = [title.desc() if sort == "name-desc" else title, folder_first]
    keyword = keyword.strip().lower()
    page = select(columns.id, columns.folder)
    counts = select(func.count().filter(columns.folder), func.count().filter(~columns.folder)).select_from(items)
    if keyword:
        match = func.lower(columns.name).contains(keyword, autoescape=True)
        page = page.where(match)
        counts = counts.where(match)
    folder_count, file_count = (await db.execute(counts)).one()
    rows = (await db.execute(page.order_by(*order, columns.id).offset(offset).limit(limit))).all()
    folder_ids = [row.id for row in rows if row.folder]
    file_ids = [row.id for row in rows if not row.folder]
    folder_map = {}
    file_map = {}
    if folder_ids:
        records = await db.scalars(select(FileFolder).where(FileFolder.id.in_(folder_ids), FileFolder.is_deleted.is_(False), FileFolder.parent_id == folder_id))
        folder_map = {item.id: FileFolderRead.model_validate(item) for item in records}
    if file_ids:
        records = await db.scalars(query.where(model.id.in_(file_ids)))
        if view in {"files", "article-images"}:
            public_folder_ids = await 获取公开缓存目录ID集合(db)
            file_map = {
                item.id: build(item, 公开可缓存=item.folder_id in public_folder_ids)
                for item in records
            }
        else:
            file_map = {item.id: build(item) for item in records}
    return FilePageRead(
        folders=[folder_map[key] for key in folder_ids if key in folder_map],
        files=[file_map[key] for key in file_ids if key in file_map],
        folder_count=folder_count, file_count=file_count,
    )


async def 搜索资源(
    db: AsyncSession,
    user: 用户,
    *,
    keyword: str,
) -> FileSearchRead:
    """按关键词跨目录搜索文件夹与文件。"""
    normalized_keyword = keyword.strip().lower()
    if not normalized_keyword:
        return FileSearchRead(folders=[], files=[])

    folders = await 列出用户文件夹(db, user)
    folder_map = {folder.id: folder for folder in folders}

    matched_folders = [
        FileFolderSearchRead(
            id=folder.id,
            parent_id=folder.parent_id,
            name=folder.name,
            system_key=folder.system_key,
            path=构建文件夹完整路径(folder_map, folder),
            updated_at=folder.updated_at,
        )
        for folder in folders
        if normalized_keyword in folder.name.lower()
    ]

    file_result = await db.execute(
        select(File)
        .outerjoin(文章, File.article_id == 文章.id)
        .where(
            File.is_deleted.is_(False),
            or_(
                func.lower(File.original_name).contains(normalized_keyword, autoescape=True),
                func.lower(func.coalesce(文章.title, "")).contains(normalized_keyword, autoescape=True),
            ),
        )
        .order_by(File.created_at.desc())
    )
    file_records = list(file_result.scalars().all())
    public_folder_ids = await 获取公开缓存目录ID集合(db)
    matched_files = [
        构建搜索文件读取(
            record,
            path=构建文件夹完整路径(folder_map, folder_map.get(record.folder_id) if record.folder_id else None),
            公开可缓存=record.folder_id in public_folder_ids,
        )
        for record in file_records
    ]
    moment_image_result = await db.execute(
        select(动态图片)
        .join(动态, 动态图片.moment_id == 动态.id)
        .where(
            动态.is_deleted.is_(False),
            or_(
                func.lower(动态图片.original_name).contains(normalized_keyword, autoescape=True),
                func.lower(动态.content).contains(normalized_keyword, autoescape=True),
            ),
        )
        .options(contains_eager(动态图片.moment).load_only(动态.content))
        .order_by(动态图片.created_at.desc())
    )
    matched_files.extend(
        构建动态图片搜索读取(record)
        for record in moment_image_result.scalars().all()
    )
    media_asset_result = await db.execute(
        select(文娱资源)
        .join(文娱条目, 文娱资源.media_item_id == 文娱条目.id)
        .where(
            文娱条目.is_deleted.is_(False),
            or_(
                func.lower(func.coalesce(文娱资源.original_name, "")).contains(normalized_keyword, autoescape=True),
                func.lower(文娱条目.title).contains(normalized_keyword, autoescape=True),
                func.lower(func.coalesce(文娱条目.original_title, "")).contains(normalized_keyword, autoescape=True),
            ),
        )
        .options(contains_eager(文娱资源.media_item).load_only(文娱条目.title))
        .order_by(文娱资源.created_at.desc())
    )
    matched_files.extend(
        构建文娱资源搜索读取(record)
        for record in media_asset_result.scalars().all()
    )

    matched_folders.sort(key=lambda item: item.path.lower())
    matched_files.sort(key=lambda item: item.created_at, reverse=True)
    return FileSearchRead(folders=matched_folders, files=matched_files)
