"""外部来源批量导入的请求与响应模型。"""

from __future__ import annotations

from datetime import date
from uuid import UUID

from pydantic import BaseModel, Field, field_validator, model_validator

from app.modules.media.schemas import 文娱主分类, 文娱状态


def _清理必填文本(value: object) -> object:
    """去除必填文本的首尾空白。"""
    return value.strip() if isinstance(value, str) else value


def _清理可选文本(value: object) -> object:
    """去除可选文本的首尾空白，并把空字符串转换为 None。"""
    if isinstance(value, str):
        normalized = value.strip()
        return normalized or None
    return value


def _清理文本列表(value: object) -> object:
    """去重并清理外部作品分类、标签列表。"""
    if value is None:
        return []
    if not isinstance(value, list):
        raise ValueError("分类和标签必须是字符串列表")
    normalized: list[str] = []
    for item in value:
        if not isinstance(item, str):
            raise ValueError("分类和标签必须是字符串列表")
        text = item.strip()
        if text and text not in normalized:
            normalized.append(text)
    return normalized


class 外部导入草稿(BaseModel):
    """从外部来源映射出的作品信息。"""

    provider: str = Field(min_length=1, max_length=64)
    external_id: str = Field(min_length=1, max_length=200)
    title: str = Field(min_length=1, max_length=300)
    original_title: str | None = Field(default=None, max_length=300)
    media_type: 文娱主分类
    suggested_status: 文娱状态 = "planned"
    creator: str | None = Field(default=None, max_length=200)
    summary: str | None = Field(default=None, max_length=20000)
    genres: list[str] = Field(default_factory=list, max_length=50)
    tags: list[str] = Field(default_factory=list, max_length=50)
    release_date: date | None = None
    cover_url: str | None = Field(default=None, max_length=1000)
    external_url: str | None = Field(default=None, max_length=1000)

    # 外部评分故意不进入导入结构：media_items.rating 是用户自己的评分。

    @field_validator("provider", mode="before")
    @classmethod
    def 规范化来源标识(cls, value: object) -> object:
        """统一来源标识为小写。"""
        cleaned = _清理必填文本(value)
        return cleaned.lower() if isinstance(cleaned, str) else cleaned

    @field_validator("external_id", "title", mode="before")
    @classmethod
    def 清理必填字段(cls, value: object) -> object:
        """去除必填字段的首尾空白。"""
        return _清理必填文本(value)

    @field_validator("original_title", "creator", "summary", "cover_url", "external_url", mode="before")
    @classmethod
    def 清理可选字段(cls, value: object) -> object:
        """去除可选字段的首尾空白。"""
        return _清理可选文本(value)

    @field_validator("genres", "tags", mode="before")
    @classmethod
    def 清理标签列表(cls, value: object) -> object:
        """清理并去重分类和标签。"""
        return _清理文本列表(value)

    @field_validator("cover_url", "external_url")
    @classmethod
    def 校验链接协议(cls, value: str | None) -> str | None:
        """只允许保存 http 或 https 链接。"""
        if value is not None and not value.lower().startswith(("http://", "https://")):
            raise ValueError("链接必须使用 http 或 https 协议")
        return value


class 外部导入同名作品(BaseModel):
    """审阅时提示的本地同名作品。"""

    media_id: UUID
    title: str
    media_type: 文娱主分类
    status: 文娱状态


class 外部导入候选项(外部导入草稿):
    """需要用户在预览中确认的外部作品。"""

    existing_matches: list[外部导入同名作品] = Field(default_factory=list)


class 外部导入提交项(外部导入草稿):
    """确认导入的单条外部作品，可指定合并到本地已有作品。"""

    target_media_id: UUID | None = None


class 外部导入提交请求(BaseModel):
    """批量提交外部导入的请求。"""

    items: list[外部导入提交项] = Field(min_length=1, max_length=2000)


class 外部导入自动合并项(BaseModel):
    """自动合并或确认合并后的本地作品摘要。"""

    media_id: UUID
    title: str
    updated_fields: list[str] = Field(default_factory=list)


class 外部导入提交响应(BaseModel):
    """外部导入落库结果统计。"""

    created_count: int = 0
    merged_count: int = 0
    skipped_deleted_count: int = 0
    merged: list[外部导入自动合并项] = Field(default_factory=list)


class B站追番同步请求(BaseModel):
    """按 B站 UID 同步追番与追剧的请求。"""

    uid: str = Field(min_length=1, max_length=32)
    include_anime: bool = True
    include_drama: bool = True

    @field_validator("uid", mode="before")
    @classmethod
    def 校验UID(cls, value: object) -> str:
        """UID 只接受纯数字，避免把任意值带给外部接口。"""
        normalized = str(value).strip() if isinstance(value, (str, int)) else ""
        if not normalized or not normalized.isascii() or not normalized.isdigit():
            raise ValueError("B站 UID 必须是纯数字")
        return normalized

    @model_validator(mode="after")
    def 至少选择一种追番类型(self) -> "B站追番同步请求":
        """追番和追剧不能同时不选。"""
        if not self.include_anime and not self.include_drama:
            raise ValueError("至少选择追番或追剧其中一种")
        return self


class B站追番同步响应(BaseModel):
    """B站追番同步与待审阅结果。"""

    provider: str = "bilibili"
    total: int = Field(ge=0)
    merged: list[外部导入自动合并项] = Field(default_factory=list)
    review_items: list[外部导入候选项] = Field(default_factory=list)
    skipped_deleted_count: int = Field(default=0, ge=0)

