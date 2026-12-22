"""S3 常用分片上传操作，上传状态保存在数据库。"""

import functools
import hashlib
import tempfile
from uuid import UUID

from sqlalchemy import select
from starlette.concurrency import run_in_threadpool
from starlette.responses import Response

from app.modules.files.conditions import 文件记录ETag
from app.modules.files.filesystem import 文件入口, 保存文件内容, 确保路径目录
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
    对象路径,
    校验上传文件,
    读取XML请求,
)
from app.modules.files.uploads import 删除临时文件, 接收上传临时文件
from app.shared.kernel.config import settings
from app.shared.kernel.logger import get_logger
from app.shared.storage.client import 上传文件路径, 打开对象流
from app.utils.uuid import generate_uuid7

logger = get_logger(__name__)


async def 读取上传(db, principal, key, upload_id):
    """绑定密钥、空间和对象路径，锁定上传会话以防完成与上传交错。"""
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


async def 创建分片上传(request, db, principal, key, metadata):
    """创建上传会话。"""
    对象路径(key)
    if key.endswith("/"):
        raise S3Error("InvalidRequest", "目录标记请使用普通 PutObject")
    upload = FileMultipartUpload(
        credential_id=principal.credential.id,
        space_id=principal.space.id,
        object_key=key,
        mime_type=request.headers.get("content-type", "application/octet-stream").split(";", 1)[0],
        object_metadata=metadata,
        parts={},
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
    return XML响应(root)


async def 上传分片(request, db, principal, key, upload_id):
    """持久保存单个分片，相同编号的新请求替换旧分片。"""
    number = 整数参数(request.query_params, "partNumber", 0, 10001)
    if not 1 <= number <= 10000:
        raise S3Error("InvalidArgument", "分片编号必须介于 1 与 10000")
    temp_path, size = await 接收上传临时文件(request, max_bytes=settings.FILE_MAX_UPLOAD_BYTES)
    try:
        etag = await run_in_threadpool(校验上传文件, request, temp_path)
        upload = await 读取上传(db, principal, key, upload_id)
        storage_key = f"_multipart/{upload.id}/{number}/{generate_uuid7()}"
        await 预登记上传对象(db, storage_key)
        await run_in_threadpool(
            functools.partial(
                上传文件路径,
                storage_key=storage_key,
                file_path=temp_path,
                content_type="application/octet-stream",
            )
        )
        parts = dict(upload.parts)
        previous = parts.get(str(number))
        parts[str(number)] = {"storage_key": storage_key, "size": size, "etag": etag}
        upload.parts = parts
        if previous:
            await 安排对象清理(db, [previous["storage_key"]])
        await db.commit()
        return Response(status_code=200, headers={"ETag": chr(34) + etag + chr(34)})
    finally:
        删除临时文件(temp_path)


def 合并上传分片(parts, temp_path):
    """顺序流式合并，内存占用与文件总大小无关。"""
    with open(temp_path, "wb") as target:
        for part in parts:
            stream = 打开对象流(part["storage_key"])
            for chunk in stream.chunks:
                target.write(chunk)


async def 完成分片上传(request, db, principal, user, key, upload_id):
    """验证分片序列并原子发布文件，随后登记分片清理。"""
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
    try:
        await run_in_threadpool(合并上传分片, parts, temp_path)
        segments = 对象路径(key)
        root_scope = 文件入口(folder=principal.root, exposed=False)
        parent_id = await 确保路径目录(db, segments[:-1], 根=root_scope)
        record, _ = await 保存文件内容(
            db,
            user,
            parent_id=parent_id,
            name=segments[-1],
            mime_type=upload.mime_type,
            temp_path=temp_path,
            size=size,
            etag=etag,
            object_metadata=upload.object_metadata,
            if_match=request.headers.get("if-match"),
            if_none_match=request.headers.get("if-none-match"),
            commit=False,
        )
        await 安排对象清理(db, [part["storage_key"] for part in upload.parts.values()])
        await db.delete(upload)
        await db.commit()
    finally:
        删除临时文件(temp_path)
    root = 元素("CompleteMultipartUploadResult")
    添加(root, "Location", str(request.url).split("?", 1)[0])
    添加(root, "Bucket", principal.space.name)
    添加(root, "Key", key)
    添加(root, "ETag", 文件记录ETag(record))
    logger.info("S3 分片上传已完成：upload_id=%s size=%s", upload_id, size)
    return XML响应(root)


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
    return XML响应(root)


async def 列出分片上传(request, db, principal):
    """按对象键及上传标识分页列出未完成会话。"""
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
        添加(element, "StorageClass", "STANDARD")
    return XML响应(root)
