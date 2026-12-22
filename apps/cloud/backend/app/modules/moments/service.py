"""动态模块服务。"""

from __future__ import annotations

import math
import logging
from datetime import datetime, timezone
from typing import Any
from uuid import UUID

from fastapi import HTTPException, Request, Response
from sqlalchemy import case, func, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.modules.users.models import 用户
from app.modules.feed.models import FeedItemType
from app.modules.feed.service import 删除Feed条目, 清除Feed首页缓存, 同步动态Feed条目
from app.modules.moments.models import 动态, 动态图片
from app.modules.moments.permissions import 确保动态写入权限
from app.modules.moments.presentation import (
    构建动态草稿读取响应,
    构建动态公开读取响应,
    构建动态读取响应,
)
from app.modules.moments.schemas import (
    动态创建,
    动态草稿信息,
    动态草稿保存,
    动态点赞信息,
    动态公开信息,
    动态信息,
    动态更新,
    动态浏览信息,
)
from app.shared.engagement import (
    包含集合成员,
    单次标记键,
    单次添加集合成员,
    确保访客ID,
    是否自动化客户端,
    获取访客ID,
    移除集合成员,
)
from app.shared.kernel.pagination import PaginatedResponse
from app.shared.storage.client import 尽力删除多个对象

_MOMENT_VIEW_DEDUP_SECONDS = 86400
logger = logging.getLogger(__name__)


def 动态查询():
    """构建动态基础查询。"""
    return select(动态).options(selectinload(动态.images))


def 应用动态删除状态(moment: 动态, *, now: datetime | None = None) -> None:
    """将动态标记为已删除。"""
    moment.is_deleted = True
    moment.deleted_at = now or datetime.now(timezone.utc)


def 恢复动态删除状态(moment: 动态) -> None:
    """恢复动态删除状态。"""
    moment.is_deleted = False
    moment.deleted_at = None


def 刷新动态最后编辑时间(moment: 动态, *, now: datetime | None = None) -> None:
    """刷新动态最后编辑时间。"""
    moment.last_edited_at = now or datetime.now(timezone.utc)


async def 列出动态(
    db: AsyncSession,
    *,
    page: int,
    page_size: int,
    visitor_id: str | None = None,
    current_user: 用户 | None = None,
) -> PaginatedResponse:
    """获取已发布的动态列表。"""
    query = 动态查询().where(
        动态.is_published.is_(True),
        动态.is_deleted.is_(False),
    )
    if current_user is None:
        query = query.where(动态.visibility == "public")
    query = query.order_by(动态.pinned.desc(), 动态.published_at.desc())
    total = (await db.execute(select(func.count()).select_from(query.subquery()))).scalar() or 0
    result = await db.execute(query.offset((page - 1) * page_size).limit(page_size))
    items = result.scalars().unique().all()
    return PaginatedResponse(
        items=[await 构建动态公开读取(db, item, visitor_id=visitor_id) for item in items],
        total=total,
        page=page,
        page_size=page_size,
        pages=math.ceil(total / page_size) if total else 0,
    )


async def 获取公开动态或404(
    db: AsyncSession,
    moment_id: str,
    current_user: 用户 | None = None,
) -> 动态:
    """获取单个已发布动态，并按可见性校验当前访问者。"""
    result = await db.execute(
        动态查询().where(
            动态.id == moment_id,
            动态.is_published.is_(True),
            动态.is_deleted.is_(False),
        )
    )
    moment = result.scalar_one_or_none()
    if moment is None:
        raise HTTPException(status_code=404, detail="动态不存在")
    if moment.visibility != "public" and current_user is None:
        raise HTTPException(status_code=401, detail="该动态需要登录后查看")
    return moment


async def 构建动态公开读取(
    db: AsyncSession,
    moment: 动态,
    *,
    visitor_id: str | None = None,
) -> 动态公开信息:
    """构造公开动态响应，并附带点赞状态。"""
    liked = False
    if visitor_id:
        liked = await 包含集合成员(f"like:moment:{moment.id}", visitor_id)
    from app.modules.users.common import 获取唯一用户

    return 构建动态公开读取响应(moment, await 获取唯一用户(db), liked=liked)


