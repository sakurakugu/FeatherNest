"""文章相关 Schema。"""

from __future__ import annotations

from datetime import datetime
from uuid import UUID
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.modules.articles.credit import 解析文章署名链接
from app.modules.users.schemas import 用户公开信息


def _规范化作者名(value: object) -> str | None:
    """去除作者名首尾空白，空字符串视为使用站点作者名。"""
    if isinstance(value, str):
        return value.strip() or None
    return value


def _校验来源链接(value: object) -> str | None:
    """规范来源链接，支持纯 http(s) 地址或 Markdown 行内链接。"""
    if value is None:
        return None
    if not isinstance(value, str):
        return value
    normalized = value.strip()
    if not normalized:
        return None
    if not 解析文章署名链接(normalized).href:
        raise ValueError(
            "来源链接需为 http(s) 地址，或使用 [显示文字](https://...) / [显示文字](@用户名) 的 Markdown 链接"
        )
    return normalized


class 分类创建(BaseModel):
    """创建分类请求。"""

    name: str = Field(max_length=100)
    description: str | None = None


class 分类信息(BaseModel):
    """分类数据响应。"""

    model_config = ConfigDict(from_attributes=True)

    id: UUID
    name: str
    slug: str
    description: str | None = None
    article_count: int = 0
    created_at: datetime


class 标签创建(BaseModel):
    """创建标签请求。"""

    name: str = Field(max_length=60)


class 标签信息(BaseModel):
    """标签数据响应。"""

    model_config = ConfigDict(from_attributes=True)

    id: UUID
    name: str
    slug: str
    created_at: datetime


class 文章创建(BaseModel):
    """创建文章请求。"""

    title: str = Field(max_length=300)
    content: str = ""
    excerpt: str | None = None
    cover_url: str | None = None
    model_config = ConfigDict(extra="forbid")
    category_id: UUID | None = None
    tag_ids: list[UUID] = []
    pinned: bool = False
    series: str | None = Field(default=None, max_length=100)
    series_order: int | None = Field(default=None, ge=0)
    author_name: str | None = Field(default=None, max_length=100)
    source_url: str | None = Field(default=None, max_length=500)
    article_created_at: datetime | None = None

    @field_validator("series", mode="before")
    @classmethod
    def 规范化系列名称(cls, value: object) -> str | None:
        """去除系列名称首尾空白，空字符串视为未设置系列。"""
        if isinstance(value, str):
            stripped = value.strip()
            return stripped or None
        return value

    @field_validator("author_name", mode="before")
    @classmethod
    def 规范化作者名(cls, value: object) -> str | None:
        return _规范化作者名(value)

    @field_validator("source_url", mode="before")
    @classmethod
    def 校验来源链接(cls, value: object) -> str | None:
        return _校验来源链接(value)


class 文章草稿创建(BaseModel):
    """创建文章草稿请求。"""

    model_config = ConfigDict(extra="forbid")

    title: str | None = None
    content: str | None = None
    excerpt: str | None = None
    cover_url: str | None = None
    category_id: UUID | None = None
    tag_ids: list[UUID] | None = None
    organization_state: Literal["inbox", "organized", "archived"] = "organized"
    pinned: bool = False
    series: str | None = Field(default=None, max_length=100)
    series_order: int | None = Field(default=None, ge=0)
    author_name: str | None = Field(default=None, max_length=100)
    source_url: str | None = Field(default=None, max_length=500)
    article_created_at: datetime | None = None

    @field_validator("series", mode="before")
    @classmethod
    def 规范化系列名称(cls, value: object) -> str | None:
        """去除系列名称首尾空白，空字符串视为未设置系列。"""
        if isinstance(value, str):
            stripped = value.strip()
            return stripped or None
        return value

    @field_validator("author_name", mode="before")
    @classmethod
    def 规范化作者名(cls, value: object) -> str | None:
        return _规范化作者名(value)

    @field_validator("source_url", mode="before")
    @classmethod
    def 校验来源链接(cls, value: object) -> str | None:
        return _校验来源链接(value)


