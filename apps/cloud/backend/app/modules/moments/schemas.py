"""动态相关 Schema。"""

from __future__ import annotations

from datetime import datetime
from uuid import UUID
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field
from pydantic import field_validator

from app.modules.users.schemas import 用户公开信息


class 动态创建(BaseModel):
    """发布动态请求。"""

    content: str = Field(max_length=1000)
    location: str | None = Field(default=None, max_length=100)
    pinned: bool = False
    visibility: Literal["login_required", "public"] = "login_required"


class 动态更新(BaseModel):
    """更新已发布动态请求。"""

    content: str = Field(max_length=1000)
    location: str | None = Field(default=None, max_length=100)
    pinned: bool = False
    visibility: Literal["login_required", "public"] = "login_required"


class 动态草稿保存(BaseModel):
    """保存草稿请求。"""

    content: str = Field(max_length=1000)
    location: str | None = Field(default=None, max_length=100)
    pinned: bool = False
    visibility: Literal["login_required", "public"] = "login_required"


class 动态置顶更新(BaseModel):
    """切换动态置顶状态请求。"""

    pinned: bool


class 动态图片信息(BaseModel):
    """动态图片响应。"""

    id: UUID
    original_name: str
    url: str
    preview_url: str
    thumbnail_url: str | None = None
    size: int
    mime_type: str
    sort_order: int
    created_at: datetime


class 动态图片排序更新(BaseModel):
    """动态图片排序请求。"""

    image_ids: list[UUID] = Field(default_factory=list, max_length=20)


class 动态信息(BaseModel):
    """动态数据响应。"""

    model_config = ConfigDict(from_attributes=True)

    id: UUID
    content: str
    location: str | None = None
    visibility: Literal["login_required", "public"] = "login_required"
    pinned: bool = False
    is_published: bool
    view_count: int
    like_count: int
    liked: bool = False
    images: list[动态图片信息] = []
    is_deleted: bool = False
    deleted_at: datetime | None = None
    published_at: datetime | None = None
    created_at: datetime
    last_edited_at: datetime
    updated_at: datetime

    @field_validator("pinned", mode="before")
    @classmethod
    def 规范化置顶字段(cls, value: object) -> bool:
        return bool(value)


class 动态公开信息(BaseModel):
    """公开的动态信息。"""

    model_config = ConfigDict(from_attributes=True)

    id: UUID
    content: str
    location: str | None = None
    visibility: Literal["login_required", "public"] = "login_required"
    pinned: bool = False
    view_count: int
    like_count: int
    liked: bool = False
    images: list[动态图片信息] = []
    published_at: datetime
    last_edited_at: datetime
    user: 用户公开信息

    @field_validator("pinned", mode="before")
    @classmethod
    def 规范化置顶字段(cls, value: object) -> bool:
        return bool(value)


class 动态草稿信息(BaseModel):
    """草稿信息响应。"""

    model_config = ConfigDict(from_attributes=True)

    id: UUID
    content: str
    location: str | None = None
    visibility: Literal["login_required", "public"] = "login_required"
    pinned: bool = False
    images: list[动态图片信息] = []
    is_deleted: bool = False
    deleted_at: datetime | None = None
    last_edited_at: datetime
    updated_at: datetime

    @field_validator("pinned", mode="before")
    @classmethod
    def 规范化置顶字段(cls, value: object) -> bool:
        return bool(value)


class 动态点赞信息(BaseModel):
    """动态点赞操作响应。"""

    like_count: int
    changed: bool
    liked: bool


class 动态浏览信息(BaseModel):
    """动态浏览操作响应。"""

    view_count: int
    changed: bool
