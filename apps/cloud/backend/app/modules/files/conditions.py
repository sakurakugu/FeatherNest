"""各文件协议共用的实体标签、条件请求与字节范围。"""

from __future__ import annotations

import hashlib
import re
from dataclasses import dataclass
from datetime import datetime, timezone

以字节为单位的范围匹配 = re.compile(r"^\s*bytes\s*=\s*(.+)$", re.IGNORECASE)


class 字节范围错误(ValueError):
    """Range 请求头不合法。"""


@dataclass(frozen=True)
class 字节范围:
    """文件的单个字节范围。"""

    start: int
    end: int

    @property
    def length(self) -> int:
        """返回范围长度。"""
        return self.end - self.start + 1


def 构建ETag(storage_key: str, size: int, mime_type: str, updated_at: datetime | None) -> str:
    """根据文件元数据构造稳定强 ETag。"""
    timestamp = ""
    if updated_at is not None:
        timestamp = updated_at.astimezone(timezone.utc).replace(microsecond=0).isoformat()
    payload = "\n".join([storage_key, str(size), mime_type, timestamp])
    return f'"{hashlib.sha256(payload.encode("utf-8")).hexdigest()}"'


def 文件记录ETag(record) -> str:
    """构造普通文件记录的 ETag。"""
    if getattr(record, "etag", None):
        return chr(34) + record.etag + chr(34)
    return 构建ETag(
        record.storage_key,
        record.size,
        record.mime_type,
        getattr(record, "updated_at", None) or getattr(record, "created_at", None),
    )


def 规范化HTTP时间(value: datetime) -> datetime:
    """将时间转换为 HTTP 头使用的秒级 UTC 时间。"""
    if value.tzinfo is None:
        value = value.replace(tzinfo=timezone.utc)
    return value.astimezone(timezone.utc).replace(microsecond=0)


def 解析HTTP时间(value: str | None) -> datetime | None:
    """解析 HTTP 日期时间请求头。"""
    if not value:
        return None
    from email.utils import parsedate_to_datetime

    try:
        parsed = parsedate_to_datetime(value)
    except (TypeError, ValueError, IndexError):
        return None
    if parsed.tzinfo is None:
        parsed = parsed.replace(tzinfo=timezone.utc)
    return parsed.astimezone(timezone.utc)


def 解析ETag列表(value: str | None) -> list[str]:
    """解析 If-Match / If-None-Match 中的 ETag 列表。"""
    if not value:
        return []
    return [item.strip() for item in value.split(",") if item.strip()]


def 比较ETag(left: str, right: str) -> bool:
    """比较两个 ETag，忽略弱标签前缀。"""
    normalized_left = left.strip().removeprefix("W/").strip()
    normalized_right = right.strip().removeprefix("W/").strip()
    return normalized_left == normalized_right


def IfMatch通过(value: str | None, etag: str | None) -> bool:
    """校验 If-Match 条件。"""
    tokens = 解析ETag列表(value)
    if not tokens:
        return True
    if etag is None:
        return False
    return any(token == "*" or 比较ETag(token, etag) for token in tokens)


def IfNoneMatch通过(value: str | None, etag: str | None) -> bool:
    """校验 If-None-Match 条件，False 表示条件不满足。"""
    tokens = 解析ETag列表(value)
    if not tokens:
        return True
    if etag is None:
        return True
    return not any(token == "*" or 比较ETag(token, etag) for token in tokens)


def IfUnmodifiedSince通过(value: str | None, updated_at: datetime | None) -> bool:
    """校验 If-Unmodified-Since 条件。"""
    threshold = 解析HTTP时间(value)
    if threshold is None or updated_at is None:
        return True
    return 规范化HTTP时间(updated_at) <= threshold


def IfModifiedSince未修改(value: str | None, updated_at: datetime | None) -> bool:
    """判断 If-Modified-Since 是否命中未修改状态。"""
    threshold = 解析HTTP时间(value)
    if threshold is None or updated_at is None:
        return False
    return 规范化HTTP时间(updated_at) <= threshold


def 解析字节范围(value: str | None, size: int) -> 字节范围 | None:
    """解析单个 bytes Range 请求头。"""
    if not value:
        return None
    match = 以字节为单位的范围匹配.match(value)
    if match is None:
        return None
    spec = match.group(1).strip()
    if "," in spec:
        raise 字节范围错误("不支持多段 Range")
    if "-" not in spec:
        raise 字节范围错误("Range 格式错误")
    start_text, end_text = spec.split("-", 1)
    start_text = start_text.strip()
    end_text = end_text.strip()
    try:
        if not start_text:
            if not end_text:
                raise 字节范围错误("Range 格式错误")
            suffix_length = int(end_text)
            if suffix_length <= 0 or size <= 0:
                raise 字节范围错误("Range 超出文件大小")
            start = max(0, size - suffix_length)
            end = size - 1
        else:
            start = int(start_text)
            if start < 0 or start >= size:
                raise 字节范围错误("Range 超出文件大小")
            if end_text:
                end = int(end_text)
                if end < start:
                    raise 字节范围错误("Range 结束位置小于开始位置")
                end = min(end, size - 1)
            else:
                end = size - 1
    except ValueError as exc:
        if isinstance(exc, 字节范围错误):
            raise
        raise 字节范围错误("Range 格式错误") from exc
    return 字节范围(start=start, end=end)
