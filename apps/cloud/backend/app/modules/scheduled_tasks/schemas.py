"""脚本任务输入和输出校验。"""

import re
from datetime import datetime
from typing import Literal
from uuid import UUID
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from croniter import croniter
from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.modules.notifications.schemas import 发送模式
from app.shared.db.timestamps import utcnow


def 下次执行时间(expression: str, timezone: str, after: datetime | None = None) -> datetime:
    """按任务时区计算下一次执行时间，最多向后搜索五年。"""
    return croniter(expression, (after or utcnow()).astimezone(ZoneInfo(timezone)),
                    max_years_between_matches=5).get_next(datetime)


class 任务配置(BaseModel):
    """完整替换配置；环境变量留空表示保留原值。"""

    name: str = Field(min_length=1, max_length=100)
    runtime: Literal["python", "node", "shell"] = "python"
    script: str = Field(min_length=1, max_length=200_000)
    cron: str = Field(default="0 9 * * *", max_length=100)
    timezone: str = Field(default="Asia/Shanghai", max_length=100)
    enabled: bool = False
    environment: dict[str, str] | None = None
    notify_on: Literal["never", "failure", "always"] = "failure"
    send_mode: 发送模式 = "parallel"
    channel_ids: list[UUID] = Field(default_factory=list, max_length=100)

    @field_validator("name", "script")
    @classmethod
    def 校验非空(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("名称和脚本不能为空")
        return value

    @field_validator("cron")
    @classmethod
    def 校验表达式(cls, value: str) -> str:
        value = value.strip()
        if len(value.split()) != 5 or not croniter.is_valid(value):
            raise ValueError("请输入有效的五段 Cron：分 时 日 月 周")
        return value

    @field_validator("timezone")
    @classmethod
    def 校验时区(cls, value: str) -> str:
        try:
            ZoneInfo(value)
        except (ZoneInfoNotFoundError, ValueError):
            raise ValueError("时区无效，例如 Asia/Shanghai") from None
        return value

    @field_validator("environment")
    @classmethod
    def 校验环境变量(cls, value: dict[str, str] | None) -> dict[str, str] | None:
        if value is None:
            return None
        if len(value) > 100 or sum(len(k) + len(v) for k, v in value.items()) > 65536:
            raise ValueError("环境变量最多 100 项，总长度不能超过 64 KB")
        for key, item in value.items():
            if not re.fullmatch(r"[A-Za-z_][A-Za-z0-9_]*", key) or "\0" in item:
                raise ValueError("环境变量名称只能包含字母、数字和下划线，值不能包含空字符")
        return value


class 任务信息(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    name: str
    runtime: str
    script: str
    cron: str
    timezone: str
    enabled: bool
    environment_keys: list[str]
    notify_on: str
    send_mode: 发送模式
    channel_ids: list[str]
    next_run_at: datetime | None
    created_at: datetime
    updated_at: datetime


class 运行摘要(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    task_id: UUID | None
    task_name: str
    trigger: str
    status: str
    output_truncated: bool
    exit_code: int | None
    error: str | None
    cancel_requested: bool
    notification_results: list[dict]
    created_at: datetime
    started_at: datetime | None
    finished_at: datetime | None


class 运行详情(运行摘要):
    output: str
