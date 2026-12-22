"""S3 常用分片上传操作，上传状态保存在数据库。"""

import functools
import hashlib
import tempfile
from uuid import UUID

from sqlalchemy import select
from starlette.concurrency import run_in_threadpool
from starlette.responses import Response

from app.modules.files.conditions import 文件记录ETag
from app.modules.files.s3_objects import 发布对象, 读取复制源, 校验对象键
from app.modules.files.s3_encryption import 加密上下文, 设置请求加密上下文, 校验客户读取密钥, 加密响应头
from app.modules.files.s3_stream import 接收S3临时文件
from app.modules.files.maintenance import 预登记上传对象, 安排对象清理
from app.modules.files.models import FileMultipartUpload
from app.modules.files.s3_auth import S3Error
from app.modules.files.s3_protocol import (
    XML响应,
    XML子值,
    元素,
    添加,
    日期,
    整数参数,
    校验上传文件,
    读取XML请求,
)
from app.modules.files.uploads import 删除临时文件
from app.shared.kernel.config import settings
from app.shared.kernel.logger import get_logger
from app.shared.storage.client import 上传文件路径, 打开对象流
from app.utils.uuid import generate_uuid7

logger = get_logger(__name__)


async def 读取上传(db, principal, key, upload_id):
    """绑定密钥、空间和对象路径，锁定上传会话以防完成与上传交错。"""
    if principal.credential is None:
        raise S3Error("AccessDenied", "分片上传需要签名凭证", 403)
    try:
        upload_uuid = UUID(upload_id)
    except (ValueError, TypeError) as exc:
        raise S3Error("NoSuchUpload", "分片上传不存在", 404) from exc
    upload = await db.scalar(
        select(FileMultipartUpload)
        .where(
            FileMultipartUpload.id == upload_uuid,
            FileMultipartUpload.credential_id == principal.credential.id,
            FileMultipartUpload.space_id == principal.space.id,
            FileMultipartUpload.object_key == key,
        )
        .with_for_update()
    )
    if upload is None:
        raise S3Error("NoSuchUpload", "分片上传不存在或已结束", 404)
    return upload


async def 创建分片上传(request, db, principal, key, metadata, options):
    """创建上传会话。"""
    校验对象键(key)
    if principal.credential is None:
        raise S3Error("AccessDenied", "分片上传需要签名凭证", 403)
    options = dict(options)
    algorithm = request.headers.get("x-amz-checksum-algorithm")
    if algorithm:
        if algorithm not in {"CRC32", "CRC32C", "CRC64NVME", "SHA1", "SHA256"}:
            raise S3Error("InvalidArgument", "校验和算法无效")
        options["checksum_algorithm"] = algorithm
        options["checksum_type"] = request.headers.get("x-amz-checksum-type", "FULL_OBJECT" if algorithm == "CRC64NVME" else "COMPOSITE")
        if options["checksum_type"] not in {"FULL_OBJECT", "COMPOSITE"} or (algorithm == "CRC64NVME" and options["checksum_type"] != "FULL_OBJECT") or (algorithm.startswith("SHA") and options["checksum_type"] != "COMPOSITE"):
            raise S3Error("InvalidRequest", "校验和类型与算法不匹配")
    upload = FileMultipartUpload(
        credential_id=principal.credential.id,
        space_id=principal.space.id,
        object_key=key,
        mime_type=request.headers.get("content-type", "application/octet-stream").split(";", 1)[0],
        object_metadata=metadata,
        parts={},
        options=options,
    )
    db.add(upload)
    await db.commit()
    root = 元素("InitiateMultipartUploadResult")
    添加(root, "Bucket", principal.space.name)
    添加(root, "Key", key)
    添加(root, "UploadId", upload.id)
    logger.info(
        "已创建 S3 分片上传：upload_id=%s bucket=%s key=%s", upload.id, principal.space.name, key
    )
    return XML响应(root, headers=加密响应头(options))


