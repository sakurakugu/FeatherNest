"""首页 Feed 模块服务。"""

from app.core.redis import get_redis, 项目键
from app.shared.engagement import 包含集合成员
from app.modules.feed.models import FeedItem, FeedItemType
from app.modules.feed.schemas import FeedItemRead
from app.modules.articles.schema import 构建文章列表项响应
from app.modules.articles.permissions import 构建博客可见文章条件
from app.modules.articles.workflow import 文章查询, 博客查询
from app.modules.articles.search import 构建文章搜索条件
from app.modules.articles.models import 文章, 博客发布, 分类, 标签
from app.modules.moments.models import 动态
from app.modules.moments.presentation import 构建动态公开读取响应
from app.modules.system.models import SYSTEM_SETTING_FEED_SHOW_UNPUBLISHED, 系统设置
from app.modules.users.common import 获取唯一用户
from app.modules.users.models import 用户
from app.shared.kernel.pagination import PaginatedResponse

import math
from uuid import UUID

from sqlalchemy import String, cast, delete, func, literal, or_, select, union_all
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

_FEED_ENSURE_LOCK_KEY = 项目键("feed:确保文章Feed条目")
_FEED_ENSURE_LOCK_TTL = 300
_FEED_HOME_CACHE_PREFIX = 项目键("feed:home:")
_FEED_HOME_CACHE_VERSION_KEY = 项目键("feed:home:version")
_FEED_HOME_CACHE_TTL = 120


def _规范化Feed缓存版本(value: str | None) -> str:
    """将缓存版本值规范化为可拼接的字符串。"""
    if not value:
        return "0"
    return value


def _构建Feed首页缓存键(
    page: int,
    page_size: int,
    current_user: 用户 | None,
    *,
    version: str,
    visitor_id: str | None,
    feed_type: str = "all",
) -> str:
    """构建首页 Feed 缓存键。"""
    owner_segment = "owner" if current_user else "guest"
    visitor_segment = visitor_id or "anon"
    normalized_version = _规范化Feed缓存版本(version)
    return (
        f"{_FEED_HOME_CACHE_PREFIX}v={normalized_version}:"
        f"page={page}:size={page_size}:viewer={owner_segment}:visitor={visitor_segment}"
        + (f":type={feed_type}" if feed_type != "all" else "")
    )


async def _获取Feed首页缓存版本() -> str:
    """获取当前首页 Feed 缓存版本。"""
    redis = await get_redis()
    version = await redis.get(_FEED_HOME_CACHE_VERSION_KEY)
    return _规范化Feed缓存版本(version if isinstance(version, str) else None)


async def _尝试确保文章Feed条目(db: AsyncSession) -> None:
    """尝试补建缺失的 Feed 条目。"""
    redis = await get_redis()
    locked = await redis.set(_FEED_ENSURE_LOCK_KEY, "1", nx=True, ex=_FEED_ENSURE_LOCK_TTL)
    if locked:
        await 确保文章Feed条目(db)


async def 清除Feed首页缓存() -> None:
    """清除首页 Feed 缓存。"""
    redis = await get_redis()
    await redis.incr(_FEED_HOME_CACHE_VERSION_KEY)


def 构建Feed可见文章条件(
    user: 用户 | None,
):
    """构建 Feed 中当前用户可见的文章条件。"""
    return 构建博客可见文章条件(user)


def 解析未发布文章显示设置(设置记录: 系统设置 | None) -> bool:
    """解析文章流是否展示未发布文章，未配置时默认关闭。"""
    if 设置记录 is None or 设置记录.bool_value is None:
        return False
    return bool(设置记录.bool_value)


async def 是否在文章流中显示未发布文章(db: AsyncSession, user: 用户 | None) -> bool:
    """只有登录用户且系统设置开启时，才允许在文章流中展示未发布文章。"""
    if user is None:
        return False
    设置记录 = await db.get(系统设置, SYSTEM_SETTING_FEED_SHOW_UNPUBLISHED)
    return 解析未发布文章显示设置(设置记录)


