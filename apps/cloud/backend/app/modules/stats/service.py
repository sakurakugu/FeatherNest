"""统计模块服务。"""

from __future__ import annotations

import hashlib
from dataclasses import dataclass
from datetime import date, datetime, timedelta, timezone
from typing import Iterable
from uuid import UUID

from fastapi import HTTPException
from sqlalchemy import Date, Float, cast, func, or_, select
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.redis import get_redis, 项目键
from app.modules.articles.permissions import 构建博客可见文章条件
from app.modules.articles.models import 文章, 博客发布
from app.modules.users.models import 用户
from app.modules.stats.models import PageView, VisitorAccess, utcnow
from app.modules.stats.schemas import (
    博客统计,
    仪表盘统计,
    访客访问记录信息,
    访客访问列表信息,
    页面浏览记录请求,
    待办完成历史日信息,
    待办完成历史项信息,
    待办完成历史信息,
)
from app.modules.bills.service import 获取账单月度汇总
from app.modules.todos.models import Todo, TodoCompletionEvent

_BLOG_STATS_CACHE_KEY = 项目键("stats:blog")
_BLOG_STATS_CACHE_TTL = 300

# 仪表盘访问趋势的统计天数（含当天）
_访问趋势天数 = 365


def 迭代日期(start_date: date, end_date: date) -> list[date]:
    """生成闭区间日期列表。"""
    days: list[date] = []
    current = start_date
    while current <= end_date:
        days.append(current)
        current += timedelta(days=1)
    return days


def 哈希客户端IP(ip: str) -> str:
    """对 IP 进行稳定哈希。"""
    return hashlib.sha256(ip.encode()).hexdigest()[:16]


def 构建访客键(ip: str, user_agent: str, path: str) -> str:
    """根据 IP、User-Agent 与访问路径生成去重键；三者完全相同视为同一条记录。"""
    原文 = f"{ip}\n{user_agent}\n{path}"
    return hashlib.sha256(原文.encode()).hexdigest()


def _转义模糊查询关键词(keyword: str) -> str:
    """转义 LIKE 通配符，避免关键字被当成模式匹配。"""
    return keyword.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")


@dataclass(frozen=True, slots=True)
class 待办完成聚合记录:
    """待办完成历史聚合结果。"""

    occurred_on: date
    todo_id: UUID
    title: str
    completed_count: int
    normalized_score: float


@dataclass(frozen=True, slots=True)
class 近期访问聚合记录:
    """最近访问趋势聚合结果。"""

    viewed_on: date
    count: int


def _限制单个待办单日得分(score: float) -> float:
    """将单个待办单日得分限制在 0 到 1 之间。"""
    return round(min(max(score, 0.0), 1.0), 4)


def _构建博客统计可见文章条件(user: 用户 | None):
    """构建博客统计的文章可见性条件。"""
    return 构建博客可见文章条件(user)


def _构建最近访问趋势(
    aggregates: Iterable[近期访问聚合记录],
    *,
    start_date: date,
    end_date: date,
) -> list[dict[str, int | str]]:
    """根据聚合结果构建补零后的访问趋势。"""
    counts_by_date = {row.viewed_on: row.count for row in aggregates}
    return [
        {
            "date": current_day.isoformat(),
            "count": counts_by_date.get(current_day, 0),
        }
        for current_day in 迭代日期(start_date, end_date)
    ]


def _构建待办完成历史响应(
    aggregates: list[待办完成聚合记录],
    *,
    start_date: date,
    end_date: date,
) -> 待办完成历史信息:
    """根据聚合结果构建待办完成历史响应。"""
    grouped: dict[date, list[待办完成历史项信息]] = {}
    for row in aggregates:
        normalized_score = _限制单个待办单日得分(row.normalized_score)
        if row.completed_count <= 0 or normalized_score <= 0:
            continue
        item = 待办完成历史项信息(
            todo_id=row.todo_id,
            title=row.title,
            completed_count=row.completed_count,
            normalized_score=normalized_score,
        )
        grouped.setdefault(row.occurred_on, []).append(item)

    days: list[待办完成历史日信息] = []
    max_completed_count = 0
    total_completed_count = 0
    max_score = 0.0
    total_score = 0.0

    for current_day in 迭代日期(start_date, end_date):
        items = grouped.get(current_day, [])
        completed_count = sum(item.completed_count for item in items)
        score = round(sum(item.normalized_score for item in items), 4)
        max_completed_count = max(max_completed_count, completed_count)
        total_completed_count += completed_count
        max_score = max(max_score, score)
        total_score = round(total_score + score, 4)
        days.append(
            待办完成历史日信息(
                date=current_day,
                completed_count=completed_count,
                score=score,
                items=items,
            )
        )

    return 待办完成历史信息(
        start_date=start_date,
        end_date=end_date,
        max_completed_count=max_completed_count,
        total_completed_count=total_completed_count,
        max_score=max_score,
        total_score=total_score,
        days=days,
    )


async def 清除博客统计缓存() -> None:
    """清除博客站点统计缓存。"""
    redis = await get_redis()
    await redis.delete(f"{_BLOG_STATS_CACHE_KEY}:anonymous", f"{_BLOG_STATS_CACHE_KEY}:authenticated")


