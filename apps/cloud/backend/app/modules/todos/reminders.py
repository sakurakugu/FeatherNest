"""按业务时区扫描提醒规则，按待办和实际触发时刻持久化投递进度。"""

import asyncio
from datetime import datetime, time, timedelta, timezone
from uuid import UUID

from sqlalchemy import or_, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.notifications.models import 手机投递, 推送渠道, 推送记录
from app.modules.notifications.service import 按模式发送
from app.shared.db.session import async_session_factory
from app.shared.db.timestamps import utcnow
from app.shared.kernel.logger import get_logger
from app.utils.uuid import generate_uuid7

from .models import Todo, TodoReminder, TodoReminderSettings, TodoStatus
from .schemas import ReminderRule, ReminderSettings
from .service import _local_timezone, _to_local, _该日重复是否活跃, 校验提醒渠道

logger = get_logger("feathernest.todos.reminders")
重试间隔 = (1, 3, 5)
领取有效期 = timedelta(minutes=3)


async def 读取设置(db: AsyncSession) -> ReminderSettings:
    record = await db.get(TodoReminderSettings, 1)
    if record:
        return ReminderSettings.model_validate(record.config)
    phone = await db.scalar(select(推送渠道.id).where(推送渠道.provider == "phone"))
    return ReminderSettings(
        enabled=True, default_offset_minutes=10, date_only_time="09:00",
        channel_ids=[phone] if phone else [], send_mode="parallel", grace_minutes=30, max_retries=3,
    )


async def 保存设置(db: AsyncSession, body: ReminderSettings) -> None:
    await 校验提醒渠道(db, body.channel_ids)
    payload = body.model_dump(mode="json")
    await db.execute(insert(TodoReminderSettings).values(id=1, config=payload).on_conflict_do_update(
        index_elements=[TodoReminderSettings.id], set_={"config": payload},
    ))
    logger.info("已设置待办提醒 启用=%s 渠道数=%d", body.enabled, len(body.channel_ids))


def 到期提醒(todo: Todo, config: ReminderSettings, now: datetime) -> dict[datetime, str]:
    """从补发窗口反推目标日，提前一天的提醒也能命中下一周期。"""
    if todo.is_deleted or not config.enabled:
        return {}
    earliest = now - timedelta(minutes=config.grace_minutes)
    rules = todo.reminders
    if rules is None:
        minutes = 0 if todo.end_date_only else config.default_offset_minutes
        rules = [{"trigger_type": "end", "offset_minutes": minutes}]
    due: dict[datetime, str] = {}
    repeats = todo.recurrence_type != "none" and todo.recurrence_count != 0
    for raw in rules:
        rule = ReminderRule.model_validate(raw)
        if rule.remind_at is not None:
            active = todo.status == TodoStatus.todo or (todo.progress_reset_at and todo.progress_reset_at <= now)
            if active and earliest <= rule.remind_at <= now:
                due[rule.remind_at] = "指定时间提醒"
            continue
        start = rule.trigger_type == "start"
        base = todo.start_date if start else todo.end_date
        if base is None:
            continue
        local = _to_local(base)
        date_only = todo.start_date_only if start else todo.end_date_only
        clock = time.fromisoformat(config.date_only_time) if date_only else local.time()
        offset = timedelta(minutes=rule.offset_minutes)
        day = _to_local(earliest + offset).date()
        last = _to_local(now + offset).date()
        for index in range((last - day).days + 1):
            target_day = day + timedelta(days=index)
            if repeats:
                if todo.end_date and target_day > _to_local(todo.end_date).date():
                    continue
                if not _该日重复是否活跃(todo, target_day):
                    continue
            elif target_day != local.date():
                continue
            target = datetime.combine(target_day, clock, tzinfo=_local_timezone())
            if todo.status == TodoStatus.done and (not todo.progress_reset_at or target < todo.progress_reset_at):
                continue
            trigger = target.astimezone(timezone.utc) - offset
            if earliest <= trigger <= now:
                label = "开始" if start else "截止"
                display = target.strftime("%m月%d日" if date_only else "%m月%d日 %H:%M")
                due[trigger] = f"{label}{'日期' if date_only else '时间'}：{display}"
    return due


async def _恢复投递结果(db: AsyncSession, row: TodoReminder) -> None:
    """服务中断时，沿用已提交的渠道结果和已经入队的手机广播。"""
    history = await db.get(推送记录, row.history_id)
    if not history:
        return
    succeeded = set(row.succeeded)
    succeeded.update(item["channel_id"] for item in history.results if item["success"])
    if not history.finished_at:
        broadcast = await db.scalar(select(手机投递.position).where(
            手机投递.history_id == row.history_id, 手机投递.target.is_(None),
        ))
        if broadcast is not None:
            phone = await db.scalar(select(推送渠道.id).where(推送渠道.provider == "phone"))
            succeeded.add(str(phone))
    row.succeeded = sorted(succeeded)


