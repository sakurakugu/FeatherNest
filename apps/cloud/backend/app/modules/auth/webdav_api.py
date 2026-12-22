"""WebDAV 应用密码管理路由。"""

from __future__ import annotations

from datetime import datetime
from uuid import UUID

from fastapi import APIRouter, Depends, Request, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.auth.device_models import 设备会话范围, 设备会话类型, utcnow
from app.modules.auth.device_schemas import 设备会话信息
from app.modules.auth.device_service import (
    创建设备会话,
    列出指定类型设备会话,
    按ID吊销指定类型设备会话,
)
from app.modules.users.models import 用户
from app.shared.auth.deps import 获取当前用户
from app.shared.db.session import get_db
from pydantic import BaseModel, ConfigDict, Field, field_validator

router = APIRouter(prefix="/auth/webdav", tags=["auth"])

默认WebDAV设备名称 = "WebDAV 同步"


class WebDAV凭证创建请求(BaseModel):
    """WebDAV 应用密码创建请求。"""

    device_name: str = Field(default=默认WebDAV设备名称, min_length=1, max_length=100)

    @field_validator("device_name")
    @classmethod
    def normalize_device_name(cls, value: str) -> str:
        """规范化应用密码名称。"""
        normalized = value.strip()
        if not normalized:
            raise ValueError("应用密码名称不能为空")
        return normalized


class WebDAV凭证信息(BaseModel):
    """WebDAV 应用密码列表项。"""

    model_config = ConfigDict(from_attributes=True)

    id: UUID
    device_name: str
    created_at: datetime
    last_used_at: datetime
    last_ip: str | None = None
    expires_at: datetime
    revoked_at: datetime | None = None


class WebDAV凭证创建响应(BaseModel):
    """WebDAV 应用密码创建响应。"""

    token: str
    expires_at: datetime
    session: 设备会话信息


@router.get("/credentials", response_model=list[WebDAV凭证信息])
async def 列出WebDAV凭证(
    _current_user: 用户 = Depends(获取当前用户),
    db: AsyncSession = Depends(get_db),
) -> list[WebDAV凭证信息]:
    """列出当前有效的 WebDAV 应用密码。"""
    sessions = await 列出指定类型设备会话(db, device_type=设备会话类型.webdav)
    now = utcnow()
    return [
        WebDAV凭证信息.model_validate(session)
        for session in sessions
        if session.revoked_at is None and session.expires_at > now
    ]


@router.post("/credentials", response_model=WebDAV凭证创建响应, status_code=status.HTTP_201_CREATED)
async def 创建WebDAV凭证(
    body: WebDAV凭证创建请求,
    request: Request,
    _current_user: 用户 = Depends(获取当前用户),
    db: AsyncSession = Depends(get_db),
) -> WebDAV凭证创建响应:
    """为当前登录用户创建 WebDAV 应用密码。"""
    result = await 创建设备会话(
        db,
        device_name=body.device_name,
        device_type=设备会话类型.webdav,
        scope=设备会话范围.full_client,
        last_ip=request.client.host if request.client else None,
        last_user_agent=request.headers.get("user-agent"),
    )
    return WebDAV凭证创建响应(
        token=result.token,
        expires_at=result.session.expires_at,
        session=设备会话信息.model_validate(result.session),
    )


@router.delete("/credentials/{session_id}", status_code=status.HTTP_204_NO_CONTENT)
async def 删除WebDAV凭证(
    session_id: UUID,
    _current_user: 用户 = Depends(获取当前用户),
    db: AsyncSession = Depends(get_db),
) -> None:
    """吊销指定 WebDAV 应用密码。"""
    await 按ID吊销指定类型设备会话(
        db,
        target_session_id=session_id,
        device_type=设备会话类型.webdav,
    )


__all__ = [
    "WebDAV凭证信息",
    "WebDAV凭证创建响应",
    "WebDAV凭证创建请求",
    "router",
]