def _博客统计缓存键(user: 用户 | None) -> str:
    """根据登录态生成博客统计缓存键。"""
    suffix = "authenticated" if user is not None else "anonymous"
    return f"{_BLOG_STATS_CACHE_KEY}:{suffix}"


async def 获取博客统计(db: AsyncSession, *, user: 用户 | None) -> 博客统计:
    """获取博客站点统计。"""

    redis = await get_redis()
    cache_key = _博客统计缓存键(user)
    cached = await redis.get(cache_key)
    if cached:
        return 博客统计.model_validate_json(cached)

    visible_article_clause = _构建博客统计可见文章条件(user)

    total_articles = (
        await db.execute(
            select(func.count()).where(
                visible_article_clause
            )
        )
    ).scalar() or 0
    snapshots = (await db.execute(select(博客发布).where(visible_article_clause))).scalars().all()
    total_categories = len({blog.category_snapshot["id"] for blog in snapshots if blog.category_snapshot})
    total_tags = len({tag["id"] for blog in snapshots for tag in blog.tags_snapshot})

    total_words = (
        await db.execute(
            select(func.coalesce(func.sum(博客发布.word_count), 0)).where(
                visible_article_clause
            )
        )
    ).scalar() or 0

    last_published = (
        await db.execute(
            select(func.max(博客发布.published_at)).where(
                visible_article_clause
            )
        )
    ).scalar()

    result = 博客统计(
        total_articles=total_articles,
        total_categories=total_categories,
        total_tags=total_tags,
        total_words=total_words,
        last_published_at=last_published,
    )

    await redis.setex(
        cache_key,
        _BLOG_STATS_CACHE_TTL,
        result.model_dump_json(),
    )
    return result


async def 获取仪表盘统计(db: AsyncSession, user: 用户) -> 仪表盘统计:
    """获取用户仪表板统计。"""
    total_articles = (await db.execute(select(func.count(文章.id)))).scalar() or 0
    total_views = (
        await db.execute(select(func.coalesce(func.sum(博客发布.view_count), 0)))
    ).scalar() or 0
    total_todos = (await db.execute(select(func.count(Todo.id)))).scalar() or 0

    today = datetime.now(timezone.utc).date()
    start_date = today - timedelta(days=_访问趋势天数 - 1)
    start_at = datetime.combine(start_date, datetime.min.time(), tzinfo=timezone.utc)
    recent = await db.execute(
        select(
            cast(PageView.created_at, Date).label("viewed_on"),
            func.count(PageView.id).label("view_count"),
        )
        .join(文章, PageView.article_id == 文章.id)
        .where(
            PageView.created_at >= start_at,
        )
        .group_by("viewed_on")
        .order_by("viewed_on")
    )
    recent_views = _构建最近访问趋势(
        [
            近期访问聚合记录(
                viewed_on=row.viewed_on,
                count=int(row.view_count),
            )
            for row in recent
        ],
        start_date=start_date,
        end_date=today,
    )
    bill_summary = await 获取账单月度汇总(db, user, month=None)

    return 仪表盘统计(
        total_articles=total_articles,
        total_views=total_views,
        total_todos=total_todos,
        current_month_bill_income_cent=bill_summary.income_cent,
        current_month_bill_expense_cent=bill_summary.expense_cent,
        current_month_bill_net_cent=bill_summary.net_cent,
        current_month_bill_record_count=bill_summary.record_count,
        recent_views=recent_views,
    )


async def 获取待办完成历史(
    db: AsyncSession,
    *,
    start_date: date,
    end_date: date,
) -> 待办完成历史信息:
    """获取待办完成历史。"""
    if end_date < start_date:
        raise HTTPException(status_code=422, detail="结束日期不能早于开始日期")
    if (end_date - start_date).days > 800:
        raise HTTPException(status_code=422, detail="查询区间不能超过 800 天")

    result = await db.execute(
        select(
            TodoCompletionEvent.occurred_on.label("occurred_on"),
            TodoCompletionEvent.todo_id.label("todo_id"),
            TodoCompletionEvent.todo_title_snapshot.label("title"),
            func.sum(TodoCompletionEvent.delta).label("completed_count"),
            func.sum(TodoCompletionEvent.delta / cast(TodoCompletionEvent.target_count_snapshot, Float)).label(
                "normalized_score"
            ),
        )
        .where(
            TodoCompletionEvent.occurred_on >= start_date,
            TodoCompletionEvent.occurred_on <= end_date,
        )
        .group_by(
            TodoCompletionEvent.occurred_on,
            TodoCompletionEvent.todo_id,
            TodoCompletionEvent.todo_title_snapshot,
        )
        .having(func.sum(TodoCompletionEvent.delta) > 0)
        .order_by(TodoCompletionEvent.occurred_on.asc(), TodoCompletionEvent.todo_title_snapshot.asc())
    )

    aggregates = [
        待办完成聚合记录(
            occurred_on=row.occurred_on,
            todo_id=row.todo_id,
            title=row.title,
            completed_count=int(row.completed_count),
            normalized_score=float(row.normalized_score or 0),
        )
        for row in result
    ]

    return _构建待办完成历史响应(
        aggregates,
        start_date=start_date,
        end_date=end_date,
    )


