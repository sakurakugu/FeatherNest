"""文章查询与推荐。"""

from __future__ import annotations

import math
import random
from uuid import UUID

from fastapi import HTTPException, Request, Response
from sqlalchemy import case, func, literal, or_, select, union_all
from sqlalchemy.dialects.postgresql import aggregate_order_by
from sqlalchemy.ext.asyncio import AsyncSession

from app.shared.db.sorting import 中文自然排序
from app.shared.kernel.logger import get_logger
from app.modules.articles.models import 文章, 文章标签, 文章状态, 分类, 标签, 博客发布
from app.modules.articles.permissions import (
    构建博客可见文章条件,
    用户可否阅读文章,
)
from app.modules.articles.schema import 构建文章列表项响应
from app.modules.articles.schemas import 文章点赞信息, 文章浏览信息
from app.modules.articles.search import 构建文章搜索条件
from app.modules.articles.workflow import (
    文章查询,
    博客查询,
    排序文章用于导航,
)
from app.modules.feed.service import (
    加载Feed文章,
    加载Feed未发布文章,
    是否在文章流中显示未发布文章,
    构建未发布文章流条件,
    清除Feed首页缓存,
)
from app.modules.users.models import 用户
from app.shared.engagement import (
    单次标记键,
    单次添加集合成员,
    包含集合成员,
    确保访客ID,
    是否自动化客户端,
    获取访客ID,
    移除集合成员,
)
from app.shared.kernel.pagination import PaginatedResponse

logger = get_logger(__name__)

全部文章分类筛选值 = "all"
未分类文章分类筛选值 = "uncategorized"

# 同一访客对同一文章的浏览量去重时长（秒）。
_文章浏览去重秒数 = 86400


async def 获取文章或404(db: AsyncSession, article_id: str) -> 文章:
    """按 ID 获取文章。"""
    result = await db.execute(
        文章查询().execution_options(populate_existing=True).where(
            文章.id == article_id,
            文章.is_deleted.is_(False),
        )
    )
    article = result.scalar_one_or_none()
    if article is None:
        raise HTTPException(status_code=404, detail="文章不存在")
    return article


async def 获取已删除文章或404(db: AsyncSession, article_id: str) -> 文章:
    """按 ID 获取回收站中的文章。"""
    result = await db.execute(
        文章查询().where(
            文章.id == article_id,
            文章.is_deleted.is_(True),
        )
    )
    article = result.scalar_one_or_none()
    if article is None:
        raise HTTPException(status_code=404, detail="文章不存在或未被删除")
    return article


async def 列出文章图片存储键(db: AsyncSession, article_id: UUID) -> list[str]:
    """获取文章关联的全部图片对象键。"""
    from app.modules.files.models import File, FilePurpose

    result = await db.execute(
        select(File.storage_key).where(
            File.article_id == article_id,
            File.purpose == FilePurpose.article_image,
        )
    )
    return list(result.scalars().all())


async def 获取我的文章(db: AsyncSession, article_id: str, user: 用户) -> 文章:
    """获取当前用户自己的文章。"""
    result = await db.execute(
        文章查询().execution_options(populate_existing=True).where(
            文章.id == article_id,
            文章.is_deleted.is_(False),
        )
    )
    article = result.scalar_one_or_none()
    if article is None:
        raise HTTPException(status_code=404, detail="文章不存在")
    return article


async def 获取我删除的文章(db: AsyncSession, article_id: str, user: 用户) -> 文章:
    """获取当前用户回收站中的文章。"""
    result = await db.execute(
        文章查询().where(
            文章.id == article_id,
            文章.is_deleted.is_(True),
        )
    )
    article = result.scalar_one_or_none()
    if article is None:
        raise HTTPException(status_code=404, detail="文章不存在")
    return article