def 构建未发布文章流条件(
    *,
    category: str | None = None,
    tag: str | None = None,
    search: str | None = None,
):
    """构建未发布文章在文章流中的筛选条件，只包含未删除且未发布的文章。"""
    条件列表 = [
        文章.is_deleted.is_(False),
        ~文章.blog.has(博客发布.is_published.is_(True)),
    ]
    if category:
        条件列表.append(文章.category.has(分类.slug == category))
    if tag:
        条件列表.append(文章.tags.any(标签.slug == tag))
    关键词 = (search or "").strip()
    if 关键词:
        匹配 = f"%{关键词}%"
        条件列表.append(
            or_(
                文章.title.ilike(匹配),
                文章.excerpt.ilike(匹配),
                文章.content.ilike(匹配),
            )
        )
    return 条件列表


def 文章Feed来源查询():
    """构建 Feed 使用的发布快照查询。"""
    return 博客查询()


def 动态Feed来源查询():
    """构建 Feed 使用的动态查询。"""
    return select(动态).options(selectinload(动态.images))


async def 获取Feed条目(
    db: AsyncSession,
    item_type: FeedItemType,
    source_id: UUID,
) -> FeedItem | None:
    """按来源获取 Feed 条目。"""
    result = await db.execute(
        select(FeedItem).where(
            FeedItem.type == item_type,
            FeedItem.source_id == source_id,
        )
    )
    return result.scalar_one_or_none()


async def 同步文章Feed条目(db: AsyncSession, article: 文章 | 博客发布) -> None:
    """同步文章对应的 Feed 条目。"""
    if isinstance(article, 文章):
        if article.blog is None:
            return
        article = article.blog
    item = await 获取Feed条目(db, FeedItemType.article, article.id)

    if article.is_deleted or not article.is_published:
        if item is not None:
            item.is_visible = False
        return

    条目时间 = article.published_at

    if 条目时间 is None:
        if item is not None:
            item.is_visible = False
        return

    if item is None:
        db.add(
            FeedItem(
                type=FeedItemType.article,
                source_id=article.id,
                is_visible=True,
                pinned=article.pinned,
                published_at=条目时间,
            )
        )
        return

    item.is_visible = True
    item.pinned = article.pinned
    item.published_at = 条目时间


async def 确保文章Feed条目(db: AsyncSession) -> None:
    """为缺失 Feed 条目的可见文章补建条目。"""
    result = await db.execute(
        博客查询().where(
            博客发布.is_published.is_(True),
            博客发布.article.has(文章.is_deleted.is_(False)),
            ~博客发布.id.in_(
                select(FeedItem.source_id).where(FeedItem.type == FeedItemType.article)
            ),
        )
    )
    articles = result.scalars().all()
    for article in articles:
        db.add(
            FeedItem(
                type=FeedItemType.article,
                source_id=article.id,
                is_visible=True,
                pinned=article.pinned,
                published_at=article.published_at or article.created_at,
            )
        )
    if articles:
        await db.flush()


async def 同步动态Feed条目(db: AsyncSession, moment: 动态) -> None:
    """同步动态对应的 Feed 条目。"""
    item = await 获取Feed条目(db, FeedItemType.moment, moment.id)

    if moment.is_deleted or not moment.is_published or moment.published_at is None:
        if item is not None:
            item.is_visible = False
        return

    if item is None:
        db.add(
            FeedItem(
                type=FeedItemType.moment,
                source_id=moment.id,
                is_visible=True,
                pinned=moment.pinned,
                published_at=moment.published_at,
            )
        )
        return

    item.is_visible = True
    item.pinned = moment.pinned
    item.published_at = moment.published_at


async def 删除Feed条目(
    db: AsyncSession,
    item_type: FeedItemType,
    source_id: UUID,
) -> None:
    """删除来源对应的 Feed 条目。"""
    await db.execute(
        delete(FeedItem).where(
            FeedItem.type == item_type,
            FeedItem.source_id == source_id,
        )
    )


async def 加载Feed文章(
    db: AsyncSession,
    article_ids: list[UUID],
    current_user: 用户 | None,
) -> dict[UUID, 博客发布]:
    """批量加载 Feed 中的文章。"""
    if not article_ids:
        return {}

    result = await db.execute(
        文章Feed来源查询().where(
            博客发布.id.in_(article_ids),
            博客发布.article.has(文章.is_deleted.is_(False)),
            构建Feed可见文章条件(
                current_user,
            ),
        )
    )
    articles = result.scalars().unique().all()
    return {article.id: article for article in articles}


