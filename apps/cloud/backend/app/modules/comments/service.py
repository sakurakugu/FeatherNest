"""评论领域服务。

本模块包含评论的公开查询、发表、点赞、后台管理以及反垃圾校验。
其中校验、挂载、头像等纯逻辑函数不依赖数据库，便于单元测试。
"""

from __future__ import annotations

import asyncio
import hashlib
import logging
import math
import re
from datetime import datetime, timezone
from typing import Literal, NamedTuple, cast
from uuid import UUID

from fastapi import HTTPException, Request, Response
from sqlalchemy import func, or_, select, update
from sqlalchemy.engine import CursorResult
from sqlalchemy.ext.asyncio import AsyncSession

from app.shared.db.sorting import 中文自然排序
from app.modules.comments.models import 评论, 评论状态
from app.modules.comments.schemas import (
    评论信息,
    评论列表统计,
    评论管理列表响应,
    评论管理信息,
    评论路径统计,
    评论排序字段,
    评论点赞信息,
    评论提交,
    评论提交结果,
)
from app.modules.system.models import SYSTEM_SETTING_COMMENTS_REQUIRE_APPROVAL, 系统设置
from app.modules.system.service import 读取站点作者名
from app.shared.engagement import (
    单次标记键,
    单次添加集合成员,
    包含集合成员,
    确保访客ID,
    获取访客ID,
    读取计数器,
    累加计数器,
    移除集合成员,
)
from app.shared.kernel.pagination import PaginatedResponse

logger = logging.getLogger(__name__)

每页回复上限 = 200
# 站长评论昵称统一取站点作者名（后台可配置），不暴露登录用户名。
# 游客评论额度：按固定窗口计次，且只统计成功发布的评论。
评论分钟额度 = 3
评论小时额度 = 20
_内容链接正则 = re.compile(r"https?://", re.IGNORECASE)
_昵称禁用片段 = ("http://", "https://", "www.")
_头像地址模板 = "https://www.gravatar.com/avatar/{哈希}?d=identicon&s=80"


# ---------------------------------------------------------------------------
# 纯逻辑辅助（不依赖数据库）
# ---------------------------------------------------------------------------


def 生成评论头像(email: str | None) -> str | None:
    """按邮箱生成 Gravatar 头像地址，无邮箱时返回空。"""
    规范化邮箱 = (email or "").strip().lower()
    if not 规范化邮箱:
        return None
    邮箱哈希 = hashlib.md5(规范化邮箱.encode("utf-8")).hexdigest()
    return _头像地址模板.format(哈希=邮箱哈希)


def 计算内容哈希(content: str) -> str:
    """计算评论内容的 SHA-256，用于同 IP 重复内容判定。"""
    return hashlib.sha256(content.encode("utf-8")).hexdigest()


def 统计内容链接数量(content: str) -> int:
    """统计内容中 HTTP/HTTPS 链接的数量。"""
    return len(_内容链接正则.findall(content))


def 规范化评论正文(content: str) -> str:
    """去首尾空白后校验正文长度，返回可入库的纯文本内容。"""
    规范化 = (content or "").strip()
    if not 规范化:
        raise HTTPException(status_code=422, detail="评论内容不能为空")
    if len(规范化) > 2000:
        raise HTTPException(status_code=422, detail="评论内容不能超过 2000 个字符")
    return 规范化


def 校验评论内容(content: str) -> str:
    """游客评论正文校验：长度限制 + 链接数量限制。"""
    规范化 = 规范化评论正文(content)
    if 统计内容链接数量(规范化) > 3:
        raise HTTPException(status_code=422, detail="评论中的链接数量不能超过 3 个")
    return 规范化


def 校验评论昵称(nickname: str | None) -> str:
    """游客昵称校验：非空、长度 1..30、不允许携带网址。"""
    规范化 = (nickname or "").strip()
    if not 规范化:
        raise HTTPException(status_code=422, detail="昵称不能为空")
    if len(规范化) > 30:
        raise HTTPException(status_code=422, detail="昵称不能超过 30 个字符")
    小写昵称 = 规范化.lower()
    if any(片段 in 小写昵称 for 片段 in _昵称禁用片段):
        raise HTTPException(status_code=422, detail="昵称不能包含网址")
    return 规范化


