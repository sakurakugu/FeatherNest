"""MCP 工具执行运行时。"""

from __future__ import annotations

from time import perf_counter
from typing import Any
from uuid import UUID

from fastapi import HTTPException, status
from app.mcp.context import MCP调用上下文
from app.mcp.operation_log import 记录MCP操作失败, 记录MCP操作成功
from app.mcp.registry import 获取工具
from app.modules.auth.credential_models import MCPCredential, MCP权限范围
from app.modules.users.common import 获取唯一用户
from app.shared.db.session import async_session_factory
from app.shared.kernel.logger import get_logger

logger = get_logger(__name__)


def _是否允许调用(scope: MCP权限范围 | str | None, permission: str) -> bool:
    """判断 MCP 令牌权限是否允许调用工具。"""
    if isinstance(scope, MCP权限范围):
        scope = scope.value
    if permission == "readonly":
        return scope in (MCP权限范围.readonly.value, MCP权限范围.full.value) or scope is None
    return scope == MCP权限范围.full.value or scope is None


async def 从声明构建MCP上下文(claims: dict[str, Any], *, source: str) -> MCP调用上下文:
    """从 MCP 认证声明构造工具上下文。"""
    credential_id = claims.get("credential_id")

    async with async_session_factory() as db:
        try:
            user = await 获取唯一用户(db)
        except HTTPException:
            raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="账号不存在")

        mcp_credential: MCPCredential | None = None
        if isinstance(credential_id, str):
            mcp_credential = await db.get(MCPCredential, UUID(credential_id))
        modules = (
            frozenset(mcp_credential.mcp_modules)
            if mcp_credential is not None and mcp_credential.mcp_modules is not None
            else None
        )
        return MCP调用上下文(
            user=user,
            device_session=mcp_credential,
            source=source,
            modules=modules,
        )


async def 执行MCP工具(
    name: str,
    arguments: dict[str, Any],
    context: MCP调用上下文,
) -> dict[str, Any]:
    """执行 MCP 工具并处理权限。"""
    tool = 获取工具(name)
    scope = context.device_session.scope if context.device_session is not None else None
    if not _是否允许调用(scope, tool.permission):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="当前 MCP 权限不足")
    if context.modules is not None and tool.module not in context.modules:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=f"当前 MCP 未启用 {tool.module} 模块",
        )

    logger.info(
        "MCP 工具调用开始 source=%s tool=%s user_id=%s session_id=%s",
        context.source,
        name,
        context.user.id,
        context.device_session.id if context.device_session else None,
    )
    started_at = perf_counter()
    async with async_session_factory() as db:
        context.db = db
        try:
            result = await tool.handler(arguments, context)
            duration_ms = int((perf_counter() - started_at) * 1000)
            operation = None
            already_logged = bool(result.pop("_operation_logged", False))
            if tool.permission == "full" and not already_logged:
                operation = await 记录MCP操作成功(
                    db,
                    user=context.user,
                    device_session=context.device_session,
                    tool_name=name,
                    args_json=arguments,
                    result_json=result,
                    duration_ms=duration_ms,
                )
            await db.commit()
            logger.info(
                "MCP 工具调用完成 source=%s tool=%s user_id=%s session_id=%s duration_ms=%s success=true operation_id=%s",
                context.source,
                name,
                context.user.id,
                context.device_session.id if context.device_session else None,
                duration_ms,
                operation.id if operation else None,
            )
            return result
        except Exception as exc:
            duration_ms = int((perf_counter() - started_at) * 1000)
            await db.rollback()
            if tool.permission == "full":
                async with async_session_factory() as log_db:
                    await 记录MCP操作失败(
                        log_db,
                        user=context.user,
                        device_session=context.device_session,
                        tool_name=name,
                        args_json=arguments,
                        error_message=str(exc),
                        duration_ms=duration_ms,
                    )
                    await log_db.commit()
            logger.exception(
                "MCP 工具调用失败 source=%s tool=%s user_id=%s session_id=%s duration_ms=%s success=false",
                context.source,
                name,
                context.user.id,
                context.device_session.id if context.device_session else None,
                duration_ms,
            )
            raise
        finally:
            context.db = None
