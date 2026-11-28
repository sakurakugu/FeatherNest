"""评论模块路由。"""

from __future__ import annotations

from typing import Literal
from uuid import UUID

from fastapi import APIRouter, Depends, Query, Request, Response, status
from slowapi import Limiter
from slowapi.util import get_remote_address
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.modules.comments.schemas import (
    评论信息,
    评论回复请求,
    评论排序字段,
    评论批量操作请求,
    评论批量操作结果,
    评论点赞信息,
    评论提交,
    评论提交结果,
    评论状态更新,
    评论管理信息,
    评论管理列表响应,
)
from app.modules.comments.service import (
    列出评论 as 列出评论服务,
    列出管理评论 as 列出管理评论服务,
    创建评论 as 创建评论服务,
    回复评论 as 回复评论服务,
    删除评论 as 删除评论服务,
    取消点赞评论 as 取消点赞评论服务,
    恢复评论 as 恢复评论服务,
    批量操作评论 as 批量操作评论服务,
    更新评论状态 as 更新评论状态服务,
    点赞评论 as 点赞评论服务,
)
from app.modules.users.models import 用户
from app.shared.auth.deps import 获取当前用户可选, 要求当前用户
from app.shared.db.session import get_db
from app.shared.engagement import 获取访客ID
from app.shared.kernel.pagination import PaginatedResponse

router = APIRouter(prefix="/comments", tags=["comments"])
评论限流器 = Limiter(key_func=get_remote_address, storage_uri=settings.REDIS_URL)


@router.get("/admin", response_model=评论管理列表响应)
async def 列出管理评论(
    request: Request,
    page: int = Query(1, ge=1, description="页码"),
    page_size: int = Query(20, ge=1, le=100, description="每页数量"),
    status: str | None = Query(None, description="按状态筛选：pending/approved/rejected"),
    is_deleted: bool = Query(False, description="是否查看回收站"),
    path: str | None = Query(None, max_length=500, description="按目标路径筛选"),
    search: str | None = Query(None, max_length=200, description="昵称、内容或邮箱搜索"),
    sort_by: Literal["created_at", "like_count"] = Query("created_at", description="排序字段"),
    sort_order: Literal["asc", "desc"] = Query("desc", description="排序方向"),
    current_user: 用户 = Depends(要求当前用户),
    db: AsyncSession = Depends(get_db),
):
    """获取后台评论管理列表及状态统计。"""
    return await 列出管理评论服务(
        db,
        page=page,
        page_size=page_size,
        status=status,
        is_deleted=is_deleted,
        path=path,
        search=search,
        sort_by=sort_by,
        sort_order=sort_order,
        visitor_id=获取访客ID(request),
    )


@router.post("/admin/batch", response_model=评论批量操作结果)
async def 批量操作评论(
    body: 评论批量操作请求,
    current_user: 用户 = Depends(要求当前用户),
    db: AsyncSession = Depends(get_db),
):
    """批量通过、拒绝或删除评论。"""
    return await 批量操作评论服务(db, body.ids, body.action)


@router.patch("/admin/{comment_id}", response_model=评论管理信息)
async def 更新评论状态(
    comment_id: UUID,
    body: 评论状态更新,
    request: Request,
    current_user: 用户 = Depends(要求当前用户),
    db: AsyncSession = Depends(get_db),
):
    """修改评论审核状态。"""
    return await 更新评论状态服务(
        db,
        comment_id,
        body.status,
        visitor_id=获取访客ID(request),
    )


@router.post("/admin/{comment_id}/reply", response_model=评论管理信息)
async def 回复评论(
    comment_id: UUID,
    body: 评论回复请求,
    request: Request,
    current_user: 用户 = Depends(要求当前用户),
    db: AsyncSession = Depends(get_db),
):
    """以站长身份回复评论。"""
    return await 回复评论服务(
        db,
        comment_id,
        body.content,
        当前用户=current_user,
        request=request,
        visitor_id=获取访客ID(request),
    )


@router.delete("/admin/{comment_id}", status_code=status.HTTP_204_NO_CONTENT)
async def 删除评论(
    comment_id: UUID,
    permanent: bool = Query(False, description="是否彻底删除"),
    current_user: 用户 = Depends(要求当前用户),
    db: AsyncSession = Depends(get_db),
):
    """删除评论，默认移入回收站。"""
    await 删除评论服务(db, comment_id, permanent=permanent)


@router.post("/admin/{comment_id}/restore", response_model=评论管理信息)
async def 恢复评论(
    comment_id: UUID,
    request: Request,
    current_user: 用户 = Depends(要求当前用户),
    db: AsyncSession = Depends(get_db),
):
    """从回收站恢复评论。"""
    return await 恢复评论服务(db, comment_id, visitor_id=获取访客ID(request))


@router.get("", response_model=PaginatedResponse[评论信息])
async def 列出评论(
    request: Request,
    path: str = Query(..., min_length=1, max_length=500, pattern="^/", description="评论目标路径"),
    page: int = Query(1, ge=1, description="页码"),
    page_size: int = Query(10, ge=1, le=50, description="每页数量"),
    sort: 评论排序字段 = Query("newest", description="排序方式：newest/oldest/hot"),
    include_pending: bool = Query(False, description="站长是否包含待审核评论"),
    current_user: 用户 | None = Depends(获取当前用户可选),
    db: AsyncSession = Depends(get_db),
):
    """获取公开评论列表。"""
    return await 列出评论服务(
        db,
        path=path,
        page=page,
        page_size=page_size,
        sort=sort,
        include_pending=include_pending,
        当前用户=current_user,
        visitor_id=获取访客ID(request),
    )


@router.post("", response_model=评论提交结果, status_code=status.HTTP_201_CREATED)
@评论限流器.limit("3/minute; 20/hour")
async def 发表评论(
    body: 评论提交,
    request: Request,
    current_user: 用户 | None = Depends(获取当前用户可选),
    db: AsyncSession = Depends(get_db),
):
    """发表评论，游客评论默认需要审核。"""
    return await 创建评论服务(db, body, 当前用户=current_user, request=request)


@router.post("/{comment_id}/like", response_model=评论点赞信息)
async def 点赞评论(
    comment_id: UUID,
    request: Request,
    response: Response,
    db: AsyncSession = Depends(get_db),
):
    """点赞评论，重复点赞不会重复计数。"""
    return await 点赞评论服务(db, comment_id, request, response)


@router.delete("/{comment_id}/like", response_model=评论点赞信息)
async def 取消点赞评论(
    comment_id: UUID,
    request: Request,
    db: AsyncSession = Depends(get_db),
):
    """取消点赞评论。"""
    return await 取消点赞评论服务(db, comment_id, request)
