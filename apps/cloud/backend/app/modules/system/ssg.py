"""博客 SSG 增量更新调度服务：支持「发布后自动触发」与「定时增量检查」二选一模式。"""

from __future__ import annotations

import asyncio
import logging
import time
from typing import Literal

from fastapi import HTTPException
import httpx
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.system.models import (
    SSG_UPDATE_MODE_ON_PUBLISH,
    SSG_UPDATE_MODE_SCHEDULED,
)
from app.modules.system.schemas import SSG重建响应, SSG状态信息
from app.modules.system.service import 读取系统设置
from app.shared.db.session import async_session_factory
from app.shared.kernel.config import settings

logger = logging.getLogger(__name__)

_防抖任务: asyncio.Task[None] | None = None
_待刷新slugs: set[str] = set()
_待刷新原因: list[str] = []
_定时任务: asyncio.Task[None] | None = None
_上次定时触发时刻: float = 0.0
_定时轮询间隔秒 = 30.0


def _获取服务地址() -> str:
    """返回归一化后的 SSG 服务地址，未配置时返回空字符串。"""
    return settings.SSG_SERVICE_URL.strip().rstrip("/")


def _构建请求头() -> dict[str, str]:
    headers: dict[str, str] = {}
    token = settings.SSG_SERVICE_TOKEN.strip()
    if token:
        headers["X-SSG-Token"] = token
    return headers


async def 发送SSG重建请求(
    *,
    mode: Literal["incremental", "full"] = "incremental",
    slugs: list[str] | None = None,
    reason: str = "",
) -> SSG重建响应:
    """向内网 SSG 服务提交一次重建请求。"""
    base_url = _获取服务地址()
    if not base_url:
        raise HTTPException(status_code=503, detail="当前环境未配置 SSG_SERVICE_URL，无法触发静态页更新")

    payload: dict[str, object] = {"mode": mode, "reason": reason or "手动触发"}
    if slugs:
        payload["slugs"] = sorted({s.strip() for s in slugs if s and s.strip()})

    try:
        async with httpx.AsyncClient(timeout=10.0) as client:
            response = await client.post(
                f"{base_url}/rebuild",
                json=payload,
                headers=_构建请求头(),
            )
    except httpx.HTTPError as exc:
        logger.warning("调用 SSG 重建服务失败：%s（reason=%s）", exc, reason)
        raise HTTPException(status_code=502, detail=f"无法连接 SSG 服务：{exc}") from None

    if response.status_code >= 400:
        logger.warning("SSG 重建服务返回错误：HTTP %s %s", response.status_code, response.text[:200])
        raise HTTPException(status_code=502, detail=f"SSG 服务拒绝请求（HTTP {response.status_code}）")

    data = response.json()
    logger.info(
        "已通知 SSG 服务执行更新：mode=%s，slugs=%s，reason=%s，status=%s",
        mode,
        payload.get("slugs"),
        reason,
        data.get("status"),
    )
    return SSG重建响应(
        accepted=bool(data.get("accepted", True)),
        status=str(data.get("status") or "queued"),
        mode=str(data.get("mode") or mode),
    )


async def 获取SSG状态(db: AsyncSession) -> SSG状态信息:
    """查询当前 SSG 配置与内网 SSG 服务状态。"""
    system_settings = await 读取系统设置(db)
    base_url = _获取服务地址()
    if not base_url:
        return SSG状态信息(
            configured=False,
            reachable=False,
            update_mode=system_settings.ssg_update_mode,
            schedule_interval_minutes=system_settings.ssg_schedule_interval_minutes,
            status="unconfigured",
        )

    try:
        async with httpx.AsyncClient(timeout=5.0) as client:
            response = await client.get(f"{base_url}/health", headers=_构建请求头())
            response.raise_for_status()
            data = response.json()
    except (httpx.HTTPError, ValueError) as exc:
        logger.warning("查询 SSG 服务状态失败：%s", exc)
        return SSG状态信息(
            configured=True,
            reachable=False,
            update_mode=system_settings.ssg_update_mode,
            schedule_interval_minutes=system_settings.ssg_schedule_interval_minutes,
            status="unreachable",
            last_error=str(exc),
        )

    return SSG状态信息(
        configured=True,
        reachable=True,
        update_mode=system_settings.ssg_update_mode,
        schedule_interval_minutes=system_settings.ssg_schedule_interval_minutes,
        status=str(data.get("status") or "idle"),
        pending=bool(data.get("pending", False)),
        last_started_at=data.get("last_started_at"),
        last_finished_at=data.get("last_finished_at"),
        last_reason=data.get("last_reason"),
        last_result=data.get("last_result"),
        last_error=data.get("last_error"),
    )


