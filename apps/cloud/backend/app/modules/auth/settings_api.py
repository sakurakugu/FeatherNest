"""认证扩展配置管理路由。"""

from __future__ import annotations

from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.auth.settings_schemas import 认证设置更新, 认证设置读取
from app.modules.auth.settings_service import 更新认证设置, 读取认证设置
from app.modules.users.models import 用户
from app.shared.auth.deps import 要求当前用户
from app.shared.db.session import get_db

router = APIRouter(prefix="/auth/settings", tags=["auth"])


@router.get("", response_model=认证设置读取)
async def 获取认证设置(
    current_user: 用户 = Depends(要求当前用户),
    db: AsyncSession = Depends(get_db),
) -> 认证设置读取:
    """读取人机验证、OIDC 与扫码登录配置。"""
    return await 读取认证设置(db)


@router.put("", response_model=认证设置读取)
async def 保存认证设置(
    body: 认证设置更新,
    current_user: 用户 = Depends(要求当前用户),
    db: AsyncSession = Depends(get_db),
) -> 认证设置读取:
    """保存人机验证、OIDC 与扫码登录配置。"""
    return await 更新认证设置(db, body)
