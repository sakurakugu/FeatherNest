"""WebDAV 协议基础能力：路径、条件请求、字节范围与锁管理。"""

from __future__ import annotations

import hashlib
import re
import time
import unicodedata
from dataclasses import dataclass
from datetime import datetime, timezone
from typing import Iterable
from urllib.parse import quote, unquote, urlsplit
from uuid import uuid4

import xml.etree.ElementTree as ET

DAV_命名空间 = "DAV:"
ET.register_namespace("D", DAV_命名空间)

以字节为单位的范围匹配 = re.compile(r"^\s*bytes\s*=\s*(.+)$", re.IGNORECASE)
锁令牌匹配 = re.compile(r"<([^>]+)>")


class WebDAV路径错误(ValueError):
    """WebDAV 路径不合法。"""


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


def 规范资源名(segment: str) -> str:
    """校验并规范化单个资源名称。"""
    normalized = unicodedata.normalize("NFC", segment)
    if not normalized or normalized in {".", ".."}:
        raise WebDAV路径错误("资源名称不合法")
    if "/" in normalized or "\\" in normalized:
        raise WebDAV路径错误("资源名称不能包含斜杠")
    if any(ord(char) < 32 for char in normalized):
        raise WebDAV路径错误("资源名称包含非法控制字符")
    return normalized


def 构建路径片段(path: str) -> tuple[str, ...]:
    """把已解码的相对路径拆分为规范化片段。"""
    normalized_path = path.strip("/")
    if not normalized_path:
        return ()
    segments = [规范资源名(segment) for segment in normalized_path.split("/") if segment]
    return tuple(segments)


def 获取路径前缀(request) -> str:
    """读取客户端可见的 WebDAV 前缀，默认 /dav。"""
    raw_prefix = request.headers.get("x-forwarded-prefix", "/dav") if hasattr(request, "headers") else "/dav"
    prefix = raw_prefix.strip()
    if not prefix or prefix == "/":
        return ""
    return "/" + prefix.strip("/")


def 构建Href(request, segments: Iterable[str], *, is_collection: bool) -> str:
    """构造客户端可访问的编码路径。"""
    prefix = 获取路径前缀(request)
    encoded = "/".join(quote(segment, safe="") for segment in segments)
    if not encoded:
        return (prefix or "") + "/"
    return f"{prefix}/{encoded}" + ("/" if is_collection else "")


def 解析目标路径(request, destination: str | None) -> tuple[str, ...]:
    """从 Destination 请求头解析目标资源路径。"""
    if not destination:
        raise WebDAV路径错误("缺少 Destination 请求头")
    parsed = urlsplit(destination)
    decoded_path = unquote(parsed.path)
    prefix = 获取路径前缀(request)
    if prefix:
        if decoded_path == prefix or decoded_path == f"{prefix}/":
            remainder = ""
        elif decoded_path.startswith(f"{prefix}/"):
            remainder = decoded_path[len(prefix) + 1 :]
        else:
            raise WebDAV路径错误("Destination 不在 WebDAV 根路径下")
    else:
        remainder = decoded_path.lstrip("/")
    return 构建路径片段(remainder)


def 构建ETag(storage_key: str, size: int, mime_type: str, updated_at: datetime | None) -> str:
    """根据文件元数据构造稳定强 ETag。"""
    timestamp = ""
    if updated_at is not None:
        timestamp = updated_at.astimezone(timezone.utc).replace(microsecond=0).isoformat()
    payload = "\n".join([storage_key, str(size), mime_type, timestamp])
    return f'"{hashlib.sha256(payload.encode("utf-8")).hexdigest()}"'


def 文件记录ETag(record) -> str:
    """构造普通文件记录的 ETag。"""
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


def 创建XML元素(tag: str, text: str | None = None, attributes: dict[str, str] | None = None) -> ET.Element:
    """创建带 DAV 命名空间的 XML 元素。"""
    element = ET.Element(f"{{{DAV_命名空间}}}{tag}", attributes or {})
    if text is not None:
        element.text = text
    return element


def 序列化XML(element: ET.Element) -> bytes:
    """将 XML 元素序列化为带声明的 UTF-8 字节。"""
    return ET.tostring(element, encoding="utf-8", xml_declaration=True)


def 构建多状态响应(条目: list[ET.Element]) -> bytes:
    """组装 207 Multi-Status 响应体。"""
    root = 创建XML元素("multistatus")
    for item in 条目:
        root.append(item)
    return 序列化XML(root)