async def _执行防抖通知() -> None:
    global _防抖任务
    try:
        await asyncio.sleep(max(0.0, settings.SSG_DEBOUNCE_SECONDS))
        slugs = sorted(_待刷新slugs)
        reasons = list(dict.fromkeys(_待刷新原因))
        _待刷新slugs.clear()
        _待刷新原因.clear()

        async with async_session_factory() as db:
            system_settings = await 读取系统设置(db)
        if system_settings.ssg_update_mode != SSG_UPDATE_MODE_ON_PUBLISH:
            logger.debug("当前 SSG 模式为 %s，跳过发布后自动触发", system_settings.ssg_update_mode)
            return

        await 发送SSG重建请求(
            mode="incremental",
            slugs=slugs or None,
            reason="；".join(reasons) or "内容发布更新",
        )
    except asyncio.CancelledError:
        raise
    except Exception:
        logger.exception("发布后自动触发 SSG 增量更新失败")
    finally:
        _防抖任务 = None


async def 通知SSG内容变更(
    *,
    slugs: list[str] | None = None,
    reason: str = "",
) -> None:
    """在公开文章或动态变更后调用：处于「发布后自动触发」模式时防抖通知 SSG 服务。"""
    global _防抖任务
    if not _获取服务地址():
        logger.debug("未配置 SSG_SERVICE_URL，跳过 SSG 变更通知（reason=%s）", reason)
        return

    try:
        async with async_session_factory() as db:
            system_settings = await 读取系统设置(db)
    except Exception:
        logger.exception("读取 SSG 更新模式失败，跳过本次通知")
        return

    if system_settings.ssg_update_mode != SSG_UPDATE_MODE_ON_PUBLISH:
        logger.debug("当前 SSG 模式为定时模式，跳过即时通知（reason=%s）", reason)
        return

    if slugs:
        _待刷新slugs.update(s.strip() for s in slugs if s and s.strip())
    if reason:
        _待刷新原因.append(reason)

    if _防抖任务 is not None and not _防抖任务.done():
        _防抖任务.cancel()
    _防抖任务 = asyncio.create_task(_执行防抖通知())


async def 检查并执行定时SSG(*, now: float | None = None) -> bool:
    """若当前处于定时模式且已到达间隔，触发一次增量检查并返回 True。"""
    global _上次定时触发时刻
    if not _获取服务地址():
        return False

    async with async_session_factory() as db:
        system_settings = await 读取系统设置(db)

    if system_settings.ssg_update_mode != SSG_UPDATE_MODE_SCHEDULED:
        return False

    当前时刻 = time.monotonic() if now is None else now
    间隔秒 = system_settings.ssg_schedule_interval_minutes * 60
    if _上次定时触发时刻 > 0 and (当前时刻 - _上次定时触发时刻) < 间隔秒:
        return False

    _上次定时触发时刻 = 当前时刻
    await 发送SSG重建请求(
        mode="incremental",
        reason=f"定时增量检查（每 {system_settings.ssg_schedule_interval_minutes} 分钟）",
    )
    return True


async def _定时循环() -> None:
    try:
        while True:
            await asyncio.sleep(_定时轮询间隔秒)
            try:
                await 检查并执行定时SSG()
            except Exception:
                logger.exception("定时触发 SSG 增量检查失败")
    except asyncio.CancelledError:
        raise


def 启动SSG定时任务() -> None:
    """在应用启动时启动 SSG 定时检查协程。"""
    global _定时任务
    if _定时任务 is not None and not _定时任务.done():
        return
    _定时任务 = asyncio.create_task(_定时循环())


async def 停止SSG定时任务() -> None:
    """在应用关闭时取消 SSG 定时检查与防抖任务。"""
    global _定时任务, _防抖任务
    for task in (_定时任务, _防抖任务):
        if task is not None and not task.done():
            task.cancel()
            try:
                await task
            except asyncio.CancelledError:
                pass
    _定时任务 = None
    _防抖任务 = None