def 计算回复挂载(
    *,
    被回复评论ID: UUID,
    被回复评论父ID: UUID | None,
) -> tuple[UUID, UUID]:
    """计算回复应挂载的一级评论与直接回复目标。

    - 被回复的是一级评论：挂到该评论下；
    - 被回复的是回复：挂到同一个一级评论下，``reply_to`` 仍指向被回复的回复。
    """
    挂载父ID = 被回复评论父ID if 被回复评论父ID is not None else 被回复评论ID
    return 挂载父ID, 被回复评论ID


def 解析评论状态(value: str) -> 评论状态:
    """解析评论状态字符串。"""
    try:
        return 评论状态(value)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail="无效的评论状态") from exc


def 允许的评论状态(*, 是否站长: bool, 包含待审核: bool) -> tuple[评论状态, ...]:
    """计算当前请求可见的评论状态集合。"""
    if 是否站长 and 包含待审核:
        return (评论状态.approved, 评论状态.pending)
    return (评论状态.approved,)


def 评论对访客可见(*, 状态: 评论状态, 是否站长: bool, 包含待审核: bool) -> bool:
    """判断单条评论是否对当前访客可见。"""
    return 状态 in 允许的评论状态(是否站长=是否站长, 包含待审核=包含待审核)


def 解析审核设置(设置记录: 系统设置 | None) -> bool:
    """解析游客评论审核开关：无记录视为需要审核。"""
    if 设置记录 is None or 设置记录.bool_value is None:
        return True
    return bool(设置记录.bool_value)


async def 读取游客评论是否需审核(db: AsyncSession) -> bool:
    """直接从系统设置表读取游客评论审核开关，默认开启。"""
    设置记录 = await db.get(系统设置, SYSTEM_SETTING_COMMENTS_REQUIRE_APPROVAL)
    return 解析审核设置(设置记录)


# ---------------------------------------------------------------------------
# 提交额度
# ---------------------------------------------------------------------------


class 评论额度窗口(NamedTuple):
    """评论额度固定窗口的计数键与剩余秒数。"""

    分钟键: str
    分钟剩余: int
    小时键: str
    小时剩余: int


def 计算评论额度窗口(ip: str, 时间: datetime) -> 评论额度窗口:
    """按固定窗口生成计数键，跨过窗口边界自动换新键归零。"""
    return 评论额度窗口(
        分钟键=f"comment:limit:minute:{ip}:{时间:%Y%m%d%H%M}",
        分钟剩余=60 - 时间.second,
        小时键=f"comment:limit:hour:{ip}:{时间:%Y%m%d%H}",
        小时剩余=3600 - 时间.minute * 60 - 时间.second,
    )


def 评论额度已用完(*, 分钟计数: int, 小时计数: int) -> bool:
    """判断分钟或小时额度是否已经用完。"""
    return 分钟计数 >= 评论分钟额度 or 小时计数 >= 评论小时额度


async def 校验评论提交额度(ip_address: str | None) -> None:
    """校验游客评论额度，用完时抛 429 并提示需要等待的秒数。

    额度只统计成功发布的评论，写错重发、校验失败与重复内容都不占额度。
    """
    窗口 = 计算评论额度窗口(ip_address or "unknown", datetime.now(timezone.utc))
    分钟计数, 小时计数 = await asyncio.gather(
        读取计数器(窗口.分钟键),
        读取计数器(窗口.小时键),
    )
    if not 评论额度已用完(分钟计数=分钟计数, 小时计数=小时计数):
        return

    等待秒数 = max(
        窗口.分钟剩余 if 分钟计数 >= 评论分钟额度 else 0,
        窗口.小时剩余 if 小时计数 >= 评论小时额度 else 0,
        1,
    )
    logger.warning(
        "拦截超频评论：IP=%s，分钟计数=%s，小时计数=%s",
        ip_address,
        分钟计数,
        小时计数,
    )
    raise HTTPException(
        status_code=429,
        detail=f"评论提交过于频繁，请 {等待秒数} 秒后再试",
    )


async def 记录评论提交(ip_address: str | None) -> None:
    """评论创建成功后累加该 IP 的分钟与小时计数。"""
    窗口 = 计算评论额度窗口(ip_address or "unknown", datetime.now(timezone.utc))
    await asyncio.gather(
        累加计数器(窗口.分钟键, 过期秒数=窗口.分钟剩余 + 5),
        累加计数器(窗口.小时键, 过期秒数=窗口.小时剩余 + 5),
    )


