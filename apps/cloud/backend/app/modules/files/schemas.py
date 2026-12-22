"""文件资源管理相关 Schema。"""

from __future__ import annotations

from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator

文件资源用途 = Literal["file", "article_image", "moment_image", "media_asset"]


def 规范化文件夹名称(value: str) -> str:
    """规范化文件夹名称。"""
    normalized = value.strip()
    if not normalized:
        raise ValueError("文件夹名称不能为空")
    if normalized in {".", ".."}:
        raise ValueError("文件夹名称不合法")
    if "/" in normalized or "\\" in normalized:
        raise ValueError("文件夹名称不能包含斜杠")
    return normalized


def 规范化文件名(value: str) -> str:
    """规范化文件名称。"""
    normalized = value.strip()
    if not normalized:
        raise ValueError("文件名称不能为空")
    if normalized in {".", ".."}:
        raise ValueError("文件名称不合法")
    if "/" in normalized or "\\" in normalized:
        raise ValueError("文件名称不能包含斜杠")
    return normalized


class 文件响应(BaseModel):
    """明确响应会序列化默认值，使生成类型与实际 JSON 一致。"""

    model_config = ConfigDict(json_schema_serialization_defaults_required=True)


class FileRead(文件响应):
    """文件数据响应。"""

    model_config = ConfigDict(from_attributes=True)

    id: UUID
    folder_id: UUID | None
    purpose: 文件资源用途
    original_name: str
    url: str
    thumbnail_url: str | None = None
    size: int
    mime_type: str
    created_at: datetime
    updated_at: datetime | None = None
    article_id: UUID | None = None
    article_title: str | None = None
    moment_id: UUID | None = None
    moment_title: str | None = None
    media_item_id: UUID | None = None
    media_title: str | None = None
    media_asset_type: str | None = None


class FileFolderRead(文件响应):
    """文件夹数据响应。"""

    model_config = ConfigDict(from_attributes=True)

    id: UUID
    parent_id: UUID | None
    name: str
    system_key: str | None = None
    created_at: datetime
    updated_at: datetime


class FileFolderTreeNodeRead(文件响应):
    """文件夹树节点。"""

    id: UUID
    parent_id: UUID | None
    name: str
    system_key: str | None = None
    children: list["FileFolderTreeNodeRead"] = Field(default_factory=list)


class FileBreadcrumbRead(文件响应):
    """文件夹导航栏。"""

    id: UUID | None
    name: str


class FileExplorerRead(文件响应):
    """资源管理器数据响应。"""

    current_folder: FileFolderRead | None
    breadcrumbs: list[FileBreadcrumbRead]
    tree: list[FileFolderTreeNodeRead]
    folders: list[FileFolderRead]
    files: list[FileRead]


文件视图 = Literal["files", "article-images", "moment-images", "media-assets"]
文件排序 = Literal["name-asc", "name-desc", "time-asc", "time-desc", "size-asc", "size-desc"]


class FilePageRead(文件响应):
    """当前视图的一页资源，含匹配的文件和文件夹总数。"""

    folders: list[FileFolderRead]
    files: list[FileRead]
    folder_count: int
    file_count: int


class FileFolderSearchRead(文件响应):
    """文件夹搜索结果。"""

    id: UUID
    parent_id: UUID | None
    name: str
    system_key: str | None = None
    path: str
    updated_at: datetime


class FileSearchItemRead(文件响应):
    """文件搜索结果。"""

    id: UUID
    folder_id: UUID | None
    purpose: 文件资源用途
    original_name: str
    url: str
    thumbnail_url: str | None = None
    size: int
    mime_type: str
    created_at: datetime
    updated_at: datetime | None = None
    path: str
    article_id: UUID | None = None
    article_title: str | None = None
    moment_id: UUID | None = None
    moment_title: str | None = None
    media_item_id: UUID | None = None
    media_title: str | None = None
    media_asset_type: str | None = None


class FileSearchRead(文件响应):
    """跨目录搜索结果。"""

    folders: list[FileFolderSearchRead]
    files: list[FileSearchItemRead]


class FileTrashItemRead(文件响应):
    """回收站资源响应。"""

    id: UUID
    type: Literal["file", "folder"]
    name: str
    original_parent_id: UUID | None
    path: str
    deleted_at: datetime
    purge_after: datetime
    remaining_days: int
    size: int | None = None
    mime_type: str | None = None


class FileTrashRead(文件响应):
    """回收站列表响应。"""

    items: list[FileTrashItemRead]


class FileFolderCreate(BaseModel):
    """创建文件夹请求。"""

    name: str = Field(max_length=120)
    parent_id: UUID | None = None

    _normalize_name = field_validator("name")(规范化文件夹名称)


class FileFolderRename(BaseModel):
    """重命名文件夹请求。"""

    name: str = Field(max_length=120)

    _normalize_name = field_validator("name")(规范化文件夹名称)


class FileFolderMove(BaseModel):
    """移动文件夹请求。"""

    parent_id: UUID | None = None


class FileMove(BaseModel):
    """移动文件请求。"""

    folder_id: UUID | None = None


class FileRename(BaseModel):
    """重命名文件请求。"""

    original_name: str = Field(max_length=500)

    _normalize_name = field_validator("original_name")(规范化文件名)


class FileArchiveRequest(BaseModel):
    """打包下载请求。"""

    folder_ids: list[UUID] = Field(default_factory=list)
    file_ids: list[UUID] = Field(default_factory=list)
    archive_name: str | None = Field(default=None, max_length=200)

    @field_validator("archive_name")
    @classmethod
    def validate_archive_name(cls, value: str | None) -> str | None:
        """校验压缩包文件名。"""
        if value is None:
            return value
        normalized = value.strip()
        if not normalized:
            return None
        if "/" in normalized or "\\" in normalized:
            raise ValueError("压缩包名称不能包含斜杠")
        return normalized


FileFolderTreeNodeRead.model_rebuild()
