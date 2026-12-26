"""S3 XML、请求内容校验与对象列表响应。"""

import base64
import hashlib
import json
import secrets
import struct
from urllib.parse import quote
import xml.etree.ElementTree as ET
import zlib
from awscrt import checksums as crt_checksums

from sqlalchemy import case, false, func, literal, select, true
from starlette.responses import Response

from app.modules.files.conditions import 文件记录ETag
from app.modules.files.filesystem import 校验资源名称
from app.modules.files.models import S3ObjectVersion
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
    return XML响应(root, error.status_code, headers={"x-amz-request-id": request_id, **getattr(error, "headers", {})})


def 对象路径(key: str) -> tuple[str, ...]:
    """将对象键映射到严格的目录树路径。"""
    if not key or len(key.encode("utf-8")) > 1024 or key.startswith("/"):
        raise S3Error("InvalidArgument", "对象键不能为空、以斜杠开头或超过 1024 字节")
    parts = key.removesuffix("/").split("/")
    for part in parts:
        校验资源名称(part)
    return tuple(parts)


def 校验对象键(key):
    """仅限制 S3 对象键的 UTF-8 字节长度，保留其全部原始片段。"""
    if not key or len(key.encode("utf-8")) > 1024:
        raise S3Error("InvalidArgument", "对象键不能为空或超过 1024 UTF-8 字节")


def 校验请求摘要(request, chunks) -> str:
    """校验签名绑定的内容摘要及常用上传校验和。"""
    md5 = hashlib.md5(usedforsecurity=False)
    sha256 = hashlib.sha256()
    sha1 = hashlib.sha1(usedforsecurity=False)
    crc32 = 0
    crc32c = 0
    crc64 = 0
    for chunk in chunks:
        md5.update(chunk)
        sha256.update(chunk)
        sha1.update(chunk)
        crc32 = zlib.crc32(chunk, crc32)
        crc32c = crt_checksums.crc32c(chunk, crc32c)
        crc64 = crt_checksums.crc64nvme(chunk, crc64)
    payload_hash = getattr(request.state, "s3_payload_hash", "UNSIGNED-PAYLOAD")
    if payload_hash != "UNSIGNED-PAYLOAD" and not payload_hash.startswith("STREAMING-") and not secrets.compare_digest(
        payload_hash, sha256.hexdigest()
    ):
        raise S3Error("XAmzContentSHA256Mismatch", "请求内容与签名中的内容摘要不匹配")
    checksums = {
        "content-md5": md5.digest(),
        "x-amz-checksum-sha256": sha256.digest(),
        "x-amz-checksum-sha1": sha1.digest(),
        "x-amz-checksum-crc32": struct.pack(">I", crc32 & 0xFFFFFFFF),
        "x-amz-checksum-crc32c": struct.pack(">I", crc32c),
        "x-amz-checksum-crc64nvme": struct.pack(">Q", crc64),
    }
    for header, digest in checksums.items():
        supplied = request.headers.get(header) or getattr(request.state, "s3_trailers", {}).get(header)
        if header.startswith("x-amz-checksum-") and getattr(request.state, "s3_xml_skip_checksums", False):
            supplied = None
        if supplied and not secrets.compare_digest(supplied, base64.b64encode(digest).decode()):
            raise S3Error("BadDigest", "上传内容校验和不匹配")
    request.state.s3_checksums = {name: base64.b64encode(value).decode() for name, value in checksums.items() if name != "content-md5"}
    algorithm = request.headers.get("x-amz-sdk-checksum-algorithm", request.headers.get("x-amz-checksum-algorithm", "")).lower()
    if algorithm and "x-amz-checksum-" + algorithm not in request.state.s3_checksums:
        raise S3Error("InvalidArgument", "校验和算法无效")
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


def 前缀上界(prefix: str) -> str | None:
    """返回排在整个前缀区间之后的最小字符串，跳过 Unicode 代理区。"""
    base = prefix.rstrip("\U0010ffff")
    if not base:
        return None
    last = ord(base[-1])
    return base[:-1] + chr(0xE000 if last == 0xD7FF else last + 1)