async def 列出全部文章元数据(
    db: AsyncSession,
    *,
    user: 用户 | None,
) -> list[博客发布]:
    """获取所有可见文章的最小元数据。"""
    result = await db.execute(
        博客查询().where(构建博客可见文章条件(user))
        .order_by(func.coalesce(博客发布.published_at, 博客发布.created_at).desc())
    )
    return list(result.scalars().all())


def _构建文章流快照排序查询(
    *,
    user: 用户 | None,
    category: str | None,
    tag: str | None,
    search: str | None,
):
    """构建文章流中已发布快照的排序字段查询。"""
    query = select(
        博客发布.id.label("source_id"),
        博客发布.pinned.label("pinned"),
        func.coalesce(博客发布.published_at, 博客发布.created_at).label("sort_time"),
    ).where(构建博客可见文章条件(user))
    if category:
        query = query.where(博客发布.category_snapshot["slug"].astext == category)
    if tag:
        query = query.where(博客发布.tags_snapshot.contains([{"slug": tag}]))
    搜索条件 = 构建文章搜索条件(search, user)
    if 搜索条件 is not None:
        query = query.where(搜索条件)
    return query


async def _列出含未发布文章(
    db: AsyncSession,
    *,
    page: int,
    page_size: int,
    user: 用户 | None,
    author: 用户,
    category: str | None,
    tag: str | None,
    search: str | None,
    sign_cover_url: bool,
    visitor_id: str | None,
) -> PaginatedResponse:
    """合并已发布快照和未发布文章，供开启开关的登录用户浏览。"""
    快照查询 = _构建文章流快照排序查询(user=user, category=category, tag=tag, search=search)
    未发布查询 = select(
        文章.id.label("source_id"),
        文章.pinned.label("pinned"),
        文章.last_edited_at.label("sort_time"),
    ).where(*构建未发布文章流条件(category=category, tag=tag, search=search))
    合并条目 = union_all(快照查询, 未发布查询).subquery()
    total = (await db.execute(select(func.count()).select_from(合并条目))).scalar() or 0
    result = await db.execute(
        select(合并条目.c.source_id)
        .order_by(
            合并条目.c.pinned.desc(),
            合并条目.c.sort_time.desc(),
            合并条目.c.source_id.desc(),
        )
        .offset((page - 1) * page_size)
        .limit(page_size)
    )
    编号列表 = list(result.scalars().all())
    已发布文章 = await 加载Feed文章(db, 编号列表, user)
    未发布文章 = await 加载Feed未发布文章(db, 编号列表)
    liked_article_ids: set[UUID] = set()
    if visitor_id:
        for article in 已发布文章.values():
            if await 包含集合成员(f"like:article:{article.id}", visitor_id):
                liked_article_ids.add(article.id)
    items: list = []
    for 编号 in 编号列表:
        快照 = 已发布文章.get(编号)
        if 快照 is not None:
            items.append(
                构建文章列表项响应(
                    快照,
                    author,
                    sign_cover_url=sign_cover_url,
                    liked=编号 in liked_article_ids,
                )
            )
            continue
        草稿 = 未发布文章.get(编号)
        if 草稿 is not None:
            items.append(构建文章列表项响应(草稿, author, sign_cover_url=sign_cover_url))
    return PaginatedResponse(
        items=items,
        total=total,
        page=page,
        page_size=page_size,
        pages=math.ceil(total / page_size) if total else 0,
    )


