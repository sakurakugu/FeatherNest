"""设备令牌鉴权依赖。"""

from __future__ import annotations

from collections.abc import Iterable

from fastapi import Depends, HTTPException, Request, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.auth.credential_service import 令牌是有效MCP令牌
from app.modules.auth.device_models import 设备会话范围, 用户设备会话
from app.modules.auth.device_service import 按令牌获取设备会话, 获取设备会话用户
from app.modules.users.models import 用户
from app.shared.db.session import get_db


def 从请求获取Bearer令牌(request: Request) -> str | None:
    """从请求头提取 Bearer Token。"""
    authorization = request.headers.get("authorization")
    if not authorization:
        return None

    prefix = "bearer "
    if not authorization.lower().startswith(prefix):
        return None

    token = authorization[len(prefix):].strip()
    return token or None


async def 解析设备会话可选(
    request: Request,
    db: AsyncSession,
) -> 用户设备会话 | None:
    """解析当前设备会话，失败时返回空。"""
    token = 从请求获取Bearer令牌(request)
    if token is None:
        return None

    try:
        return await 按令牌获取设备会话(db, token)
    except HTTPException:
        # MCP 令牌只用于 MCP 接口，不能当作设备登录使用。
        if await 令牌是有效MCP令牌(db, token):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="MCP 令牌仅允许访问 MCP 接口",
            ) from None
        return None


async def 获取当前设备会话(
    request: Request,
    db: AsyncSession = Depends(get_db),
) -> 用户设备会话:
    """获取当前设备会话。"""
    session = await 解析设备会话可选(request, db)
    if session is None:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="未提供设备登录凭证")
    return session


async def 获取当前设备会话可选(
    request: Request,
    db: AsyncSession = Depends(get_db),
) -> 用户设备会话 | None:
    """可选获取当前设备会话。"""
    return await 解析设备会话可选(request, db)


async def 从设备令牌获取当前用户(
    request: Request,
    db: AsyncSession = Depends(get_db),
) -> 用户:
    """从设备令牌中提取当前用户。"""
    session = await 获取当前设备会话(request, db)
    if session.scope != 设备会话范围.full_client:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="MCP 令牌仅允许访问 MCP 接口")
    return await 获取设备会话用户(db, session)


async def 从设备令牌可选获取当前用户(
    request: Request,
    db: AsyncSession,
) -> 用户 | None:
    """可选地从设备令牌中提取当前用户。"""
    session = await 解析设备会话可选(request, db)
    if session is None:
        return None
    if session.scope != 设备会话范围.full_client:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="MCP 令牌仅允许访问 MCP 接口")
    return await 获取设备会话用户(db, session)


def 要求设备权限范围(*allowed_scopes: 设备会话范围):
    """要求当前设备会话拥有指定权限范围。"""
    allowed_scope_set = set(allowed_scopes)

    async def checker(
        current_session: 用户设备会话 = Depends(获取当前设备会话),
    ) -> 用户设备会话:
        if current_session.scope not in allowed_scope_set:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="当前设备权限不足")
        return current_session

    return checker


def 具有任一设备权限范围(
    current_session: 用户设备会话,
    allowed_scopes: Iterable[设备会话范围],
) -> bool:
    """判断设备会话是否具有任一允许范围。"""
    return current_session.scope in set(allowed_scopes)
