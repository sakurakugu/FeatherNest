"""WebDAV 专用用户（类多用户）与访问密码管理路由。"""

from __future__ import annotations

from datetime import datetime
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.auth.device_models import 设备会话范围, 设备会话类型, 用户设备会话, utcnow
from app.modules.auth.device_schemas import 设备会话信息
from app.modules.auth.device_service import (
    创建设备会话,
    列出指定类型设备会话,
    按ID吊销指定类型设备会话,
)
from app.modules.files.folders import (
    get_folder_or_404,
    列出用户文件夹,
    构建文件夹完整路径,
)
from app.modules.files.models import FileFolder
from app.modules.users.models import 用户
from app.shared.auth.deps import 获取当前用户
from app.shared.db.session import get_db
from app.shared.kernel.logger import get_logger
from pydantic import BaseModel, ConfigDict, Field, field_validator

router = APIRouter(prefix="/auth/webdav", tags=["auth"])
logger = get_logger(__name__)


class WebDAV凭证创建请求(BaseModel):
    """WebDAV 专用用户创建请求。"""

    username: str = Field(min_length=1, max_length=100)
    root_folder_id: UUID
    # 为 True 时入口文件夹作为 WebDAV 根目录下的第一层显示；默认直接作为根目录。
    root_folder_exposed: bool = False

    @field_validator("username")
    @classmethod
    def normalize_username(cls, value: str) -> str:
        """规范化 WebDAV 用户名。"""
        normalized = value.strip()
        if not normalized:
            raise ValueError("用户名不能为空")
        if ":" in normalized:
            raise ValueError("用户名不能包含冒号")
        if any(ord(char) < 32 for char in normalized):
            raise ValueError("用户名包含非法控制字符")
        return normalized


class WebDAV凭证信息(BaseModel):
    """WebDAV 专用用户列表项。"""

    model_config = ConfigDict(from_attributes=True)

    id: UUID
    username: str
    root_folder_id: UUID | None = None
    root_folder_name: str | None = None
    root_folder_path: str | None = None
    root_folder_exposed: bool = True
    created_at: datetime
    last_used_at: datetime
    last_ip: str | None = None
    expires_at: datetime
    revoked_at: datetime | None = None


class WebDAV凭证修改请求(BaseModel):
    """WebDAV 专用用户修改请求。"""

    root_folder_id: UUID
    root_folder_exposed: bool = False


class WebDAV凭证创建响应(BaseModel):
    """WebDAV 专用用户创建响应。"""

    token: str
    expires_at: datetime
    session: 设备会话信息


def _构建凭证信息(
    session,
    folder_map: dict[UUID, FileFolder],
) -> WebDAV凭证信息:
    """把设备会话转换成 WebDAV 凭证响应。"""
    folder = folder_map.get(session.webdav_root_folder_id) if session.webdav_root_folder_id else None
    return WebDAV凭证信息(
        id=session.id,
        username=session.device_name,
        root_folder_id=session.webdav_root_folder_id,
        root_folder_name=folder.name if folder is not None else None,
        root_folder_path=构建文件夹完整路径(folder_map, folder) if folder is not None else None,
        root_folder_exposed=bool(session.webdav_expose_root_folder),
        created_at=session.created_at,
        last_used_at=session.last_used_at,
        last_ip=session.last_ip,
        expires_at=session.expires_at,
        revoked_at=session.revoked_at,
    )


@router.get("/credentials", response_model=list[WebDAV凭证信息])
async def 列出WebDAV凭证(
    current_user: 用户 = Depends(获取当前用户),
    db: AsyncSession = Depends(get_db),
) -> list[WebDAV凭证信息]:
    """列出当前有效的 WebDAV 专用用户。"""
    sessions = await 列出指定类型设备会话(db, device_type=设备会话类型.webdav)
    folders = await 列出用户文件夹(db, current_user)
    folder_map = {folder.id: folder for folder in folders}
    now = utcnow()
    return [
        _构建凭证信息(session, folder_map)
        for session in sessions
        if session.revoked_at is None and session.expires_at > now
    ]


@router.post("/credentials", response_model=WebDAV凭证创建响应, status_code=status.HTTP_201_CREATED)
async def 创建WebDAV凭证(
    body: WebDAV凭证创建请求,
    request: Request,
    current_user: 用户 = Depends(获取当前用户),
    db: AsyncSession = Depends(get_db),
) -> WebDAV凭证创建响应:
    """创建 WebDAV 专用用户，用户名用于区分，且只能访问绑定的入口文件夹。"""
    if body.username.casefold() == current_user.username.casefold():
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="用户名不能与主账号用户名相同")

    await get_folder_or_404(db, current_user, body.root_folder_id)

    sessions = await 列出指定类型设备会话(db, device_type=设备会话类型.webdav)
    now = utcnow()
    for session in sessions:
        if session.revoked_at is not None or session.expires_at <= now:
            continue
        if session.device_name.casefold() == body.username.casefold():
            raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="该用户名已被其他 WebDAV 用户使用")

    result = await 创建设备会话(
        db,
        device_name=body.username,
        device_type=设备会话类型.webdav,
        scope=设备会话范围.full_client,
        last_ip=request.client.host if request.client else None,
        last_user_agent=request.headers.get("user-agent"),
        webdav_root_folder_id=body.root_folder_id,
        webdav_expose_root_folder=body.root_folder_exposed,
    )
    return WebDAV凭证创建响应(
        token=result.token,
        expires_at=result.session.expires_at,
        session=设备会话信息.model_validate(result.session),
    )


@router.patch("/credentials/{session_id}", response_model=WebDAV凭证信息)
async def 修改WebDAV凭证(
    session_id: UUID,
    body: WebDAV凭证修改请求,
    current_user: 用户 = Depends(获取当前用户),
    db: AsyncSession = Depends(get_db),
) -> WebDAV凭证信息:
    """修改 WebDAV 专用用户的入口文件夹与路径暴露方式。"""
    result = await db.execute(
        select(用户设备会话).where(
            用户设备会话.id == session_id,
            用户设备会话.device_type == 设备会话类型.webdav,
        )
    )
    session = result.scalar_one_or_none()
    now = utcnow()
    if session is None or session.revoked_at is not None or session.expires_at <= now:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="WebDAV 访问密码不存在或已失效",
        )

    await get_folder_or_404(db, current_user, body.root_folder_id)
    session.webdav_root_folder_id = body.root_folder_id
    session.webdav_expose_root_folder = body.root_folder_exposed
    await db.flush()

    folders = await 列出用户文件夹(db, current_user)
    folder_map = {folder.id: folder for folder in folders}
    logger.info(
        "修改 WebDAV 凭证：session_id=%s root_folder_id=%s root_folder_exposed=%s",
        session.id,
        body.root_folder_id,
        body.root_folder_exposed,
    )
    return _构建凭证信息(session, folder_map)


@router.delete("/credentials/{session_id}", status_code=status.HTTP_204_NO_CONTENT)
async def 删除WebDAV凭证(
    session_id: UUID,
    _current_user: 用户 = Depends(获取当前用户),
    db: AsyncSession = Depends(get_db),
) -> None:
    """吊销指定 WebDAV 专用用户。"""
    await 按ID吊销指定类型设备会话(
        db,
        target_session_id=session_id,
        device_type=设备会话类型.webdav,
    )


__all__ = [
    "WebDAV凭证信息",
    "WebDAV凭证创建响应",
    "WebDAV凭证创建请求",
    "WebDAV凭证修改请求",
    "router",
]
