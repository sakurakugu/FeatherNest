"""基于统一文件服务的 S3 常用操作入口。"""

import tempfile
from urllib.parse import unquote

from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm.exc import StaleDataError
from starlette.concurrency import run_in_threadpool
from starlette.responses import Response

from app.modules.files.conditions import (
    文件记录ETag,
    IfMatch通过,
    IfNoneMatch通过,
    IfModifiedSince未修改,
)
from app.modules.files.errors import FileError
from app.modules.files.filesystem import (
    文件入口,
    保存文件内容,
    删除资源,
    确保路径目录,
    解析资源,
    校验写入条件,
)
from app.modules.files.locking import 锁定文件事务
from app.modules.files.s3_auth import S3Error, 认证S3请求
from app.modules.files.s3_multipart import (
    创建分片上传,
    上传分片,
    完成分片上传,
    中止分片上传,
    列出上传分片,
    列出分片上传,
)
from app.modules.files.s3_protocol import (
    XML响应,
    XML子值,
    元素,
    添加,
    日期,
    对象路径,
    错误响应,
    校验上传文件,
    读取XML请求,
    读取空请求,
    列出S3对象,
)
from app.modules.files.uploads import 删除临时文件, 接收上传临时文件
from app.modules.users.models import 用户
from app.modules.files.responses import 构建文件下载响应
from app.shared.db.session import get_db
from app.shared.kernel.config import settings
from app.shared.kernel.logger import get_logger
from app.shared.storage.client import 打开对象流
from minio.error import S3Error as StorageError

router = APIRouter(prefix="/s3", tags=["s3"])
logger = get_logger(__name__)


def 读取对象元数据(request) -> dict:
    """限制自定义元数据总大小，原样保存至文件内容记录。"""
    metadata = {
        name[11:]: value
        for name, value in request.headers.items()
        if name.startswith("x-amz-meta-")
    }
    if sum(len(key.encode()) + len(value.encode()) for key, value in metadata.items()) > 2048:
        raise S3Error("MetadataTooLarge", "自定义对象元数据超过 2 KiB")
    return metadata


async def 读取对象(request, db, principal, key):
    """读取对象及目录标记，复用统一条件请求和范围读取。"""
    segments = 对象路径(key)
    scope = 文件入口(folder=principal.root, exposed=False)
    resource = await 解析资源(db, segments, 根=scope)
    if not resource.exists or (resource.folder is not None) != key.endswith("/"):
        raise S3Error("NoSuchKey", "对象不存在", 404)
    if resource.folder is not None:
        etag = chr(34) + "d41d8cd98f00b204e9800998ecf8427e" + chr(34)
        if not IfMatch通过(request.headers.get("if-match"), etag):
            raise S3Error("PreconditionFailed", "ETag 不匹配", 412)
        status = 304 if not IfNoneMatch通过(request.headers.get("if-none-match"), etag) else 200
        return Response(
            b"",
            status_code=status,
            headers={"ETag": etag, "Content-Type": "application/x-directory"},
        )
    response = await 构建文件下载响应(request, resource.file, head_only=request.method == "HEAD")
    if response.status_code == 416:
        raise S3Error("InvalidRange", "请求范围超出文件大小", 416)
    if response.status_code == 404:
        raise S3Error("NoSuchKey", "文件内容不存在", 404)
    if response.status_code == 412:
        raise S3Error("PreconditionFailed", "读取条件未满足", 412)
    if response.status_code >= 500:
        raise S3Error("InternalError", "内容存储暂时不可用", 503)
    for name, value in resource.file.object_metadata.items():
        response.headers["x-amz-meta-" + name] = value
    return response


