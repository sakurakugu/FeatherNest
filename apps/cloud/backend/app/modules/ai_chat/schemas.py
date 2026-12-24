"""AI 对话与管理接口的数据结构。"""

from __future__ import annotations

from datetime import datetime
from typing import Literal
from urllib.parse import urlsplit
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.mcp.registry import 规范化模块列表

AI接口协议 = Literal["responses", "chat_completions"]
AI工具权限 = Literal["off", "readonly", "full"]


class AI消息Part(BaseModel):
    """聊天挂件中的文本片段。"""

    type: Literal["text"] = "text"
    text: str | None = None


class AI聊天消息(BaseModel):
    """用户与助手的历史消息。"""

    id: str | None = Field(default=None, max_length=100)
    role: Literal["system", "user", "assistant"]
    content: str = Field(default="", max_length=20000)
    parts: list[AI消息Part] | None = Field(default=None, max_length=100)


class AI聊天请求(BaseModel):
    """AI 聊天请求。"""

    messages: list[AI聊天消息] = Field(min_length=1, max_length=40)

    @field_validator("messages")
    @classmethod
    def 校验客户端消息(cls, value: list[AI聊天消息]) -> list[AI聊天消息]:
        """客户端仅能提交用户与助手消息。"""
        if any(message.role == "system" for message in value):
            raise ValueError("系统提示词请在 AI 管理配置中设置")
        if (
            sum(
                len(message.content) + sum(len(part.text or "") for part in message.parts or [])
                for message in value
            )
            > 800000
        ):
            raise ValueError("聊天历史内容过长")
        return value


class AI运行配置(BaseModel):
    """可保存或在测试中临时使用的完整配置。"""

    model_config = ConfigDict(extra="forbid")

    enabled: bool = False
    api_format: AI接口协议 = "responses"
    base_url: str = Field(default="https://api.openai.com/v1", max_length=1000)
    model: str = Field(default="", max_length=200)
    max_output_tokens: int | None = Field(default=None, ge=1, le=1048576)
    timeout_seconds: float = Field(default=300, ge=1, le=600)
    system_prompt: str = Field(
        default="你是栖羽，回答要简洁、准确，并优先帮助用户完成实际任务。", max_length=20000
    )
    reasoning_effort: str = Field(default="", max_length=32, pattern=r"^[a-z0-9_]*$")
    tool_scope: AI工具权限 = "readonly"
    tool_modules: list[str] | None = Field(
        default=None, description="启用的内置工具模块 ID 列表，留空表示全部模块"
    )
    max_tool_rounds: int = Field(default=8, ge=1, le=32)

    @field_validator("base_url", "model", "system_prompt", "reasoning_effort")
    @classmethod
    def 规范化文本(cls, value: str) -> str:
        """清理配置字段的首尾空白。"""
        return value.strip()

    @field_validator("tool_modules")
    @classmethod
    def 校验工具模块(cls, value: list[str] | None) -> list[str] | None:
        """校验并规范化启用的工具模块列表。"""
        return 规范化模块列表(value)

    @field_validator("base_url")
    @classmethod
    def 校验接口地址(cls, value: str) -> str:
        """接口根地址必须是完整 HTTP 地址。"""
        parsed = urlsplit(value)
        if (
            parsed.scheme not in {"http", "https"}
            or not parsed.hostname
            or parsed.username
            or parsed.password
            or parsed.query
            or parsed.fragment
        ):
            raise ValueError("请输入完整的 HTTP 或 HTTPS 接口根地址，不含账号、查询参数或片段")
        return value.rstrip("/")


class AI设置更新(AI运行配置):
    """保存配置，省略密钥表示沿用，空字符串表示清除。"""

    secret: str | None = Field(default=None, max_length=10000)


class AI设置读取(AI运行配置):
    """仅返回密钥的配置状态。"""

    has_secret: bool
    secret_updated_at: datetime | None = None
    updated_at: datetime | None = None


class AI工具模块信息(BaseModel):
    """可启用的内置工具模块。"""

    id: str
    name: str
    description: str


class AI模型发现请求(BaseModel):
    """从当前表单连接获取模型列表。"""

    base_url: str = Field(max_length=1000)
    secret: str | None = Field(default=None, max_length=10000)

    @field_validator("base_url")
    @classmethod
    def 校验地址(cls, value: str) -> str:
        """复用运行配置的地址校验。"""
        return AI运行配置.校验接口地址(value.strip())


class AI模型读取(BaseModel):
    """模型列表及网关提供的可选能力信息。"""

    id: str
    name: str
    context_window: int | None = None
    max_output_tokens: int | None = None
    reasoning_levels: list[str] = Field(default_factory=list)
    native_endpoints: list[str] = Field(default_factory=list)


class AI测试请求(BaseModel):
    """测试已保存配置或当前表单草稿。"""

    message: str = Field(min_length=1, max_length=4000)
    config: AI设置更新 | None = None
    use_tools: bool = False


class AI测试响应(BaseModel):
    """测试结果与多轮调用合计用量。"""

    content: str
    duration_ms: int
    first_token_ms: int | None
    prompt_tokens: int | None
    completion_tokens: int | None
    total_tokens: int | None
    cached_tokens: int | None
    reasoning_tokens: int | None
    tool_calls: int
    finish_reason: str


class AI调用日志读取(BaseModel):
    """AI 调用记录。"""

    model_config = ConfigDict(from_attributes=True)

    id: UUID
    api_format: str
    model: str
    source: str
    status: str
    prompt_tokens: int | None
    completion_tokens: int | None
    total_tokens: int | None
    cached_tokens: int | None
    reasoning_tokens: int | None
    first_token_ms: int | None
    tool_calls: int
    finish_reason: str | None
    duration_ms: int
    message_count: int
    error_type: str | None
    error_message: str | None
    created_at: datetime


class AI调用日志列表(BaseModel):
    """分页调用记录。"""

    items: list[AI调用日志读取]
    total: int
    page: int
    page_size: int
    pages: int
