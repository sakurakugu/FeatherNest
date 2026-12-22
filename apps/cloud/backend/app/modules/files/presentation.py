"""文件响应构造。"""

from __future__ import annotations

from sqlalchemy import inspect as sa_inspect

from app.modules.files.models import File, FilePurpose
from app.modules.files.schemas import FileRead, FileSearchItemRead
from app.modules.media.models import 文娱资源
from app.modules.moments.models import 动态图片
from app.modules.moments.presentation import 构建动态摘要标题
from app.shared.storage.client import 构建公开URL
from app.shared.storage.file_url import 构建公开文件URL, 构建签名文件URL

根目录名称 = "全部文件"
文章图片目录名称 = "文章图片"
动态图片目录名称 = "动态图片"
文娱图片目录名称 = "文娱图片"


def 构建文章图片路径(article_title: str) -> str:
    """构造文章图片在资源管理器中的展示路径。"""
    normalized_title = article_title.strip() or "未命名文章"
    return " / ".join([根目录名称, 文章图片目录名称, normalized_title])


def 构建动态图片路径(moment_title: str) -> str:
    """构造动态图片在资源管理器中的展示路径。"""
    normalized_title = moment_title.strip() or "未命名动态"
    return " / ".join([根目录名称, 动态图片目录名称, normalized_title])


def 构建文娱图片路径(media_title: str) -> str:
    """构造文娱图片在资源管理器中的展示路径。"""
    normalized_title = media_title.strip() or "未命名作品"
    return " / ".join([根目录名称, 文娱图片目录名称, normalized_title])


def 构建稳定缩略图URL(storage_key: str, mime_type: str) -> str | None:
    """为可缩略图图片生成稳定缩略图链接。"""
    if not mime_type.startswith("image/") or mime_type == "image/svg+xml":
        return None
    return 构建公开文件URL(
        storage_key,
        query_params={
            "thumbnail_width": 144,
            "thumbnail_height": 144,
        },
    )


def _读取文章标题(record: File) -> str | None:
    """在文章关系已经加载时返回文章标题，避免异步上下文中的隐式懒加载。"""
    if "article" in sa_inspect(record).unloaded:
        return None
    return record.article.title if record.article is not None else None


def 构建文件读取(record: File, *, 公开可缓存: bool = False) -> FileRead:
    """将文件模型转换为统一的文件响应。"""
    article_title = _读取文章标题(record)
    return FileRead(
        id=record.id,
        folder_id=record.folder_id,
        purpose=record.purpose.value,
        original_name=record.original_name,
        url=构建公开URL(record.storage_key) if 公开可缓存 else 构建签名文件URL(record.storage_key),
        thumbnail_url=构建稳定缩略图URL(record.storage_key, record.mime_type),
        size=record.size,
        mime_type=record.mime_type,
        created_at=record.created_at,
        updated_at=record.updated_at,
        article_id=record.article_id,
        article_title=article_title,
    )


def 构建文章图片文件读取(record: File) -> FileRead:
    """将文章图片文件转换为统一的文件响应。"""
    return 构建文件读取(record)


def 构建动态图片文件读取(record: 动态图片) -> FileRead:
    """将动态图片模型转换为统一的文件响应。"""
    moment_title = 构建动态摘要标题(record.moment) if record.moment is not None else "未命名动态"
    return FileRead(
        id=record.id,
        folder_id=None,
        purpose=FilePurpose.moment_image.value,
        original_name=record.original_name,
        url=构建签名文件URL(record.storage_key),
        thumbnail_url=构建稳定缩略图URL(record.storage_key, record.mime_type),
        size=record.size,
        mime_type=record.mime_type,
        created_at=record.created_at,
        updated_at=record.created_at,
        moment_id=record.moment_id,
        moment_title=moment_title,
    )


def 构建文娱资源文件读取(record: 文娱资源) -> FileRead:
    """将文娱资源模型转换为只读文件响应。"""
    media_title = record.media_item.title if record.media_item is not None else "未命名作品"
    original_name = record.original_name or f"{media_title}-{record.asset_type}"
    mime_type = record.mime_type or "image/*"
    return FileRead(
        id=record.id,
        folder_id=None,
        purpose="media_asset",
        original_name=original_name,
        url=构建签名文件URL(record.storage_key) if record.storage_key else (record.external_url or ""),
        thumbnail_url=构建稳定缩略图URL(record.storage_key, mime_type) if record.storage_key else record.thumbnail_url,
        size=record.size or 0,
        mime_type=mime_type,
        created_at=record.created_at,
        updated_at=record.updated_at,
        media_item_id=record.media_item_id,
        media_title=media_title,
        media_asset_type=record.asset_type,
    )


def 构建搜索文件读取(record: File, *, path: str, 公开可缓存: bool = False) -> FileSearchItemRead:
    """将文件模型转换为搜索结果项。"""
    article_title = _读取文章标题(record)
    return FileSearchItemRead(
        id=record.id,
        folder_id=record.folder_id,
        purpose=record.purpose.value,
        original_name=record.original_name,
        url=构建公开URL(record.storage_key) if 公开可缓存 else 构建签名文件URL(record.storage_key),
        thumbnail_url=构建稳定缩略图URL(record.storage_key, record.mime_type),
        size=record.size,
        mime_type=record.mime_type,
        created_at=record.created_at,
        updated_at=record.updated_at,
        path=path,
        article_id=record.article_id,
        article_title=article_title,
    )


def 构建文章图片搜索读取(record: File) -> FileSearchItemRead:
    """将文章图片文件转换为搜索结果项。"""
    article_title = _读取文章标题(record) or "未命名文章"
    return 构建搜索文件读取(record, path=构建文章图片路径(article_title))


def 构建动态图片搜索读取(record: 动态图片) -> FileSearchItemRead:
    """将动态图片模型转换为搜索结果项。"""
    moment_title = 构建动态摘要标题(record.moment) if record.moment is not None else "未命名动态"
    return FileSearchItemRead(
        id=record.id,
        folder_id=None,
        purpose=FilePurpose.moment_image.value,
        original_name=record.original_name,
        url=构建签名文件URL(record.storage_key),
        thumbnail_url=构建稳定缩略图URL(record.storage_key, record.mime_type),
        size=record.size,
        mime_type=record.mime_type,
        created_at=record.created_at,
        updated_at=record.created_at,
        path=构建动态图片路径(moment_title),
        moment_id=record.moment_id,
        moment_title=moment_title,
    )


def 构建文娱资源搜索读取(record: 文娱资源) -> FileSearchItemRead:
    """将文娱资源模型转换为搜索结果项。"""
    media_title = record.media_item.title if record.media_item is not None else "未命名作品"
    original_name = record.original_name or f"{media_title}-{record.asset_type}"
    mime_type = record.mime_type or "image/*"
    return FileSearchItemRead(
        id=record.id,
        folder_id=None,
        purpose="media_asset",
        original_name=original_name,
        url=构建签名文件URL(record.storage_key) if record.storage_key else (record.external_url or ""),
        thumbnail_url=构建稳定缩略图URL(record.storage_key, mime_type) if record.storage_key else record.thumbnail_url,
        size=record.size or 0,
        mime_type=mime_type,
        created_at=record.created_at,
        updated_at=record.updated_at,
        path=构建文娱图片路径(media_title),
        media_item_id=record.media_item_id,
        media_title=media_title,
        media_asset_type=record.asset_type,
    )


def 排序资源管理器文件(records: list[FileRead]) -> list[FileRead]:
    """统一排序普通文件与文章图片。"""
    return sorted(records, key=lambda item: (item.original_name.lower(), -item.created_at.timestamp()))