async def 上传对象(request, db, principal, user, key):
    """接收对象内容并发布到统一目录树。"""
    segments = 对象路径(key)
    temp_path, size = await 接收上传临时文件(request, max_bytes=settings.FILE_MAX_UPLOAD_BYTES)
    try:
        etag = await run_in_threadpool(校验上传文件, request, temp_path)
        scope = 文件入口(folder=principal.root, exposed=False)
        if key.endswith("/"):
            if size:
                raise S3Error("InvalidRequest", "目录标记的内容必须为空")
            await 确保路径目录(db, segments, 根=scope)
            await db.commit()
            return Response(status_code=200, headers={"ETag": chr(34) + etag + chr(34)})
        parent_id = await 确保路径目录(db, segments[:-1], 根=scope)
        record, _ = await 保存文件内容(
            db,
            user,
            parent_id=parent_id,
            name=segments[-1],
            mime_type=request.headers.get("content-type"),
            temp_path=temp_path,
            size=size,
            etag=etag,
            object_metadata=读取对象元数据(request),
            if_match=request.headers.get("if-match"),
            if_none_match=request.headers.get("if-none-match"),
            if_unmodified_since=request.headers.get("if-unmodified-since"),
        )
        return Response(status_code=200, headers={"ETag": 文件记录ETag(record)})
    finally:
        删除临时文件(temp_path)


def 复制内容到临时文件(storage_key, path):
    """流式复制内容，为对象元数据替换和跨路径复制提供统一发布流程。"""
    stream = 打开对象流(storage_key)
    with open(path, "wb") as target:
        for chunk in stream.chunks:
            target.write(chunk)


async def 复制S3对象(request, db, principal, user, key):
    """复制同一授权空间内的文件，并校验源对象条件。"""
    segments = 对象路径(key)
    source_text = unquote(request.headers["x-amz-copy-source"]).lstrip("/")
    bucket, separator, source_key = source_text.partition("/")
    if bucket != principal.space.name or not separator:
        raise S3Error("AccessDenied", "复制源需要位于当前授权空间", 403)
    source_parts = 对象路径(source_key)
    scope = 文件入口(folder=principal.root, exposed=False)
    source = await 解析资源(db, source_parts, 根=scope)
    if source.file is None:
        raise S3Error("NoSuchKey", "复制源文件不存在", 404)
    record = source.file
    校验写入条件(
        record,
        request.headers.get("x-amz-copy-source-if-match"),
        request.headers.get("x-amz-copy-source-if-none-match"),
        request.headers.get("x-amz-copy-source-if-unmodified-since"),
    )
    if IfModifiedSince未修改(
        request.headers.get("x-amz-copy-source-if-modified-since"), record.updated_at
    ):
        raise S3Error("PreconditionFailed", "复制源未发生修改", 412)
    if key.endswith("/"):
        raise S3Error("InvalidRequest", "复制目标必须是文件路径")
    directive = request.headers.get("x-amz-metadata-directive", "COPY")
    if directive not in {"COPY", "REPLACE"}:
        raise S3Error("InvalidArgument", "元数据复制方式无效")
    temp = tempfile.NamedTemporaryFile(prefix="s3-copy-", delete=False)
    temp_path = temp.name
    temp.close()
    try:
        await run_in_threadpool(复制内容到临时文件, record.storage_key, temp_path)
        parent_id = await 确保路径目录(db, segments[:-1], 根=scope)
        target, _ = await 保存文件内容(
            db,
            user,
            parent_id=parent_id,
            name=segments[-1],
            temp_path=temp_path,
            size=record.size,
            mime_type=record.mime_type
            if directive == "COPY"
            else request.headers.get("content-type"),
            object_metadata=dict(record.object_metadata)
            if directive == "COPY"
            else 读取对象元数据(request),
        )
    finally:
        删除临时文件(temp_path)
    root = 元素("CopyObjectResult")
    添加(root, "LastModified", 日期(target.updated_at))
    添加(root, "ETag", 文件记录ETag(target))
    return XML响应(root)


async def 删除S3对象(request, db, principal, user, key, *, commit=True):
    """幂等删除对象，内容由统一回收站保留。"""
    segments = 对象路径(key)
    scope = 文件入口(folder=principal.root, exposed=False)
    resource = await 解析资源(db, segments, 根=scope)
    if not resource.exists or (resource.folder is not None) != key.endswith("/"):
        return Response(status_code=204)
    if resource.file is not None:
        校验写入条件(resource.file, request.headers.get("if-match"))
    elif not IfMatch通过(request.headers.get("if-match"), '"d41d8cd98f00b204e9800998ecf8427e"'):
        raise S3Error("PreconditionFailed", "目录标记 ETag 不匹配", 412)
    if resource.folder is not None:
        node = await 解析资源(db, segments, 根=scope)
        from app.modules.files.models import FileNode

        child = await db.scalar(
            select(FileNode.id)
            .where(FileNode.parent_id == node.folder.id, FileNode.is_deleted.is_(False))
            .limit(1)
        )
        if child is not None:
            return Response(status_code=204)
    await 删除资源(db, user, resource, commit=commit)
    return Response(status_code=204)