class 文章更新(BaseModel):
    """更新文章请求。"""

    title: str | None = None
    content: str | None = None
    excerpt: str | None = None
    cover_url: str | None = None
    model_config = ConfigDict(extra="forbid")
    category_id: UUID | None = None
    tag_ids: list[UUID] | None = None
    organization_state: Literal["inbox", "organized", "archived"] | None = None
    pinned: bool | None = None
    series: str | None = Field(default=None, max_length=100)
    series_order: int | None = Field(default=None, ge=0)
    author_name: str | None = Field(default=None, max_length=100)
    source_url: str | None = Field(default=None, max_length=500)
    article_created_at: datetime | None = None

    @field_validator("series", mode="before")
    @classmethod
    def 规范化系列名称(cls, value: object) -> str | None:
        """去除系列名称首尾空白，空字符串视为未设置系列。"""
        if isinstance(value, str):
            stripped = value.strip()
            return stripped or None
        return value

    @field_validator("author_name", mode="before")
    @classmethod
    def 规范化作者名(cls, value: object) -> str | None:
        return _规范化作者名(value)

    @field_validator("source_url", mode="before")
    @classmethod
    def 校验来源链接(cls, value: object) -> str | None:
        return _校验来源链接(value)

    @field_validator("organization_state")
    @classmethod
    def 验证整理状态(cls, value: str | None) -> str:
        """更新时不允许把整理状态设为空。"""
        if value is None:
            raise ValueError("整理状态不能为空")
        return value

    @field_validator("article_created_at")
    @classmethod
    def 验证文章创建时间(cls, value: datetime | None) -> datetime:
        """文章创建时间始终有值，只能修改不能清空。"""
        if value is None:
            raise ValueError("文章创建时间不能为空")
        return value


class 迁移分类(BaseModel):
    """备份中的分类名称。"""

    name: str = Field(min_length=1, max_length=100)


class 迁移标签(BaseModel):
    """备份中的标签名称。"""

    name: str = Field(min_length=1, max_length=60)


class 文章迁移项(BaseModel):
    """导入正文与原始元数据，发布信息只作为来源记录保存。"""

    model_config = ConfigDict(extra="allow")

    title: str = Field(max_length=300)
    content: str
    excerpt: str | None = Field(default=None, max_length=500)
    cover_url: str | None = Field(default=None, max_length=500)
    organization_state: Literal["inbox", "organized", "archived"] = "organized"
    category: 迁移分类 | None = None
    tags: list[迁移标签] = []
    series: str | None = Field(default=None, max_length=100)
    series_order: int | None = Field(default=None, ge=0)
    author_name: str | None = Field(default=None, max_length=100)
    source_url: str | None = Field(default=None, max_length=500)
    created_at: datetime | None = None
    last_edited_at: datetime | None = None
    updated_at: datetime | None = None
    archived_at: datetime | None = None
    article_created_at: datetime | None = None


class 文章迁移请求(BaseModel):
    """接收当前版本的 JSON 备份或 Markdown 转换结果。"""

    version: Literal[2] = 2
    articles: list[文章迁移项] = Field(min_length=1)


class 文章迁移结果(BaseModel):
    """本次成功导入的数量。"""

    imported: int


class 文章转换信息(BaseModel):
    """文章派生内容的关联信息。"""

    model_config = ConfigDict(from_attributes=True)

    id: UUID
    target_type: str
    target_id: UUID
    created_at: datetime


class 文章转待办请求(BaseModel):
    """文章转待办时可调整的内容。"""

    title: str = Field(min_length=1, max_length=300)
    description: str | None = None
    start_date: datetime | None = None
    end_date: datetime | None = None


class 文章转资料请求(BaseModel):
    """文章转资料时可调整的内容。"""

    title: str = Field(min_length=1, max_length=300)
    content_text: str | None = None
    note: str | None = None
    type: Literal["text", "link"] = "text"


class 文章图片信息(BaseModel):
    """文章图片响应。"""

    used_by_publication: bool = False

    id: UUID
    original_name: str
    url: str
    preview_url: str
    thumbnail_url: str | None = None
    size: int
    mime_type: str
    created_at: datetime


class 文章信息(BaseModel):
    """文章详情响应。"""

    model_config = ConfigDict(from_attributes=True)

    id: UUID
    title: str
    slug: str
    content: str
    import_metadata: dict | None = None
    organization_state: str = "organized"
    archived_at: datetime | None = None
    converted_items: list[文章转换信息] = []
    excerpt: str | None = None
    cover_url: str | None = None
    status: str
    view_count: int
    like_count: int
    liked: bool = False
    word_count: int
    author: 用户公开信息
    category: 分类信息 | None = None
    tags: list[标签信息] = []
    is_deleted: bool = False
    deleted_at: datetime | None = None
    published_at: datetime | None = None
    created_at: datetime
    article_created_at: datetime | None = None
    last_edited_at: datetime
    updated_at: datetime # 这个如果观看次数+1也会变，因此新增了 last_edited_at 字段来专门记录内容修改时间
    revision: int = 1
    has_unpublished_changes: bool = False
    pinned: bool = False
    series: str | None = None
    series_order: int | None = None
    author_name: str | None = None
    source_url: str | None = None

    @field_validator("pinned", mode="before")
    @classmethod
    def 规范化置顶字段(cls, value: object) -> bool:
        return bool(value)


