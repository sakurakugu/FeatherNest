"""每日检查友链并汇总通知。"""
from __future__ import annotations
import asyncio
import logging
from datetime import datetime
from zoneinfo import ZoneInfo

from sqlalchemy import select, text
from app.modules.friend_links.backlink import 检测回链
from app.modules.friend_links.models import 友链, 友链状态
from app.modules.friend_links.notifications import 生成汇总通知, 发送待发汇总
from app.shared.db.session import async_session_factory

logger = logging.getLogger(__name__)
时区 = ZoneInfo("Asia/Shanghai")
任务: asyncio.Task | None = None

async def 每日处理():
    now = datetime.now(时区)
    if now.hour < 21:
        return
    day = now.date()
    async with async_session_factory() as db:
        locked = (await db.execute(text("SELECT pg_try_advisory_xact_lock(779328401)"))).scalar_one()
        if not locked:
            return
        exists = (await db.execute(text("SELECT 1 FROM friend_link_daily_jobs WHERE day = :day"), {"day": day})).scalar_one_or_none()
        if exists:
            return
        links = (await db.execute(select(友链).where(友链.is_deleted.is_(False), 友链.backlink_url.is_not(None), 友链.status.in_([友链状态.pending, 友链状态.approved])).with_for_update())).scalars().all()
        for link in links:
            if link.backlink_checked_on == day:
                continue
            result = await 检测回链(link.url, link.backlink_url)
            link.backlink_checked_on = day
            if result is True:
                link.backlink_missing_days = 0
                if link.status == 友链状态.pending:
                    link.backlink_days += 1
                    if link.backlink_days >= 30:
                        link.status = 友链状态.approved
                        link.is_auto_exchange = True
                        link.auto_approved_on = day
            elif result is False:
                link.backlink_days = 0
                link.backlink_missing_days += 1
                if link.status == 友链状态.approved and link.is_auto_exchange and link.backlink_missing_days >= 3:
                    link.status = 友链状态.pending
                    link.is_auto_exchange = False
        await db.flush()
        pending = (await db.execute(select(友链).where(友链.is_deleted.is_(False), 友链.status == 友链状态.pending))).scalars().all()
        approved = (await db.execute(select(友链).where(友链.is_deleted.is_(False), 友链.auto_approved_on == day))).scalars().all()
        lines = []
        if pending:
            lines.append(f"待审核 {len(pending)} 项：" + "、".join(x.name for x in pending[:20]))
        if approved:
            lines.append(f"今日自动通过 {len(approved)} 项：" + "、".join(x.name for x in approved[:20]))
        targets = await 生成汇总通知(db, day, lines)
        await db.execute(text("INSERT INTO friend_link_daily_jobs(day) VALUES (:day)"), {"day": day})
        await db.commit()
        await 发送待发汇总(db, day, targets)


async def _循环():
    while True:
        try:
            await 每日处理()
        except Exception:
            logger.exception("友链每日任务失败")
        await asyncio.sleep(60)

def 启动友链每日任务():
    global 任务
    任务 = asyncio.create_task(_循环())

async def 停止友链每日任务():
    global 任务
    if 任务:
        任务.cancel()
        try:
            await 任务
        except asyncio.CancelledError:
            pass
        任务 = None
