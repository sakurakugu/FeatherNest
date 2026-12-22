"""WebDAV Basic 认证依赖。"""

from __future__ import annotations

import base64
import binascii
import logging

from fastapi import Depends, HTTPException, Request, status
from sqlalchemy.ext.asyncio import AsyncSession
from starlette.concurrency import run_in_threadpool

from app.core.redis import get_redis
from app.core.security import 验证密码
from app.modules.auth.device_models import 设备会话类型, utcnow
from app.modules.auth.device_service import (
    按令牌获取设备会话,
    获取设备会话用户,
)
from app.modules.users.common import 获取唯一用户
from app.modules.users.models import 用户
from app.shared.db.session import get_db

logger = logging.getLogger(__name__)

WebDAV认证域 = 'Basic realm="FeatherNest WebDAV", charset="UTF-8"'
WebDAV登录失败上限 = 10
WebDAV登录失败窗口秒数 = 600
WebDAV登录失败键前缀 = "webdav_auth_fail:"


def 解析Basic认证(authorization: str | None) -> tuple[str, str] | None:
    """解析 Basic Authorization 请求头，返回用户名和密码。"""
    if not authorization:
        return None
    if not authorization.lower().startswith("basic "):
        return None
    encoded = authorization[len("basic ") :].strip()
    if not encoded:
        return None
    try:
        decoded = base64.b64decode(encoded, validate=True).decode("utf-8")
    except (binascii.Error, UnicodeDecodeError):
        return None
    if ":" not in decoded:
        return None
    username, password = decoded.split(":", 1)
    return username, password


def 构建未认证异常() -> HTTPException:
    """构造带质询头的 401 异常。"""
    return HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="WebDAV 认证失败",
        headers={"WWW-Authenticate": WebDAV认证域},
    )


def 获取客户端地址(request: Request) -> str:
    """读取客户端地址，优先使用反向代理透传的 X-Forwarded-For。"""
    forwarded_for = request.headers.get("x-forwarded-for")
    if forwarded_for:
        first_address = forwarded_for.split(",", 1)[0].strip()
        if first_address:
            return first_address
    return request.client.host if request.client else "unknown"


async def 读取登录失败次数(client_address: str) -> int:
    """读取当前客户端的 WebDAV 账号密码失败次数。"""
    try:
        redis = await get_redis()
        value = await redis.get(f"{WebDAV登录失败键前缀}{client_address}")
        return int(value) if value is not None else 0
    except Exception:
        logger.warning("读取 WebDAV 登录失败次数失败，已跳过限流检查", exc_info=True)
        return 0


async def 记录登录失败(client_address: str) -> None:
    """累加当前客户端的 WebDAV 账号密码失败次数。"""
    try:
        redis = await get_redis()
        key = f"{WebDAV登录失败键前缀}{client_address}"
        count = await redis.incr(key)
        if count == 1:
            await redis.expire(key, WebDAV登录失败窗口秒数)
    except Exception:
        logger.warning("记录 WebDAV 登录失败次数失败", exc_info=True)


async def 清除登录失败(client_address: str) -> None:
    """认证成功后清除当前客户端的失败记录。"""
    try:
        redis = await get_redis()
        await redis.delete(f"{WebDAV登录失败键前缀}{client_address}")
    except Exception:
        logger.warning("清除 WebDAV 登录失败次数失败", exc_info=True)


async def 获取WebDAV用户(
    request: Request,
    db: AsyncSession = Depends(get_db),
) -> 用户:
    """使用 WebDAV 应用密码或当前账号的用户名和密码完成 Basic 认证。"""
    credentials = 解析Basic认证(request.headers.get("authorization"))
    if credentials is None:
        raise 构建未认证异常()
    username, password = credentials
    if not username or not password:
        raise 构建未认证异常()

    # 优先尝试 WebDAV 应用密码，此时用户名可以为任意非空值。
    try:
        session = await 按令牌获取设备会话(db, password)
    except HTTPException:
        session = None
    if session is not None:
        if session.device_type != 设备会话类型.webdav:
            raise 构建未认证异常()
        session.last_ip = request.client.host if request.client else session.last_ip
        session.last_user_agent = request.headers.get("user-agent") or session.last_user_agent
        session.last_used_at = utcnow()
        try:
            return await 获取设备会话用户(db, session)
        except HTTPException as exc:
            raise 构建未认证异常() from exc

    # 没有匹配的应用密码时，回退到当前唯一账号的用户名和登录密码。
    client_address = 获取客户端地址(request)
    if await 读取登录失败次数(client_address) >= WebDAV登录失败上限:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="WebDAV 认证尝试过于频繁，请稍后再试",
            headers={
                "WWW-Authenticate": WebDAV认证域,
                "Retry-After": str(WebDAV登录失败窗口秒数),
            },
        )

    try:
        user = await 获取唯一用户(db)
    except HTTPException as exc:
        await 记录登录失败(client_address)
        raise 构建未认证异常() from exc

    if username != user.username:
        await 记录登录失败(client_address)
        raise 构建未认证异常()

    password_valid = await run_in_threadpool(验证密码, password, user.password_hash)
    if not password_valid:
        await 记录登录失败(client_address)
        raise 构建未认证异常()

    await 清除登录失败(client_address)
    return user


__all__ = [
    "解析Basic认证",
    "构建未认证异常",
    "获取WebDAV用户",
    "WebDAV认证域",
]
