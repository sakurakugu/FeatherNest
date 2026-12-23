"""手机扫码登录路由。"""

from __future__ import annotations

import logging
from typing import Literal
from urllib.parse import parse_qs, urlparse

from fastapi import APIRouter, Depends, HTTPException, Request, Response, status

from app.modules.auth.cookies import 写入认证Cookie
from app.modules.auth.qr_login import (
    创建扫码登录票据,
    标记手机已扫描,
    消费已确认票据,
    按令牌查找票据,
    校验轮询凭证,
    确认扫码登录 as 确认扫码登录_service,
)
from app.modules.auth.qr_schemas import (
    扫码登录令牌请求,
    扫码登录创建响应,
    扫码登录票据信息,
    扫码登录确认响应,
    扫码登录轮询响应,
    扫码登录轮询请求,
)
from app.modules.auth.rate_limit import 登录限流器
from app.modules.auth.sessions import 创建用户会话, 解析浏览器信息
from app.modules.users.models import 用户
from app.shared.auth.deps import 获取当前用户

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/auth/qr", tags=["auth"])


def _解析扫码令牌(value: str) -> str:
    """兼容手机端提交原始令牌或完整二维码内容。"""
    text = value.strip()
    if text.startswith("feathernest://"):
        parsed = urlparse(text)
        token = parse_qs(parsed.query).get("token", [""])[0]
        if token:
            return token
    return text


@router.post("/start", response_model=扫码登录创建响应, status_code=status.HTTP_201_CREATED)
@登录限流器.limit("20/minute")
async def 发起扫码登录(
    request: Request,
) -> 扫码登录创建响应:
    """网页登录页发起扫码登录。"""
    result = await 创建扫码登录票据(
        last_ip=request.client.host if request.client else None,
        last_user_agent=request.headers.get("user-agent"),
    )
    return 扫码登录创建响应(
        qr_id=result["qr_id"],
        poll_secret=result["poll_secret"],
        qr_content=result["qr_content"],
    )


@router.post("/poll", response_model=扫码登录轮询响应)
@登录限流器.limit("120/minute")
async def 轮询扫码登录(
    body: 扫码登录轮询请求,
    request: Request,
    response: Response,
) -> 扫码登录轮询响应:
    """网页轮询扫码状态，确认后签发浏览器会话 Cookie。"""
    data = await 校验轮询凭证(body.qr_id, body.poll_secret)
    if data is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="二维码已失效，请点击刷新")
    if data.get("status") != "confirmed":
        return 扫码登录轮询响应(status="pending")
    session = await 创建用户会话(
        last_ip=request.client.host if request.client else None,
        last_user_agent=request.headers.get("user-agent"),
        auth_source="qr_login",
    )
    写入认证Cookie(response, session)
    await 消费已确认票据(body.qr_id)
    logger.info("扫码登录签发浏览器会话 qr_id=%s", body.qr_id)
    return 扫码登录轮询响应(status="confirmed")


@router.post("/inspect", response_model=扫码登录票据信息)
async def 查看扫码登录请求(
    body: 扫码登录令牌请求,
    current_user: 用户 = Depends(获取当前用户),
) -> 扫码登录票据信息:
    """手机端扫码后查看登录请求信息。"""
    token = _解析扫码令牌(body.token)
    found = await 按令牌查找票据(token)
    if found is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="二维码已失效，请刷新网页重新扫码")
    qr_id, data = found
    await 标记手机已扫描(qr_id, data)
    device_name, platform = 解析浏览器信息(
        data.get("last_user_agent") if isinstance(data.get("last_user_agent"), str) else None
    )
    cast_status: Literal["pending", "confirmed"] = (
        "confirmed" if data.get("status") == "confirmed" else "pending"
    )
    return 扫码登录票据信息(
        status=cast_status,
        created_at=data.get("created_at"),
        scanned_at=data.get("scanned_at"),
        requester_device=device_name,
        requester_platform=platform,
        requester_ip=data.get("last_ip") if isinstance(data.get("last_ip"), str) else None,
    )


@router.post("/approve", response_model=扫码登录确认响应)
@登录限流器.limit("30/minute")
async def 确认扫码登录(
    body: 扫码登录令牌请求,
    request: Request,
    current_user: 用户 = Depends(获取当前用户),
) -> 扫码登录确认响应:
    """已登录的手机端确认扫码登录。"""
    token = _解析扫码令牌(body.token)
    found = await 按令牌查找票据(token)
    if found is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="二维码已失效，请刷新网页重新扫码")
    qr_id, data = found
    channel = "device" if request.headers.get("authorization") else "browser"
    await 确认扫码登录_service(qr_id, data, channel=channel)
    logger.info("扫码登录确认成功 user_id=%s qr_id=%s", current_user.id, qr_id)
    return 扫码登录确认响应(status="confirmed")