async def 批量删除S3对象(request, db, principal, user):
    """逐个报告批量删除结果，保持与普通删除相同的回收站语义。"""
    body = await 读取XML请求(request)
    quiet = XML子值(body, "Quiet").lower() == "true"
    objects = [item for item in body if item.tag.rsplit("}", 1)[-1] == "Object"]
    if len(objects) > 1000:
        raise S3Error("InvalidRequest", "一次最多删除 1000 个对象")
    root = 元素("DeleteResult")
    for item in objects:
        key = XML子值(item, "Key")
        try:
            if XML子值(item, "VersionId"):
                raise S3Error("NotImplemented", "尚未实现对象版本", 501)
            async with db.begin_nested():
                await 锁定文件事务(db)
                await 删除S3对象(request, db, principal, user, key, commit=False)
                await db.flush()
            if not quiet:
                添加(添加(root, "Deleted"), "Key", key)
        except (FileError, S3Error, HTTPException) as exc:
            error = 添加(root, "Error")
            添加(error, "Key", key)
            添加(error, "Code", exc.code if isinstance(exc, S3Error) else "AccessDenied")
            添加(error, "Message", str(exc))
    await db.commit()
    return XML响应(root)


async def 分发S3请求(request, db, principal, bucket, key):
    """解析常见 Bucket、对象和分片操作。"""
    method = request.method
    query = request.query_params
    if bucket and bucket != principal.space.name:
        raise S3Error("AccessDenied", "该访问密钥不能访问此存储桶", 403)
    unsupported = {
        "acl",
        "policy",
        "tagging",
        "versioning",
        "versions",
        "versionId",
        "lifecycle",
        "notification",
        "object-lock",
        "restore",
        "cors",
        "encryption",
        "website",
        "replication",
        "retention",
        "legal-hold",
    }
    if unsupported.intersection(query):
        raise S3Error("NotImplemented", "该 S3 扩展操作尚未实现，详见文件页面的协议访问说明", 501)
    allowed_query = {
        "location",
        "uploads",
        "uploadId",
        "partNumber",
        "delete",
        "list-type",
        "prefix",
        "delimiter",
        "max-keys",
        "marker",
        "start-after",
        "continuation-token",
        "encoding-type",
        "fetch-owner",
        "max-parts",
        "part-number-marker",
        "max-uploads",
        "key-marker",
        "upload-id-marker",
        "x-id",
    }
    if any(name not in allowed_query and not name.startswith("X-Amz-") for name in query):
        raise S3Error("NotImplemented", "该 S3 查询参数尚未实现", 501)
    carries_content = method == "PUT" and "x-amz-copy-source" not in request.headers
    carries_xml = method == "POST" and ("delete" in query or "uploadId" in query)
    if not carries_content and not carries_xml:
        await 读取空请求(request)
    unsupported_headers = (
        "x-amz-server-side-encryption",
        "x-amz-acl",
        "x-amz-tagging",
        "x-amz-object-lock",
    )
    if any(name.startswith(unsupported_headers) for name in request.headers):
        raise S3Error("NotImplemented", "该对象加密、权限、标签或锁定参数尚未实现", 501)
    checksum_headers = {"x-amz-checksum-sha256", "x-amz-checksum-sha1", "x-amz-checksum-crc32"}
    if any(
        name.startswith("x-amz-checksum-")
        and name not in checksum_headers
        and name != "x-amz-checksum-mode"
        for name in request.headers
    ):
        raise S3Error("NotImplemented", "目前仅支持 SHA256、SHA1 与 CRC32 上传校验和", 501)
    if request.headers.get("x-amz-storage-class", "STANDARD") != "STANDARD":
        raise S3Error("NotImplemented", "目前仅支持 STANDARD 存储类型", 501)
    if not bucket:
        if method != "GET":
            raise S3Error("MethodNotAllowed", "根入口仅支持列出存储桶", 405)
        root = 元素("ListAllMyBucketsResult")
        owner = 添加(root, "Owner")
        添加(owner, "ID", "feathernest")
        添加(owner, "DisplayName", "FeatherNest")
        entry = 添加(添加(root, "Buckets"), "Bucket")
        添加(entry, "Name", principal.space.name)
        添加(entry, "CreationDate", 日期(principal.space.created_at))
        return XML响应(root)
    user = await db.scalar(select(用户).limit(1))
    if not key:
        if method == "HEAD":
            return Response(status_code=200, headers={"x-amz-bucket-region": settings.S3_REGION})
        if method == "GET" and "location" in query:
            return XML响应(
                元素(
                    "LocationConstraint",
                    settings.S3_REGION if settings.S3_REGION != "us-east-1" else None,
                )
            )
        if method == "GET" and "uploads" in query:
            return await 列出分片上传(request, db, principal)
        if method == "GET":
            return await 列出S3对象(request, db, principal)
        if method == "POST" and "delete" in query:
            return await 批量删除S3对象(request, db, principal, user)
        raise S3Error("NotImplemented", "请通过文件页面管理存储桶映射", 501)
    if method not in {"GET", "HEAD"}:
        await 锁定文件事务(db)
    if "uploadId" in query:
        upload_id = query["uploadId"]
        if method == "PUT":
            if "x-amz-copy-source" in request.headers:
                raise S3Error("NotImplemented", "尚未实现 UploadPartCopy", 501)
            return await 上传分片(request, db, principal, key, upload_id)
        if method == "GET":
            return await 列出上传分片(request, db, principal, key, upload_id)
        if method == "POST":
            return await 完成分片上传(request, db, principal, user, key, upload_id)
        if method == "DELETE":
            return await 中止分片上传(db, principal, key, upload_id)
    if method == "POST" and "uploads" in query:
        return await 创建分片上传(request, db, principal, key, 读取对象元数据(request))
    if method in {"GET", "HEAD"}:
        return await 读取对象(request, db, principal, key)
    if method == "PUT":
        if "x-amz-copy-source" in request.headers:
            return await 复制S3对象(request, db, principal, user, key)
        return await 上传对象(request, db, principal, user, key)
    if method == "DELETE":
        return await 删除S3对象(request, db, principal, user, key)
    raise S3Error("NotImplemented", "该 S3 操作尚未实现", 501)


