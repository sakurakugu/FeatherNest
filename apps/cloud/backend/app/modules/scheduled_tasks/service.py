"""任务配置、入队和执行记录查询。"""

from uuid import UUID
from pathlib import Path

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.notifications.models import 推送渠道
from app.modules.notifications.service import _加密配置, _解密配置
from app.modules.scheduled_tasks.models import 定时任务, 任务运行
from app.modules.scheduled_tasks.schemas import 下次执行时间, 任务配置, 任务信息
from app.shared.db.timestamps import utcnow
from app.core.config import settings

活跃状态 = ("queued", "running")


def 任务响应(task: 定时任务) -> 任务信息:
    return 任务信息.model_validate({
        **{key: getattr(task, key) for key in 任务信息.model_fields if key != "environment_keys"},
        "environment_keys": sorted(_解密配置(task.environment_ciphertext)),
    })


async def 获取任务(db: AsyncSession, task_id: UUID) -> 定时任务:
    task = (await db.execute(select(定时任务).where(定时任务.id == task_id).with_for_update())).scalar_one_or_none()
    if task is None:
        raise HTTPException(404, "任务不存在")
    return task


async def 保存任务(db: AsyncSession, body: 任务配置, task_id: UUID | None = None) -> 定时任务:
    task = await 获取任务(db, task_id) if task_id else 定时任务()
    ids = list(dict.fromkeys(str(value) for value in body.channel_ids))
    if ids:
        channels = (await db.execute(select(推送渠道.id).where(推送渠道.id.in_(body.channel_ids)))).scalars().all()
        if len(channels) != len(ids):
            raise HTTPException(400, "选择的通知渠道不存在")
    try:
        next_run = 下次执行时间(body.cron, body.timezone)
    except (ValueError, OverflowError):
        raise HTTPException(400, "Cron 在未来五年内没有有效执行时间") from None
    reschedule = not task_id or (task.cron, task.timezone, task.enabled) != (body.cron, body.timezone, body.enabled)
    for key, value in body.model_dump(exclude={"environment", "channel_ids"}).items():
        setattr(task, key, value)
    task.channel_ids = ids
    if body.environment is not None or not task_id:
        task.environment_ciphertext = _加密配置(body.environment or {})
    if reschedule:
        task.next_run_at = next_run if body.enabled else None
    db.add(task)
    await db.flush()
    extension = {"python": ".py", "node": ".cjs", "shell": ".sh"}[task.runtime]
    script_path = Path(settings.SCHEDULED_TASKS_DIR).resolve() / "files" / str(task.id) / f"main{extension}"
    script_path.parent.mkdir(parents=True, exist_ok=True)
    script_path.write_text(task.script.replace("\r\n", "\n"), encoding="utf-8")
    return task


async def 加入队列(db: AsyncSession, task: 定时任务, trigger: str) -> 任务运行:
    active = (await db.execute(select(任务运行.id).where(任务运行.task_id == task.id, 任务运行.status.in_(活跃状态)))).first()
    if active:
        raise HTTPException(409, "该任务正在排队或执行中")
    run = 任务运行(task_id=task.id, task_name=task.name, trigger=trigger, snapshot={
        "runtime": task.runtime, "script": task.script,
        "environment_ciphertext": task.environment_ciphertext,
        "notify_on": task.notify_on, "send_mode": task.send_mode, "channel_ids": task.channel_ids,
    })
    db.add(run)
    await db.flush()
    return run


async def 获取运行(db: AsyncSession, run_id: UUID) -> 任务运行:
    run = await db.get(任务运行, run_id)
    if run is None:
        raise HTTPException(404, "运行记录不存在")
    return run


async def 停止运行(db: AsyncSession, run_id: UUID) -> 任务运行:
    run = (await db.execute(select(任务运行).where(任务运行.id == run_id).with_for_update())).scalar_one_or_none()
    if run is None:
        raise HTTPException(404, "运行记录不存在")
    if run.status in 活跃状态:
        run.cancel_requested = True
        if run.status == "queued":
            run.status = "cancelled"
            run.finished_at = utcnow()
    return run