def 对象列表查询(space_id, prefix: str, delimiter: str, marker: str, limit: int):
    """普通列表顺序读取索引；有分隔符时，每次从上一个公共前缀之后定位下一项。"""
    version = S3ObjectVersion
    key = version.object_key.collate("C")
    columns = (
        version.object_key, version.created_at, version.etag, version.size,
        version.storage_key, version.mime_type, version.options["storage_class"].as_string().label("storage_class"),
    )
    conditions = [
        version.space_id == space_id, version.is_current, ~version.delete_marker,
        key >= prefix, key > marker,
    ]
    if upper := 前缀上界(prefix):
        conditions.append(key < upper)
    if not delimiter:
        return select(*columns).where(*conditions).order_by(key).limit(limit)

    # 标记即使位于目录内部，也不能再次返回该公共前缀。
    if marker.startswith(prefix) and delimiter in marker[len(prefix):]:
        common = marker[:marker.index(delimiter, len(prefix)) + len(delimiter)]
        bound = 前缀上界(common)
        if bound is None:
            return select(*columns).where(false())
        conditions.append(key >= bound)

    pos = func.strpos(func.substr(key, len(prefix) + 1), delimiter)
    common_key = case((pos > 0, func.left(key, pos + len(prefix) + len(delimiter) - 1)))
    first = (
        select(*columns, common_key.label("common"), literal(1).label("num"))
        .where(*conditions).order_by(key).limit(1).subquery()
    )
    page = select(first).cte("s3_page", recursive=True)
    previous = page.c.common
    # 相同目录的子对象在索引中连续。替换末尾的分隔符即可跳过整个目录。
    if end := 前缀上界(delimiter):
        after_directory = func.left(previous, -len(delimiter)) + literal(end)
        # PostgreSQL 文本不能包含零字节，追加最小可用字符能保留同名前缀的后续键。
        lower = case((previous.is_not(None), after_directory), else_=page.c.object_key + "\x01")
        seek = key >= lower
    else:
        # 全由最大码点组成的分隔符没有独立上界。
        seek = (key > page.c.object_key) & (previous.is_(None) | ~func.starts_with(key, previous))
    following = (
        select(*columns, common_key.label("common"))
        .where(*conditions, seek).order_by(key).limit(1).correlate(page).lateral()
    )
    page = page.union_all(
        select(following, page.c.num + 1)
        .select_from(page.join(following, true()))
        .where(page.c.num < limit)
    )
    return select(page).order_by(page.c.num)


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
            if (
                not isinstance(cursor, list) or len(cursor) != 4
                or cursor[:3] != [str(principal.space.id), prefix, delimiter]
                or not isinstance(cursor[3], str)
            ):
                raise ValueError()
            marker = cursor[3]
        except (ValueError, TypeError, IndexError) as exc:
            raise S3Error("InvalidArgument", "分页令牌无效或与查询范围不一致") from exc
    encoded = query.get("encoding-type") == "url"
    if query.get("encoding-type", "url") != "url":
        raise S3Error("InvalidArgument", "encoding-type 仅支持 url")
    encode = (lambda value: quote(value, safe="/")) if encoded else (lambda value: value)
    if any("\x00" in value for value in (prefix, delimiter, marker)):
        raise S3Error("InvalidArgument", "列表参数不能包含空字符")
    page = []
    if maximum:
        stmt = 对象列表查询(principal.space.id, prefix, delimiter, marker, maximum + 1)
        for row in await db.execute(stmt):
            if delimiter and row.common is not None:
                page.append((row.common, None))
            else:
                page.append((row.object_key, row))
    truncated = len(page) > maximum
    if truncated:
        page.pop()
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
            cursor = [str(principal.space.id), prefix, delimiter, page[-1][0]]
            添加(
                root,
                "NextContinuationToken",
                base64.urlsafe_b64encode(json.dumps(cursor).encode()).decode().rstrip("="),
            )
    else:
        添加(root, "Marker", encode(marker))
        if truncated:
            添加(root, "NextMarker", encode(page[-1][0]))
    for key, entry in page:
        if entry is None:
            添加(添加(root, "CommonPrefixes"), "Prefix", encode(key))
            continue
        content = 添加(root, "Contents")
        添加(content, "Key", encode(key))
        添加(content, "LastModified", 日期(entry.created_at))
        添加(
            content,
            "ETag",
            文件记录ETag(entry),
        )
        添加(content, "Size", entry.size)
        添加(content, "StorageClass", entry.storage_class or "STANDARD")
        if not version2 or query.get("fetch-owner") == "true":
            owner = 添加(content, "Owner")
            添加(owner, "ID", "feathernest")
            添加(owner, "DisplayName", "FeatherNest")
    return XML响应(root)