def 构建资源响应(
    href: str,
    *,
    displayname: str,
    is_collection: bool,
    size: int | None = None,
    mime_type: str | None = None,
    updated_at: datetime | None = None,
    created_at: datetime | None = None,
    etag: str | None = None,
    locked: bool = False,
    propname_only: bool = False,
) -> ET.Element:
    """构造单条 WebDAV 资源 response XML。"""
    response = 创建XML元素("response")
    response.append(创建XML元素("href", href))

    propstat = 创建XML元素("propstat")
    prop = 创建XML元素("prop")

    if propname_only:
        for name in [
            "displayname",
            "resourcetype",
            "getlastmodified",
            "creationdate",
            "supportedlock",
        ]:
            prop.append(创建XML元素(name))
        if not is_collection:
            for name in ["getcontentlength", "getcontenttype", "getetag"]:
                prop.append(创建XML元素(name))
    else:
        prop.append(创建XML元素("displayname", displayname))
        resource_type = 创建XML元素("resourcetype")
        if is_collection:
            resource_type.append(创建XML元素("collection"))
        prop.append(resource_type)
        if not is_collection:
            prop.append(创建XML元素("getcontentlength", str(size if size is not None else 0)))
            prop.append(创建XML元素("getcontenttype", mime_type or "application/octet-stream"))
            if etag:
                prop.append(创建XML元素("getetag", etag))
        if updated_at is not None:
            from email.utils import format_datetime

            prop.append(
                创建XML元素(
                    "getlastmodified",
                    format_datetime(规范化HTTP时间(updated_at), usegmt=True),
                )
            )
        if created_at is not None:
            created_time = 规范化HTTP时间(created_at).isoformat().replace("+00:00", "Z")
            prop.append(创建XML元素("creationdate", created_time))
        supported_lock = 创建XML元素("supportedlock")
        for scope in ("exclusive", "shared"):
            lock_entry = 创建XML元素("lockentry")
            lock_scope = 创建XML元素("lockscope")
            lock_scope.append(创建XML元素(scope))
            lock_type = 创建XML元素("locktype")
            lock_type.append(创建XML元素("write"))
            lock_entry.append(lock_scope)
            lock_entry.append(lock_type)
            supported_lock.append(lock_entry)
        prop.append(supported_lock)

    propstat.append(prop)
    propstat.append(创建XML元素("status", "HTTP/1.1 200 OK"))
    response.append(propstat)
    return response


def 解析Propfind请求体(body: bytes) -> str:
    """识别 PROPFIND 请求模式：allprop、propname 或 prop。"""
    if not body or not body.strip():
        return "allprop"
    try:
        root = ET.fromstring(body)
    except ET.ParseError:
        return "allprop"
    local_names = [child.tag.rsplit("}", 1)[-1] for child in root]
    if "propname" in local_names:
        return "propname"
    if "prop" in local_names:
        return "prop"
    return "allprop"


# ── 锁管理 ───────────────────────────────────────────────


@dataclass
class WebDAV锁:
    """内存中的 WebDAV 写锁。"""

    token: str
    path: tuple[str, ...]
    depth: int | None  # None 表示 infinity
    scope: str  # exclusive / shared
    owner: str | None
    expires_at: float
    timeout_seconds: int

    def 覆盖(self, path: tuple[str, ...]) -> bool:
        """判断锁是否覆盖指定路径。"""
        if path[: len(self.path)] != self.path:
            return False
        if len(path) == len(self.path):
            return True
        return self.depth is None

    def 剩余秒数(self) -> int:
        """返回锁剩余有效秒数。"""
        return max(1, int(self.expires_at - time.monotonic()))


class WebDAV锁管理器:
    """单进程内存锁管理器，与单 worker 部署保持一致。"""

    def __init__(self) -> None:
        self._locks: dict[str, WebDAV锁] = {}

    def _清理过期(self) -> None:
        """清理已过期锁。"""
        now = time.monotonic()
        expired = [token for token, lock in self._locks.items() if lock.expires_at <= now]
        for token in expired:
            self._locks.pop(token, None)

    def 覆盖路径的锁(self, path: tuple[str, ...]) -> list[WebDAV锁]:
        """返回覆盖指定路径的全部有效锁。"""
        self._清理过期()
        return [lock for lock in self._locks.values() if lock.覆盖(path)]

    def 查找冲突(self, path: tuple[str, ...], depth: int | None, scope: str) -> WebDAV锁 | None:
        """查找与新锁冲突的现有锁。"""
        self._清理过期()
        for lock in self._locks.values():
            existing_covers_new = lock.覆盖(path)
            new_covers_existing = (
                lock.path[: len(path)] == path
                and (len(lock.path) == len(path) or depth is None)
            )
            if not existing_covers_new and not new_covers_existing:
                continue
            if lock.scope == "exclusive" or scope == "exclusive":
                return lock
        return None

    def 创建锁(
        self,
        *,
        path: tuple[str, ...],
        depth: int | None,
        scope: str,
        owner: str | None,
        timeout_seconds: int,
    ) -> WebDAV锁:
        """创建新锁。"""
        token = f"opaquelocktoken:{uuid4()}"
        lock = WebDAV锁(
            token=token,
            path=path,
            depth=depth,
            scope=scope,
            owner=owner,
            expires_at=time.monotonic() + timeout_seconds,
            timeout_seconds=timeout_seconds,
        )
        self._locks[token] = lock
        return lock

    def 刷新锁(self, token: str, timeout_seconds: int) -> WebDAV锁 | None:
        """刷新已有锁并返回。"""
        self._清理过期()
        lock = self._locks.get(token)
        if lock is None:
            return None
        lock.timeout_seconds = timeout_seconds
        lock.expires_at = time.monotonic() + timeout_seconds
        return lock

    def 获取锁(self, token: str) -> WebDAV锁 | None:
        """按令牌获取有效锁。"""
        self._清理过期()
        return self._locks.get(token)

    def 释放锁(self, token: str) -> bool:
        """释放指定锁。"""
        self._清理过期()
        return self._locks.pop(token, None) is not None

    def 校验写权限(self, path: tuple[str, ...], request_tokens: set[str]) -> bool:
        """校验请求是否携带覆盖该路径的锁令牌。"""
        covering = self.覆盖路径的锁(path)
        if not covering:
            return True
        return any(lock.token in request_tokens for lock in covering)

    def 构建锁发现元素(self, locks: list[WebDAV锁]) -> ET.Element:
        """构造 lockdiscovery XML 元素。"""
        discovery = 创建XML元素("lockdiscovery")
        for lock in locks:
            active_lock = 创建XML元素("activelock")
            lock_type = 创建XML元素("locktype")
            lock_type.append(创建XML元素("write"))
            active_lock.append(lock_type)
            lock_scope = 创建XML元素("lockscope")
            lock_scope.append(创建XML元素(lock.scope))
            active_lock.append(lock_scope)
            active_lock.append(创建XML元素("depth", "infinity" if lock.depth is None else str(lock.depth)))
            if lock.owner:
                active_lock.append(创建XML元素("owner", lock.owner))
            active_lock.append(创建XML元素("timeout", f"Second-{lock.剩余秒数()}"))
            lock_token = 创建XML元素("locktoken")
            lock_token.append(创建XML元素("href", lock.token))
            active_lock.append(lock_token)
            lock_root = 创建XML元素("lockroot")
            lock_root.append(创建XML元素("href", "/"))
            active_lock.append(lock_root)
            discovery.append(active_lock)
        return discovery