async def 点赞动态(
    db: AsyncSession,
    moment_id: str,
    request: Request,
    response: Response,
    current_user: 用户 | None = None,
) -> 动态点赞信息:
    """点赞动态，并基于匿名访客标识去重。"""
    moment = await 获取公开动态或404(db, moment_id, current_user)
    visitor_id = 确保访客ID(request, response)
    changed = await 单次添加集合成员(f"like:moment:{moment.id}", visitor_id)
    if changed:
        moment.like_count += 1
        await db.flush()
    return 动态点赞信息(like_count=moment.like_count, changed=changed, liked=True)


async def 取消点赞动态(
    db: AsyncSession,
    moment_id: str,
    request: Request,
    current_user: 用户 | None = None,
) -> 动态点赞信息:
    """取消点赞动态。"""
    moment = await 获取公开动态或404(db, moment_id, current_user)
    visitor_id = 获取访客ID(request)
    if not visitor_id:
        return 动态点赞信息(like_count=moment.like_count, changed=False, liked=False)

    changed = await 移除集合成员(f"like:moment:{moment.id}", visitor_id)
    if changed:
        moment.like_count = max(0, moment.like_count - 1)
        await db.flush()
    return 动态点赞信息(like_count=moment.like_count, changed=changed, liked=False)


async def 记录动态浏览(
    db: AsyncSession,
    moment_id: str,
    request: Request,
    response: Response,
    current_user: 用户 | None = None,
) -> 动态浏览信息:
    """记录匿名访客的动态浏览量，并对同一访客做轻量去重。"""
    moment = await 获取公开动态或404(db, moment_id, current_user)
    if current_user is not None or 是否自动化客户端(request.headers.get("user-agent")):
        return 动态浏览信息(view_count=moment.view_count, changed=False)
    visitor_id = 确保访客ID(request, response)
    changed = await 单次标记键(
        f"view:moment:{moment.id}:{visitor_id}",
        expire_seconds=_MOMENT_VIEW_DEDUP_SECONDS,
    )
    if changed:
        moment.view_count += 1
        await db.flush()
    return 动态浏览信息(view_count=moment.view_count, changed=changed)


async def 获取草稿(db: AsyncSession, user: 用户) -> 动态 | None:
    """获取当前用户草稿。"""
    result = await db.execute(
        动态查询().where(
            动态.is_published.is_(False),
            动态.is_deleted.is_(False),
        )
    )
    return result.scalar_one_or_none()


async def 保存草稿(
    db: AsyncSession,
    body: 动态草稿保存,
    user: 用户,
) -> 动态草稿信息:
    """保存动态草稿。"""
    draft = await 获取草稿(db, user)
    if draft is not None:
        draft.content = body.content
        draft.location = body.location
        draft.pinned = body.pinned
        draft.visibility = body.visibility
        刷新动态最后编辑时间(draft)
    else:
        draft = 动态(
            content=body.content,
            location=body.location,
            pinned=body.pinned,
            visibility=body.visibility,
            is_published=False,
            last_edited_at=datetime.now(timezone.utc),
        )
        db.add(draft)

    await db.flush()
    return 构建动态草稿读取响应(draft)


async def 发布动态(
    db: AsyncSession,
    body: 动态创建,
    user: 用户,
) -> 动态信息:
    """发布动态。"""
    now = datetime.now(timezone.utc)
    draft = await 获取草稿(db, user)
    if draft is not None:
        draft.content = body.content
        draft.location = body.location
        draft.pinned = body.pinned
        draft.visibility = body.visibility
        draft.is_published = True
        draft.published_at = now
        刷新动态最后编辑时间(draft, now=now)
        moment = draft
    else:
        moment = 动态(
            content=body.content,
            location=body.location,
            pinned=body.pinned,
            visibility=body.visibility,
            is_published=True,
            published_at=now,
            last_edited_at=now,
        )
        db.add(moment)
    await db.flush()
    await 同步动态Feed条目(db, moment)
    await db.flush()
    await 清除Feed首页缓存()

    result = await db.execute(动态查询().where(动态.id == moment.id))
    return 构建动态读取响应(result.scalar_one(), user)