async def 列出对象版本(request, db, principal):
    """按 Key、版本时间及版本标记稳定分页。"""
    query = request.query_params
    maximum = 整数参数(query, "max-keys", 1000)
    prefix, delimiter = query.get("prefix", ""), query.get("delimiter", "")
    marker, version_marker = query.get("key-marker", ""), query.get("version-id-marker", "")
    if version_marker and not marker:
        raise S3Error("InvalidArgument", "版本分页标记需要同时提供 Key 标记")
    versions = list(await db.scalars(select(S3ObjectVersion).where(S3ObjectVersion.space_id == principal.space.id).order_by(S3ObjectVersion.object_key, S3ObjectVersion.created_at.desc(), S3ObjectVersion.id.desc())))
    entries = []
    common = set()
    passed_marker = not version_marker
    for version in versions:
        key = version.object_key
        if not key.startswith(prefix) or key < marker:
            continue
        if key == marker:
            if not version_marker:
                continue
            if not passed_marker:
                passed_marker = version.version_id == version_marker
                continue
        rest = key[len(prefix):]
        if delimiter and delimiter in rest:
            value = prefix + rest.split(delimiter, 1)[0] + delimiter
            if value > marker and value not in common:
                common.add(value)
                entries.append((value, None))
        else:
            entries.append((key, version))
    if version_marker and not passed_marker:
        raise S3Error("InvalidArgument", "版本分页标记无效")
    page = entries[:maximum]
    truncated = maximum > 0 and len(entries) > maximum
    root = 元素("ListVersionsResult")
    encode = (lambda value: quote(value, safe="/")) if query.get("encoding-type") == "url" else (lambda value: value)
    添加(root, "Name", principal.space.name)
    添加(root, "Prefix", encode(prefix))
    添加(root, "KeyMarker", encode(marker))
    添加(root, "VersionIdMarker", version_marker)
    添加(root, "MaxKeys", maximum)
    添加(root, "IsTruncated", str(truncated).lower())
    if delimiter:
        添加(root, "Delimiter", encode(delimiter))
    if query.get("encoding-type"):
        添加(root, "EncodingType", "url")
    if truncated:
        添加(root, "NextKeyMarker", encode(page[-1][0]))
        if page[-1][1]:
            添加(root, "NextVersionIdMarker", page[-1][1].version_id)
    for key, version in page:
        if version is None:
            添加(添加(root, "CommonPrefixes"), "Prefix", encode(key))
            continue
        item = 添加(root, "DeleteMarker" if version.delete_marker else "Version")
        添加(item, "Key", encode(key))
        添加(item, "VersionId", version.version_id)
        添加(item, "IsLatest", str(version.is_current).lower())
        添加(item, "LastModified", 日期(version.created_at))
        owner = 添加(item, "Owner")
        添加(owner, "ID", "feathernest")
        添加(owner, "DisplayName", "FeatherNest")
        if not version.delete_marker:
            添加(item, "ETag", 文件记录ETag(version))
            添加(item, "Size", version.size)
            添加(item, "StorageClass", version.options.get("storage_class", "STANDARD"))
    return XML响应(root)
