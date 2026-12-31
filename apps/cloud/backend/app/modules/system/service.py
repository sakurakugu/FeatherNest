"""后台管理服务。"""

from __future__ import annotations

import asyncio
from datetime import datetime, timezone
import logging
import time

import psutil
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.system.health import 获取健康检查
from app.modules.system.monitoring import 获取系统运行时快照
from app.modules.system.models import (
    DEFAULT_SITE_AUTHOR,
    DEFAULT_SSG_SCHEDULE_INTERVAL_MINUTES,
    SSG_UPDATE_MODE_ON_PUBLISH,
    SSG_UPDATE_MODES,
    SYSTEM_SETTING_AI_CHAT_ENABLED,
    SYSTEM_SETTING_COMMENTS_ENABLED,
    SYSTEM_SETTING_COMMENTS_HIDDEN,
    SYSTEM_SETTING_COMMENTS_REQUIRE_APPROVAL,
    SYSTEM_SETTING_FEED_SHOW_UNPUBLISHED,
    SYSTEM_SETTING_SSG_SCHEDULE_INTERVAL_MINUTES,
    SYSTEM_SETTING_SITE_AUTHOR,
    SYSTEM_SETTING_SSG_UPDATE_MODE,
    SYSTEM_SETTING_TOOLS_ENABLED,
    系统设置,
)
from app.modules.system.schemas import 公开系统设置信息, 系统设置信息, 系统设置更新, 系统状态

psutil.cpu_percent(interval=None)

logger = logging.getLogger(__name__)
_cached_status: 系统状态 | None = None
_cached_at = 0.0
_cache_lock = asyncio.Lock()
_sampling_task: asyncio.Task[None] | None = None
_STATUS_SAMPLING_INTERVAL_SECONDS = 15.0
_STATUS_STALE_SECONDS = 45.0
系统设置默认更新时间 = datetime(1970, 1, 1, tzinfo=timezone.utc)
系统设置全部键 = (
    SYSTEM_SETTING_SITE_AUTHOR,
    SYSTEM_SETTING_COMMENTS_ENABLED,
    SYSTEM_SETTING_COMMENTS_HIDDEN,
    SYSTEM_SETTING_COMMENTS_REQUIRE_APPROVAL,
    SYSTEM_SETTING_TOOLS_ENABLED,
    SYSTEM_SETTING_AI_CHAT_ENABLED,
    SYSTEM_SETTING_FEED_SHOW_UNPUBLISHED,
    SYSTEM_SETTING_SSG_UPDATE_MODE,
    SYSTEM_SETTING_SSG_SCHEDULE_INTERVAL_MINUTES,
)


async def _set_bool_setting(db: AsyncSession, key: str, value: bool) -> None:
    """写入布尔设置。"""
    setting = await db.get(系统设置, key)
    if setting is None:
        setting = 系统设置(key=key, bool_value=value, str_value=None)
        db.add(setting)
    else:
        setting.bool_value = value
    await db.flush()


# 清理站点作者名文本，空值回退到默认值。
def _解析站点作者名(raw: str | None) -> str:
    文本 = (raw or "").strip()
    return 文本 or DEFAULT_SITE_AUTHOR


async def _set_str_setting(db: AsyncSession, key: str, value: str) -> None:
    """写入字符串设置。"""
    setting = await db.get(系统设置, key)
    if setting is None:
        setting = 系统设置(key=key, bool_value=None, str_value=value)
        db.add(setting)
    else:
        setting.str_value = value
    await db.flush()


def _解析SSG更新模式(raw: str | None) -> str:
    """解析 SSG 更新模式，非法或缺失值回退为发布后触发。"""
    if raw in SSG_UPDATE_MODES:
        return raw
    return SSG_UPDATE_MODE_ON_PUBLISH


def _解析SSG定时间隔(raw: str | None) -> int:
    """解析 SSG 定时间隔（分钟），范围 5~1440。"""
    if not raw:
        return DEFAULT_SSG_SCHEDULE_INTERVAL_MINUTES
    try:
        minutes = int(raw)
    except ValueError:
        return DEFAULT_SSG_SCHEDULE_INTERVAL_MINUTES
    return max(5, min(1440, minutes))


