"""友链汇总的渠道顺序、发送模式与补发记录。"""

import logging
from datetime import date
from uuid import UUID

from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.friend_links.models import 友链通知渠道, 友链通知待发
from app.modules.notifications.models import 推送渠道
from app.modules.notifications.service import 按模式发送
from app.modules.system.models import 系统设置

logger = logging.getLogger(__name__)
模式设置键 = "friend_link_send_mode"


async def 读取友链渠道(db: AsyncSession) -> dict:
    mode = await db.get(系统设置, 模式设置键)
    rows = (await db.scalars(select(友链通知渠道).order_by(友链通知渠道.position))).all()
    defaults = sorted((r.default_position, r.channel_id) for r in rows if r.default_position is not None)
    return {
        "send_mode": mode.str_value if mode else "parallel",
        "channel_ids": [r.channel_id for r in rows],
        "default_channel_ids": [channel_id for _, channel_id in defaults],
    }


async def 写入友链渠道(db: AsyncSession, ids: list[UUID], defaults: list[UUID], mode: str) -> None:
    await db.merge(系统设置(key=模式设置键, str_value=mode))
    await db.execute(delete(友链通知渠道))
    positions = {value: index for index, value in enumerate(defaults)}
    db.add_all([
        友链通知渠道(channel_id=value, position=index, default_position=positions.get(value))
        for index, value in enumerate(ids)
    ])
    logger.info("已保存友链推送模式 mode=%s defaults=%d", mode, len(defaults))


async def 生成汇总通知(db: AsyncSession, day: date, lines: list[str]) -> list[UUID]:
    config = await 读取友链渠道(db)
    ids = config["default_channel_ids"]
    enabled = set(await db.scalars(select(推送渠道.id).where(推送渠道.id.in_(ids), 推送渠道.enabled.is_(True))))
    targets = [value for value in ids if value in enabled]
    if lines:
        db.add_all([
            友链通知待发(day=day, channel_id=value, send_mode=config["send_mode"], content="\n".join(lines))
            for value in targets
        ])
    return targets


async def 发送待发汇总(db: AsyncSession, day: date, targets: list[UUID]) -> None:
    if not targets:
        return
    rows = (await db.scalars(select(友链通知待发).where(
        友链通知待发.day <= day, 友链通知待发.sent.is_(False),
    ).order_by(友链通知待发.day))).all()
    # 每天的内容相同。仅合并模式和待发渠道均一致的日期，避免向已成功的渠道重复补发。
    days: dict[date, dict[UUID, 友链通知待发]] = {}
    for row in rows:
        days.setdefault(row.day, {})[row.channel_id] = row
    groups: dict[tuple[str, tuple[UUID, ...]], list[date]] = {}
    for when, pending in days.items():
        ids = tuple(value for value in targets if value in pending)
        if ids:
            groups.setdefault((pending[ids[0]].send_mode, ids), []).append(when)
    for (mode, ids), dates in groups.items():
        content = "\n\n".join(f"{when}：\n{days[when][ids[0]].content}" for when in dates)
        results = await 按模式发送(db, list(ids), mode, "友链每日汇总", content, source="友链汇总")
        succeeded = {item.channel_id for item in results if item.success}
        for when in dates:
            for row in days[when].values():
                # 串行成功即完成当天整条通知，包括曾失败、未尝试或暂时停用的渠道。
                if row.channel_id in succeeded or (mode == "sequential" and succeeded):
                    row.sent = True
        await db.commit()
        if not succeeded or (mode == "parallel" and len(succeeded) < len(ids)):
            logger.warning("友链汇总有待补发消息 mode=%s days=%s", mode, dates)