# ---------------------------------------------------------------------------
# 展示数据构建
# ---------------------------------------------------------------------------


def _构建评论信息(
    评论对象: 评论,
    *,
    liked_map: dict[UUID, bool],
    nickname_map: dict[UUID, str],
    replies: list[评论信息] | None = None,
) -> 评论信息:
    """构建公开评论信息。"""
    return 评论信息(
        id=评论对象.id,
        parent_id=评论对象.parent_id,
        reply_to_id=评论对象.reply_to_id,
        reply_to_nickname=nickname_map.get(评论对象.reply_to_id) if 评论对象.reply_to_id else None,
        nickname=评论对象.nickname,
        avatar=生成评论头像(评论对象.email),
        content=评论对象.content,
        is_admin=评论对象.is_admin,
        status=评论对象.status.value,
        like_count=评论对象.like_count,
        liked=liked_map.get(评论对象.id, False),
        created_at=评论对象.created_at,
        replies=replies or [],
    )


def _构建评论管理信息(
    评论对象: 评论,
    *,
    liked_map: dict[UUID, bool],
    nickname_map: dict[UUID, str],
) -> 评论管理信息:
    """构建后台评论管理信息，管理列表平铺展示，回复恒为空。"""
    return 评论管理信息(
        id=评论对象.id,
        parent_id=评论对象.parent_id,
        reply_to_id=评论对象.reply_to_id,
        reply_to_nickname=nickname_map.get(评论对象.reply_to_id) if 评论对象.reply_to_id else None,
        nickname=评论对象.nickname,
        avatar=生成评论头像(评论对象.email),
        content=评论对象.content,
        is_admin=评论对象.is_admin,
        status=评论对象.status.value,
        like_count=评论对象.like_count,
        liked=liked_map.get(评论对象.id, False),
        created_at=评论对象.created_at,
        replies=[],
        target_path=评论对象.target_path,
        target_title=评论对象.target_title,
        email=评论对象.email,
        ip_address=评论对象.ip_address,
        user_agent=评论对象.user_agent,
        is_deleted=评论对象.is_deleted,
        deleted_at=评论对象.deleted_at,
        updated_at=评论对象.updated_at,
    )


async def _批量访客点赞状态(
    评论ID列表: list[UUID],
    visitor_id: str | None,
) -> dict[UUID, bool]:
    """批量判断当前匿名访客是否已点赞这些评论。"""
    if not 评论ID列表:
        return {}
    if not visitor_id:
        return {评论ID: False for 评论ID in 评论ID列表}
    结果列表 = await asyncio.gather(
        *(包含集合成员(f"like:comment:{评论ID}", visitor_id) for 评论ID in 评论ID列表)
    )
    return dict(zip(评论ID列表, 结果列表))


async def _查询昵称映射(db: AsyncSession, 评论ID集合: set[UUID]) -> dict[UUID, str]:
    """批量查询被回复评论的昵称。"""
    if not 评论ID集合:
        return {}
    结果 = await db.execute(select(评论.id, 评论.nickname).where(评论.id.in_(评论ID集合)))
    return {行[0]: 行[1] for 行 in 结果.all()}


async def 获取评论管理信息(
    db: AsyncSession,
    评论对象: 评论,
    *,
    visitor_id: str | None,
) -> 评论管理信息:
    """构建单条后台评论管理信息。"""
    点赞映射 = await _批量访客点赞状态([评论对象.id], visitor_id)
    昵称映射 = await _查询昵称映射(
        db,
        {评论对象.reply_to_id} if 评论对象.reply_to_id is not None else set(),
    )
    return _构建评论管理信息(评论对象, liked_map=点赞映射, nickname_map=昵称映射)


# ---------------------------------------------------------------------------
# 查询
# ---------------------------------------------------------------------------


async def 获取评论或404(
    db: AsyncSession,
    comment_id: UUID,
    *,
    包含已删除: bool = False,
) -> 评论:
    """按 ID 获取评论，默认排除回收站评论。"""
    query = select(评论).where(评论.id == comment_id)
    if not 包含已删除:
        query = query.where(评论.is_deleted.is_(False))
    评论对象 = (await db.execute(query)).scalar_one_or_none()
    if 评论对象 is None:
        raise HTTPException(status_code=404, detail="评论不存在")
    return 评论对象


