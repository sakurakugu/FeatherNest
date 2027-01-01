"""友链模块路由。"""

from __future__ import annotations

from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Header, Query, Request, status
from slowapi import Limiter
from slowapi.util import get_remote_address

from app.core.config import settings
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.http_cache import UTC时间戳起点, 构建条件JSON响应
from app.modules.users.models import 用户
from app.modules.friend_links.models import 友链
from app.modules.friend_links.schemas import (
    友链创建,
    友链交换请求,
    友链公开信息,
    友链信息,
    友链更新,
    友链列表响应,
    友链排序字段,
)
from app.modules.friend_links.service import (
    批准友链 as 批准友链_service,
    创建友链 as 创建友链_service,
    删除友链 as 删除友链_service,
    恢复友链 as 恢复友链_service,
    交换友链 as 交换友链_service,
    获取友链或404,
    列出友链分类 as 列出友链分类_service,
    列出友链 as 列出友链_service,
    列出公开友链 as 列出公开友链_service,
    拒绝友链 as 拒绝友链_service,
    更新友链 as 更新友链_service,
)
from app.shared.auth.deps import 要求当前用户
from app.shared.db.session import get_db

router = APIRouter(prefix="/friend-links", tags=["friend-links"])
申请限流器 = Limiter(
    key_func=get_remote_address,
    storage_uri=settings.REDIS_URL,
    storage_options={"key_prefix": settings.REDIS_KEY_PREFIX + "LIMITS"},
)


@router.get("", response_model=友链列表响应)
async def 列出友链(
    page: int = Query(1, ge=1),
    page_size: int = Query(10, ge=1, le=100),
    status: str | None = None,
    is_deleted: bool = Query(False, description="是否显示回收站友链"),
    search: str | None = Query(None, max_length=200, description="搜索网站名称、链接、描述或联系人"),
    category: str | None = Query(None, max_length=50, description="按友链分类筛选"),
    uncategorized: bool = Query(False, description="只显示未分类友链"),
    is_auto_exchange: bool | None = Query(None, description="是否为自动交换友链"),
    sort_by: 友链排序字段 | None = Query(None, description="排序字段"),
    sort_order: Literal["asc", "desc"] = Query("desc", description="排序方向"),
    current_user: 用户 = Depends(要求当前用户),
    db: AsyncSession = Depends(get_db),
):
    """获取管理端友链列表。"""
    return await 列出友链_service(
        db, page=page, page_size=page_size, status=status, is_deleted=is_deleted,
        search=search, category=category, uncategorized=uncategorized, is_auto_exchange=is_auto_exchange,
        sort_by=sort_by, sort_order=sort_order,
    )


@router.get("/categories", response_model=list[str])
async def 列出友链分类(
    current_user: 用户 = Depends(要求当前用户),
    db: AsyncSession = Depends(get_db),
):
    """获取已有的友链分类列表。"""
    return await 列出友链分类_service(db)


@router.get("/public", response_model=list[友链公开信息])
async def 列出公开友链(
    if_none_match: Annotated[str | None, Header()] = None,
    if_modified_since: Annotated[str | None, Header()] = None,
    db: AsyncSession = Depends(get_db),
):
    """获取公开友链列表。"""
    payload = await 列出公开友链_service(db)
    last_modified_result = await db.execute(select(func.max(友链.updated_at)))
    last_modified = last_modified_result.scalar_one() or UTC时间戳起点
    return 构建条件JSON响应(
        payload,
        last_modified=last_modified,
        if_none_match=if_none_match,
        if_modified_since=if_modified_since,
        cache_scope="public",
        max_age=300,
    )


@router.get("/{friend_link_id}", response_model=友链信息)
async def 获取友链(
    friend_link_id: str,
    current_user: 用户 = Depends(要求当前用户),
    db: AsyncSession = Depends(get_db),
):
    """获取友链详情。"""
    return await 获取友链或404(db, friend_link_id)


@router.post("", response_model=友链信息, status_code=status.HTTP_201_CREATED)
async def 创建友链(
    body: 友链创建,
    current_user: 用户 = Depends(要求当前用户),
    db: AsyncSession = Depends(get_db),
):
    """创建友链。"""
    return await 创建友链_service(db, body)


@router.patch("/{friend_link_id}", response_model=友链信息)
async def 更新友链(
    friend_link_id: str,
    body: 友链更新,
    current_user: 用户 = Depends(要求当前用户),
    db: AsyncSession = Depends(get_db),
):
    """更新友链。"""
    return await 更新友链_service(db, friend_link_id, body)


@router.delete("/{friend_link_id}", status_code=status.HTTP_204_NO_CONTENT)
async def 删除友链(
    friend_link_id: str,
    permanent: bool = Query(False, description="是否永久删除"),
    current_user: 用户 = Depends(要求当前用户),
    db: AsyncSession = Depends(get_db),
):
    """删除友链。"""
    await 删除友链_service(db, friend_link_id, permanent=permanent)


@router.post("/{friend_link_id}/restore", response_model=友链信息)
async def 恢复友链(
    friend_link_id: str,
    current_user: 用户 = Depends(要求当前用户),
    db: AsyncSession = Depends(get_db),
):
    """从回收站恢复友链。"""
    return await 恢复友链_service(db, friend_link_id)


@router.post("/exchange", response_model=dict)
@申请限流器.limit("2/minute; 5/hour")
async def 交换友链(
    request: Request,
    body: 友链交换请求,
    db: AsyncSession = Depends(get_db),
):
    """提交友链申请。"""
    return await 交换友链_service(db, body)


@router.post("/{friend_link_id}/approve", response_model=友链信息)
async def 批准友链(
    friend_link_id: str,
    current_user: 用户 = Depends(要求当前用户),
    db: AsyncSession = Depends(get_db),
):
    """通过友链申请。"""
    return await 批准友链_service(db, friend_link_id)


@router.post("/{friend_link_id}/reject", response_model=友链信息)
async def 拒绝友链(
    friend_link_id: str,
    current_user: 用户 = Depends(要求当前用户),
    db: AsyncSession = Depends(get_db),
):
    """拒绝友链申请。"""
    return await 拒绝友链_service(db, friend_link_id)