async def 上传分片(request, db, principal, key, upload_id):
    """持久保存单个分片，相同编号的新请求替换旧分片。"""
    number = 整数参数(request.query_params, "partNumber", 0, 10001)
    if not 1 <= number <= 10000:
        raise S3Error("InvalidArgument", "分片编号必须介于 1 与 10000")
    upload = await 读取上传(db, principal, key, upload_id)
    token = 设置请求加密上下文(request, upload.options)
    temp_path = None
    try:
        校验客户读取密钥(upload.options)
        temp_path, size = await 接收S3临时文件(request, max_bytes=settings.FILE_MAX_UPLOAD_BYTES)
        etag = await run_in_threadpool(校验上传文件, request, temp_path)
        part = await 保存上传分片(db, upload, number, temp_path, size, etag, request.state.s3_checksums)
        return Response(status_code=200, headers={"ETag": chr(34) + etag + chr(34), **part["checksums"], **加密响应头(upload.options)})
    finally:
        加密上下文.reset(token)
        if temp_path:
            删除临时文件(temp_path)


async def 保存上传分片(db, upload, number, path, size, etag, checksums):
    """原子替换分片引用，失败上传由预登记任务回收。"""
    storage_key = f"_multipart/{upload.id}/{number}/{generate_uuid7()}"
    await 预登记上传对象(db, storage_key)
    await run_in_threadpool(functools.partial(上传文件路径, storage_key=storage_key, file_path=path, content_type="application/octet-stream"))
    parts = dict(upload.parts)
    previous = parts.get(str(number))
    part = {"storage_key": storage_key, "size": size, "etag": etag, "checksums": checksums}
    parts[str(number)] = part
    upload.parts = parts
    if previous:
        await 安排对象清理(db, [previous["storage_key"]])
    await db.commit()
    return part


def 复制分片内容(storage_key, path, offset, length):
    """按源范围流式复制并计算分片摘要。"""
    from types import SimpleNamespace
    from app.modules.files.s3_protocol import 校验请求摘要

    def chunks():
        if storage_key:
            yield from 打开对象流(storage_key, offset=offset, length=length).chunks
    request = SimpleNamespace(headers={}, state=SimpleNamespace())
    with open(path, "wb") as target:
        def written():
            for chunk in chunks():
                target.write(chunk)
                yield chunk
        etag = 校验请求摘要(request, written())
    return etag, request.state.s3_checksums


async def 复制上传分片(request, db, principal, key, upload_id):
    """支持 UploadPartCopy 的版本、条件和字节范围。"""
    import re
    from app.modules.files.s3_protocol import 日期

    number = 整数参数(request.query_params, "partNumber", 0, 10001)
    if not 1 <= number <= 10000:
        raise S3Error("InvalidArgument", "分片编号必须介于 1 与 10000")
    upload = await 读取上传(db, principal, key, upload_id)
    source = await 读取复制源(request, db, principal)
    offset, length = 0, source.size
    supplied = request.headers.get("x-amz-copy-source-range")
    if supplied:
        match = re.fullmatch(r"bytes=(\d+)-(\d+)", supplied)
        if not match:
            raise S3Error("InvalidArgument", "复制范围必须使用 bytes=起点-终点")
        offset, end = int(match[1]), int(match[2])
        if offset > end or end >= source.size:
            raise S3Error("InvalidRange", "复制范围超出源对象", 416)
        length = end - offset + 1
    if length > settings.FILE_MAX_UPLOAD_BYTES:
        raise S3Error("EntityTooLarge", "复制分片超过大小限制", 413)
    temp = tempfile.NamedTemporaryFile(prefix="s3-part-copy-", delete=False)
    path = temp.name
    temp.close()
    try:
        token = 设置请求加密上下文(request, source=True)
        try:
            校验客户读取密钥(source.options)
            etag, checksums = await run_in_threadpool(复制分片内容, source.storage_key, path, offset, length)
        finally:
            加密上下文.reset(token)
        token = 设置请求加密上下文(request, upload.options)
        try:
            校验客户读取密钥(upload.options)
            await 保存上传分片(db, upload, number, path, length, etag, checksums)
        finally:
            加密上下文.reset(token)
    finally:
        删除临时文件(path)
    from app.shared.db.timestamps import utcnow
    root = 元素("CopyPartResult")
    添加(root, "LastModified", 日期(utcnow()))
    添加(root, "ETag", chr(34) + etag + chr(34))
    algorithm = upload.options.get("checksum_algorithm")
    if algorithm:
        添加(root, "Checksum" + algorithm, checksums["x-amz-checksum-" + algorithm.lower()])
    headers = 加密响应头(upload.options)
    if source.version_id != "null":
        headers["x-amz-copy-source-version-id"] = source.version_id
    return XML响应(root, headers=headers)