async def 获取已删除评论或404(db: AsyncSession, comment_id: UUID) -> 评论:
    """按 ID 获取回收站中的评论。"""
    query = select(评论).where(评论.id == comment_id, 评论.is_deleted.is_(True))
    评论对象 = (await db.execute(query)).scalar_one_or_none()
    if 评论对象 is None:
        raise HTTPException(status_code=404, detail="评论不存在或未被删除")
    return 评论对象


async def 获取可点赞评论或404(db: AsyncSession, comment_id: UUID) -> 评论:
    """获取可点赞的评论：未删除且已通过审核。"""
    query = select(评论).where(
        评论.id == comment_id,
        评论.is_deleted.is_(False),
        评论.status == 评论状态.approved,
    )
    评论对象 = (await db.execute(query)).scalar_one_or_none()
    if 评论对象 is None:
        raise HTTPException(status_code=404, detail="评论不存在")
    return 评论对象


async def 列出评论(
    db: AsyncSession,
    *,
    path: str,
    page: int,
    page_size: int,
    sort: 评论排序字段,
    include_pending: bool,
    当前用户: object | None,
    visitor_id: str | None,
) -> PaginatedResponse[评论信息]:
    """获取公开评论列表，按一级评论分页并附带回复。"""
    是否站长 = 当前用户 is not None
    包含待审核 = 是否站长 and include_pending
    状态列表 = 允许的评论状态(是否站长=是否站长, 包含待审核=包含待审核)

    query = select(评论).where(
        评论.target_path == path,
        评论.is_deleted.is_(False),
        评论.parent_id.is_(None),
        评论.status.in_(状态列表),
    )
    total = (await db.execute(select(func.count()).select_from(query.subquery()))).scalar() or 0

    if sort == "oldest":
        query = query.order_by(评论.created_at.asc(), 评论.id.asc())
    elif sort == "hot":
        query = query.order_by(评论.like_count.desc(), 评论.created_at.desc(), 评论.id.desc())
    else:
        query = query.order_by(评论.created_at.desc(), 评论.id.desc())
    一级评论列表 = (
        await db.execute(
            query.offset((page - 1) * page_size).limit(page_size)
        )
    ).scalars().all()

    一级ID列表 = [评论对象.id for 评论对象 in 一级评论列表]
    回复映射: dict[UUID, list[评论]] = {评论ID: [] for 评论ID in 一级ID列表}
    if 一级ID列表:
        回复列表 = (
            await db.execute(
                select(评论)
                .where(
                    评论.parent_id.in_(一级ID列表),
                    评论.is_deleted.is_(False),
                    评论.status.in_(状态列表),
                )
                .order_by(评论.created_at.asc(), 评论.id.asc())
            )
        ).scalars().all()
        for 回复 in 回复列表:
            所属回复列表 = 回复映射.get(回复.parent_id) if 回复.parent_id else None
            if 所属回复列表 is not None and len(所属回复列表) < 每页回复上限:
                所属回复列表.append(回复)

    全部评论 = list(一级评论列表)
    for 回复列表 in 回复映射.values():
        全部评论.extend(回复列表)

    点赞映射 = await _批量访客点赞状态([评论对象.id for 评论对象 in 全部评论], visitor_id)
    昵称映射 = await _查询昵称映射(
        db,
        {评论对象.reply_to_id for 评论对象 in 全部评论 if 评论对象.reply_to_id is not None},
    )
    评论项列表 = [
        _构建评论信息(
            评论对象,
            liked_map=点赞映射,
            nickname_map=昵称映射,
            replies=[
                _构建评论信息(回复, liked_map=点赞映射, nickname_map=昵称映射, replies=[])
                for 回复 in 回复映射[评论对象.id]
            ],
        )
        for 评论对象 in 一级评论列表
    ]
    logger.debug(
        "评论列表查询：路径=%s，页码=%s，每页=%s，排序=%s，含待审核=%s，匹配=%s",
        path,
        page,
        page_size,
        sort,
        包含待审核,
        total,
    )
    return PaginatedResponse(
        items=评论项列表,
        total=total,
        page=page,
        page_size=page_size,
        pages=math.ceil(total / page_size) if total else 0,
    )