async def S3入口(request: Request, path: str = "", db: AsyncSession = Depends(get_db)):
    """完成认证并把文件领域错误映射到 S3 XML。"""
    bucket, _, key = path.partition("/")
    try:
        principal = await 认证S3请求(request, db)
        response = await 分发S3请求(request, db, principal, bucket, key)
        response.headers["x-amz-bucket-region"] = settings.S3_REGION
        return response
    except S3Error as exc:
        await db.rollback()
        logger.warning(
            "S3 请求失败：method=%s bucket=%s key=%s code=%s", request.method, bucket, key, exc.code
        )
        return 错误响应(exc)
    except FileError as exc:
        await db.rollback()
        code = (
            "PreconditionFailed"
            if exc.status_code == 412
            else "AccessDenied"
            if exc.status_code == 423
            else "InvalidRequest"
        )
        return 错误响应(S3Error(code, str(exc), exc.status_code))
    except HTTPException as exc:
        await db.rollback()
        return 错误响应(
            S3Error(
                "EntityTooLarge" if exc.status_code == 413 else "InvalidRequest",
                str(exc.detail),
                exc.status_code,
            )
        )
    except StorageError:
        await db.rollback()
        logger.exception("S3 内容存储操作失败：bucket=%s key=%s", bucket, key)
        return 错误响应(S3Error("InternalError", "内容存储暂时不可用", 503))
    except StaleDataError:
        await db.rollback()
        return 错误响应(S3Error("OperationAborted", "资源已被其他请求修改，请重试", 409))
    except Exception:
        await db.rollback()
        logger.exception("S3 请求处理异常：method=%s bucket=%s key=%s", request.method, bucket, key)
        return 错误响应(S3Error("InternalError", "文件操作失败，请查看后端日志", 500))


router.add_api_route(
    "", S3入口, methods=["GET", "HEAD", "PUT", "POST", "DELETE"], include_in_schema=False
)
router.add_api_route(
    "/{path:path}",
    S3入口,
    methods=["GET", "HEAD", "PUT", "POST", "DELETE"],
    include_in_schema=False,
)