async def 列出文章(
    db: AsyncSession,
    *,
    page: int,
    page_size: int,
    user: 用户 | None,
    category: str | None,
    tag: str | None,
    search: str | None,
    sign_cover_url: bool = False,
    visitor_id: str | None = None,
) -> PaginatedResponse:
    """获取公开文章列表。"""
    from app.modules.users.common import 获取唯一用户

    author = user or await 获取唯一用户(db)
    if await 是否在文章流中显示未发布文章(db, user):
        return await _列出含未发布文章(
            db,
            page=page,
            page_size=page_size,
            user=user,
            author=author,
            category=category,
            tag=tag,
            search=search,
            sign_cover_url=sign_cover_url,
            visitor_id=visitor_id,
        )
    query = 博客查询().where(构建博客可见文章条件(user))
    if category:
        query = query.where(博客发布.category_snapshot["slug"].astext == category)
    if tag:
        query = query.where(博客发布.tags_snapshot.contains([{"slug": tag}]))
    搜索条件 = 构建文章搜索条件(search, user)
    if 搜索条件 is not None:
        query = query.where(搜索条件)

    total = (await db.execute(select(func.count()).select_from(query.subquery()))).scalar() or 0
    result = await db.execute(
        query.order_by(博客发布.pinned.desc(), func.coalesce(博客发布.published_at, 博客发布.created_at).desc())
        .offset((page - 1) * page_size)
        .limit(page_size)
    )
    items = result.scalars().unique().all()
    liked_article_ids: set[UUID] = set()
    if visitor_id:
        for article in items:
            if await 包含集合成员(f"like:article:{article.id}", visitor_id):
                liked_article_ids.add(article.id)
    return PaginatedResponse(
        items=[
            构建文章列表项响应(
                item,
                author,
                sign_cover_url=sign_cover_url,
                liked=item.id in liked_article_ids,
            )
            for item in items
        ],
        total=total,
        page=page,
        page_size=page_size,
        pages=math.ceil(total / page_size) if total else 0,
    )


async def 列出我的文章(
    db: AsyncSession,
    *,
    page: int,
    page_size: int,
    user: 用户,
    category_filter: str = 全部文章分类筛选值,
    organization_state: str | None = None,
    search: str | None = None,
    status: str | None = None,
    tag_ids: list[UUID] | None = None,
    sort_by: str = "last_edited_at",
    sort_order: str = "desc",
    is_deleted: bool = False,
) -> PaginatedResponse:
    """获取当前用户的文章列表，筛选与排序在分页前执行。"""
    logger.debug("查询文章管理列表：排序字段=%s，方向=%s，页码=%s", sort_by, sort_order, page)
    query = 文章查询()
    query = query.where(文章.is_deleted.is_(is_deleted))
    发布状态 = func.coalesce(
        select(博客发布.status).where(博客发布.id == 文章.id, 博客发布.is_published.is_(True)).scalar_subquery(),
        "private",
    )
    if status == "pending":
        query = query.where(文章.blog.has(
            (博客发布.is_published.is_(True)) & (博客发布.source_revision != 文章.revision)
        ))
    elif status:
        query = query.where(发布状态 == status)
    if tag_ids:
        query = query.where(文章.tags.any(标签.id.in_(tag_ids)))
    if organization_state:
        query = query.where(文章.organization_state == organization_state)
    if search and search.strip():
        keyword = f"%{search.strip()}%"
        query = query.where(or_(文章.title.ilike(keyword), 文章.content.ilike(keyword)))
    if category_filter == 未分类文章分类筛选值:
        query = query.where(文章.category_id.is_(None))
    elif category_filter and category_filter != 全部文章分类筛选值:
        query = query.where(文章.category_id == category_filter)
    total = (await db.execute(select(func.count()).select_from(query.subquery()))).scalar() or 0
    分类名 = select(分类.name).where(分类.id == 文章.category_id).scalar_subquery()
    标签名 = (
        select(func.string_agg(标签.name, aggregate_order_by(literal(","), 中文自然排序(标签.name).asc(), 标签.id.asc())))
        .select_from(文章标签).join(标签, 标签.id == 文章标签.tag_id)
        .where(文章标签.article_id == 文章.id).scalar_subquery()
    )
    排序列 = {
        "title": 中文自然排序(文章.title),
        "status": case((发布状态 == "private", 0), (发布状态 == "login_required", 1), else_=2),
        "organization_state": 文章.organization_state,
        "category": 中文自然排序(func.coalesce(分类名, "")),
        "tags": 中文自然排序(func.coalesce(标签名, "")),
        "word_count": 文章.word_count,
        "last_edited_at": 文章.last_edited_at,
        "article_created_at": 文章.article_created_at,
    }[sort_by]
    排序表达式 = 排序列.asc() if sort_order == "asc" else 排序列.desc()
    result = await db.execute(
        query.order_by(排序表达式, 文章.id.asc()).offset((page - 1) * page_size).limit(page_size)
    )
    items = result.scalars().unique().all()
    return PaginatedResponse(
        items=[构建文章列表项响应(item, user) for item in items],
        total=total,
        page=page,
        page_size=page_size,
        pages=math.ceil(total / page_size) if total else 0,
    )