全局锁管理器 = WebDAV锁管理器()


def 从If头提取锁令牌(value: str | None) -> set[str]:
    """从 If 请求头中提取锁令牌。"""
    if not value:
        return set()
    return {match.group(1).strip() for match in 锁令牌匹配.finditer(value) if match.group(1).strip()}


def 从LockToken头提取令牌(value: str | None) -> str | None:
    """从 Lock-Token 请求头中提取锁令牌。"""
    if not value:
        return None
    match = 锁令牌匹配.search(value)
    if match is not None:
        return match.group(1).strip()
    stripped = value.strip()
    return stripped or None


def 解析锁定超时(value: str | None, *, max_seconds: int = 7 * 24 * 3600) -> int:
    """解析 Timeout 请求头，返回秒数。"""
    default_seconds = 3600
    if not value:
        return default_seconds
    for part in value.split(","):
        item = part.strip()
        if not item:
            continue
        if item.lower() == "infinite":
            return max_seconds
        if item.lower().startswith("second-"):
            try:
                seconds = int(item.split("-", 1)[1])
            except ValueError:
                continue
            return max(1, min(seconds, max_seconds))
    return default_seconds


def 解析锁请求体(body: bytes) -> tuple[str, str | None, str | None]:
    """解析 LOCK 请求体，返回 (scope, owner, 错误信息)。"""
    try:
        root = ET.fromstring(body)
    except ET.ParseError:
        return "", None, "LOCK 请求体不是合法 XML"

    scope_element = root.find(f"{{{DAV_命名空间}}}lockscope")
    type_element = root.find(f"{{{DAV_命名空间}}}locktype")
    if scope_element is None or type_element is None:
        return "", None, "LOCK 请求体缺少 lockscope 或 locktype"
    if type_element.find(f"{{{DAV_命名空间}}}write") is None:
        return "", None, "仅支持写锁"
    if scope_element.find(f"{{{DAV_命名空间}}}exclusive") is not None:
        scope = "exclusive"
    elif scope_element.find(f"{{{DAV_命名空间}}}shared") is not None:
        scope = "shared"
    else:
        return "", None, "未知的锁范围"
    owner_element = root.find(f"{{{DAV_命名空间}}}owner")
    owner = None
    if owner_element is not None:
        owner = "".join(owner_element.itertext()).strip() or None
    return scope, owner, None


__all__ = [
    "DAV_命名空间",
    "WebDAV锁",
    "WebDAV锁管理器",
    "WebDAV路径错误",
    "IfMatch通过",
    "IfModifiedSince未修改",
    "IfNoneMatch通过",
    "IfUnmodifiedSince通过",
    "字节范围",
    "字节范围错误",
    "从If头提取锁令牌",
    "从LockToken头提取令牌",
    "创建XML元素",
    "全局锁管理器",
    "序列化XML",
    "构建ETag",
    "构建Href",
    "构建多状态响应",
    "构建路径片段",
    "构建资源响应",
    "文件记录ETag",
    "规范资源名",
    "解析ETag列表",
    "解析Propfind请求体",
    "解析字节范围",
    "解析目标路径",
    "解析HTTP时间",
    "解析锁请求体",
    "解析锁定超时",
    "获取路径前缀",
    "比较ETag",
    "规范化HTTP时间",
]
