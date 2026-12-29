"""MCP 令牌管理路由。"""

from __future__ import annotations

from uuid import UUID

from fastapi import APIRouter, Depends, Request, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.auth.credential_models import MCPCredential
from app.modules.auth.credential_schemas import (
    MCP令牌创建请求,
    MCP令牌创建响应,
    MCP令牌信息,
)
from app.modules.auth.credential_service import (
    创建MCP令牌 as 创建MCP令牌服务,
    列出MCP令牌 as 列出MCP令牌服务,
    吊销MCP令牌 as 吊销MCP令牌服务,
)
from app.modules.auth.device_models import utcnow
from app.modules.users.models import 用户
from app.shared.auth.deps import 获取当前用户
from app.shared.db.session import get_db
from app.shared.kernel.logger import get_logger

logger = get_logger(__name__)

router = APIRouter(prefix="/auth/mcp", tags=["auth"])


@router.get("/token", response_model=list[MCP令牌信息])
async def 列出MCP令牌(
    _current_user: 用户 = Depends(获取当前用户),
    db: AsyncSession = Depends(get_db),
) -> list[MCP令牌信息]:
    """列出当前有效的多个 MCP 令牌。"""
    now = utcnow()
    credentials = [
        item
        for item in await 列出MCP令牌服务(db)
        if item.revoked_at is None and item.expires_at > now
    ]
    return [MCP令牌信息.model_validate(item) for item in credentials]


@router.post("/token", response_model=MCP令牌创建响应, status_code=status.HTTP_201_CREATED)
async def 创建MCP令牌(
    body: MCP令牌创建请求,
    request: Request,
    current_user: 用户 = Depends(获取当前用户),
    db: AsyncSession = Depends(get_db),
) -> MCP令牌创建响应:
    """为当前用户创建新的 MCP Bearer Token，已有令牌不会被覆盖。"""
    token, credential = await 创建MCP令牌服务(
        db,
        name=body.name,
        scope=body.scope,
        mcp_modules=body.mcp_modules,
        client_version=body.client_version,
        platform=body.platform,
        last_ip=request.client.host if request.client else None,
        last_user_agent=request.headers.get("user-agent"),
    )
    logger.info("已创建 MCP 令牌 id=%s name=%s", credential.id, credential.name)
    return MCP令牌创建响应(
        token=token,
        expires_at=credential.expires_at,
        credential=MCP令牌信息.model_validate(credential),
    )


@router.delete("/token/{credential_id}", status_code=status.HTTP_204_NO_CONTENT)
async def 吊销MCP令牌(
    credential_id: UUID,
    _current_user: 用户 = Depends(获取当前用户),
    db: AsyncSession = Depends(get_db),
) -> None:
    """吊销指定 MCP 令牌。"""
    await 吊销MCP令牌服务(db, credential_id)
    logger.info("已吊销 MCP 令牌 id=%s", credential_id)
