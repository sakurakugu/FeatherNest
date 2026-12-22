"""S3 XML、请求内容校验与对象列表响应。"""

import base64
import hashlib
import json
import secrets
import struct
from urllib.parse import quote
import xml.etree.ElementTree as ET
import zlib

from starlette.responses import Response

from app.modules.files.conditions import 文件记录ETag
from app.modules.files.filesystem import 文件入口, 校验资源名称, 构建目录条目, 解析资源
from app.modules.files.s3_auth import S3Error

S3命名空间 = "http://s3.amazonaws.com/doc/2006-03-01/"


def 元素(tag: str, value=None) -> ET.Element:
    """创建带 S3 命名空间的 XML 元素。"""
    result = ET.Element("{" + S3命名空间 + "}" + tag)
    if value is not None:
        result.text = str(value)
    return result


def 添加(parent, tag: str, value=None):
    """追加响应属性。"""
    child = 元素(tag, value)
    parent.append(child)
    return child


def XML响应(element, status_code=200, *, headers=None):
    """序列化 S3 响应。"""
    return Response(
        ET.tostring(element, encoding="utf-8", xml_declaration=True),
        status_code,
        headers=headers,
        media_type="application/xml",
    )


def 错误响应(error: S3Error):
    """生成标准错误码及可检索的请求标识。"""
    request_id = secrets.token_hex(12)
    root = 元素("Error")
    添加(root, "Code", error.code)
    添加(root, "Message", str(error))
    添加(root, "RequestId", request_id)
    return XML响应(root, error.status_code, headers={"x-amz-request-id": request_id})


def 对象路径(key: str) -> tuple[str, ...]:
    """将对象键映射到严格的目录树路径。"""
    if not key or len(key.encode("utf-8")) > 1024 or key.startswith("/"):
        raise S3Error("InvalidArgument", "对象键不能为空、以斜杠开头或超过 1024 字节")
    parts = key.removesuffix("/").split("/")
    for part in parts:
        校验资源名称(part)
    return tuple(parts)


def 校验请求摘要(request, chunks) -> str:
    """校验签名绑定的内容摘要及常用上传校验和。"""
    md5 = hashlib.md5(usedforsecurity=False)
    sha256 = hashlib.sha256()
    sha1 = hashlib.sha1(usedforsecurity=False)
    crc32 = 0
    for chunk in chunks:
        md5.update(chunk)
        sha256.update(chunk)
        sha1.update(chunk)
        crc32 = zlib.crc32(chunk, crc32)
    payload_hash = getattr(request.state, "s3_payload_hash", "UNSIGNED-PAYLOAD")
    if payload_hash != "UNSIGNED-PAYLOAD" and not secrets.compare_digest(
        payload_hash, sha256.hexdigest()
    ):
        raise S3Error("XAmzContentSHA256Mismatch", "请求内容与签名中的内容摘要不匹配")
    checksums = {
        "content-md5": md5.digest(),
        "x-amz-checksum-sha256": sha256.digest(),
        "x-amz-checksum-sha1": sha1.digest(),
        "x-amz-checksum-crc32": struct.pack(">I", crc32 & 0xFFFFFFFF),
    }
    for header, digest in checksums.items():
        supplied = request.headers.get(header)
        if supplied and not secrets.compare_digest(supplied, base64.b64encode(digest).decode()):
            raise S3Error("BadDigest", "上传内容校验和不匹配")
    return md5.hexdigest()


def 校验上传文件(request, path: str) -> str:
    """分块校验临时文件。"""
    with open(path, "rb") as source:
        return 校验请求摘要(request, iter(lambda: source.read(1024 * 1024), b""))


async def 读取空请求(request) -> None:
    """校验无请求体操作的内容摘要，拒绝无法解释的请求内容。"""
    async for chunk in request.stream():
        if chunk:
            raise S3Error("InvalidRequest", "该操作不接受请求体")
    校验请求摘要(request, [])


async def 读取XML请求(request) -> ET.Element:
    """限制控制请求体大小并验证内容摘要。"""
    body = bytearray()
    async for chunk in request.stream():
        body.extend(chunk)
        if len(body) > 2 * 1024 * 1024:
            raise S3Error("MaxMessageLengthExceeded", "XML 请求体超过 2 MiB")
    校验请求摘要(request, [body])
    try:
        return ET.fromstring(body)
    except ET.ParseError as exc:
        raise S3Error("MalformedXML", "请求体不是有效 XML") from exc


def XML子值(element, name: str, default=""):
    """读取使用任意命名空间前缀的 XML 子元素。"""
    for child in element:
        if child.tag.rsplit("}", 1)[-1] == name:
            return child.text or default
    return default


