"""WebDAV 凭证与 MCP 令牌服务。"""

from __future__ import annotations

from datetime import timedelta
from uuid import UUID

from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.auth.credential_models import MCPCredential, MCP权限范围, WebDAVCredential
from app.modules.auth.device_models import utcnow
from app.modules.auth.device_service import 构建设备令牌, 构建设备令牌哈希
from app.shared.kernel.config import settings


async def 创建WebDAV凭证(
    db: AsyncSession,
    *,
    username: str,
    root_folder_id: UUID,
    expose_root_folder: bool = False,
    last_ip: str | None = None,
    last_user_agent: str | None = None,
) -> tuple[str, WebDAVCredential]:
    """创建 WebDAV 访问密码。"""
    token = 构建设备令牌()
    now = utcnow()
    credential = WebDAVCredential(
        token_hash=构建设备令牌哈希(token),
        username=username,
        root_folder_id=root_folder_id,
        expose_root_folder=expose_root_folder,
        last_ip=last_ip,
        last_user_agent=last_user_agent,
        expires_at=now + timedelta(days=settings.AUTH_WEBDAV_EXPIRE_DAYS),
        last_used_at=now,
        created_at=now,
    )
    db.add(credential)
    await db.flush()
    await db.refresh(credential)
    return token, credential


async def 按令牌获取WebDAV凭证(
    db: AsyncSession,
    token: str,
) -> WebDAVCredential | None:
    """按密码查找有效的 WebDAV 凭证。"""
    result = await db.execute(
        select(WebDAVCredential).where(
            WebDAVCredential.token_hash == 构建设备令牌哈希(token),
        )
    )
    credential = result.scalar_one_or_none()
    if credential is None or credential.revoked_at is not None or credential.expires_at <= utcnow():
        return None
    return credential


async def 列出WebDAV凭证(db: AsyncSession) -> list[WebDAVCredential]:
    """列出全部 WebDAV 凭证（包含已吊销历史）。"""
    result = await db.execute(
        select(WebDAVCredential).order_by(WebDAVCredential.created_at.desc())
    )
    return list(result.scalars().all())


async def 吊销WebDAV凭证(db: AsyncSession, credential_id: UUID) -> None:
    """吊销指定 WebDAV 凭证。"""
    credential = await db.get(WebDAVCredential, credential_id)
    if credential is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="WebDAV 访问密码不存在")
    if credential.revoked_at is None:
        credential.revoked_at = utcnow()


async def 创建MCP令牌(
    db: AsyncSession,
    *,
    name: str,
    scope: MCP权限范围,
    mcp_modules: list[str] | None = None,
    client_version: str | None = None,
    platform: str | None = None,
    last_ip: str | None = None,
    last_user_agent: str | None = None,
) -> tuple[str, MCPCredential]:
    """创建 MCP Bearer 令牌，允许同一账号同时存在多个。"""
    token = 构建设备令牌()
    now = utcnow()
    credential = MCPCredential(
        token_hash=构建设备令牌哈希(token),
        name=name,
        scope=scope.value,
        mcp_modules=mcp_modules,
        client_version=client_version,
        platform=platform,
        last_ip=last_ip,
        last_user_agent=last_user_agent,
        expires_at=now + timedelta(days=settings.AUTH_DEVICE_EXPIRE_DAYS),
        last_used_at=now,
        created_at=now,
    )
    db.add(credential)
    await db.flush()
    await db.refresh(credential)
    return token, credential


async def 按令牌获取MCP令牌(
    db: AsyncSession,
    token: str,
) -> MCPCredential:
    """按原始令牌查找有效 MCP 令牌并记录最近使用时间。"""
    result = await db.execute(
        select(MCPCredential).where(
            MCPCredential.token_hash == 构建设备令牌哈希(token),
        )
    )
    credential = result.scalar_one_or_none()
    if (
        credential is None
        or credential.revoked_at is not None
        or credential.expires_at <= utcnow()
    ):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="MCP 令牌无效或已失效")
    credential.last_used_at = utcnow()
    return credential


async def 令牌是有效MCP令牌(db: AsyncSession, token: str) -> bool:
    """判断令牌是否为有效 MCP 令牌。"""
    result = await db.execute(
        select(MCPCredential.id).where(
            MCPCredential.token_hash == 构建设备令牌哈希(token),
            MCPCredential.revoked_at.is_(None),
            MCPCredential.expires_at > utcnow(),
        )
    )
    return result.scalar_one_or_none() is not None


async def 列出MCP令牌(db: AsyncSession) -> list[MCPCredential]:
    """列出全部 MCP 令牌（包含已吊销历史）。"""
    result = await db.execute(
        select(MCPCredential).order_by(MCPCredential.created_at.desc())
    )
    return list(result.scalars().all())


async def 吊销MCP令牌(db: AsyncSession, credential_id: UUID) -> None:
    """吊销指定 MCP 令牌。"""
    credential = await db.get(MCPCredential, credential_id)
    if credential is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="MCP 令牌不存在")
    if credential.revoked_at is None:
        credential.revoked_at = utcnow()
