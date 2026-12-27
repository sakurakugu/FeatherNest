"""推送记录查询、重发与过期清理。"""

import asyncio
from datetime import timedelta
from typing import cast
from uuid import UUID

from fastapi import HTTPException
from sqlalchemy import delete, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import defer

from app.modules.notifications.models import 推送令牌, 推送记录, 推送结果等待期
from app.modules.notifications.schemas import 手机图标, 推送文本类型, 推送结果项
from app.modules.notifications.service import 按模式发送
from app.shared.db.session import async_session_factory
from app.shared.db.timestamps import utcnow
from app.shared.kernel.logger import get_logger

logger = get_logger("feathernest.notifications.history")
记录保留期 = timedelta(days=7)


async def 列出记录(db: AsyncSession, page: int, size: int, keyword: str) -> dict:
    query = select(推送记录).where(推送记录.created_at >= utcnow() - 记录保留期)
    if keyword := keyword.strip():
        query = query.where(or_(
            推送记录.title.icontains(keyword, autoescape=True),
            推送记录.content.icontains(keyword, autoescape=True),
            推送记录.token_name.icontains(keyword, autoescape=True),
        ))
    total = await db.scalar(query.with_only_columns(func.count()).select_from(推送记录))
    rows = await db.scalars(query.options(defer(推送记录.content)).order_by(
        推送记录.created_at.desc(), 推送记录.id.desc(),
    ).offset((page - 1) * size).limit(size))
    return {"items": rows.all(), "total": total}


async def 读取记录(db: AsyncSession, record_id: UUID, *, lock: bool = False) -> 推送记录:
    query = select(推送记录).where(推送记录.id == record_id, 推送记录.created_at >= utcnow() - 记录保留期)
    record = await db.scalar(query.with_for_update() if lock else query)
    if record is None:
        raise HTTPException(404, "推送记录不存在或已过期")
    return record


async def 重发记录(db: AsyncSession, record_id: UUID) -> list[推送结果项]:
    record = await 读取记录(db, record_id, lock=True)
    pending = await db.scalar(select(推送记录.id).where(
        推送记录.resend_of == record_id, 推送记录.finished_at.is_(None),
        推送记录.created_at >= utcnow() - 推送结果等待期,
    ).limit(1))
    if (record.finished_at is None and not record.interrupted) or pending:
        raise HTTPException(409, "该消息正在发送中")
    ids = [UUID(channel["id"]) for channel in record.channels]
    if record.token_id:
        token = await db.get(推送令牌, record.token_id)
        if not token or not token.enabled or not set(map(str, ids)).issubset(token.channel_ids):
            raise HTTPException(409, "原令牌已删除、已停用或渠道权限已变更")
    return await 按模式发送(
        db, ids, record.send_mode, record.title, record.content, cast(推送文本类型, record.content_type),
        icon=cast(手机图标 | None, record.icon), source="手动重发", resend_of=record.id,
        token_id=record.token_id, token_name=record.token_name,
    )


async def 清理过期记录(db: AsyncSession) -> None:
    await db.execute(delete(推送记录).where(推送记录.created_at < utcnow() - 记录保留期))


async def 定期清理推送记录() -> None:
    while True:
        try:
            async with async_session_factory.begin() as db:
                await 清理过期记录(db)
        except Exception:
            logger.exception("清理推送记录失败")
        await asyncio.sleep(3600)