def 日期(value) -> str:
    """生成 S3 使用的 UTC ISO 时间。"""
    return value.isoformat(timespec="milliseconds").replace("+00:00", "Z")


def 整数参数(query, name: str, default: int, maximum: int = 1000) -> int:
    """读取非负整数并限制单页大小。"""
    try:
        value = int(query.get(name, str(default)))
    except ValueError as exc:
        raise S3Error("InvalidArgument", name + " 必须是非负整数") from exc
    if value < 0:
        raise S3Error("InvalidArgument", name + " 必须是非负整数")
    return min(value, maximum)


async def 列出S3对象(request, db, principal):
    """按对象键排序，支持前缀、公共目录以及 V1/V2 分页。"""
    query = request.query_params
    version2 = query.get("list-type") == "2"
    if "list-type" in query and not version2:
        raise S3Error("InvalidArgument", "list-type 仅支持 2")
    prefix = query.get("prefix", "")
    delimiter = query.get("delimiter", "")
    maximum = 整数参数(query, "max-keys", 1000)
    marker = query.get("start-after", "") if version2 else query.get("marker", "")
    token = query.get("continuation-token", "")
    if token:
        try:
            cursor = json.loads(base64.urlsafe_b64decode(token + "=" * (-len(token) % 4)))
            if cursor[:3] != [str(principal.space.id), prefix, delimiter]:
                raise ValueError()
            marker = cursor[3]
        except (ValueError, TypeError, IndexError) as exc:
            raise S3Error("InvalidArgument", "分页令牌无效或与查询范围不一致") from exc
    encoded = query.get("encoding-type") == "url"
    if query.get("encoding-type", "url") != "url":
        raise S3Error("InvalidArgument", "encoding-type 仅支持 url")
    encode = (lambda value: quote(value, safe="/")) if encoded else (lambda value: value)
    root_scope = 文件入口(folder=principal.root, exposed=False)
    resource = await 解析资源(db, (), 根=root_scope)
    entries = {}
    async for entry in 构建目录条目(
        db, segments=(), resource=resource, depth="infinity", 根=root_scope
    ):
        if not entry.segments:
            continue
        key = "/".join(entry.segments) + ("/" if entry.folder else "")
        if not key.startswith(prefix):
            continue
        remaining = key[len(prefix) :]
        if delimiter and delimiter in remaining:
            common = prefix + remaining.split(delimiter, 1)[0] + delimiter
            if common > marker:
                entries[common] = None
        elif key > marker:
            entries[key] = entry
    keys = sorted(entries)
    page = keys[:maximum]
    truncated = maximum > 0 and len(keys) > maximum
    root = 元素("ListBucketResult")
    添加(root, "Name", principal.space.name)
    添加(root, "Prefix", encode(prefix))
    添加(root, "MaxKeys", maximum)
    添加(root, "IsTruncated", str(truncated).lower())
    if encoded:
        添加(root, "EncodingType", "url")
    if delimiter:
        添加(root, "Delimiter", encode(delimiter))
    if version2:
        添加(root, "KeyCount", len(page))
        if token:
            添加(root, "ContinuationToken", token)
        if query.get("start-after"):
            添加(root, "StartAfter", encode(query["start-after"]))
        if truncated:
            cursor = [str(principal.space.id), prefix, delimiter, page[-1]]
            添加(
                root,
                "NextContinuationToken",
                base64.urlsafe_b64encode(json.dumps(cursor).encode()).decode().rstrip("="),
            )
    else:
        添加(root, "Marker", encode(marker))
        if truncated:
            添加(root, "NextMarker", encode(page[-1]))
    for key in page:
        entry = entries[key]
        if entry is None:
            添加(添加(root, "CommonPrefixes"), "Prefix", encode(key))
            continue
        content = 添加(root, "Contents")
        node = entry.file or entry.folder
        添加(content, "Key", encode(key))
        添加(content, "LastModified", 日期(node.updated_at))
        添加(
            content,
            "ETag",
            文件记录ETag(entry.file)
            if entry.file
            else chr(34) + "d41d8cd98f00b204e9800998ecf8427e" + chr(34),
        )
        添加(content, "Size", entry.file.size if entry.file else 0)
        添加(content, "StorageClass", "STANDARD")
        if not version2 or query.get("fetch-owner") == "true":
            owner = 添加(content, "Owner")
            添加(owner, "ID", "feathernest")
            添加(owner, "DisplayName", "FeatherNest")
    return XML响应(root)