async def 列出我删除的文章(
    db: AsyncSession,
    *,
    page: int,
    page_size: int,
    user: 用户,
    category_filter: str = 全部文章分类筛选值,
) -> PaginatedResponse:
    """获取当前用户回收站中的文章列表。"""
    return await 列出我的文章(
        db, page=page, page_size=page_size, user=user,
        category_filter=category_filter, is_deleted=True,
    )


async def 按标识获取未发布文章(db: AsyncSession, slug: str) -> 文章 | None:
    """按 slug 获取未删除且未发布的文章。"""
    结果 = await db.execute(
        文章查询().where(
            文章.slug == slug,
            *构建未发布文章流条件(),
        )
    )
    return 结果.scalar_one_or_none()


async def 按标识获取文章(db: AsyncSession, slug: str, user: 用户 | None) -> 博客发布 | 文章:
    """按 slug 获取当前用户可访问的文章详情；读取本身不记录浏览量。"""
    result = await db.execute(
        博客查询().where(
            博客发布.slug == slug,
            博客发布.is_published.is_(True),
            博客发布.article.has(文章.is_deleted.is_(False)),
        )
    )
    article = result.scalar_one_or_none()
    if article is not None:
        if not 用户可否阅读文章(article, user):
            if article.status == 文章状态.login_required:
                raise HTTPException(status_code=401, detail="该文章需要登录后查看")
            raise HTTPException(status_code=404, detail="文章不存在")
        return article

    if await 是否在文章流中显示未发布文章(db, user):
        draft = await 按标识获取未发布文章(db, slug)
        if draft is not None:
            return draft
    raise HTTPException(status_code=404, detail="文章不存在")


async def 获取相关文章(db: AsyncSession, slug: str, user: 用户 | None) -> 博客发布:
    """按 slug 获取已发布的可见文章，不记录浏览量。"""
    result = await db.execute(
        博客查询().where(
            博客发布.slug == slug,
            博客发布.is_published.is_(True),
            博客发布.article.has(文章.is_deleted.is_(False)),
        )
    )
    article = result.scalar_one_or_none()
    if article is None:
        raise HTTPException(status_code=404, detail="文章不存在")
    if not 用户可否阅读文章(article, user):
        if article.status == 文章状态.login_required:
            raise HTTPException(status_code=401, detail="该文章需要登录后查看")
        raise HTTPException(status_code=404, detail="文章不存在")
    return article


async def 记录文章浏览(
    db: AsyncSession,
    slug: str,
    request: Request,
    user: 用户 | None = None,
) -> 文章浏览信息:
    """记录匿名访客的文章浏览；登录用户、自动化请求和当日重复访客不计入。"""
    article = await 获取相关文章(db, slug, user)
    if user is not None or 是否自动化客户端(request.headers.get("user-agent")):
        return 文章浏览信息(view_count=article.view_count, changed=False)
    visitor_id = 获取访客ID(request)
    if not visitor_id:
        # 访客标识由页面访问上报发放；缺少标识的请求不走正常页面流程，不计数。
        return 文章浏览信息(view_count=article.view_count, changed=False)
    changed = await 单次标记键(
        f"view:article:{article.id}:{visitor_id}",
        expire_seconds=_文章浏览去重秒数,
    )
    if changed:
        article.view_count += 1
        await db.flush()
    return 文章浏览信息(view_count=article.view_count, changed=changed)