async def 读取系统设置(db: AsyncSession) -> 系统设置信息:
    """读取全部系统设置。"""
    response, _ = await 读取系统设置含更新时间(db)
    return response


async def 读取系统设置含更新时间(db: AsyncSession) -> tuple[系统设置信息, datetime]:
    """读取全部系统设置及其最近更新时间。"""
    result = await db.execute(
        select(系统设置).where(系统设置.key.in_(系统设置全部键))
    )
    settings = {setting.key: setting for setting in result.scalars().all()}
    site_author_setting = settings.get(SYSTEM_SETTING_SITE_AUTHOR)
    comments_enabled_setting = settings.get(SYSTEM_SETTING_COMMENTS_ENABLED)
    comments_hidden_setting = settings.get(SYSTEM_SETTING_COMMENTS_HIDDEN)
    comments_require_approval_setting = settings.get(SYSTEM_SETTING_COMMENTS_REQUIRE_APPROVAL)
    tools_enabled_setting = settings.get(SYSTEM_SETTING_TOOLS_ENABLED)
    ai_chat_enabled_setting = settings.get(SYSTEM_SETTING_AI_CHAT_ENABLED)
    feed_show_unpublished_setting = settings.get(SYSTEM_SETTING_FEED_SHOW_UNPUBLISHED)
    ssg_mode_setting = settings.get(SYSTEM_SETTING_SSG_UPDATE_MODE)
    ssg_interval_setting = settings.get(SYSTEM_SETTING_SSG_SCHEDULE_INTERVAL_MINUTES)
    response = 系统设置信息(
        site_author=_解析站点作者名(
            site_author_setting.str_value if site_author_setting is not None else None
        ),
        comments_enabled=comments_enabled_setting.bool_value
        if comments_enabled_setting is not None and comments_enabled_setting.bool_value is not None
        else False,
        comments_hidden=comments_hidden_setting.bool_value
        if comments_hidden_setting is not None and comments_hidden_setting.bool_value is not None
        else True,
        # 未配置时默认开启游客评论审核。
        comments_require_approval=comments_require_approval_setting.bool_value
        if comments_require_approval_setting is not None
        and comments_require_approval_setting.bool_value is not None
        else True,
        tools_enabled=tools_enabled_setting.bool_value
        if tools_enabled_setting is not None and tools_enabled_setting.bool_value is not None
        else False,
        ai_chat_enabled=ai_chat_enabled_setting.bool_value
        if ai_chat_enabled_setting is not None and ai_chat_enabled_setting.bool_value is not None
        else False,
        # 未配置时默认不在文章流中展示未发布文章。
        feed_show_unpublished=feed_show_unpublished_setting.bool_value
        if feed_show_unpublished_setting is not None
        and feed_show_unpublished_setting.bool_value is not None
        else False,
        ssg_update_mode=_解析SSG更新模式(ssg_mode_setting.str_value if ssg_mode_setting is not None else None),
        ssg_schedule_interval_minutes=_解析SSG定时间隔(
            ssg_interval_setting.str_value if ssg_interval_setting is not None else None
        ),
    )
    last_modified = max((setting.updated_at for setting in settings.values()), default=系统设置默认更新时间)
    return response, last_modified


def 构建公开系统设置(设置信息: 系统设置信息) -> 公开系统设置信息:
    """裁剪出公开可见的系统设置，避免暴露后台运维配置。"""
    return 公开系统设置信息(
        site_author=设置信息.site_author,
        comments_enabled=设置信息.comments_enabled,
        comments_hidden=设置信息.comments_hidden,
        tools_enabled=设置信息.tools_enabled,
        ai_chat_enabled=设置信息.ai_chat_enabled,
    )


async def _构建系统状态() -> 系统状态:
    """实时采样一次系统状态。"""
    mem = psutil.virtual_memory()
    disk = psutil.disk_usage("/")
    _, health = await 获取健康检查()
    return 系统状态(
        cpu_percent=psutil.cpu_percent(interval=None),
        memory_total_gb=round(mem.total / (1024**3), 2),
        memory_used_gb=round(mem.used / (1024**3), 2),
        memory_percent=mem.percent,
        disk_total_gb=round(disk.total / (1024**3), 2),
        disk_used_gb=round(disk.used / (1024**3), 2),
        disk_percent=disk.percent,
        uptime_seconds=round(time.time() - psutil.boot_time(), 1),
        health=health,
        runtime=await 获取系统运行时快照(),
    )