async def 加载Feed未发布文章(
    db: AsyncSession,
    article_ids: list[UUID],
) -> dict[UUID, 文章]:
    """批量加载 Feed 中的未发布文章，返回当前文章内容。"""
    if not article_ids:
        return {}

    result = await db.execute(
        文章查询().where(
            文章.id.in_(article_ids),
            *构建未发布文章流条件(),
        )
    )
    articles = result.scalars().unique().all()
    return {article.id: article for article in articles}


async def 加载Feed动态(
    db: AsyncSession,
    moment_ids: list[UUID],
    current_user: 用户 | None = None,
) -> dict[UUID, 动态]:
    """批量加载 Feed 中的动态。"""
    if not moment_ids:
        return {}

    可见条件 = [
        动态.id.in_(moment_ids),
        动态.is_published.is_(True),
        动态.is_deleted.is_(False),
    ]
    if current_user is None:
        可见条件.append(动态.visibility == "public")
    result = await db.execute(
        动态Feed来源查询().where(*可见条件)
    )
    moments = result.scalars().unique().all()
    return {moment.id: moment for moment in moments}


def 构建文章Feed条目(
    article: 文章 | 博客发布,
    author: 用户,
    *,
    sign_cover_url: bool = False,
    liked: bool = False,
) -> FeedItemRead:
    """将文章转换为 Feed 响应项。"""
    return FeedItemRead(
        type="article",
        source_id=article.id,
        published_at=article.published_at or article.created_at,
        article=构建文章列表项响应(
            article,
            author,
            sign_cover_url=sign_cover_url,
            liked=liked,
        ),
    )


async def 构建动态Feed条目(
    moment: 动态,
    author: 用户,
    *,
    visitor_id: str | None = None,
) -> FeedItemRead:
    """将动态转换为 Feed 响应项。"""
    liked = False
    if visitor_id:
        liked = await 包含集合成员(f"like:moment:{moment.id}", visitor_id)
    return FeedItemRead(
        type="moment",
        source_id=moment.id,
        published_at=moment.published_at or moment.created_at,
        moment=构建动态公开读取响应(moment, author, liked=liked),
    )


async def _列出包含未发布文章的Feed条目(
    db: AsyncSession,
    *,
    page: int,
    page_size: int,
    current_user: 用户,
    author: 用户,
    category: str | None,
    tag: str | None,
    search: str | None,
    visitor_id: str | None,
    feed_type: str,
) -> PaginatedResponse:
    """合并已发布快照、未发布文章与动态，供开启显示开关的登录用户查看。"""
    快照查询 = select(
        cast(literal("article"), String).label("type"),
        博客发布.id.label("source_id"),
        博客发布.pinned.label("pinned"),
        func.coalesce(博客发布.published_at, 博客发布.created_at).label("sort_time"),
    ).where(构建Feed可见文章条件(current_user))
    草稿查询 = select(
        cast(literal("article"), String).label("type"),
        文章.id.label("source_id"),
        文章.pinned.label("pinned"),
        文章.last_edited_at.label("sort_time"),
    ).where(*构建未发布文章流条件(category=category, tag=tag, search=search))

    有筛选 = bool(category or tag or search)
    if category:
        快照查询 = 快照查询.where(博客发布.category_snapshot["slug"].astext == category)
    if tag:
        快照查询 = 快照查询.where(博客发布.tags_snapshot.contains([{"slug": tag}]))
    搜索条件 = 构建文章搜索条件(search, current_user)
    if 搜索条件 is not None:
        快照查询 = 快照查询.where(搜索条件)

    条目查询 = [快照查询, 草稿查询]
    if feed_type == "all" and not 有筛选:
        条目查询.append(
            select(
                cast(literal("moment"), String).label("type"),
                动态.id.label("source_id"),
                动态.pinned.label("pinned"),
                func.coalesce(动态.published_at, 动态.created_at).label("sort_time"),
            ).where(动态.is_published.is_(True), 动态.is_deleted.is_(False))
        )

    合并条目 = union_all(*条目查询).subquery()
    total = (await db.execute(select(func.count()).select_from(合并条目))).scalar() or 0
    结果 = await db.execute(
        select(合并条目.c.type, 合并条目.c.source_id)
        .order_by(
            合并条目.c.pinned.desc(),
            合并条目.c.sort_time.desc(),
            合并条目.c.source_id.desc(),
        )
        .offset((page - 1) * page_size)
        .limit(page_size)
    )
    行列表 = 结果.all()

    文章编号 = [行.source_id for 行 in 行列表 if 行.type == "article"]
    动态编号 = [行.source_id for 行 in 行列表 if 行.type == "moment"]
    已发布文章 = await 加载Feed文章(db, 文章编号, current_user)
    未发布文章 = await 加载Feed未发布文章(db, 文章编号)
    动态字典 = await 加载Feed动态(db, 动态编号, current_user)

    liked_article_ids: set[UUID] = set()
    if visitor_id:
        for article in 已发布文章.values():
            if await 包含集合成员(f"like:article:{article.id}", visitor_id):
                liked_article_ids.add(article.id)

    items: list[FeedItemRead] = []
    for 行 in 行列表:
        if 行.type == "article":
            快照 = 已发布文章.get(行.source_id)
            if 快照 is not None:
                items.append(
                    构建文章Feed条目(
                        快照,
                        author,
                        sign_cover_url=True,
                        liked=快照.id in liked_article_ids,
                    )
                )
                continue
            草稿 = 未发布文章.get(行.source_id)
            if 草稿 is not None:
                items.append(构建文章Feed条目(草稿, author, sign_cover_url=True))
            continue

        动态记录 = 动态字典.get(行.source_id)
        if 动态记录 is None:
            continue
        items.append(await 构建动态Feed条目(动态记录, author, visitor_id=visitor_id))

    return PaginatedResponse(
        items=items,
        total=total,
        page=page,
        page_size=page_size,
        pages=math.ceil(total / page_size) if total else 0,
    )