async def 按标识点赞文章(
    db: AsyncSession,
    slug: str,
    user: 用户 | None,
    request: Request,
    response: Response,
) -> 文章点赞信息:
    """按 slug 点赞文章，并基于匿名访客标识去重。"""
    article = await 获取相关文章(db, slug, user)
    visitor_id = 确保访客ID(request, response)
    changed = await 单次添加集合成员(f"like:article:{article.id}", visitor_id)
    if changed:
        article.like_count += 1
        await db.flush()
        await 清除Feed首页缓存()
    return 文章点赞信息(like_count=article.like_count, changed=changed, liked=True)


async def 取消按标识点赞文章(
    db: AsyncSession,
    slug: str,
    user: 用户 | None,
    request: Request,
) -> 文章点赞信息:
    """按 slug 取消点赞文章。"""
    article = await 获取相关文章(db, slug, user)
    visitor_id = 获取访客ID(request)
    if not visitor_id:
        return 文章点赞信息(like_count=article.like_count, changed=False, liked=False)

    changed = await 移除集合成员(f"like:article:{article.id}", visitor_id)
    if changed:
        article.like_count = max(0, article.like_count - 1)
        await db.flush()
        await 清除Feed首页缓存()
    return 文章点赞信息(like_count=article.like_count, changed=changed, liked=False)


async def 访客是否已点赞文章(article_id: UUID, request: Request) -> bool:
    """判断当前匿名访客是否已点赞文章。"""
    visitor_id = 获取访客ID(request)
    if not visitor_id:
        return False
    return await 包含集合成员(f"like:article:{article_id}", visitor_id)


async def 获取相关和随机文章(
    db: AsyncSession,
    slug: str,
    user: 用户 | None,
) -> tuple[博客发布 | None, 博客发布 | None, list[博客发布], list[博客发布]]:
    """获取上一篇、下一篇、相关文章和随机推荐文章。"""
    try:
        current = await 获取相关文章(db, slug, user)
    except HTTPException as exc:
        # 未发布文章只在文章流中展示，不参与相关推荐与上下篇导航。
        if exc.status_code == 404 and await 是否在文章流中显示未发布文章(db, user):
            if await 按标识获取未发布文章(db, slug) is not None:
                return None, None, [], []
        raise
    all_articles = await 列出全部文章元数据(db, user=user)
    sorted_articles = 排序文章用于导航(all_articles)

    current_tag_names = {tag.name for tag in current.tags}
    current_category_name = current.category.name if current.category else None
    current_index = next(
        (index for index, article in enumerate(sorted_articles) if article.id == current.id),
        -1,
    )
    prev_article = sorted_articles[current_index - 1] if current_index > 0 else None
    next_article = (
        sorted_articles[current_index + 1]
        if current_index != -1 and current_index < len(sorted_articles) - 1
        else None
    )

    others = [article for article in all_articles if article.id != current.id]

    scored: list[tuple[博客发布, float]] = []
    for article in others:
        score = 0.0
        if article.category and article.category.name == current_category_name:
            score += 10.0
        article_tag_names = {tag.name for tag in article.tags}
        shared_tags = len(current_tag_names & article_tag_names)
        score += shared_tags * 5.0
        score += (article.view_count or 0) * 0.01
        scored.append((article, score))

    scored.sort(
        key=lambda item: (
            -item[1],
            -(item[0].published_at or item[0].created_at).timestamp(),
        )
    )
    related = [article for article, _ in scored[:5]]

    related_ids = {article.id for article in related}
    pool = [article for article in others if article.id not in related_ids]
    k = min(5, len(pool))
    random_articles = random.sample(pool, k) if k > 0 else []

    return prev_article, next_article, related, random_articles
