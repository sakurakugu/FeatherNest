"""应用生命周期管理。"""

from __future__ import annotations

import asyncio
from contextlib import asynccontextmanager, suppress

from app.modules.files.git_store import 后台归档

from sqlalchemy import text

from app.core.redis import close_redis
from app.shared.kernel.config import settings
from app.mcp.server import 启动MCP会话管理器, 停止MCP会话管理器
from app.modules.friend_links.daily import 启动友链每日任务, 停止友链每日任务
from app.modules.files.s3_tasks import 启动S3后台任务, 停止S3后台任务
from app.modules.files.system_folders import 确保系统分类文件夹
from app.modules.files.trash import 启动文件回收站自动清理, 停止文件回收站自动清理
from app.modules.system.service import 启动系统状态采样, 停止系统状态采样
from app.modules.system.ssg import 启动SSG定时任务, 停止SSG定时任务
from app.modules.scheduled_tasks.scheduler import 启动定时任务, 停止定时任务
from app.modules.notifications.service import 确保手机渠道
from app.modules.notifications.history import 定期清理推送记录
from app.modules.todos.reminders import 待办提醒循环
from app.modules.users.seed import 首次创建用户
from app.shared.db.session import async_session_factory, engine
from app.shared.storage.client import 确保存储桶存在


@asynccontextmanager
async def lifespan(_app):
    """处理应用启动和关闭时的资源初始化与清理。"""
    settings.校验生产安全配置()
    async with engine.begin() as conn:
        await conn.execute(text("SELECT 1"))

    确保存储桶存在()

    async with async_session_factory() as session:
        await 首次创建用户(session)
        await 确保系统分类文件夹(session)
        await 确保手机渠道(session)
        await session.commit()

    await 启动系统状态采样()
    await 启动文件回收站自动清理()
    启动S3后台任务()
    await 启动MCP会话管理器()
    启动友链每日任务()
    启动定时任务()
    启动SSG定时任务()

    reminder_task = asyncio.create_task(待办提醒循环())
    git_task = asyncio.create_task(后台归档())
    history_task = asyncio.create_task(定期清理推送记录())
    try:
        yield
    finally:
        reminder_task.cancel()
        with suppress(asyncio.CancelledError):
            await reminder_task
        history_task.cancel()
        git_task.cancel()
        with suppress(asyncio.CancelledError):
            await history_task
        with suppress(asyncio.CancelledError):
            await git_task

    await 停止SSG定时任务()
    await 停止定时任务()
    await 停止友链每日任务()
    await 停止MCP会话管理器()
    await 停止S3后台任务()
    await 停止文件回收站自动清理()
    await 停止系统状态采样()
    await engine.dispose()
    await close_redis()