async def _统计后台评论(db: AsyncSession) -> 评论列表统计:
    """统计后台评论状态数量与目标路径分组。"""
    counts = 评论列表统计()
    状态分组 = await db.execute(
        select(评论.is_deleted, 评论.status, func.count()).group_by(评论.is_deleted, 评论.status)
    )
    for 已删除, 状态值, 数量 in 状态分组.all():
        if 已删除:
            counts.trash += 数量
            continue
        counts.total += 数量
        状态键 = 状态值.value if isinstance(状态值, 评论状态) else str(状态值)
        setattr(counts, 状态键, getattr(counts, 状态键) + 数量)

    路径分组 = (
        await db.execute(
            select(评论.target_path, func.count())
            .where(评论.is_deleted.is_(False))
            .group_by(评论.target_path)
            .order_by(func.count().desc(), 评论.target_path.asc())
            .limit(200)
        )
    ).all()
    标题映射: dict[str, str] = {}
    if 路径分组:
        标题结果 = await db.execute(
            select(评论.target_path, 评论.target_title)
            .where(
                评论.target_path.in_([行[0] for 行 in 路径分组]),
                评论.target_title.isnot(None),
                评论.is_deleted.is_(False),
            )
            .distinct(评论.target_path)
            .order_by(评论.target_path.asc(), 评论.created_at.desc())
        )
        标题映射 = {行[0]: 行[1] for 行 in 标题结果.all() if 行[1] is not None}
    counts.paths = [
        评论路径统计(path=路径, title=标题映射.get(路径), count=数量) for 路径, 数量 in 路径分组
    ]
    return counts


async def 列出管理评论(
    db: AsyncSession,
    *,
    page: int,
    page_size: int,
    status: str | None,
    is_deleted: bool,
    path: str | None,
    search: str | None,
    sort_by: Literal["created_at", "like_count", "nickname", "target_title"],
    sort_order: Literal["asc", "desc"],
    visitor_id: str | None,
) -> 评论管理列表响应:
    """获取后台评论管理列表（平铺，一级评论与回复都列出）。"""
    query = select(评论).where(评论.is_deleted.is_(is_deleted))
    if status:
        query = query.where(评论.status == 解析评论状态(status))
    if path:
        query = query.where(评论.target_path == path)
    if search and (关键词 := search.strip()):
        query = query.where(
            or_(
                评论.nickname.icontains(关键词, autoescape=True),
                评论.content.icontains(关键词, autoescape=True),
                评论.email.icontains(关键词, autoescape=True),
            )
        )
    total = (await db.execute(select(func.count()).select_from(query.subquery()))).scalar() or 0

    排序列映射 = {
        "created_at": 评论.created_at,
        "like_count": 评论.like_count,
        "nickname": 中文自然排序(评论.nickname),
        "target_title": 中文自然排序(评论.target_title),
    }
    排序列 = 排序列映射[sort_by]
    排序方向 = 排序列.asc() if sort_order == "asc" else 排序列.desc()
    主键方向 = 评论.id.asc() if sort_order == "asc" else 评论.id.desc()
    评论列表 = (
        await db.execute(
            query.order_by(排序方向.nulls_last(), 主键方向)
            .offset((page - 1) * page_size)
            .limit(page_size)
        )
    ).scalars().all()

    点赞映射 = await _批量访客点赞状态([评论对象.id for 评论对象 in 评论列表], visitor_id)
    昵称映射 = await _查询昵称映射(
        db,
        {评论对象.reply_to_id for 评论对象 in 评论列表 if 评论对象.reply_to_id is not None},
    )
    counts = await _统计后台评论(db)
    logger.debug(
        "后台评论列表查询：回收站=%s，页码=%s，状态=%s，路径=%s，搜索=%s，排序=%s/%s，匹配=%s",
        is_deleted,
        page,
        status,
        path,
        search,
        sort_by,
        sort_order,
        total,
    )
    return 评论管理列表响应(
        items=[
            _构建评论管理信息(评论对象, liked_map=点赞映射, nickname_map=昵称映射)
            for 评论对象 in 评论列表
        ],
        total=total,
        page=page,
        page_size=page_size,
        pages=math.ceil(total / page_size) if total else 0,
        counts=counts,
    )


# ---------------------------------------------------------------------------
# 写入
# ---------------------------------------------------------------------------


