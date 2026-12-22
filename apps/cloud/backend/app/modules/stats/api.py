"""统计和分析路由。"""

from __future__ import annotations

from datetime import date
from typing import Literal

from fastapi import APIRouter, Depends, Query, Request, Response, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.users.models import 用户
from app.modules.stats.schemas import 博客统计, 仪表盘统计, 访客访问列表信息, 页面浏览记录请求, 待办完成历史信息
from app.modules.stats.service import 获取博客统计, 获取仪表盘统计, 获取待办完成历史, 获取访客访问列表, 记录页面浏览
from app.shared.auth.deps import 获取当前用户, 获取当前用户可选
from app.shared.db.session import get_db
from app.shared.engagement import 确保访客ID, 是否自动化客户端

router = APIRouter(prefix="/stats", tags=["stats"])


@router.get("/blog", response_model=博客统计)
async def blog_stats(
    user: 用户 | None = Depends(获取当前用户可选),
    db: AsyncSession = Depends(get_db),
):
    """
    获取博客公开站点统计。

    Args:
        user: 当前登录用户，可为空
        db: 数据库会话

    Returns:
        博客统计: 博客站点统计
    """
    return await 获取博客统计(db, user=user)


@router.get("/dashboard", response_model=仪表盘统计)
async def dashboard_stats(
    user: 用户 = Depends(获取当前用户),
    db: AsyncSession = Depends(get_db),
):
    """
    获取用户仪表板统计数据。

    Args:
        user: 当前登录用户
        db: 数据库会话

    Returns:
        仪表盘统计: 仪表板统计
    """
    return await 获取仪表盘统计(db, user)


@router.get("/todos/completion-history", response_model=待办完成历史信息)
async def todo_completion_history(
    start_date: date = Query(..., description="开始日期，格式 YYYY-MM-DD"),
    end_date: date = Query(..., description="结束日期，格式 YYYY-MM-DD"),
    _user: 用户 = Depends(获取当前用户),
    db: AsyncSession = Depends(get_db),
):
    """
    获取待办完成历史。

    Args:
        start_date: 开始日期
        end_date: 结束日期
        db: 数据库会话

    Returns:
        待办完成历史信息: 完成历史
    """
    return await 获取待办完成历史(
        db,
        start_date=start_date,
        end_date=end_date,
    )


@router.post("/pageview", status_code=status.HTTP_204_NO_CONTENT)
async def post_pageview(
    body: 页面浏览记录请求,
    request: Request,
    response: Response,
    user: 用户 | None = Depends(获取当前用户可选),
    db: AsyncSession = Depends(get_db),
):
    """
    记录匿名访客的页面浏览量，并发放文章浏览去重所需的访客标识。

    Args:
        body: 页面访问请求体
        request: FastAPI 请求对象
        response: FastAPI 响应对象
        user: 当前登录用户，可为空；已登录访问不计入访问统计
        db: 数据库会话
    """
    user_agent = request.headers.get("user-agent", "")
    if user is not None or 是否自动化客户端(user_agent):
        return
    确保访客ID(request, response)
    await 记录页面浏览(
        db,
        body=body,
        client_ip=request.client.host if request.client else "unknown",
        user_agent=user_agent,
    )


@router.get("/visitors", response_model=访客访问列表信息)
async def visitor_access_list(
    page: int = Query(1, ge=1, description="页码，从 1 开始"),
    page_size: int = Query(20, ge=1, le=100, description="每页条数"),
    keyword: str | None = Query(None, max_length=100, description="按 IP、设备标识或路径搜索"),
    sort_by: Literal["last_visited_at", "first_visited_at", "visit_count"] = Query(
        "last_visited_at", description="排序字段"
    ),
    sort_order: Literal["asc", "desc"] = Query("desc", description="排序方向"),
    _user: 用户 = Depends(获取当前用户),
    db: AsyncSession = Depends(get_db),
):
    """
    分页获取访客访问记录：相同 IP、User-Agent 与路径合并为一条并展示累计次数。

    Args:
        page: 页码
        page_size: 每页条数
        keyword: 搜索关键字
        sort_by: 排序字段
        sort_order: 排序方向
        _user: 当前登录用户
        db: 数据库会话

    Returns:
        访客访问列表信息: 访问记录及累计次数
    """
    return await 获取访客访问列表(
        db,
        page=page,
        page_size=page_size,
        keyword=keyword,
        sort_by=sort_by,
        sort_order=sort_order,
    )
