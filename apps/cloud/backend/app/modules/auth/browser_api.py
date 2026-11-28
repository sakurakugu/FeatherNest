"""浏览器登录会话管理路由。"""

from __future__ import annotations

import logging

from fastapi import APIRouter, Depends, HTTPException, Request, status

from app.modules.auth.cookies import 从请求获取会话ID
from app.modules.auth.device_schemas import 浏览器会话列表项信息
from app.modules.auth.sessions import (
    删除用户浏览器会话,
    列出用户浏览器会话,
    撤销用户浏览器会话,
    解析浏览器信息,
)
from app.modules.users.models import 用户
from app.shared.auth.deps import 获取当前用户

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/auth/browser", tags=["auth"])


@router.get("/sessions", response_model=list[浏览器会话列表项信息])
async def 列出浏览器会话(
    request: Request,
    current_user: 用户 = Depends(获取当前用户),
) -> list[浏览器会话列表项信息]:
    """列出当前用户的浏览器登录会话。"""
    current_session_id = 从请求获取会话ID(request)
    sessions = await 列出用户浏览器会话(str(current_user.id))
    result: list[浏览器会话列表项信息] = []
    for session in sessions:
        device_name, platform = 解析浏览器信息(session.last_user_agent)
        result.append(
            浏览器会话列表项信息(
                id=session.public_id,
                device_name=device_name,
                platform=platform,
                last_ip=session.last_ip,
                last_user_agent=session.last_user_agent,
                expires_at=session.expires_at,
                last_used_at=session.last_used_at,
                created_at=session.created_at,
                is_current=session.session_id == current_session_id,
            )
        )
    return result


@router.delete("/sessions/{session_id}", status_code=status.HTTP_204_NO_CONTENT)
async def 删除浏览器会话(
    session_id: str,
    current_user: 用户 = Depends(获取当前用户),
) -> None:
    """退出指定浏览器会话。"""
    if not await 删除用户浏览器会话(str(current_user.id), session_id):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="浏览器会话不存在")
    logger.info("已退出浏览器会话 user_id=%s session=%s", current_user.id, session_id)


@router.delete("/sessions", status_code=status.HTTP_204_NO_CONTENT)
async def 删除全部浏览器会话(
    request: Request,
    current_user: 用户 = Depends(获取当前用户),
) -> None:
    """退出除当前浏览器外的全部浏览器会话。"""
    removed = await 撤销用户浏览器会话(
        str(current_user.id),
        exclude_session_id=从请求获取会话ID(request),
    )
    logger.info("已退出浏览器会话 user_id=%s count=%s", current_user.id, removed)