def _预留评论推送(评论对象: 评论) -> None:
    """预留评论推送钩子：当前仅记录日志，不发起任何外部请求。"""
    # TODO: 后续接入推送渠道（如邮件、即时消息），在这里按需推送新评论。
    logger.info(
        "预留评论推送",
        extra={
            "comment_id": str(评论对象.id),
            "target_path": 评论对象.target_path,
            "nickname": 评论对象.nickname,
            "is_admin": 评论对象.is_admin,
        },
    )


async def 创建评论(
    db: AsyncSession,
    body: 评论提交,
    *,
    当前用户: object | None,
    request: Request,
) -> 评论提交结果:
    """发表评论：站长直接通过审核，游客按系统设置决定是否待审核。"""
    是否站长 = 当前用户 is not None
    ip_address = request.client.host if request.client else None

    # 反刷额度只约束游客，且只在评论真正创建成功后计数，
    # 因此写错重发、校验失败和被拦截的请求都不会消耗额度。
    if not 是否站长:
        await 校验评论提交额度(ip_address)

    if 是否站长:
        昵称 = await 读取站点作者名(db)
        邮箱 = None
        状态 = 评论状态.approved
    else:
        昵称 = 校验评论昵称(body.nickname)
        邮箱 = body.email
        状态 = 评论状态.pending if await 读取游客评论是否需审核(db) else 评论状态.approved
    内容 = 校验评论内容(body.content)

    # 先校验父评论再判定重复提交，避免用户修正路径后仍被重复内容限制拦截。
    挂载父ID: UUID | None = None
    回复目标ID: UUID | None = None
    if body.parent_id is not None:
        父评论 = await 获取评论或404(db, body.parent_id)
        if 父评论.target_path != body.path:
            raise HTTPException(status_code=400, detail="评论目标路径与父评论不一致")
        挂载父ID, 回复目标ID = 计算回复挂载(
            被回复评论ID=父评论.id,
            被回复评论父ID=父评论.parent_id,
        )

    user_agent = (request.headers.get("user-agent") or "")[:500] or None

    重复内容键 = f"comment:dup:{ip_address or 'unknown'}:{计算内容哈希(内容)}"
    if not await 单次标记键(重复内容键, expire_seconds=600):
        logger.warning("拦截重复评论：IP=%s，路径=%s", ip_address, body.path)
        raise HTTPException(status_code=429, detail="请勿在短时间内重复提交相同内容")

    评论对象 = 评论(
        target_path=body.path,
        target_title=(body.title or "").strip() or None,
        parent_id=挂载父ID,
        reply_to_id=回复目标ID,
        nickname=昵称,
        email=邮箱,
        content=内容,
        is_admin=是否站长,
        status=状态,
        like_count=0,
        ip_address=ip_address,
        user_agent=user_agent,
    )
    db.add(评论对象)
    await db.flush()
    if not 是否站长:
        await 记录评论提交(ip_address)

    logger.info(
        "新评论已创建：%s，路径=%s，站长=%s，状态=%s",
        评论对象.id,
        评论对象.target_path,
        评论对象.is_admin,
        评论对象.status.value,
    )
    _预留评论推送(评论对象)
    return 评论提交结果(
        id=评论对象.id,
        status=评论对象.status.value,
        message="评论已发表" if 评论对象.status == 评论状态.approved else "评论已提交，审核通过后显示",
    )


async def 点赞评论(
    db: AsyncSession,
    comment_id: UUID,
    request: Request,
    response: Response,
) -> 评论点赞信息:
    """点赞评论，基于匿名访客标识去重。"""
    评论对象 = await 获取可点赞评论或404(db, comment_id)
    visitor_id = 确保访客ID(request, response)
    changed = await 单次添加集合成员(f"like:comment:{评论对象.id}", visitor_id)
    if changed:
        评论对象.like_count += 1
        await db.flush()
        logger.info("评论被点赞：%s，当前点赞数=%s", 评论对象.id, 评论对象.like_count)
    return 评论点赞信息(like_count=评论对象.like_count, liked=True, changed=changed)


async def 取消点赞评论(
    db: AsyncSession,
    comment_id: UUID,
    request: Request,
) -> 评论点赞信息:
    """取消点赞评论。"""
    评论对象 = await 获取可点赞评论或404(db, comment_id)
    visitor_id = 获取访客ID(request)
    if not visitor_id:
        return 评论点赞信息(like_count=评论对象.like_count, liked=False, changed=False)

    changed = await 移除集合成员(f"like:comment:{评论对象.id}", visitor_id)
    if changed:
        评论对象.like_count = max(0, 评论对象.like_count - 1)
        await db.flush()
        logger.info("取消评论点赞：%s，当前点赞数=%s", 评论对象.id, 评论对象.like_count)
    return 评论点赞信息(like_count=评论对象.like_count, liked=False, changed=changed)


