"""扫码登录相关 Schema。"""

from __future__ import annotations

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field


class 扫码登录创建响应(BaseModel):
    """网页发起扫码登录的响应。"""

    qr_id: str
    poll_secret: str
    qr_content: str


class 扫码登录轮询请求(BaseModel):
    """网页轮询扫码状态请求。"""

    qr_id: str = Field(min_length=1, max_length=128)
    poll_secret: str = Field(min_length=1, max_length=128)


class 扫码登录轮询响应(BaseModel):
    """网页轮询扫码状态响应。"""

    status: Literal["pending", "confirmed"]


class 扫码登录令牌请求(BaseModel):
    """手机端检查/确认扫码登录请求。"""

    token: str = Field(min_length=1, max_length=512)


class 扫码登录票据信息(BaseModel):
    """手机端查看的扫码请求信息。"""

    status: Literal["pending", "confirmed"]
    created_at: datetime | None = None
    scanned_at: datetime | None = None
    requester_device: str | None = None
    requester_platform: str | None = None
    requester_ip: str | None = None


class 扫码登录确认响应(BaseModel):
    """手机端确认扫码登录响应。"""

    status: Literal["confirmed"]
