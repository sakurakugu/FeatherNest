"""评论相关 Schema。"""

from __future__ import annotations

from datetime import datetime
from typing import Literal
from urllib.parse import urlsplit
from uuid import UUID

from pydantic import BaseModel, ConfigDict, EmailStr, Field, TypeAdapter, field_validator

from app.shared.kernel.pagination import PaginatedResponse

评论排序字段 = Literal["newest", "oldest", "hot"]
评论管理排序字段 = Literal["created_at", "like_count"]


class 评论提交(BaseModel):
    """发表评论请求。"""

    path: str = Field(min_length=1, max_length=500, description="评论目标路径，必须以 / 开头")
    title: str | None = Field(default=None, max_length=200, description="目标标题，可空")
    nickname: str | None = Field(default=None, max_length=100, description="游客昵称，站长评论时忽略")
    email: str | None = Field(default=None, max_length=255, description="游客邮箱，不公开，站长评论时忽略")
    website: str | None = Field(default=None, max_length=500, description="游客网址，站长评论时忽略")
    content: str = Field(min_length=1, max_length=2000, description="评论纯文本内容")
    parent_id: UUID | None = Field(default=None, description="回复的一级评论或回复 ID")

    @field_validator("path")
    @classmethod
    def 校验目标路径(cls, value: str) -> str:
        """目标路径必须以斜杠开头。"""
        规范化 = value.strip()
        if not 规范化.startswith("/"):
            raise ValueError("评论目标路径必须以 / 开头")
        return 规范化

    @field_validator("nickname")
    @classmethod
    def 规范化昵称(cls, value: str | None) -> str | None:
        """昵称去首尾空白，空串视为未填写。"""
        if value is None:
            return None
        规范化 = value.strip()
        return 规范化 or None

    @field_validator("email")
    @classmethod
    def 校验邮箱(cls, value: str | None) -> str | None:
        """校验可选的邮箱地址。"""
        if value is None:
            return None
        规范化 = value.strip()
        if not 规范化:
            return None
        return str(TypeAdapter(EmailStr).validate_python(规范化))

    @field_validator("website")
    @classmethod
    def 校验网址(cls, value: str | None) -> str | None:
        """校验可选的个人网址，仅允许 HTTP/HTTPS。"""
        if value is None:
            return None
        规范化 = value.strip()
        if not 规范化:
            return None
        try:
            解析结果 = urlsplit(规范化)
            if 解析结果.scheme.lower() not in {"http", "https"} or not 解析结果.hostname:
                raise ValueError
            if any(字符.isspace() or ord(字符) < 32 for 字符 in 规范化) or "\\" in 规范化:
                raise ValueError
        except ValueError as exc:
            raise ValueError("请输入有效的 HTTP 或 HTTPS 网址") from exc
        return 规范化

    @field_validator("content")
    @classmethod
    def 校验内容(cls, value: str) -> str:
        """内容去首尾空白后不能为空。"""
        规范化 = value.strip()
        if not 规范化:
            raise ValueError("评论内容不能为空")
        return 规范化


class 评论状态更新(BaseModel):
    """后台修改评论状态请求。"""

    status: Literal["pending", "approved", "rejected"]


class 评论回复请求(BaseModel):
    """站长回复评论请求。"""

    content: str = Field(min_length=1, max_length=2000)

    @field_validator("content")
    @classmethod
    def 规范化内容(cls, value: str) -> str:
        """内容去首尾空白后不能为空。"""
        规范化 = value.strip()
        if not 规范化:
            raise ValueError("回复内容不能为空")
        return 规范化


class 评论批量操作请求(BaseModel):
    """后台批量操作评论请求。"""

    ids: list[UUID] = Field(min_length=1, max_length=200)
    action: Literal["approve", "reject", "delete"]


class 评论批量操作结果(BaseModel):
    """后台批量操作评论结果。"""

    updated: int


class 评论提交结果(BaseModel):
    """发表评论结果。"""

    id: UUID
    status: str
    message: str


class 评论点赞信息(BaseModel):
    """评论点赞结果。"""

    like_count: int
    liked: bool
    changed: bool


class 评论信息(BaseModel):
    """公开评论信息。"""

    model_config = ConfigDict(from_attributes=True)

    id: UUID
    parent_id: UUID | None = None
    reply_to_id: UUID | None = None
    reply_to_nickname: str | None = None
    nickname: str
    website: str | None = None
    # Gravatar 地址；无邮箱时为 null，前端用首字母头像兜底
    avatar: str | None = None
    content: str
    is_admin: bool
    status: str
    like_count: int
    liked: bool = False
    created_at: datetime
    # 仅一级评论带回复列表；按创建时间升序，最多 200 条
    replies: list["评论信息"] = Field(default_factory=list)


class 评论管理信息(评论信息):
    """后台评论管理信息，在公开字段基础上补充审核所需字段。"""

    target_path: str
    target_title: str | None = None
    email: str | None = None
    ip_address: str | None = None
    user_agent: str | None = None
    is_deleted: bool = False
    deleted_at: datetime | None = None
    updated_at: datetime


class 评论路径统计(BaseModel):
    """后台列表的目标路径分组统计。"""

    path: str
    title: str | None = None
    count: int


class 评论列表统计(BaseModel):
    """后台评论列表各状态数量与目标路径分组。"""

    total: int = 0
    pending: int = 0
    approved: int = 0
    rejected: int = 0
    trash: int = 0
    paths: list[评论路径统计] = Field(default_factory=list)


class 评论管理列表响应(PaginatedResponse[评论管理信息]):
    """后台评论管理列表及状态统计。"""

    counts: 评论列表统计
