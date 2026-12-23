"""OIDC SSO 登录路由。"""

from __future__ import annotations

import logging
from urllib.parse import urlparse

from fastapi import APIRouter, Depends, HTTPException, Request, status
from fastapi.responses import RedirectResponse
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.auth.cookies import 写入认证Cookie
from app.modules.auth.oidc import (
    OIDC错误,
    处理OIDC回调,
    是否启用OIDC,
    构建OIDC授权地址,
    解析回调地址,
)
from app.modules.auth.sessions import 创建用户会话
from app.modules.auth.settings_service import 读取认证运行配置
from app.shared.db.session import get_db

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/auth/oidc", tags=["auth"])


@router.get("/authorize")
async def oidc_authorize(
    request: Request,
    redirect: str | None = None,
    db: AsyncSession = Depends(get_db),
) -> RedirectResponse:
    """跳转到 OIDC 身份提供方的授权页面。"""
    配置 = await 读取认证运行配置(db)
    if not 是否启用OIDC(配置):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="OIDC 登录未启用")
    try:
        url = await 构建OIDC授权地址(db, request, redirect)
    except OIDC错误 as exc:
        logger.warning("构建 OIDC 授权地址失败：%s", exc.message)
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc
    return RedirectResponse(url, status_code=status.HTTP_302_FOUND)


@router.get("/callback")
async def oidc_callback(
    request: Request,
    code: str | None = None,
    state: str | None = None,
    error: str | None = None,
    error_description: str | None = None,
    db: AsyncSession = Depends(get_db),
) -> RedirectResponse:
    """处理 OIDC 回调并签发站内浏览器会话。"""
    配置 = await 读取认证运行配置(db)
    if not 是否启用OIDC(配置):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="OIDC 登录未启用")
    if error:
        detail = error_description or error
        logger.warning("OIDC 提供方返回错误：%s", detail)
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=f"OIDC 登录失败：{detail}")
    if not code or not state:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="OIDC 回调参数不完整")
    try:
        redirect_path = await 处理OIDC回调(db, request, code, state)
    except OIDC错误 as exc:
        logger.warning("OIDC 回调处理失败：%s", exc.message)
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc
    session = await 创建用户会话(
        last_ip=request.client.host if request.client else None,
        last_user_agent=request.headers.get("user-agent"),
        auth_source="oidc",
    )
    callback_url = 解析回调地址(request, 配置)
    parsed = urlparse(callback_url)
    base = f"{parsed.scheme}://{parsed.netloc}" if parsed.scheme and parsed.netloc else ""
    target = f"{base}{redirect_path}" if redirect_path.startswith("/") else f"{base}/{redirect_path}"
    response = RedirectResponse(target, status_code=status.HTTP_302_FOUND)
    写入认证Cookie(response, session)
    logger.info("OIDC 登录成功并签发浏览器会话 redirect=%s", redirect_path)
    return response
