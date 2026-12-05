"""管理系统状态路由。"""

from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Depends, Header
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.http_cache import 构建条件JSON响应
from app.modules.users.models import 用户
from app.modules.system.schemas import (
    SSG重建请求,
    SSG重建响应,
    SSG状态信息,
    公开系统设置信息,
    系统设置信息,
    系统设置更新,
    系统状态,
)
from app.modules.system.service import (
    构建公开系统设置,
    get_system_status,
    读取系统设置,
    读取系统设置含更新时间,
    更新系统设置,
)
from app.modules.system.ssg import 发送SSG重建请求, 获取SSG状态
from app.shared.auth.deps import 要求当前用户
from app.shared.db.session import get_db

router = APIRouter(prefix="/system", tags=["system"])


@router.get("/status", response_model=系统状态)
async def system_status(current_user: 用户 = Depends(要求当前用户)):
    """获取系统状态信息。"""
    return await get_system_status()


@router.get("/public-settings", response_model=公开系统设置信息)
async def 获取公开设置(
    if_none_match: Annotated[str | None, Header()] = None,
    if_modified_since: Annotated[str | None, Header()] = None,
    db: AsyncSession = Depends(get_db),
):
    """获取公开系统设置。"""
    payload, last_modified = await 读取系统设置含更新时间(db)
    return 构建条件JSON响应(
        构建公开系统设置(payload),
        last_modified=last_modified,
        if_none_match=if_none_match,
        if_modified_since=if_modified_since,
        # 系统设置会由后台即时修改，禁止浏览器在 max-age 内直接使用旧响应。
        # 保留 ETag/Last-Modified，以便内容未变化时仍可通过 304 降低传输开销。
        cache_scope="no-cache",
        max_age=0,
    )


@router.get("/settings", response_model=系统设置信息)
async def get_settings(
    current_user: 用户 = Depends(要求当前用户),
    db: AsyncSession = Depends(get_db),
):
    """获取完整系统设置。"""
    return await 读取系统设置(db)


@router.patch("/settings", response_model=系统设置信息)
async def patch_settings(
    body: 系统设置更新,
    current_user: 用户 = Depends(要求当前用户),
    db: AsyncSession = Depends(get_db),
):
    """更新系统设置。"""
    return await 更新系统设置(db, body)


@router.get("/ssg/status", response_model=SSG状态信息)
async def get_ssg_status(
    current_user: 用户 = Depends(要求当前用户),
    db: AsyncSession = Depends(get_db),
):
    """查询博客静态页面（SSG）配置与运行状态。"""
    return await 获取SSG状态(db)


@router.post("/ssg/rebuild", response_model=SSG重建响应)
async def rebuild_ssg(
    body: SSG重建请求,
    current_user: 用户 = Depends(要求当前用户),
):
    """手动触发博客静态页面增量或全量更新。"""
    return await 发送SSG重建请求(mode=body.mode, slugs=body.slugs, reason="后台手动触发")
