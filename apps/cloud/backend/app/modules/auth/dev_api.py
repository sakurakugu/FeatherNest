"""开发环境认证路由。"""

from __future__ import annotations

import logging

from fastapi import APIRouter, Depends, Request, Response, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.auth.cookies import 从请求获取会话ID, 写入认证Cookie
from app.modules.auth.device_schemas import (
    设备开发者登录请求,
    设备登录响应,
    设备会话信息,
)
from app.modules.auth.device_service import 创建设备会话, 吊销同设备会话
from app.modules.auth.service import 开发用户登录
from app.modules.auth.sessions import 创建用户会话, 删除同环境开发浏览器会话, get_session
from app.modules.users.schemas import 用户信息
from app.shared.db.session import get_db

router = APIRouter(prefix="/auth", tags=["auth"])
logger = logging.getLogger(__name__)


@router.post("/dev-login", status_code=status.HTTP_204_NO_CONTENT)
async def dev_login(
    request: Request,
    response: Response,
    db: AsyncSession = Depends(get_db),
):
    """开发模式下一键创建并登录唯一拥有者。"""
    await 开发用户登录(db)
    session_id = 从请求获取会话ID(request)
    session = await get_session(session_id)
    removed_count = await 删除同环境开发浏览器会话(
        last_ip=request.client.host if request.client else None,
        last_user_agent=request.headers.get("user-agent"),
        exclude_session_id=session.session_id if session is not None else None,
    )
    if session is not None:
        写入认证Cookie(response, session)
        logger.info("开发者登录复用现有浏览器会话并清理重复记录 removed=%s", removed_count)
        return
    session = await 创建用户会话(
        last_ip=request.client.host if request.client else None,
        last_user_agent=request.headers.get("user-agent"),
        auth_source="developer",
    )
    写入认证Cookie(response, session)
    logger.info("开发者登录创建浏览器会话并清理重复记录 removed=%s", removed_count)


@router.post("/device/dev-login", response_model=设备登录响应, status_code=status.HTTP_201_CREATED)
async def 开发登录设备(
    body: 设备开发者登录请求,
    request: Request,
    db: AsyncSession = Depends(get_db, scope="function"),
):
    """开发模式下按角色一键创建并登录设备账号。"""
    user = await 开发用户登录(db)
    revoked_count = await 吊销同设备会话(
        db,
        client_device_id=body.client_device_id,
    )
    result = await 创建设备会话(
        db,
        device_name=body.device_name,
        client_device_id=body.client_device_id,
        device_type=body.device_type,
        scope=body.scope,
        client_version=body.client_version,
        platform=body.platform,
        last_ip=request.client.host if request.client else None,
        last_user_agent=request.headers.get("user-agent"),
    )
    if revoked_count:
        logger.info(
            "设备开发者登录前吊销同安装旧会话",
            extra={"device_type": body.device_type.value, "revoked": revoked_count},
        )
    return 设备登录响应(
        token=result.token,
        expires_at=result.session.expires_at,
        session=设备会话信息.model_validate(result.session),
        user=用户信息.model_validate(user),
    )