async def 更新评论状态(
    db: AsyncSession,
    comment_id: UUID,
    status_value: str,
    *,
    visitor_id: str | None,
) -> 评论管理信息:
    """后台修改评论审核状态。"""
    评论对象 = await 获取评论或404(db, comment_id)
    评论对象.status = 解析评论状态(status_value)
    await db.flush()
    logger.info("评论状态已更新：%s，状态=%s", 评论对象.id, 评论对象.status.value)
    return await 获取评论管理信息(db, 评论对象, visitor_id=visitor_id)


async def 回复评论(
    db: AsyncSession,
    comment_id: UUID,
    content: str,
    *,
    request: Request,
    visitor_id: str | None,
) -> 评论管理信息:
    """站长以管理员身份回复指定评论。"""
    目标评论 = await 获取评论或404(db, comment_id)
    内容 = 规范化评论正文(content)
    挂载父ID, 回复目标ID = 计算回复挂载(
        被回复评论ID=目标评论.id,
        被回复评论父ID=目标评论.parent_id,
    )
    昵称 = await 读取站点作者名(db)
    回复对象 = 评论(
        target_path=目标评论.target_path,
        target_title=目标评论.target_title,
        parent_id=挂载父ID,
        reply_to_id=回复目标ID,
        nickname=昵称,
        email=None,
        content=内容,
        is_admin=True,
        status=评论状态.approved,
        like_count=0,
        ip_address=request.client.host if request.client else None,
        user_agent=(request.headers.get("user-agent") or "")[:500] or None,
    )
    db.add(回复对象)
    await db.flush()
    logger.info(
        "站长回复已创建：%s，目标评论=%s，路径=%s",
        回复对象.id,
        目标评论.id,
        回复对象.target_path,
    )
    _预留评论推送(回复对象)
    return await 获取评论管理信息(db, 回复对象, visitor_id=visitor_id)


async def 删除评论(db: AsyncSession, comment_id: UUID, *, permanent: bool) -> None:
    """删除评论：默认软删除，永久删除时由数据库级联清理回复。"""
    if permanent:
        评论对象 = await 获取评论或404(db, comment_id, 包含已删除=True)
        await db.delete(评论对象)
        await db.flush()
        logger.info("评论已彻底删除：%s", comment_id)
        return

    评论对象 = await 获取评论或404(db, comment_id)
    评论对象.is_deleted = True
    评论对象.deleted_at = datetime.now(timezone.utc)
    await db.flush()
    logger.info("评论已移入回收站：%s", comment_id)


async def 恢复评论(
    db: AsyncSession,
    comment_id: UUID,
    *,
    visitor_id: str | None,
) -> 评论管理信息:
    """从回收站恢复评论。"""
    评论对象 = await 获取已删除评论或404(db, comment_id)
    评论对象.is_deleted = False
    评论对象.deleted_at = None
    await db.flush()
    logger.info("评论已从回收站恢复：%s", comment_id)
    return await 获取评论管理信息(db, 评论对象, visitor_id=visitor_id)


async def 批量操作评论(
    db: AsyncSession,
    评论ID列表: list[UUID],
    action: Literal["approve", "reject", "delete"],
) -> dict[str, int]:
    """批量通过、拒绝或删除评论（仅处理未删除的评论）。"""
    条件 = (评论.id.in_(评论ID列表), 评论.is_deleted.is_(False))
    if action == "delete":
        语句 = (
            update(评论)
            .where(*条件)
            .values(is_deleted=True, deleted_at=datetime.now(timezone.utc))
        )
    else:
        新状态 = 评论状态.approved if action == "approve" else 评论状态.rejected
        语句 = update(评论).where(*条件).values(status=新状态)

    结果 = await db.execute(语句)
    await db.flush()
    更新行数 = cast(CursorResult, 结果).rowcount
    updated = 更新行数 or 0
    logger.info("批量处理评论：动作=%s，请求数=%s，实际更新=%s", action, len(评论ID列表), updated)
    return {"updated": updated}
