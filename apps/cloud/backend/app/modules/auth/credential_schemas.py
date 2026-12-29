"""WebDAV 凭证与 MCP 令牌 Schema。"""

from __future__ import annotations

from datetime import datetime
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.mcp.registry import 规范化模块列表
from app.modules.auth.credential_models import MCP权限范围


class MCP令牌创建请求(BaseModel):
    """MCP 令牌创建请求。"""

    name: str = Field(default="AI MCP", min_length=1, max_length=100)
    scope: MCP权限范围 = MCP权限范围.readonly
    mcp_modules: list[str] | None = Field(
        default=None, description="启用的工具模块 ID 列表，留空表示全部模块"
    )
    client_version: str | None = Field(default=None, max_length=50)
    platform: str | None = Field(default=None, max_length=50)

    @field_validator("name")
    @classmethod
    def normalize_name(cls, value: str) -> str:
        """规范化令牌名称。"""
        normalized = value.strip()
        if not normalized:
            raise ValueError("令牌名称不能为空")
        return normalized

    @field_validator("mcp_modules")
    @classmethod
    def validate_mcp_modules(cls, value: list[str] | None) -> list[str] | None:
        """校验并规范化启用的 MCP 模块列表。"""
        return 规范化模块列表(value)


class MCP令牌信息(BaseModel):
    """MCP 令牌元数据，不包含令牌明文或摘要。"""

    model_config = ConfigDict(from_attributes=True)

    id: UUID
    name: str
    scope: MCP权限范围
    mcp_modules: list[str] | None = None
    client_version: str | None = None
    platform: str | None = None
    last_ip: str | None = None
    last_user_agent: str | None = None
    expires_at: datetime
    last_used_at: datetime
    created_at: datetime
    revoked_at: datetime | None = None


class MCP令牌创建响应(BaseModel):
    """MCP 令牌创建响应。"""

    token: str
    expires_at: datetime
    credential: MCP令牌信息
