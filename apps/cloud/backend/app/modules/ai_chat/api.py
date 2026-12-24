"""AI 对话与管理路由。"""

from typing import Literal

from fastapi import APIRouter, Depends, Query
from fastapi.responses import StreamingResponse
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.ai_chat.schemas import (
    AI聊天请求,
    AI调用日志列表,
    AI模型发现请求,
    AI模型读取,
    AI设置读取,
    AI设置更新,
    AI测试请求,
    AI测试响应,
    AI工具模块信息,
)
from app.modules.ai_chat.service import (
    列出AI调用日志,
    列出AI工具模块,
    发现AI模型,
    执行AI测试,
    更新AI设置,
    流式生成AI回复,
    读取AI设置,
    预检AI聊天请求,
)
from app.modules.users.models import 用户
from app.shared.auth.deps import 要求当前用户
from app.shared.db.session import get_db

router = APIRouter(tags=["ai"])


@router.post("/ai/chat")
async def AI聊天(
    body: AI聊天请求, user: 用户 = Depends(要求当前用户), db: AsyncSession = Depends(get_db)
) -> StreamingResponse:
    """发送文本对话，返回 SSE 文本、错误与完成事件。"""
    await 预检AI聊天请求(db, user, body)
    return StreamingResponse(
        流式生成AI回复(db, user, body),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


@router.get("/ai/settings", response_model=AI设置读取)
async def 获取AI设置(
    current_user: 用户 = Depends(要求当前用户), db: AsyncSession = Depends(get_db)
) -> AI设置读取:
    """读取 AI 配置。"""
    return await 读取AI设置(db)


@router.put("/ai/settings", response_model=AI设置读取)
async def 保存AI设置(
    body: AI设置更新, current_user: 用户 = Depends(要求当前用户), db: AsyncSession = Depends(get_db)
) -> AI设置读取:
    """完整保存配置及可选的新密钥。"""
    return await 更新AI设置(db, body)


@router.get("/ai/tool-modules", response_model=list[AI工具模块信息])
async def 获取AI工具模块(
    current_user: 用户 = Depends(要求当前用户),
) -> list[AI工具模块信息]:
    """列出可启用的内置工具模块。"""
    return 列出AI工具模块()


@router.post("/ai/models", response_model=list[AI模型读取])
async def 获取AI模型(
    body: AI模型发现请求,
    current_user: 用户 = Depends(要求当前用户),
    db: AsyncSession = Depends(get_db),
) -> list[AI模型读取]:
    """读取当前表单连接的模型列表。"""
    return await 发现AI模型(db, body)


@router.post("/ai/test", response_model=AI测试响应)
async def 测试AI配置(
    body: AI测试请求, user: 用户 = Depends(要求当前用户), db: AsyncSession = Depends(get_db)
) -> AI测试响应:
    """使用正式调用流程验证已保存配置或表单草稿。"""
    return await 执行AI测试(db, user, body)


@router.get("/ai/logs", response_model=AI调用日志列表)
async def 获取AI调用日志(
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    sort_by: Literal[
        "created_at",
        "api_format",
        "model",
        "status",
        "duration_ms",
        "first_token_ms",
        "message_count",
        "total_tokens",
        "tool_calls",
    ] = Query(default="created_at"),
    sort_order: Literal["asc", "desc"] = Query(default="desc"),
    status: Literal["running", "success", "error", "cancelled", "incomplete"] | None = None,
    source: str | None = Query(default=None, max_length=100),
    current_user: 用户 = Depends(要求当前用户),
    db: AsyncSession = Depends(get_db),
) -> AI调用日志列表:
    """筛选并分页读取调用记录。"""
    return await 列出AI调用日志(
        db,
        page=page,
        page_size=page_size,
        sort_by=sort_by,
        sort_order=sort_order,
        status=status,
        source=source,
    )
