"""认证路由。"""

from __future__ import annotations

from fastapi import APIRouter, Depends, Request, Response, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.auth.captcha import 校验人机验证, 获取人机验证公开配置
from app.modules.auth.cookies import 清除认证Cookie, 从请求获取会话ID, 写入认证Cookie
from app.modules.auth.oidc import 获取OIDC公开配置
from app.modules.auth.schemas import (
    人机验证配置信息,
    OIDC登录配置信息,
    扫码登录配置信息,
    认证能力信息,
    登录请求,
)
from app.modules.auth.service import login_user
from app.modules.auth.settings_service import 读取认证运行配置
from app.modules.auth.rate_limit import 登录限流器
from app.modules.auth.sessions import 创建用户会话, delete_session
from app.shared.db.session import get_db

router = APIRouter(prefix="/auth", tags=["auth"])


@router.get("/capabilities", response_model=认证能力信息)
async def 获取认证能力(db: AsyncSession = Depends(get_db)) -> 认证能力信息:
    """返回登录页需要的人机验证、OIDC 与扫码登录配置。"""
    配置 = await 读取认证运行配置(db)
    captcha = 获取人机验证公开配置(配置)
    oidc = 获取OIDC公开配置(配置)
    return 认证能力信息(
        captcha=人机验证配置信息(**captcha) if captcha else None,
        oidc=OIDC登录配置信息(**oidc) if oidc else None,
        qr_login=扫码登录配置信息(),
    )


@router.post("/login", status_code=status.HTTP_204_NO_CONTENT)
@登录限流器.limit("5/minute;30/hour")
async def login(
    body: 登录请求,
    request: Request,
    response: Response,
    db: AsyncSession = Depends(get_db),
):
    """用户登录。"""
    配置 = await 读取认证运行配置(db)
    await 校验人机验证(
        request,
        captcha_token=body.captcha_token,
        captcha_randstr=body.captcha_randstr,
        配置=配置,
    )
    await login_user(db, body)
    session = await 创建用户会话(
        last_ip=request.client.host if request.client else None,
        last_user_agent=request.headers.get("user-agent"),
    )
    写入认证Cookie(response, session)


@router.post("/logout", status_code=status.HTTP_204_NO_CONTENT)
async def 登出当前用户(
    request: Request,
    response: Response,
):
    """当前用户登出。"""
    await delete_session(从请求获取会话ID(request))
    清除认证Cookie(response)