async def 更新动态(
    db: AsyncSession,
    moment_id: str,
    body: 动态更新,
    user: 用户,
) -> 动态信息:
    """更新已发布动态。"""
    moment = await 获取动态或404(db, moment_id)
    确保动态写入权限(moment, user)
    if not moment.is_published:
        raise HTTPException(status_code=400, detail="草稿请通过草稿接口保存")

    changed = False
    content_changed = False
    if moment.content != body.content:
        moment.content = body.content
        changed = True
        content_changed = True
    normalized_location = (body.location or "").strip() or None
    if moment.location != normalized_location:
        moment.location = normalized_location
        changed = True
        content_changed = True
    if moment.pinned != body.pinned:
        moment.pinned = body.pinned
        changed = True
    if moment.visibility != body.visibility:
        moment.visibility = body.visibility
        changed = True

    if changed:
        if content_changed:
            now = datetime.now(timezone.utc)
            刷新动态最后编辑时间(moment, now=now)
        await 同步动态Feed条目(db, moment)
        await db.flush()
        await 清除Feed首页缓存()
        logger.info(
            "动态已更新，动态=%s，置顶=%s，可见性=%s",
            moment.id,
            moment.pinned,
            moment.visibility,
        )

    result = await db.execute(动态查询().where(动态.id == moment.id))
    return 构建动态读取响应(result.scalar_one(), user)


async def 列出我的动态(
    db: AsyncSession,
    *,
    page: int,
    page_size: int,
    user: 用户,
    is_deleted: bool,
    keyword: str | None = None,
    has_images: bool | None = None,
    sort_by: str | None = None,
    sort_order: str = "desc",
) -> PaginatedResponse:
    """获取当前用户动态列表。"""
    query = 动态查询().where(
        动态.is_deleted.is_(is_deleted),
    )
    if not is_deleted:
        query = query.where(动态.is_published.is_(True))

    normalized_keyword = (keyword or "").strip()
    if normalized_keyword:
        like_keyword = f"%{normalized_keyword}%"
        query = query.where(动态.content.ilike(like_keyword))
    if has_images is not None:
        query = query.where(动态.images.any() if has_images else ~动态.images.any())

    # 默认：列表按发布时间倒序，回收站按删除时间倒序；显式指定排序时以用户选择为准
    可排序列 = {
        "published_at": 动态.published_at,
        "created_at": 动态.created_at,
        "last_edited_at": 动态.last_edited_at,
        "updated_at": 动态.updated_at,
        "deleted_at": 动态.deleted_at,
        "view_count": 动态.view_count,
        "like_count": 动态.like_count,
        "pinned": 动态.pinned,
        "visibility": case(
            (动态.visibility == "public", 0),
            (动态.visibility == "login_required", 1),
            else_=None,
        ),
        # 内容与字数按长度排序，图片按数量排序，便于管理页按“长文 / 多图”筛选查看
        "content": func.length(动态.content),
        "word_count": func.length(func.regexp_replace(动态.content, r"\s", "", "g")),
        "image_count": (
            select(func.count(动态图片.id))
            .where(动态图片.moment_id == 动态.id)
            .correlate(动态)
            .scalar_subquery()
        ),
    }
    if sort_by in 可排序列:
        排序列 = 可排序列[sort_by]
        排序表达式 = 排序列.asc() if sort_order == "asc" else 排序列.desc()
        if sort_by in {"published_at", "deleted_at"}:
            排序表达式 = 排序表达式.nullslast()
        排序条件: tuple[Any, ...] = (排序表达式, 动态.id.asc())
    elif is_deleted:
        排序条件 = (动态.deleted_at.desc(), 动态.created_at.desc())
    else:
        排序条件 = (动态.pinned.desc(), 动态.published_at.desc())

    total = (await db.execute(select(func.count()).select_from(query.subquery()))).scalar() or 0
    result = await db.execute(
        query.order_by(*排序条件).offset((page - 1) * page_size).limit(page_size)
    )
    items: list[动态] = list(result.scalars().unique().all())
    return PaginatedResponse(
        items=[构建动态读取响应(item, user) for item in items],
        total=total,
        page=page,
        page_size=page_size,
        pages=math.ceil(total / page_size) if total else 0,
    )


