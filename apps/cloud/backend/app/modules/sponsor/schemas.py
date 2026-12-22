"""赞赏相关 Schema。"""

from __future__ import annotations

from datetime import date, datetime
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field


class 赞赏方式(BaseModel):
    """一种赞赏方式。"""

    model_config = ConfigDict(json_schema_serialization_defaults_required=True)

    name: str = Field(default="", max_length=100)
    icon: str = Field(default="", max_length=200)
    qr_code: str = Field(default="", max_length=1000)
    link: str = Field(default="", max_length=1000)
    description: str = Field(default="", max_length=500)
    enabled: bool = True


class 赞赏设置更新(BaseModel):
    """后台更新赞赏设置请求。"""

    title: str = Field(default="", max_length=200)
    description: str = Field(default="", max_length=5000)
    usage: str = Field(default="", max_length=5000)
    show_sponsors_list: bool = True
    show_button_in_post: bool = True
    methods: list[赞赏方式] = Field(default_factory=list)


class 赞赏设置响应(BaseModel):
    """赞赏设置响应。"""

    model_config = ConfigDict(from_attributes=True)

    title: str = ""
    description: str = ""
    usage: str = ""
    show_sponsors_list: bool = True
    show_button_in_post: bool = True
    methods: list[赞赏方式] = Field(default_factory=list)
    updated_at: datetime | None = None


class 赞赏记录创建(BaseModel):
    """创建打赏记录请求。"""

    name: str = Field(min_length=1, max_length=100)
    amount: str | None = Field(default=None, max_length=50)
    sponsored_at: date | None = None
    sort_order: int = 0


class 赞赏记录更新(BaseModel):
    """更新打赏记录请求。"""

    name: str | None = Field(default=None, min_length=1, max_length=100)
    amount: str | None = Field(default=None, max_length=50)
    sponsored_at: date | None = None
    sort_order: int | None = None


class 赞赏记录响应(BaseModel):
    """打赏记录响应。"""

    model_config = ConfigDict(from_attributes=True)

    id: UUID
    name: str
    amount: str | None = None
    sponsored_at: date | None = None
    sort_order: int = 0
    created_at: datetime
    updated_at: datetime


class 赞赏公开响应(BaseModel):
    """博客赞赏页公开数据响应。"""

    title: str = ""
    description: str = ""
    usage: str = ""
    show_sponsors_list: bool = True
    show_button_in_post: bool = True
    methods: list[赞赏方式] = Field(default_factory=list)
    sponsors: list[赞赏记录响应] = Field(default_factory=list)
