"""通过 PostgreSQL 会话锁选出单个调度器，逾期计划仅合并执行一次。"""

import asyncio
import logging

from fastapi import HTTPException
from sqlalchemy import select, text, update

from app.modules.scheduled_tasks.models import 定时任务, 任务运行
from app.modules.scheduled_tasks.runner import 执行脚本, 发送结果通知
from app.modules.scheduled_tasks.schemas import 下次执行时间
from app.modules.scheduled_tasks.service import 加入队列
from app.shared.db.session import async_session_factory, engine
from app.shared.db.timestamps import utcnow

logger = logging.getLogger(__name__)
调度任务: asyncio.Task | None = None
调度锁 = 779328402
最大并发 = 4


async def 调度一次(执行中: set[asyncio.Task]) -> None:
    now = utcnow()
    async with async_session_factory() as db:
        tasks = (await db.execute(select(定时任务).where(定时任务.enabled.is_(True), 定时任务.next_run_at <= now)
                                  .with_for_update(skip_locked=True))).scalars().all()
        for task in tasks:
            try:
                task.next_run_at = 下次执行时间(task.cron, task.timezone, now)
            except (ValueError, OverflowError):
                task.enabled, task.next_run_at = False, None
                logger.error("定时任务没有后续执行时间，已停用：任务=%s", task.id)
                continue
            try:
                await 加入队列(db, task, "schedule")
            except HTTPException as exc:
                if exc.status_code != 409:
                    raise
                logger.info("跳过重叠的定时执行：任务=%s", task.id)
        await db.commit()
    capacity = 最大并发 - len(执行中)
    if capacity <= 0:
        return
    async with async_session_factory() as db:
        runs = (await db.execute(select(任务运行).where(任务运行.status == "queued")
                                .order_by(任务运行.created_at).limit(capacity).with_for_update())).scalars().all()
        ids = []
        for run in runs:
            run.status, run.started_at = "running", now
            ids.append(run.id)
        await db.commit()
    for run_id in ids:
        execution = asyncio.create_task(执行脚本(run_id))
        执行中.add(execution)
        execution.add_done_callback(执行中.discard)


async def _循环() -> None:
    while True:
        执行中: set[asyncio.Task] = set()
        try:
            # 独占连接持有会话锁，不能把带锁连接归还连接池。
            async with engine.connect() as connection:
                locked: bool = (await connection.execute(text("SELECT pg_try_advisory_lock(:key)"), {"key": 调度锁})).scalar_one()
                await connection.commit()
                if not locked:
                    await asyncio.sleep(2)
                    continue
                logger.info("定时任务调度器已取得主锁")
                try:
                    async with async_session_factory() as db:
                        ids = (await db.execute(update(任务运行).where(任务运行.status == "running")
                                                .values(status="interrupted", finished_at=utcnow(), error="上次调度进程异常退出，运行已中断")
                                                .returning(任务运行.id))).scalars().all()
                        await db.commit()
                    for run_id in ids:
                        await 发送结果通知(run_id)
                    while True:
                        await connection.execute(text("SELECT 1"))
                        await connection.commit()
                        await 调度一次(执行中)
                        await asyncio.sleep(1)
                finally:
                    for task in 执行中:
                        task.cancel()
                    await asyncio.gather(*list(执行中), return_exceptions=True)
                    # 连接失效时不能自动重连后继续假定持锁。
                    if not connection.invalidated:
                        await connection.rollback()
                        await connection.execute(text("SELECT pg_advisory_unlock(:key)"), {"key": 调度锁})
                        await connection.commit()
        except asyncio.CancelledError:
            raise
        except Exception:
            logger.exception("定时任务调度异常，稍后重新竞争主锁")
            await asyncio.sleep(2)


def 启动定时任务() -> None:
    global 调度任务
    调度任务 = asyncio.create_task(_循环())


async def 停止定时任务() -> None:
    global 调度任务
    if 调度任务:
        调度任务.cancel()
        await asyncio.gather(调度任务, return_exceptions=True)
        调度任务 = None