async def 获取动态或404(db: AsyncSession, moment_id: str) -> 动态:
    """获取单个动态。"""
    result = await db.execute(
        select(动态).where(
            动态.id == moment_id,
            动态.is_deleted.is_(False),
        )
    )
    moment = result.scalar_one_or_none()
    if moment is None:
        raise HTTPException(status_code=404, detail="动态不存在")
    return moment


async def 获取已删动态或404(db: AsyncSession, moment_id: str) -> 动态:
    """获取回收站中的动态。"""
    result = await db.execute(
        select(动态).where(
            动态.id == moment_id,
            动态.is_deleted.is_(True),
        )
    )
    moment = result.scalar_one_or_none()
    if moment is None:
        raise HTTPException(status_code=404, detail="动态不存在或未被删除")
    return moment


async def 列出动态图片存储键(db: AsyncSession, moment_id: UUID) -> list[str]:
    """获取动态关联的全部图片对象键。"""
    result = await db.execute(
        select(动态图片.storage_key).where(动态图片.moment_id == moment_id)
    )
    return list(result.scalars().all())


def 确保动态删除权限(moment: 动态, user: 用户) -> None:
    """校验动态删除权限。"""
    确保动态写入权限(moment, user)


async def 删除动态(db: AsyncSession, moment_id: str, user: 用户, *, permanent: bool) -> None:
    """删除动态。"""
    if permanent:
        moment = await 获取已删动态或404(db, moment_id)
        确保动态删除权限(moment, user)
        image_storage_keys = await 列出动态图片存储键(db, moment.id)
        await 删除Feed条目(db, FeedItemType.moment, moment.id)
        await db.delete(moment)

        try:
            await db.commit()
        except Exception:
            await db.rollback()
            raise

        await 清除Feed首页缓存()
        尽力删除多个对象(image_storage_keys)
        return

    moment = await 获取动态或404(db, moment_id)
    确保动态删除权限(moment, user)
    应用动态删除状态(moment)
    await 删除Feed条目(db, FeedItemType.moment, moment.id)
    await db.flush()
    await 清除Feed首页缓存()


async def 恢复动态(db: AsyncSession, moment_id: str, user: 用户) -> 动态信息:
    """从回收站恢复动态。"""
    moment = await 获取已删动态或404(db, moment_id)
    确保动态删除权限(moment, user)
    恢复动态删除状态(moment)
    await 同步动态Feed条目(db, moment)
    await db.flush()
    await 清除Feed首页缓存()

    result = await db.execute(动态查询().where(动态.id == moment.id))
    return 构建动态读取响应(result.scalar_one(), user)


async def 设置动态置顶(db: AsyncSession, moment_id: str, pinned: bool, user: 用户) -> 动态信息:
    """切换动态置顶状态并同步 Feed 排序。"""
    moment = await 获取动态或404(db, moment_id)
    确保动态写入权限(moment, user)
    if moment.pinned != pinned:
        moment.pinned = pinned
        if moment.is_published:
            await 同步动态Feed条目(db, moment)
        await db.flush()
        await 清除Feed首页缓存()
        logger.info("动态置顶状态已更新，动态=%s，置顶=%s", moment.id, pinned)
    result = await db.execute(动态查询().where(动态.id == moment.id))
    return 构建动态读取响应(result.scalar_one(), user)


__all__ = [
    "构建动态公开读取",
    "应用动态删除状态",
    "删除动态",
    "确保动态删除权限",
    "获取草稿",
    "获取已删动态或404",
    "获取动态或404",
    "获取公开动态或404",
    "点赞动态",
    "列出动态图片存储键",
    "列出动态",
    "列出我的动态",
    "动态查询",
    "发布动态",
    "记录动态浏览",
    "恢复动态",
    "恢复动态删除状态",
    "保存草稿",
    "设置动态置顶",
    "刷新动态最后编辑时间",
    "取消点赞动态",
    "更新动态",
]