async def 列出Feed条目(
    db: AsyncSession,
    *,
    page: int,
    page_size: int,
    current_user: 用户 | None,
    category: str | None,
    tag: str | None,
    search: str | None,
    visitor_id: str | None = None,
    feed_type: str = "all",
) -> PaginatedResponse:
    """获取首页 Feed 流，支持在全部 / 文章 / 动态之间切换。"""
    if feed_type not in {"all", "article", "moment"}:
        feed_type = "all"
    await _尝试确保文章Feed条目(db)
    可见文章条件 = 构建Feed可见文章条件(
        current_user,
    )
    author = current_user or await 获取唯一用户(db)

    if feed_type in {"all", "article"} and await 是否在文章流中显示未发布文章(db, current_user):
        return await _列出包含未发布文章的Feed条目(
            db,
            page=page,
            page_size=page_size,
            current_user=current_user,
            author=author,
            category=category,
            tag=tag,
            search=search,
            visitor_id=visitor_id,
            feed_type=feed_type,
        )

    动态可见条件 = [
        动态.is_published.is_(True),
        动态.is_deleted.is_(False),
    ]
    if current_user is None:
        动态可见条件.append(动态.visibility == "public")
    动态可见查询 = 动态Feed来源查询().where(*动态可见条件)

    if feed_type == "moment" and (category or tag or search):
        动态查询 = 动态可见查询
        if search:
            动态查询 = 动态查询.where(动态.content.ilike(f"%{search}%"))
        total = (await db.execute(select(func.count()).select_from(动态查询.subquery()))).scalar() or 0
        result = await db.execute(
            动态查询.order_by(动态.pinned.desc(), 动态.published_at.desc())
            .offset((page - 1) * page_size)
            .limit(page_size)
        )
        moments = result.scalars().unique().all()
        moment_items = [
            await 构建动态Feed条目(moment, author, visitor_id=visitor_id)
            for moment in moments
        ]
        return PaginatedResponse(
            items=moment_items,
            total=total,
            page=page,
            page_size=page_size,
            pages=math.ceil(total / page_size) if total else 0,
        )

    if (category or tag or search) and feed_type != "moment":
        文章查询 = 文章Feed来源查询().where(可见文章条件)
        if category:
            文章查询 = 文章查询.where(博客发布.category_snapshot["slug"].astext == category)
        if tag:
            文章查询 = 文章查询.where(博客发布.tags_snapshot.contains([{"slug": tag}]))
        搜索条件 = 构建文章搜索条件(search, current_user)
        if 搜索条件 is not None:
            文章查询 = 文章查询.where(搜索条件)

        total = (await db.execute(select(func.count()).select_from(文章查询.subquery()))).scalar() or 0
        result = await db.execute(
            文章查询.order_by(
                博客发布.pinned.desc(),
                func.coalesce(博客发布.published_at, 博客发布.created_at).desc(),
            )
            .offset((page - 1) * page_size)
            .limit(page_size)
        )
        articles = result.scalars().unique().all()
        liked_article_ids: set[UUID] = set()
        if visitor_id:
            for article in articles:
                if await 包含集合成员(f"like:article:{article.id}", visitor_id):
                    liked_article_ids.add(article.id)
        article_items = [
            构建文章Feed条目(
                article,
                author,
                sign_cover_url=True,
                liked=article.id in liked_article_ids,
            )
            for article in articles
        ]
        return PaginatedResponse(
            items=article_items,
            total=total,
            page=page,
            page_size=page_size,
            pages=math.ceil(total / page_size) if total else 0,
        )

    can_cache = not (category or tag or search)
    cache_key: str | None = None

    if can_cache:
        cache_version = await _获取Feed首页缓存版本()
        cache_key = _构建Feed首页缓存键(
            page,
            page_size,
            current_user,
            version=cache_version,
            visitor_id=visitor_id,
            feed_type=feed_type,
        )
        redis = await get_redis()
        cached = await redis.get(cache_key)
        if cached:
            return PaginatedResponse.model_validate_json(cached)

    可见文章来源子查询 = select(博客发布.id).where(可见文章条件)
    可见动态来源子查询 = select(动态.id).where(*动态可见条件)
    文章条目条件 = (
        (FeedItem.type == FeedItemType.article)
        & FeedItem.is_visible.is_(True)
        & FeedItem.source_id.in_(可见文章来源子查询)
    )
    动态条目条件 = (
        (FeedItem.type == FeedItemType.moment)
        & FeedItem.is_visible.is_(True)
        & FeedItem.source_id.in_(可见动态来源子查询)
    )
    if feed_type == "article":
        query = select(FeedItem).where(文章条目条件)
    elif feed_type == "moment":
        query = select(FeedItem).where(动态条目条件)
    else:
        query = select(FeedItem).where(文章条目条件 | 动态条目条件)

    total = (await db.execute(select(func.count()).select_from(query.subquery()))).scalar() or 0
    result = await db.execute(
        query.order_by(FeedItem.pinned.desc(), FeedItem.published_at.desc())
        .offset((page - 1) * page_size)
        .limit(page_size)
    )
    feed_items = result.scalars().all()

    article_ids = [item.source_id for item in feed_items if item.type == FeedItemType.article]
    moment_ids = [item.source_id for item in feed_items if item.type == FeedItemType.moment]

    articles_by_id = await 加载Feed文章(
        db,
        article_ids,
        current_user,
    )
    moments_by_id = await 加载Feed动态(db, moment_ids, current_user)

    liked_article_ids = set()
    if visitor_id:
        for article in articles_by_id.values():
            if await 包含集合成员(f"like:article:{article.id}", visitor_id):
                liked_article_ids.add(article.id)

    items: list[FeedItemRead] = []
    for item in feed_items:
        if item.type == FeedItemType.article:
            article = articles_by_id.get(item.source_id)
            if article is None:
                continue
            items.append(
                构建文章Feed条目(
                    article,
                    author,
                    sign_cover_url=True,
                    liked=article.id in liked_article_ids,
                )
            )
            continue

        moment = moments_by_id.get(item.source_id)
        if moment is None:
            continue
        items.append(await 构建动态Feed条目(moment, author, visitor_id=visitor_id))

    response = PaginatedResponse(
        items=items,
        total=total,
        page=page,
        page_size=page_size,
        pages=math.ceil(total / page_size) if total else 0,
    )

    if cache_key:
        redis = await get_redis()
        await redis.setex(cache_key, _FEED_HOME_CACHE_TTL, response.model_dump_json())

    return response


__all__ = [
    "FeedItem",
    "FeedItemRead",
    "FeedItemType",
    "_构建Feed首页缓存键",
    "_获取Feed首页缓存版本",
    "_规范化Feed缓存版本",
    "文章Feed来源查询",
    "构建文章Feed条目",
    "构建Feed可见文章条件",
    "构建未发布文章流条件",
    "构建动态Feed条目",
    "解析未发布文章显示设置",
    "删除Feed条目",
    "确保文章Feed条目",
    "获取Feed条目",
    "是否在文章流中显示未发布文章",
    "清除Feed首页缓存",
    "列出Feed条目",
    "加载Feed文章",
    "加载Feed未发布文章",
    "加载Feed动态",
    "动态Feed来源查询",
    "同步文章Feed条目",
    "同步动态Feed条目",
]
