"""MCP 工具运行上下文。"""

from __future__ import annotations

from dataclasses import dataclass

from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.auth.credential_models import MCPCredential
from app.modules.users.models import 用户


@dataclass(slots=True)
class MCP调用上下文:
    """单次 MCP 工具调用上下文。"""

    user: 用户
    device_session: MCPCredential | None
    source: str
    modules: frozenset[str] | None = None
    db: AsyncSession | None = None