def _is_status_stale(now: float) -> bool:
    """判断当前缓存是否已经过期。"""
    return _cached_status is None or now - _cached_at >= _STATUS_STALE_SECONDS


async def 刷新系统状态缓存(*, force: bool = False) -> 系统状态:
    """刷新系统状态缓存。"""
    global _cached_status, _cached_at
    now = time.monotonic()
    if not force and not _is_status_stale(now) and _cached_status is not None:
        return _cached_status

    async with _cache_lock:
        now = time.monotonic()
        if not force and not _is_status_stale(now) and _cached_status is not None:
            return _cached_status

        status = await _构建系统状态()
        _cached_status = status
        _cached_at = now
        return status


async def _系统状态采样循环() -> None:
    """后台循环采样系统状态。"""
    try:
        while True:
            try:
                await 刷新系统状态缓存(force=True)
            except Exception:
                logger.exception("后台采样系统状态失败")
            await asyncio.sleep(_STATUS_SAMPLING_INTERVAL_SECONDS)
    except asyncio.CancelledError:
        raise


async def 启动系统状态采样() -> None:
    """启动系统状态后台采样。"""
    global _sampling_task
    if _sampling_task is not None and not _sampling_task.done():
        return

    await 刷新系统状态缓存(force=True)
    _sampling_task = asyncio.create_task(_系统状态采样循环())


async def 停止系统状态采样() -> None:
    """停止系统状态后台采样。"""
    global _sampling_task
    if _sampling_task is None:
        return

    task = _sampling_task
    _sampling_task = None
    task.cancel()
    try:
        await task
    except asyncio.CancelledError:
        pass


async def get_system_status() -> 系统状态:
    """获取系统状态快照。"""
    now = time.monotonic()
    if _cached_status is not None and not _is_status_stale(now):
        return _cached_status
    return await 刷新系统状态缓存(force=True)


async def 读取站点作者名(db: AsyncSession) -> str:
    """读取站点作者名（昵称），未配置或为空时回退默认值。"""
    设置记录 = await db.get(系统设置, SYSTEM_SETTING_SITE_AUTHOR)
    return _解析站点作者名(设置记录.str_value if 设置记录 is not None else None)


async def 更新系统设置(db: AsyncSession, body: 系统设置更新) -> 系统设置信息:
    """更新系统设置。"""
    if body.site_author is not None:
        await _set_str_setting(db, SYSTEM_SETTING_SITE_AUTHOR, body.site_author)
    if body.comments_enabled is not None:
        await _set_bool_setting(db, SYSTEM_SETTING_COMMENTS_ENABLED, body.comments_enabled)
    if body.comments_hidden is not None:
        await _set_bool_setting(db, SYSTEM_SETTING_COMMENTS_HIDDEN, body.comments_hidden)
    if body.comments_require_approval is not None:
        await _set_bool_setting(
            db,
            SYSTEM_SETTING_COMMENTS_REQUIRE_APPROVAL,
            body.comments_require_approval,
        )
    if body.tools_enabled is not None:
        await _set_bool_setting(db, SYSTEM_SETTING_TOOLS_ENABLED, body.tools_enabled)
    if body.ai_chat_enabled is not None:
        await _set_bool_setting(db, SYSTEM_SETTING_AI_CHAT_ENABLED, body.ai_chat_enabled)
    if body.feed_show_unpublished is not None:
        await _set_bool_setting(
            db,
            SYSTEM_SETTING_FEED_SHOW_UNPUBLISHED,
            body.feed_show_unpublished,
        )
    if body.ssg_update_mode is not None:
        await _set_str_setting(db, SYSTEM_SETTING_SSG_UPDATE_MODE, body.ssg_update_mode)
    if body.ssg_schedule_interval_minutes is not None:
        await _set_str_setting(
            db,
            SYSTEM_SETTING_SSG_SCHEDULE_INTERVAL_MINUTES,
            str(body.ssg_schedule_interval_minutes),
        )

    return await 读取系统设置(db)
