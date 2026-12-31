"""待办相关 Schema。"""

from __future__ import annotations

from datetime import datetime
from typing import Any, Literal
from uuid import UUID

from pydantic import AwareDatetime, BaseModel, ConfigDict, Field, field_validator, model_validator

from app.modules.todos.models import RecurrenceType, TodoStatus


class ReminderRule(BaseModel):
    """相对开始、截止时间的提醒，或指定时刻的一次性提醒。"""

    model_config = ConfigDict(extra="forbid")
    trigger_type: Literal["start", "end", "custom"]
    offset_minutes: int = Field(default=0, ge=0, le=525600, description="提前分钟数，0 表示到点")
    remind_at: AwareDatetime | None = Field(default=None, description="指定时间，需带时区，仅 custom 使用")

    @model_validator(mode="after")
    def validate_rule(self) -> "ReminderRule":
        if self.trigger_type == "custom":
            if self.remind_at is None or self.offset_minutes:
                raise ValueError("指定时间提醒需要填写具体时刻，提前分钟数应为零")
        elif self.remind_at is not None:
            raise ValueError("开始和截止提醒仅需填写提前分钟数")
        return self


class ReminderSettings(BaseModel):
    """全局待办提醒设置。"""

    enabled: bool
    default_offset_minutes: int = Field(ge=0, le=525600)
    date_only_time: str = Field(pattern=r"^([01][0-9]|2[0-3]):[0-5][0-9]$")
    channel_ids: list[UUID]
    send_mode: Literal["parallel", "sequential"]
    grace_minutes: int = Field(ge=1, le=1440)
    max_retries: int = Field(ge=0, le=3)


class ReminderFields(BaseModel):
    """待办的提醒偏好。"""

    start_date_only: bool = Field(default=False, description="开始日期未指定时分")
    end_date_only: bool = Field(default=False, description="截止日期未指定时分")
    reminders: list[ReminderRule] | None = Field(
        default=None, max_length=20, description="null 跟随全局截止提醒，空数组关闭，可设置多次开始、截止或指定时间提醒",
    )
    reminder_channel_ids: list[UUID] | None = Field(default=None, min_length=1, description="按顺序选择推送渠道，null 使用默认渠道")

    @model_validator(mode="before")
    @classmethod
    def parse_dates(cls, value: Any) -> Any:
        """MCP 和接口直接传入日期时，保留未指定时分的语义。"""
        if not isinstance(value, dict):
            return value
        data = value.copy()
        for key in ("start_date", "end_date"):
            raw = data.get(key)
            if isinstance(raw, str) and len(raw) == 10 and raw[4] == raw[7] == "-":
                data.setdefault(key + "_only", True)
        return data


class TodoCreate(ReminderFields):
    """创建待办事项请求。"""

    title: str = Field(max_length=300)
    description: str | None = None
    importance: int = Field(default=33, ge=0, le=100)
    urgency: int = Field(default=33, ge=0, le=100)
    start_date: datetime | None = None
    end_date: datetime | None = None
    is_pinned: bool = False
    tags: list[str] | None = None
    recurrence_type: RecurrenceType = RecurrenceType.none
    recurrence_interval: int = Field(default=1, ge=1, le=365)
    recurrence_count: int = Field(default=0, ge=-1, le=999)
    times_per_interval: int = Field(default=1, ge=1, le=999)

    @field_validator("tags")
    @classmethod
    def normalize_tags(cls, value: list[str] | str | None) -> list[str] | None:
        """统一标签格式为去重后的标签数组。"""
        if value is None:
            return None
        if isinstance(value, str):
            value = value.replace("，", ",").split(",")
        tags = [tag.strip() for tag in value if tag.strip()]
        return list(dict.fromkeys(tags)) or None

    @model_validator(mode="after")
    def validate_recurrence_fields(self) -> "TodoCreate":
        """校验循环相关字段组合是否合法。"""
        if self.recurrence_type == "none":
            if self.recurrence_count != 0:
                raise ValueError("不循环任务的循环次数必须为 0")
            if self.times_per_interval != 1:
                raise ValueError("不循环任务的每周期完成次数必须为 1")
        return self


class TodoUpdate(ReminderFields):
    """更新待办事项请求。"""

    title: str | None = None
    description: str | None = None
    status: TodoStatus | None = None
    importance: int | None = Field(default=None, ge=0, le=100)
    urgency: int | None = Field(default=None, ge=0, le=100)
    start_date: datetime | None = None
    end_date: datetime | None = None
    is_pinned: bool | None = None
    is_deleted: bool | None = None
    tags: list[str] | None = None
    recurrence_type: RecurrenceType | None = None
    recurrence_interval: int | None = Field(default=None, ge=1, le=365)
    recurrence_count: int | None = Field(default=None, ge=-1, le=999)
    times_per_interval: int | None = Field(default=None, ge=1, le=999)
    interval_progress: int | None = Field(default=None, ge=0, le=999)

    @field_validator("tags")
    @classmethod
    def normalize_tags(cls, value: list[str] | str | None) -> list[str] | None:
        """统一标签格式为去重后的标签数组。"""
        if value is None:
            return None
        if isinstance(value, str):
            value = value.replace("，", ",").split(",")
        tags = [tag.strip() for tag in value if tag.strip()]
        return list(dict.fromkeys(tags)) or None

    @model_validator(mode="after")
    def validate_progress_fields(self) -> "TodoUpdate":
        """校验更新时的循环进度字段。"""
        if self.interval_progress is not None and self.times_per_interval is not None:
            if self.interval_progress > self.times_per_interval:
                raise ValueError("当前周期进度不能大于每周期完成次数")
        if self.recurrence_type == "none":
            if self.recurrence_count not in (None, 0):
                raise ValueError("不循环任务的循环次数必须为 0")
            if self.times_per_interval not in (None, 1):
                raise ValueError("不循环任务的每周期完成次数必须为 1")
        return self


class TodoRead(ReminderFields):
    """待办事项数据响应。"""

    model_config = ConfigDict(from_attributes=True, json_schema_serialization_defaults_required=True)

    id: UUID
    title: str
    description: str | None = None
    status: TodoStatus
    importance: int
    urgency: int
    start_date: datetime | None = None
    end_date: datetime | None = None
    is_pinned: bool
    is_deleted: bool
    deleted_at: datetime | None = None
    tags: list[str] | None = None
    recurrence_type: RecurrenceType = RecurrenceType.none
    recurrence_interval: int = 1
    recurrence_count: int = 0
    times_per_interval: int = 1
    interval_progress: int = 0
    progress_reset_at: datetime | None = None
    created_at: datetime
    updated_at: datetime


class TodoTagRead(BaseModel):
    """待办标签响应。"""

    name: str
    count: int
