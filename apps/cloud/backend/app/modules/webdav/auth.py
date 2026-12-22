"""WebDAV Basic 认证依赖。"""

from __future__ import annotations

import base64
import binascii
import logging
from dataclasses import dataclass

from fastapi import Depends, HTTPException, Request, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from starlette.concurrency import run_in_threadpool

from app.core.redis import get_redis
from app.core.security import 验证密码
from app.modules.auth.device_models import 设备会话类型, utcnow
from app.modules.auth.device_service import (
    按令牌获取设备会话,
    获取设备会话用户,
)
from app.modules.files.models import FileFolder
from app.modules.webdav.service import WebDAV根
from app.modules.users.common import 获取唯一用户
from app.modules.users.models import 用户
from app.shared.db.session import get_db

logger = logging.getLogger(__name__)


@dataclass(slots=True)
class WebDAV认证主体:
    """WebDAV 请求的认证结果与访问范围。"""

    user: 用户
    根: WebDAV根
    credential_id: object | None = None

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


async def _读取入口文件夹(db: AsyncSession, folder_id: object | None) -> FileFolder | None:
    """读取 WebDAV 凭证绑定的入口文件夹，不存在或已删除时返回 None。"""
    if folder_id is None:
        return None
    result = await db.execute(
        select(FileFolder).where(
            FileFolder.id == folder_id,
            FileFolder.is_deleted.is_(False),
        )
    )
    return result.scalar_one_or_none()


async def 获取WebDAV用户(
    request: Request,
    db: AsyncSession = Depends(get_db),
) -> WebDAV认证主体:
    """使用 WebDAV 专用用户或当前账号的用户名和密码完成 Basic 认证。"""
    credentials = 解析Basic认证(request.headers.get("authorization"))
    if credentials is None:
        raise 构建未认证异常()
    username, password = credentials
    if not username or not password:
        raise 构建未认证异常()

    # 优先尝试 WebDAV 专用访问密码，用户名必须与该凭证的用户名一致。
    try:
        session = await 按令牌获取设备会话(db, password)
    except HTTPException:
        session = None
    if session is not None:
        if session.device_type != 设备会话类型.webdav:
            raise 构建未认证异常()
        if username.casefold() != session.device_name.casefold():
            raise 构建未认证异常()
        root_folder = await _读取入口文件夹(db, getattr(session, "webdav_root_folder_id", None))
        if root_folder is None:
            raise 构建未认证异常()
        session.last_ip = request.client.host if request.client else session.last_ip
        session.last_user_agent = request.headers.get("user-agent") or session.last_user_agent
        session.last_used_at = utcnow()
        try:
            user = await 获取设备会话用户(db, session)
        except HTTPException as exc:
            raise 构建未认证异常() from exc
        return WebDAV认证主体(
            user=user,
            根=WebDAV根(
                folder=root_folder,
                exposed=bool(getattr(session, "webdav_expose_root_folder", True)),
            ),
            credential_id=session.id,
        )

    # 没有匹配的专用访问密码时，回退到当前唯一账号的用户名和登录密码（可访问全部文件）。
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
    return WebDAV认证主体(user=user, 根=WebDAV根())


__all__ = [
    "解析Basic认证",
    "构建未认证异常",
    "WebDAV认证主体",
    "获取WebDAV用户",
    "WebDAV认证域",
]
