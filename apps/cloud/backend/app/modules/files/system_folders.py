"""文件管理中的系统分类文件夹与公开缓存范围。"""

from __future__ import annotations

from pathlib import PurePosixPath
from uuid import UUID, uuid4

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.files.models import FileFolder

系统分类文件夹定义: dict[str, str] = {
    "article_images": "文章图片",
    "other_images": "其他图片",
}
公开缓存系统键 = "other_images"


async def 确保系统分类文件夹(db: AsyncSession) -> dict[str, FileFolder]:
    """确保文章图片、其他图片两个根级系统分类文件夹存在。"""
    result = await db.execute(
        select(FileFolder).where(FileFolder.system_key.in_(系统分类文件夹定义.keys()))
    )
    existing = {folder.system_key: folder for folder in result.scalars().all()}
    created = False
    for system_key, name in 系统分类文件夹定义.items():
        if system_key in existing:
            continue
        # 若是从旧结构升级而来，优先复用根部同名文件夹。
        folder = await db.scalar(
            select(FileFolder).where(
                FileFolder.is_deleted.is_(False),
                FileFolder.parent_id.is_(None),
                FileFolder.name == name,
                FileFolder.system_key.is_(None),
            )
        )
        if folder is None:
            folder = FileFolder(name=name, system_key=system_key)
            db.add(folder)
        else:
            folder.system_key = system_key
        existing[system_key] = folder
        created = True
    if created:
        await db.commit()
        for folder in existing.values():
            await db.refresh(folder)
    return existing


async def 获取系统分类文件夹(db: AsyncSession, system_key: str) -> FileFolder | None:
    """按系统键读取系统分类文件夹。"""
    return await db.scalar(
        select(FileFolder).where(
            FileFolder.system_key == system_key,
            FileFolder.is_deleted.is_(False),
        )
    )


def 清理文章文件夹名称(title: str) -> str:
    """把文章标题转换为可用于文件夹的名称。"""
    normalized = (title or "").strip()
    normalized = normalized.replace("/", "／").replace("\\", "＼")
    normalized = "".join(char for char in normalized if ord(char) >= 32 and ord(char) != 127)
    normalized = normalized.strip()
    if not normalized:
        normalized = "未命名文章"
    return normalized[:500]


async def _生成唯一文件夹名称(
    db: AsyncSession,
    parent_id: UUID | None,
    desired: str,
    *,
    exclude_folder_id: UUID | None = None,
) -> str:
    """在同一目录下生成不重名的文件夹名称。"""
    from app.modules.files.filesystem import 查找同级文件


    name = desired
    index = 2
    for _ in range(100):
        query = select(FileFolder.id).where(
            FileFolder.is_deleted.is_(False),
            FileFolder.parent_id == parent_id if parent_id is not None else FileFolder.parent_id.is_(None),
            FileFolder.name == name,
        )
        if exclude_folder_id is not None:
            query = query.where(FileFolder.id != exclude_folder_id)
        folder_conflict = await db.scalar(query.limit(1)) is not None
        file_conflict = await 查找同级文件(db, parent_id, name) is not None
        if not folder_conflict and not file_conflict:
            return name
        name = f"{desired} ({index})"
        index += 1
    return f"{desired} ({uuid4().hex[:8]})"


def _构建编号文件名(stem: str, suffix: str, tag: str) -> str:
    """拼接带序号的文件名，超长时截断主体部分。"""
    最大长度 = 500
    可用主体长度 = 最大长度 - len(tag) - len(suffix)
    if 可用主体长度 <= 0:
        return f"{tag}{suffix}"
    return f"{stem[:可用主体长度]}{tag}{suffix}"


async def 生成唯一文件名(
    db: AsyncSession,
    folder_id: UUID | None,
    desired: str,
    *,
    exclude_file_id: UUID | None = None,
) -> str:
    """在同一目录下生成不重名的文件名，重名时追加(1)、(2)等序号。"""
    from app.modules.files.filesystem import 查找同级文件, 查找同级文件夹

    name = (desired or "").strip() or "未命名文件"
    path = PurePosixPath(name)
    suffix = path.suffix
    stem = path.stem if suffix else name
    index = 1
    for _ in range(1000):
        file_conflict = await 查找同级文件(
            db, folder_id, name, exclude_file_id=exclude_file_id
        )
        folder_conflict = await 查找同级文件夹(db, folder_id, name)
        if file_conflict is None and folder_conflict is None:
            return name
        name = _构建编号文件名(stem, suffix, f"({index})")
        index += 1
    return _构建编号文件名(stem, suffix, f"({uuid4().hex[:8]})")


async def 获取或创建文章图片文件夹(db: AsyncSession, article) -> FileFolder:
    """读取文章在「文章图片」下的专属文件夹，不存在时创建。"""
    root = await 获取系统分类文件夹(db, "article_images")
    if root is None:
        root = (await 确保系统分类文件夹(db))["article_images"]
    folder = await db.scalar(
        select(FileFolder).where(
            FileFolder.article_id == article.id,
            FileFolder.is_deleted.is_(False),
        )
    )
    if folder is not None:
        return folder
    desired = 清理文章文件夹名称(article.title)
    name = await _生成唯一文件夹名称(db, root.id, desired)
    folder = FileFolder(name=name, parent_id=root.id, article_id=article.id)
    db.add(folder)
    await db.flush()
    return folder


async def 同步文章图片文件夹名称(db: AsyncSession, article) -> None:
    """文章标题变化后同步其图片文件夹名称。"""
    folder = await db.scalar(
        select(FileFolder).where(
            FileFolder.article_id == article.id,
            FileFolder.is_deleted.is_(False),
        )
    )
    if folder is None:
        return
    desired = 清理文章文件夹名称(article.title)
    if folder.name == desired:
        return
    folder.name = await _生成唯一文件夹名称(
        db, folder.parent_id, desired, exclude_folder_id=folder.id
    )


def _收集目录ID(rows: list[tuple[UUID, UUID | None, str | None]], root_keys: set[str]) -> set[UUID]:
    """在已读取的目录关系中收集指定系统分类的整棵子树。"""
    children: dict[UUID | None, list[UUID]] = {}
    roots: list[UUID] = []
    for folder_id, parent_id, system_key in rows:
        children.setdefault(parent_id, []).append(folder_id)
        if system_key in root_keys:
            roots.append(folder_id)
    result: set[UUID] = set()
    pending = list(roots)
    while pending:
        current = pending.pop()
        if current in result:
            continue
        result.add(current)
        pending.extend(children.get(current, []))
    return result


async def 获取公开缓存目录ID集合(db: AsyncSession) -> set[UUID]:
    """读取「其他图片」分类及其所有子文件夹的 ID 集合。"""
    result = await db.execute(select(FileFolder).where(FileFolder.is_deleted.is_(False)))
    rows = [(folder.id, folder.parent_id, folder.system_key) for folder in result.scalars().all()]
    return _收集目录ID(rows, {公开缓存系统键})


async def 文件夹是否公开缓存(db: AsyncSession, folder_id: UUID | None) -> bool:
    """判断目录是否位于「其他图片」分类下。"""
    if folder_id is None:
        return False
    return folder_id in await 获取公开缓存目录ID集合(db)