async def 记录页面浏览(
    db: AsyncSession,
    *,
    body: 页面浏览记录请求,
    client_ip: str,
    user_agent: str,
) -> None:
    """记录页面访问，并按 IP、User-Agent、路径去重累计访客访问次数。"""
    ip = client_ip[:64]
    规范化UA = user_agent[:500]
    路径 = body.path[:500]
    page_view = PageView(
        path=路径,
        article_id=body.article_id,
        ip_hash=哈希客户端IP(ip),
        user_agent=规范化UA,
    )
    db.add(page_view)

    访问时间 = utcnow()
    访客键 = 构建访客键(ip, 规范化UA, 路径)
    语句 = (
        pg_insert(VisitorAccess)
        .values(
            visitor_key=访客键,
            ip=ip,
            user_agent=规范化UA,
            path=路径,
            visit_count=1,
            first_visited_at=访问时间,
            last_visited_at=访问时间,
        )
        .on_conflict_do_update(
            index_elements=[VisitorAccess.visitor_key],
            set_={
                "visit_count": VisitorAccess.visit_count + 1,
                "last_visited_at": 访问时间,
            },
        )
    )
    await db.execute(语句)


_访客排序字段 = {
    "last_visited_at": VisitorAccess.last_visited_at,
    "first_visited_at": VisitorAccess.first_visited_at,
    "visit_count": VisitorAccess.visit_count,
}

_访客排序方向 = {
    "asc": "asc",
    "desc": "desc",
}


async def 获取访客访问列表(
    db: AsyncSession,
    *,
    page: int = 1,
    page_size: int = 20,
    keyword: str | None = None,
    sort_by: str = "last_visited_at",
    sort_order: str = "desc",
) -> 访客访问列表信息:
    """分页获取访客访问记录，相同 IP、UA 与路径合并为一条并展示累计次数。"""
    每页条数 = max(1, min(page_size, 100))
    页码 = max(1, page)
    排序字段 = _访客排序字段.get(sort_by, VisitorAccess.last_visited_at)
    排序方向 = _访客排序方向.get(sort_order, "desc")

    条件 = []
    搜索词 = (keyword or "").strip()
    if 搜索词:
        模式 = f"%{_转义模糊查询关键词(搜索词)}%"
        条件.append(
            or_(
                VisitorAccess.ip.ilike(模式, escape="\\"),
                VisitorAccess.user_agent.ilike(模式, escape="\\"),
                VisitorAccess.path.ilike(模式, escape="\\"),
            )
        )

    汇总语句 = select(
        func.count(VisitorAccess.id),
        func.coalesce(func.sum(VisitorAccess.visit_count), 0),
        func.count(func.distinct(func.concat(VisitorAccess.ip, '|', VisitorAccess.user_agent))),
    )
    if 条件:
        汇总语句 = 汇总语句.where(*条件)
    总记录数, 总访问次数, 独立访客数 = (await db.execute(汇总语句)).one()
    总记录数 = int(总记录数 or 0)

    列表语句 = select(VisitorAccess)
    if 条件:
        列表语句 = 列表语句.where(*条件)
    排序表达式 = 排序字段.asc() if 排序方向 == "asc" else 排序字段.desc()
    列表语句 = (
        列表语句.order_by(排序表达式, VisitorAccess.last_visited_at.desc(), VisitorAccess.id.desc())
        .offset((页码 - 1) * 每页条数)
        .limit(每页条数)
    )
    记录列表 = (await db.execute(列表语句)).scalars().all()

    return 访客访问列表信息(
        items=[
            访客访问记录信息(
                id=记录.id,
                ip=记录.ip,
                user_agent=记录.user_agent,
                path=记录.path,
                visit_count=记录.visit_count,
                first_visited_at=记录.first_visited_at,
                last_visited_at=记录.last_visited_at,
            )
            for 记录 in 记录列表
        ],
        total=总记录数,
        page=页码,
        page_size=每页条数,
        pages=(总记录数 + 每页条数 - 1) // 每页条数 if 总记录数 else 0,
        total_visits=int(总访问次数 or 0),
        unique_visitors=int(独立访客数 or 0),
    )


__all__ = [
    "_BLOG_STATS_CACHE_KEY",
    "_BLOG_STATS_CACHE_TTL",
    "_构建待办完成历史响应",
    "_构建最近访问趋势",
    "_构建博客统计可见文章条件",
    "_限制单个待办单日得分",
    "博客统计",
    "仪表盘统计",
    "页面浏览记录请求",
    "待办完成历史信息",
    "获取博客统计",
    "获取仪表盘统计",
    "获取待办完成历史",
    "获取访客访问列表",
    "哈希客户端IP",
    "构建访客键",
    "清除博客统计缓存",
    "迭代日期",
    "记录页面浏览",
    "待办完成聚合记录",
    "近期访问聚合记录",
]