def _更新结果(row: TodoReminder, config: ReminderSettings, targets: list[UUID], now: datetime) -> None:
    row.next_retry_at = None
    if (config.send_mode == "sequential" and row.succeeded) or all(str(cid) in row.succeeded for cid in targets):
        row.status = "sent"
        row.sent_at = now
        return
    row.status = "failed"
    if row.retry_count < config.max_retries:
        retry_at = now + timedelta(minutes=重试间隔[row.retry_count])
        if retry_at <= row.remind_at + timedelta(minutes=config.grace_minutes):
            row.status = "pending"
            row.next_retry_at = retry_at
    logger.warning("待办提醒投递未完成 待办=%s 状态=%s 下次重试=%s", row.todo_id, row.status, row.next_retry_at)


async def _投递(todo_id: UUID, trigger: datetime) -> None:
    async with async_session_factory() as db:
        # 以待办行锁串行领取，同一事务提交领取状态和推送正文后再访问外部渠道。
        todo = await db.scalar(select(Todo).where(Todo.id == todo_id).with_for_update(skip_locked=True))
        if not todo:
            return
        config = await 读取设置(db)
        now = utcnow()
        detail = 到期提醒(todo, config, now).get(trigger)
        if not detail:
            return
        key = (todo_id, trigger)
        row = await db.get(TodoReminder, key, with_for_update=True)
        if row and row.status in ("sent", "failed"):
            return
        ids = config.channel_ids
        if todo.reminder_channel_ids is not None:
            ids = [UUID(value) for value in todo.reminder_channel_ids]
        enabled = set(await db.scalars(select(推送渠道.id).where(推送渠道.id.in_(ids), 推送渠道.enabled.is_(True))))
        targets = [cid for cid in ids if cid in enabled]
        if not targets:
            return
        if row is None:
            row = TodoReminder(todo_id=todo_id, remind_at=trigger, succeeded=[], retry_count=0)
            db.add(row)
        elif row.status == "sending" and row.claimed_at + 领取有效期 <= now:
            await _恢复投递结果(db, row)
            _更新结果(row, config, targets, now)
            await db.commit()
            return
        elif row.status == "pending" and row.next_retry_at and row.next_retry_at <= now:
            if row.retry_count >= config.max_retries:
                row.status = "failed"
                await db.commit()
                return
            row.retry_count += 1
        else:
            return
        remaining = [cid for cid in targets if str(cid) not in row.succeeded]
        if not remaining or (config.send_mode == "sequential" and row.succeeded):
            _更新结果(row, config, targets, now)
            await db.commit()
            return
        history_id = generate_uuid7()
        row.history_id = history_id
        row.status = "sending"
        row.claimed_at = now
        row.next_retry_at = None
        logger.info("发送待办提醒 待办=%s 触发=%s 重试=%d", todo_id, trigger, row.retry_count)
        results = await 按模式发送(
            db, remaining, config.send_mode, "待办提醒", f"{todo.title}\n{detail}",
            icon="todo", source="待办提醒", history_id=history_id,
        )
    async with async_session_factory.begin() as db:
        row = await db.get(TodoReminder, key, with_for_update=True)
        if row and row.history_id == history_id and row.status == "sending":
            row.succeeded = row.succeeded + [str(item.channel_id) for item in results if item.success]
            _更新结果(row, config, targets, utcnow())


async def 扫描待办提醒() -> None:
    async with async_session_factory() as db:
        config = await 读取设置(db)
        if not config.enabled:
            return
        now = utcnow()
        todos = await db.scalars(select(Todo).where(
            Todo.is_deleted.is_(False),
            or_(Todo.status == TodoStatus.todo, Todo.progress_reset_at.is_not(None)),
            or_(Todo.reminders != [], Todo.reminders.is_(None) & Todo.end_date.is_not(None)),
        ))
        candidates: list[tuple[UUID, datetime]] = []
        for todo in todos:
            try:
                candidates.extend((todo.id, trigger) for trigger in 到期提醒(todo, config, now))
            except Exception:
                logger.exception("计算待办提醒失败 待办=%s", todo.id)
    for todo_id, trigger in candidates:
        try:
            await _投递(todo_id, trigger)
        except Exception:
            logger.exception("发送待办提醒异常 待办=%s", todo_id)


async def 待办提醒循环() -> None:
    logger.info("待办提醒已启动，每 30 秒扫描一次")
    while True:
        try:
            await 扫描待办提醒()
        except Exception:
            logger.exception("扫描待办提醒失败")
        await asyncio.sleep(30)