def 合并上传分片(parts, temp_path):
    """顺序流式合并，内存占用与文件总大小无关。"""
    with open(temp_path, "wb") as target:
        for part in parts:
            stream = 打开对象流(part["storage_key"])
            for chunk in stream.chunks:
                target.write(chunk)


async def 完成分片上传(request, db, principal, user, key, upload_id):
    """验证分片序列并原子发布文件，随后登记分片清理。"""
    request.state.s3_xml_skip_checksums = True
    body = await 读取XML请求(request)
    upload = await 读取上传(db, principal, key, upload_id)
    parts = []
    previous_number = 0
    for element in body:
        if element.tag.rsplit("}", 1)[-1] != "Part":
            continue
        try:
            number = int(XML子值(element, "PartNumber"))
        except ValueError as exc:
            raise S3Error("InvalidPart", "分片编号无效") from exc
        if number <= previous_number:
            raise S3Error("InvalidPartOrder", "分片编号需要严格递增")
        previous_number = number
        part = upload.parts.get(str(number))
        if part is None or XML子值(element, "ETag").strip(chr(34)) != part["etag"]:
            raise S3Error("InvalidPart", "分片不存在或 ETag 不匹配")
        algorithm = upload.options.get("checksum_algorithm")
        if algorithm:
            supplied = XML子值(element, "Checksum" + algorithm)
            if supplied != part.get("checksums", {}).get("x-amz-checksum-" + algorithm.lower()):
                raise S3Error("InvalidPart", "分片校验和缺失或不匹配")
            if number != len(parts) + 1:
                raise S3Error("InvalidPartOrder", "使用附加校验和时分片编号必须从 1 连续递增")
        parts.append(part)
    if not parts:
        raise S3Error("InvalidPart", "至少需要一个有效分片")
    if any(part["size"] < 5 * 1024 * 1024 for part in parts[:-1]):
        raise S3Error("EntityTooSmall", "最后一个分片之前的分片至少为 5 MiB")
    size = sum(part["size"] for part in parts)
    if size > settings.FILE_MAX_UPLOAD_BYTES:
        raise S3Error("EntityTooLarge", "文件超过上传大小限制", 413)
    etag = (
        hashlib.md5(
            b"".join(bytes.fromhex(part["etag"]) for part in parts), usedforsecurity=False
        ).hexdigest()
        + "-"
        + str(len(parts))
    )
    temp = tempfile.NamedTemporaryFile(prefix="s3-complete-", delete=False)
    temp_path = temp.name
    temp.close()
    token = 设置请求加密上下文(request, upload.options)
    try:
        校验客户读取密钥(upload.options)
        await run_in_threadpool(合并上传分片, parts, temp_path)
        options = dict(upload.options)
        algorithm = options.get("checksum_algorithm")
        if algorithm:
            import base64
            from types import SimpleNamespace
            check_request = SimpleNamespace(headers={}, state=SimpleNamespace())
            await run_in_threadpool(校验上传文件, check_request, temp_path)
            header = "x-amz-checksum-" + algorithm.lower()
            if options["checksum_type"] == "COMPOSITE":
                combined = b"".join(base64.b64decode(part["checksums"][header]) for part in parts)
                from app.modules.files.s3_protocol import 校验请求摘要
                校验请求摘要(check_request, [combined])
                checksum = check_request.state.s3_checksums[header] + "-" + str(len(parts))
            else:
                checksum = check_request.state.s3_checksums[header]
            supplied = request.headers.get(header)
            if supplied and supplied != checksum:
                raise S3Error("BadDigest", "完整对象校验和不匹配")
            options["checksums"] = {header: checksum}
        request.state.s3_event_name = "ObjectCreated:CompleteMultipartUpload"
        record = await 发布对象(db, principal, user, key, temp_path, size, etag, upload.object_metadata, options, mime_type=upload.mime_type, request=request, commit=False)
        await 安排对象清理(db, [part["storage_key"] for part in upload.parts.values()])
        await db.delete(upload)
        await db.commit()
    finally:
        加密上下文.reset(token)
        删除临时文件(temp_path)
    root = 元素("CompleteMultipartUploadResult")
    添加(root, "Location", str(request.url).split("?", 1)[0])
    添加(root, "Bucket", principal.space.name)
    添加(root, "Key", key)
    添加(root, "ETag", 文件记录ETag(record))
    logger.info("S3 分片上传已完成：upload_id=%s size=%s", upload_id, size)
    from app.modules.files.s3_api import 对象版本响应头
    return XML响应(root, headers={**对象版本响应头(record), **record.options.get("checksums", {})})