class 文章列表项(BaseModel):
    """文章列表项响应。"""

    model_config = ConfigDict(from_attributes=True)

    id: UUID
    title: str
    slug: str
    organization_state: str = "organized"
    archived_at: datetime | None = None
    converted_items: list[文章转换信息] = []
    excerpt: str | None = None
    cover_url: str | None = None
    status: str
    view_count: int
    like_count: int
    liked: bool = False
    word_count: int
    author: 用户公开信息
    category: 分类信息 | None = None
    tags: list[标签信息] = []
    is_deleted: bool = False
    deleted_at: datetime | None = None
    published_at: datetime | None = None
    created_at: datetime
    article_created_at: datetime | None = None
    last_edited_at: datetime
    revision: int = 1
    has_unpublished_changes: bool = False
    pinned: bool = False
    series: str | None = None
    series_order: int | None = None
    author_name: str | None = None
    source_url: str | None = None

    @field_validator("pinned", mode="before")
    @classmethod
    def 规范化置顶字段(cls, value: object) -> bool:
        return bool(value)


class 博客发布请求(BaseModel):
    """显式发布指定文章版本，避免并发编辑时发布未知内容。"""

    model_config = ConfigDict(extra="forbid")

    visibility: Literal["public", "login_required"] = "public"
    expected_revision: int = Field(ge=1)


class 博客可见性更新(BaseModel):
    """单独修改可见性，不覆盖已发布正文。"""

    model_config = ConfigDict(extra="forbid")

    visibility: Literal["public", "login_required"]


class 文章置顶更新(BaseModel):
    """切换文章置顶状态。"""

    model_config = ConfigDict(extra="forbid")

    pinned: bool


class 文章元数据信息(BaseModel):
    """文章最小元数据响应（用于日历、归档等场景）。"""

    model_config = ConfigDict(from_attributes=True)

    id: UUID
    title: str
    slug: str
    excerpt: str | None = None
    cover_url: str | None = None
    published_at: datetime | None = None
    article_created_at: datetime | None = None
    view_count: int = 0
    like_count: int = 0
    author: 用户公开信息
    tags: list[标签信息] = []
    category: 分类信息 | None = None
    pinned: bool = False
    series: str | None = None
    series_order: int | None = None
    author_name: str | None = None
    source_url: str | None = None

    @field_validator("pinned", mode="before")
    @classmethod
    def 规范化置顶字段(cls, value: object) -> bool:
        return bool(value)


class 文章点赞信息(BaseModel):
    """文章点赞操作响应。"""

    like_count: int
    changed: bool
    liked: bool


class 文章浏览信息(BaseModel):
    """文章浏览操作响应。"""

    view_count: int
    changed: bool


class 文章导航信息(BaseModel):
    """文章邻接导航响应。"""

    model_config = ConfigDict(from_attributes=True)

    title: str
    slug: str


class 文章相关响应(BaseModel):
    """文章相关推荐响应。"""

    prev: 文章导航信息 | None = None
    next: 文章导航信息 | None = None
    related: list[文章元数据信息]
    random: list[文章元数据信息]


class 文章AI基础请求(BaseModel):
    """文章 AI 请求基础内容。"""

    title: str | None = Field(default=None, max_length=300)
    content: str = Field(min_length=1, max_length=120000)
    excerpt: str | None = Field(default=None, max_length=2000)
    category_names: list[str] = Field(default_factory=list, max_length=200)
    tag_names: list[str] = Field(default_factory=list, max_length=500)


class 文章AI元信息建议请求(文章AI基础请求):
    """文章 AI 元信息建议请求。"""


class 文章AI元信息建议响应(BaseModel):
    """文章 AI 元信息建议响应。"""

    title: str = Field(max_length=300)
    excerpt: str = Field(max_length=800)
    category_name: str | None = Field(default=None, max_length=100)
    tag_names: list[str] = Field(default_factory=list, max_length=12)
    reason: str = Field(default="", max_length=1000)


class 文章AI正文润色请求(文章AI基础请求):
    """文章 AI 正文润色请求。"""

    mode: str = Field(default="polish", max_length=40)


class 文章AI正文润色响应(BaseModel):
    """文章 AI 正文润色响应。"""

    content: str
    summary: str = Field(default="", max_length=1000)
