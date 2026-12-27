"""设备认证服务。"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import timedelta
import hashlib
import secrets
from uuid import UUID

from fastapi import HTTPException, status
from sqlalchemy import Select, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.auth.device_models import (
    设备会话范围,
    设备会话类型,
    用户设备会话,
    utcnow,
)
from app.modules.notifications.service import 新手机默认接收
from app.modules.users.common import 获取唯一用户
from app.modules.users.models import 用户
from app.shared.kernel.config import settings


DEVICE_TOKEN_HASH_LENGTH = 64
凭证类型 = (设备会话类型.mcp, 设备会话类型.webdav)


def 查询登录设备() -> Select[用户设备会话]:
    """设备登录的列出、退出和批量退出使用同一范围。"""
    return 构建设备会话查询().where(用户设备会话.device_type.not_in(凭证类型))


@dataclass(slots=True)
class 设备登录结果:
    """设备登录结果。"""

    token: str
    session: 用户设备会话


def 构建设备令牌() -> str:
    """生成原始设备令牌。"""
    return f"{settings.AUTH_DEVICE_TOKEN_PREFIX}_{secrets.token_urlsafe(32)}"


def 构建设备令牌哈希(token: str) -> str:
    """计算设备令牌哈希。"""
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def 构建设备会话过期天数(
    device_type: 设备会话类型,
    scope: 设备会话范围,
) -> int:
    """计算设备会话有效期天数。"""
    if device_type == 设备会话类型.webdav:
        return settings.AUTH_WEBDAV_EXPIRE_DAYS
    return settings.AUTH_DEVICE_EXPIRE_DAYS


def 构建设备会话过期时间(
    device_type: 设备会话类型,
    scope: 设备会话范围,
):
    """计算设备会话过期时间。"""
    return utcnow() + timedelta(days=构建设备会话过期天数(device_type, scope))


def 校验设备权限范围(
    device_type: 设备会话类型,
    scope: 设备会话范围,
) -> None:
    """校验设备类型和权限范围是否匹配。"""
    if device_type == 设备会话类型.mcp:
        if scope not in (设备会话范围.mcp_readonly, 设备会话范围.mcp_full):
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="MCP 设备权限范围不合法")
        return
    if scope != 设备会话范围.full_client:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="不支持的设备权限范围")


def 构建设备会话查询() -> Select[用户设备会话]:
    """构造设备会话基础查询。"""
    return select(用户设备会话)


async def 创建设备会话(
    db: AsyncSession,
    *,
    device_name: str,
    client_device_id: str | None = None,
    device_type: 设备会话类型,
    scope: 设备会话范围,
    mcp_modules: list[str] | None = None,
    client_version: str | None = None,
    platform: str | None = None,
    last_ip: str | None = None,
    last_user_agent: str | None = None,
    webdav_root_folder_id: UUID | None = None,
    webdav_expose_root_folder: bool = True,
) -> 设备登录结果:
    """创建设备会话并返回原始令牌。"""
    校验设备权限范围(device_type, scope)

    token = 构建设备令牌()
    session = 用户设备会话(
        token_hash=构建设备令牌哈希(token),
        device_name=device_name,
        client_device_id=client_device_id,
        device_type=device_type,
        scope=scope,
        mcp_modules=mcp_modules,
        client_version=client_version,
        platform=platform,
        webdav_root_folder_id=webdav_root_folder_id,
        webdav_expose_root_folder=webdav_expose_root_folder,
        last_ip=last_ip,
        last_user_agent=last_user_agent,
        expires_at=构建设备会话过期时间(device_type, scope),
        last_used_at=utcnow(),
    )
    if device_type == 设备会话类型.phone:
        session.phone_push_enabled = await 新手机默认接收(db)
    db.add(session)
    await db.flush()
    await db.refresh(session)
    return 设备登录结果(token=token, session=session)


async def 按令牌获取设备会话(
    db: AsyncSession,
    token: str,
) -> 用户设备会话:
    """按原始令牌查找有效设备会话。"""
    token_hash = 构建设备令牌哈希(token)
    result = await db.execute(
        构建设备会话查询().where(用户设备会话.token_hash == token_hash)
    )
    session = result.scalar_one_or_none()
    if session is None:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="设备登录已失效")
    if session.revoked_at is not None:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="设备登录已失效")
    if session.expires_at <= utcnow():
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="设备登录已过期")

    session.last_used_at = utcnow()
    return session


async def 获取设备会话用户(
    db: AsyncSession,
    session: 用户设备会话,
) -> 用户:
    """根据设备会话读取当前用户。"""
    try:
        return await 获取唯一用户(db)
    except HTTPException:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="账号不存在")


async def 列出用户设备会话(
    db: AsyncSession,
) -> list[用户设备会话]:
    """列出用户设备会话。"""
    result = await db.execute(
        查询登录设备()
        .order_by(用户设备会话.created_at.desc())
    )
    return list(result.scalars().all())


async def 列出指定类型设备会话(
    db: AsyncSession,
    *,
    device_type: 设备会话类型,
) -> list[用户设备会话]:
    """按设备类型列出会话。"""
    result = await db.execute(
        构建设备会话查询()
        .where(用户设备会话.device_type == device_type)
        .order_by(用户设备会话.created_at.desc())
    )
    return list(result.scalars().all())


async def 按ID吊销指定类型设备会话(
    db: AsyncSession,
    *,
    target_session_id: UUID,
    device_type: 设备会话类型,
) -> None:
    """按 ID 吊销指定类型的设备会话。"""
    result = await db.execute(
        构建设备会话查询().where(
            用户设备会话.id == target_session_id,
            用户设备会话.device_type == device_type,
        )
    )
    session = result.scalar_one_or_none()
    if session is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="设备会话不存在")
    await 吊销设备会话(session)


async def 吊销同设备会话(
    db: AsyncSession,
    *,
    client_device_id: str,
) -> int:
    """登录时吊销同一安装实例的旧会话。"""
    result = await db.execute(
        构建设备会话查询().where(
            用户设备会话.client_device_id == client_device_id,
            用户设备会话.revoked_at.is_(None),
        )
    )
    sessions = list(result.scalars().all())
    revoked_count = 0
    for session in sessions:
        await 吊销设备会话(session)
        revoked_count += 1
    return revoked_count


async def 吊销同名桌面设备会话(
    db: AsyncSession,
    *,
    device_name: str,
) -> int:
    """吊销同一用户下同名且未吊销的桌面设备会话。

    网页后台每次点击「打开桌面端」都会重新签发小工具令牌，
    先吊销同名旧会话，避免设备会话列表被重复点击刷屏。
    """
    result = await db.execute(
        构建设备会话查询().where(
            用户设备会话.device_type == 设备会话类型.desktop,
            用户设备会话.device_name == device_name,
            用户设备会话.revoked_at.is_(None),
        )
    )
    sessions = list(result.scalars().all())
    revoked_count = 0
    for session in sessions:
        if session.revoked_at is not None:
            continue
        await 吊销设备会话(session)
        revoked_count += 1
    return revoked_count


async def 吊销设备会话(
    session: 用户设备会话,
) -> None:
    """吊销设备会话。"""
    if session.revoked_at is None:
        session.revoked_at = utcnow()


async def 按ID吊销设备会话(
    db: AsyncSession,
    *,
    target_session_id: UUID,
) -> None:
    """按 ID 吊销设备会话。"""
    result = await db.execute(
        查询登录设备().where(用户设备会话.id == target_session_id)
    )
    session = result.scalar_one_or_none()
    if session is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="设备会话不存在")
    await 吊销设备会话(session)


async def 吊销全部用户设备会话(
    db: AsyncSession,
    *,
    include_credentials: bool,
    exclude_session_id: UUID | None = None,
) -> int:
    """修改密码时一并吊销设备表中的专用凭证，退出其他登录时保留凭证。"""
    query = 构建设备会话查询() if include_credentials else 查询登录设备()
    if exclude_session_id is not None:
        query = query.where(用户设备会话.id != exclude_session_id)
    sessions = list(await db.scalars(query.where(用户设备会话.revoked_at.is_(None))))
    for session in sessions:
        await 吊销设备会话(session)
    return len(sessions)