async def 中止分片上传(db, principal, key, upload_id):
    """中止会话并持久登记分片清理。"""
    upload = await 读取上传(db, principal, key, upload_id)
    await 安排对象清理(db, [part["storage_key"] for part in upload.parts.values()])
    await db.delete(upload)
    await db.commit()
    return Response(status_code=204)


async def 列出上传分片(request, db, principal, key, upload_id):
    """分页列出已保存分片，以便客户端恢复上传。"""
    upload = await 读取上传(db, principal, key, upload_id)
    maximum = 整数参数(request.query_params, "max-parts", 1000)
    marker = 整数参数(request.query_params, "part-number-marker", 0, 10000)
    numbers = sorted(int(number) for number in upload.parts if int(number) > marker)
    page = numbers[:maximum]
    truncated = maximum > 0 and len(numbers) > maximum
    root = 元素("ListPartsResult")
    添加(root, "Bucket", principal.space.name)
    添加(root, "Key", key)
    添加(root, "UploadId", upload.id)
    添加(root, "PartNumberMarker", marker)
    添加(root, "NextPartNumberMarker", page[-1] if page else marker)
    添加(root, "MaxParts", maximum)
    添加(root, "IsTruncated", str(truncated).lower())
    for number in page:
        part = upload.parts[str(number)]
        element = 添加(root, "Part")
        添加(element, "PartNumber", number)
        添加(element, "LastModified", 日期(upload.created_at))
        添加(element, "ETag", chr(34) + part["etag"] + chr(34))
        添加(element, "Size", part["size"])
        for algorithm in ("CRC32", "CRC32C", "CRC64NVME", "SHA1", "SHA256"):
            value = part.get("checksums", {}).get("x-amz-checksum-" + algorithm.lower())
            if value:
                添加(element, "Checksum" + algorithm, value)
    return XML响应(root)


async def 列出分片上传(request, db, principal):
    """按对象键及上传标识分页列出未完成会话。"""
    if principal.credential is None:
        raise S3Error("AccessDenied", "分片上传需要签名凭证", 403)
    query = request.query_params
    maximum = 整数参数(query, "max-uploads", 1000)
    prefix = query.get("prefix", "")
    delimiter = query.get("delimiter", "")
    key_marker = query.get("key-marker", "")
    upload_marker = query.get("upload-id-marker", "")
    uploads = list(
        await db.scalars(
            select(FileMultipartUpload)
            .where(
                FileMultipartUpload.credential_id == principal.credential.id,
                FileMultipartUpload.space_id == principal.space.id,
            )
            .order_by(FileMultipartUpload.object_key, FileMultipartUpload.id)
        )
    )
    entries = {}
    for upload in uploads:
        key = upload.object_key
        if (
            not key.startswith(prefix)
            or (key < key_marker)
            or (key == key_marker and (not upload_marker or str(upload.id) <= upload_marker))
        ):
            continue
        rest = key[len(prefix) :]
        if delimiter and delimiter in rest:
            common = prefix + rest.split(delimiter, 1)[0] + delimiter
            if common > key_marker:
                entries[(common, "")] = None
        else:
            entries[(key, str(upload.id))] = upload
    keys = sorted(entries)
    page = keys[:maximum]
    truncated = maximum > 0 and len(keys) > maximum
    root = 元素("ListMultipartUploadsResult")
    添加(root, "Bucket", principal.space.name)
    添加(root, "KeyMarker", key_marker)
    添加(root, "UploadIdMarker", upload_marker)
    添加(root, "Prefix", prefix)
    添加(root, "MaxUploads", maximum)
    添加(root, "IsTruncated", str(truncated).lower())
    if delimiter:
        添加(root, "Delimiter", delimiter)
    if truncated:
        添加(root, "NextKeyMarker", page[-1][0])
        添加(root, "NextUploadIdMarker", page[-1][1])
    for key in page:
        upload = entries[key]
        if upload is None:
            添加(添加(root, "CommonPrefixes"), "Prefix", key[0])
            continue
        element = 添加(root, "Upload")
        添加(element, "Key", upload.object_key)
        添加(element, "UploadId", upload.id)
        添加(element, "Initiated", 日期(upload.created_at))
        添加(element, "StorageClass", upload.options.get("storage_class", "STANDARD"))
    return XML响应(root)
