"""系统与统计 Schema。"""

from __future__ import annotations

from datetime import date, datetime
from typing import Any, Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.modules.system.models import DEFAULT_SITE_AUTHOR

SSG更新模式 = Literal["on_publish", "scheduled"]


class 仪表盘统计(BaseModel):
    """用户仪表板统计数据响应。"""

    total_articles: int
    total_views: int
    total_todos: int
    current_month_bill_income_cent: int = 0
    current_month_bill_expense_cent: int = 0
    current_month_bill_net_cent: int = 0
    current_month_bill_record_count: int = 0
    recent_views: list[dict] = []


class 博客统计(BaseModel):
    """博客站点统计响应。"""

    total_articles: int
    total_categories: int
    total_tags: int
    total_words: int
    last_published_at: datetime | None = None


class 待办完成历史项信息(BaseModel):
    """待办完成历史明细项。"""

    todo_id: UUID
    title: str
    completed_count: int
    normalized_score: float


class 待办完成历史日信息(BaseModel):
    """待办完成历史单日汇总。"""

    model_config = ConfigDict(json_schema_serialization_defaults_required=True)

    date: date
    completed_count: int
    score: float
    items: list[待办完成历史项信息] = []


class 待办完成历史信息(BaseModel):
    """待办完成历史区间响应。"""

    start_date: date
    end_date: date
    max_completed_count: int
    total_completed_count: int
    max_score: float
    total_score: float
    days: list[待办完成历史日信息]


class 系统请求事件信息(BaseModel):
    """系统请求事件。"""

    method: str
    path: str
    status_code: int
    duration_ms: float
    happened_at: datetime
    detail: str | None = None


class 系统请求聚合信息(BaseModel):
    """系统请求聚合项。"""

    method: str
    path: str
    count: int
    last_status_code: int
    last_happened_at: datetime
    max_duration_ms: float
    avg_duration_ms: float
    detail: str | None = None


class 系统运行时快照信息(BaseModel):
    """系统运行摘要。"""

    recent_window_minutes: int
    slow_request_threshold_ms: float
    error_count: int = 0
    slow_request_count: int = 0
    top_error_routes: list[系统请求聚合信息] = []
    top_slow_routes: list[系统请求聚合信息] = []
    recent_errors: list[系统请求事件信息] = []
    recent_slow_requests: list[系统请求事件信息] = []


class 系统状态(BaseModel):
    """系统状态响应。"""

    cpu_percent: float
    memory_total_gb: float
    memory_used_gb: float
    memory_percent: float
    disk_total_gb: float
    disk_used_gb: float
    disk_percent: float
    uptime_seconds: float
    health: "健康检查信息"
    runtime: 系统运行时快照信息


class 健康组件状态(BaseModel):
    """健康检查组件状态。"""

    status: str
    detail: str | None = None


class 健康检查信息(BaseModel):
    """健康检查响应。"""

    status: str
    checked_at: datetime
    database: 健康组件状态
    redis: 健康组件状态
    minio: 健康组件状态


class 系统设置信息(BaseModel):
    """系统设置数据响应。"""

    site_author: str = DEFAULT_SITE_AUTHOR
    comments_enabled: bool = False
    comments_hidden: bool = True
    comments_require_approval: bool = True
    tools_enabled: bool = False
    ai_chat_enabled: bool = False
    feed_show_unpublished: bool = False
    ssg_update_mode: SSG更新模式 = "on_publish"
    ssg_schedule_interval_minutes: int = 60


class 公开系统设置信息(BaseModel):
    """公开可见的系统设置，不包含仅后台可见的运维配置。"""

    site_author: str = DEFAULT_SITE_AUTHOR
    comments_enabled: bool = False
    comments_hidden: bool = True
    tools_enabled: bool = False
    ai_chat_enabled: bool = False


class 系统设置更新(BaseModel):
    """系统设置更新请求。"""

    site_author: str | None = Field(default=None, min_length=1, max_length=40)
    comments_enabled: bool | None = None
    comments_hidden: bool | None = None
    comments_require_approval: bool | None = None
    tools_enabled: bool | None = None
    ai_chat_enabled: bool | None = None
    feed_show_unpublished: bool | None = None
    ssg_update_mode: SSG更新模式 | None = None
    ssg_schedule_interval_minutes: int | None = Field(default=None, ge=5, le=1440)

    @field_validator("site_author")
    @classmethod
    def 校验站点作者名(cls, value: str | None) -> str | None:
        """去除首尾空白，拒绝纯空白作者名。"""
        if value is None:
            return None
        文本 = value.strip()
        if not 文本:
            raise ValueError("站点作者名不能为空")
        return 文本


class SSG重建请求(BaseModel):
    """手动触发 SSG 重建请求。"""

    mode: Literal["incremental", "full"] = "incremental"
    slugs: list[str] | None = None


class SSG重建响应(BaseModel):
    """手动触发 SSG 重建响应。"""

    accepted: bool
    status: str
    mode: str


class SSG状态信息(BaseModel):
    """SSG 运行状态与配置摘要。"""

    configured: bool
    reachable: bool
    update_mode: SSG更新模式
    schedule_interval_minutes: int
    status: str
    pending: bool = False
    last_started_at: str | None = None
    last_finished_at: str | None = None
    last_reason: str | None = None
    last_result: dict[str, Any] | None = None
    last_error: str | None = None


class 页面浏览记录请求(BaseModel):
    """页面访问记录请求。"""

    path: str = Field(default="/", max_length=500)
    article_id: UUID | None = None


class 访客访问记录信息(BaseModel):
    """访客访问记录。"""

    id: UUID
    ip: str
    user_agent: str
    path: str
    visit_count: int
    first_visited_at: datetime
    last_visited_at: datetime


class 访客访问列表信息(BaseModel):
    """访客访问记录分页列表。"""

    items: list[访客访问记录信息] = []
    total: int
    page: int
    page_size: int
    pages: int
    total_visits: int
    unique_visitors: int
