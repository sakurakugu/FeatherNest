"""WebDAV 协议基础能力：路径、条件请求、字节范围与锁管理。"""

from __future__ import annotations

import re
import unicodedata
from datetime import datetime
from typing import Iterable
from urllib.parse import quote, unquote, urlsplit

import xml.etree.ElementTree as ET

from app.modules.files.conditions import (字节范围, 字节范围错误, 构建ETag, 文件记录ETag, 规范化HTTP时间, 解析HTTP时间, 解析ETag列表, 比较ETag, IfMatch通过, IfNoneMatch通过, IfUnmodifiedSince通过, IfModifiedSince未修改, 解析字节范围)

from app.modules.files.locking import WebDAV锁, WebDAV锁管理器, 全局锁管理器

DAV_命名空间 = "DAV:"
ET.register_namespace("D", DAV_命名空间)

锁令牌匹配 = re.compile(r"<([^>]+)>")


class WebDAV路径错误(ValueError):
    """WebDAV 路径不合法。"""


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
