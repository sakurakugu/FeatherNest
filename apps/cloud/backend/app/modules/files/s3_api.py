"""统一文件服务的 S3 存储桶、对象版本及短期会话入口。"""

import fnmatch
import hashlib
import tempfile
from urllib.parse import parse_qsl

from fastapi import APIRouter, Depends, HTTPException, Request
from minio.error import S3Error as StorageError
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm.exc import StaleDataError
from starlette.concurrency import run_in_threadpool
from starlette.responses import Response

from app.modules.files.conditions import 文件记录ETag
from app.modules.files.errors import FileError
from app.modules.files.filesystem import 校验写入条件
from app.modules.files.locking import 锁定文件事务
from app.modules.files.responses import 构建文件下载响应
from app.modules.files.s3_access import 匿名主体, 创建临时会话, 校验授权
from app.modules.files.s3_auth import S3Error, 认证S3请求
from app.modules.files.s3_encryption import 加密上下文, 加密响应头, 写入加密配置, 设置请求加密上下文, 校验客户读取密钥
from app.modules.files.s3_multipart import 创建分片上传, 上传分片, 复制上传分片, 完成分片上传, 中止分片上传, 列出上传分片, 列出分片上传
from app.modules.files.s3_objects import 同步目录索引, 读取对象版本, 读取写入选项, 发布对象, 删除对象版本, 读取复制源, 当前版本, 归档类型, 解析时间
from app.modules.files.s3_protocol import XML响应, XML子值, 元素, 添加, 日期, 错误响应, 校验上传文件, 读取XML请求, 读取空请求, 列出S3对象, 列出对象版本
from app.modules.files.s3_settings import 桶子资源, 对象子资源, 处理桶子资源, 处理对象子资源, 解析ACL
from app.modules.files.s3_stream import 接收S3临时文件
from app.modules.files.uploads import 删除临时文件
from app.modules.users.models import 用户
from app.shared.db.session import get_db
from app.shared.db.timestamps import utcnow
from app.shared.kernel.config import settings
from app.shared.kernel.logger import get_logger
from app.shared.storage.client import 打开对象流

router = APIRouter(prefix="/s3", tags=["s3"])
logger = get_logger(__name__)
响应覆盖参数 = {"response-" + name: name for name in ("content-type", "content-language", "expires", "cache-control", "content-disposition", "content-encoding")}


def 读取对象元数据(request):
    """按 UTF-8 字节限制用户元数据大小。"""
    metadata = {name[11:]: value for name, value in request.headers.items() if name.startswith("x-amz-meta-")}
    if sum(len(key.encode()) + len(value.encode()) for key, value in metadata.items()) > 2048:
        raise S3Error("MetadataTooLarge", "自定义对象元数据超过 2 KiB")
    return metadata


def 对象版本响应头(version):
    """返回公开的版本、存储类型和加密属性。"""
    headers = {"ETag": 文件记录ETag(version), **加密响应头(version.options)}
    if version.version_id != "null":
        headers["x-amz-version-id"] = version.version_id
    if version.options.get("storage_class", "STANDARD") != "STANDARD":
        headers["x-amz-storage-class"] = version.options["storage_class"]
    return headers


async def 对象写入选项(request, principal, key):
    """在接收内容前校验附加属性权限。"""
    options = 写入加密配置(request, principal, 读取写入选项(request, principal))
    for header, action in {
        "x-amz-tagging": "PutObjectTagging", "x-amz-object-lock-mode": "PutObjectRetention",
        "x-amz-object-lock-retain-until-date": "PutObjectRetention", "x-amz-object-lock-legal-hold": "PutObjectLegalHold",
        "x-amz-bypass-governance-retention": "BypassGovernanceRetention",
    }.items():
        if header in request.headers:
            校验授权(request, principal, "s3:" + action, key)
    if any(name == "x-amz-acl" or name.startswith("x-amz-grant-") for name in request.headers):
        校验授权(request, principal, "s3:PutObjectAcl", key)
        options["acl"] = await 解析ACL(request)
    return options


def CORS响应头(request, principal):
    """按存储桶规则处理预检及实际响应。"""
    origin = request.headers.get("origin")
    if not origin:
        return {}
    method = request.headers.get("access-control-request-method", request.method)
    names = [name.strip().lower() for name in request.headers.get("access-control-request-headers", "").split(",") if name.strip()]
    for rule in principal.space.configuration.get("cors", []):
        if method not in rule["methods"] or not any(fnmatch.fnmatchcase(origin, pattern) for pattern in rule["origins"]):
            continue
        if not all(any(fnmatch.fnmatchcase(name, pattern.lower()) for pattern in rule["headers"]) for name in names):
            continue
        headers = {"access-control-allow-origin": origin, "access-control-allow-methods": ", ".join(rule["methods"]), "vary": "Origin", "access-control-max-age": rule["max_age"]}
        if names:
            headers["access-control-allow-headers"] = ", ".join(names)
        if rule["expose"]:
            headers["access-control-expose-headers"] = ", ".join(rule["expose"])
        return headers
    if request.method == "OPTIONS":
        raise S3Error("AccessForbidden", "没有匹配的存储桶跨域规则", 403)
    return {}


async def 读取对象(request, db, principal, key):
    """读取不可变版本，复用条件请求和范围下载。"""
    version_id = request.query_params.get("versionId")
    version = await 读取对象版本(db, principal, key, version_id)
    校验授权(request, principal, "s3:GetObjectVersion" if version_id else "s3:GetObject", key, version)
    校验客户读取密钥(version.options)
    until = version.options.get("restore_until")
    if version.options.get("storage_class") in 归档类型 and (not until or 解析时间(until) <= utcnow()):
        raise S3Error("InvalidObjectState", "归档对象需要先恢复", 403)
    response_overrides = {}
    for parameter, header in 响应覆盖参数.items():
        if parameter not in request.query_params:
            continue
        if principal.credential is None:
            raise S3Error("AccessDenied", "覆盖响应头需要签名请求", 403)
        value = request.query_params[parameter]
        if "\r" in value or "\n" in value:
            raise S3Error("InvalidArgument", "响应头包含非法换行")
        response_overrides[header] = value
    if version.storage_key is None:
        response = Response(b"", headers={"content-type": version.mime_type, "ETag": 文件记录ETag(version)})
    else:
        response = await 构建文件下载响应(request, version, head_only=request.method == "HEAD")
    errors = {416: ("InvalidRange", "请求范围超出文件大小"), 412: ("PreconditionFailed", "读取条件未满足"), 404: ("NoSuchKey", "内容不存在")}
    if response.status_code in errors:
        code, message = errors[response.status_code]
        raise S3Error(code, message, response.status_code)
    if response.status_code >= 500:
        raise S3Error("InternalError", "内容存储暂时不可用", 503)
    response.headers.update(对象版本响应头(version))
    response.headers.update(version.options.get("headers", {}))
    for name, value in version.object_metadata.items():
        response.headers["x-amz-meta-" + name] = value
    if request.headers.get("x-amz-checksum-mode") == "ENABLED":
        response.headers.update(version.options.get("checksums", {}))
        response.headers["x-amz-checksum-type"] = version.options.get("checksum_type", "FULL_OBJECT")
    response.headers["x-amz-tagging-count"] = str(len(version.options.get("tags", {})))
    for name, header in (("mode", "x-amz-object-lock-mode"), ("until", "x-amz-object-lock-retain-until-date")):
        if name in version.options.get("retention", {}):
            response.headers[header] = version.options["retention"][name]
    if version.options.get("legal_hold"):
        response.headers["x-amz-object-lock-legal-hold"] = version.options["legal_hold"]
    if until:
        from email.utils import format_datetime
        response.headers["x-amz-restore"] = 'ongoing-request="false", expiry-date="' + format_datetime(解析时间(until), usegmt=True) + '"'
    response.headers.update(response_overrides)
    return response


async def 上传对象(request, db, principal, user, key):
    """验证解码内容并原子发布新版本。"""
    校验授权(request, principal, "s3:PutObject", key)
    options = await 对象写入选项(request, principal, key)
    token = 设置请求加密上下文(request, options)
    path = None
    try:
        path, size = await 接收S3临时文件(request, max_bytes=settings.FILE_MAX_UPLOAD_BYTES)
        etag = await run_in_threadpool(校验上传文件, request, path)
        options["checksums"] = request.state.s3_checksums
        version = await 发布对象(db, principal, user, key, path, size, etag, 读取对象元数据(request), options, mime_type=request.headers.get("content-type"), request=request)
        headers = 对象版本响应头(version)
        for name, value in options["checksums"].items():
            if name in request.headers or name in getattr(request.state, "s3_trailers", {}):
                headers[name] = value
        return Response(status_code=200, headers=headers)
    finally:
        加密上下文.reset(token)
        if path:
            删除临时文件(path)


def 复制内容到临时文件(storage_key, path):
    """流式复制并重新计算单段 ETag。"""
    digest = hashlib.md5(usedforsecurity=False)
    with open(path, "wb") as target:
        if storage_key:
            for chunk in 打开对象流(storage_key).chunks:
                digest.update(chunk)
                target.write(chunk)
    return digest.hexdigest()


async def 复制S3对象(request, db, principal, user, key):
    """支持源版本、条件复制和重新加密。"""
    校验授权(request, principal, "s3:PutObject", key)
    source = await 读取复制源(request, db, principal)
    options = await 对象写入选项(request, principal, key)
    directive = request.headers.get("x-amz-metadata-directive", "COPY")
    tags = request.headers.get("x-amz-tagging-directive", "COPY")
    if directive not in {"COPY", "REPLACE"} or tags not in {"COPY", "REPLACE"}:
        raise S3Error("InvalidArgument", "复制指令无效")
    if tags == "COPY":
        options["tags"] = dict(source.options.get("tags", {}))
    if options.get("tags"):
        校验授权(request, principal, "s3:PutObjectTagging", key)
    if directive == "COPY":
        options["headers"] = dict(source.options.get("headers", {}))
    temp = tempfile.NamedTemporaryFile(prefix="s3-copy-", delete=False)
    path = temp.name
    temp.close()
    try:
        token = 设置请求加密上下文(request, source=True)
        try:
            校验客户读取密钥(source.options)
            etag = await run_in_threadpool(复制内容到临时文件, source.storage_key, path)
        finally:
            加密上下文.reset(token)
        token = 设置请求加密上下文(request, options)
        try:
            request.state.s3_event_name = "ObjectCreated:Copy"
            version = await 发布对象(db, principal, user, key, path, source.size, etag, dict(source.object_metadata) if directive == "COPY" else 读取对象元数据(request), options, mime_type=source.mime_type if directive == "COPY" else request.headers.get("content-type"), request=request)
        finally:
            加密上下文.reset(token)
    finally:
        删除临时文件(path)
    root = 元素("CopyObjectResult")
    添加(root, "LastModified", 日期(version.created_at))
    添加(root, "ETag", 文件记录ETag(version))
    headers = 对象版本响应头(version)
    if source.version_id != "null":
        headers["x-amz-copy-source-version-id"] = source.version_id
    return XML响应(root, headers=headers)


async def 删除S3对象(request, db, principal, user, key, *, commit=True, version_id=None):
    """幂等删除并逐版本执行授权与保留校验。"""
    if version_id is None:
        version_id = request.query_params.get("versionId")
    version = await 当前版本(db, principal.space.id, key, version_id)
    校验授权(request, principal, "s3:DeleteObjectVersion" if version_id else "s3:DeleteObject", key, version)
    校验写入条件(version if version and not version.delete_marker else None, request.headers.get("if-match"))
    bypass = request.headers.get("x-amz-bypass-governance-retention") == "true"
    if bypass:
        校验授权(request, principal, "s3:BypassGovernanceRetention", key, version)
    headers = await 删除对象版本(db, principal, key, version_id=version_id, bypass=bypass, commit=commit, request=request)
    return Response(status_code=204, headers=headers)


async def 批量删除S3对象(request, db, principal, user):
    """逐项授权，以保存点隔离失败。"""
    body = await 读取XML请求(request)
    quiet = XML子值(body, "Quiet").lower() == "true"
    objects = [item for item in body if item.tag.rsplit("}", 1)[-1] == "Object"]
    if not 1 <= len(objects) <= 1000:
        raise S3Error("InvalidRequest", "一次需要 1 至 1000 个对象")
    root = 元素("DeleteResult")
    for item in objects:
        key, version_id = XML子值(item, "Key"), XML子值(item, "VersionId") or None
        try:
            async with db.begin_nested():
                response = await 删除S3对象(request, db, principal, user, key, commit=False, version_id=version_id)
            if not quiet:
                deleted = 添加(root, "Deleted")
                添加(deleted, "Key", key)
                if version_id:
                    添加(deleted, "VersionId", version_id)
                if response.headers.get("x-amz-delete-marker"):
                    添加(deleted, "DeleteMarker", "true")
                    添加(deleted, "DeleteMarkerVersionId", response.headers["x-amz-version-id"])
        except (S3Error, FileError) as exc:
            error = 添加(root, "Error")
            添加(error, "Key", key)
            if version_id:
                添加(error, "VersionId", version_id)
            添加(error, "Code", exc.code if isinstance(exc, S3Error) else "AccessDenied")
            添加(error, "Message", str(exc))
    await db.commit()
    return XML响应(root)


async def 分发S3请求(request, db, principal, bucket, key):
    """统一分发桶、版本、分片和会话操作。"""
    method, query = request.method, request.query_params
    if bucket and bucket != principal.space.name:
        raise S3Error("AccessDenied", "该凭证不能访问此存储桶", 403)
    if getattr(request.state, "s3_service", "s3") == "sts":
        fields = dict(query)
        if method == "POST":
            from app.modules.files.s3_protocol import 校验请求摘要
            data = await request.body()
            if len(data) > 32768:
                raise S3Error("InvalidRequest", "STS 请求体过大")
            校验请求摘要(request, [data])
            fields.update(parse_qsl(data.decode()))
        return await 创建临时会话(request, db, principal, fields)
    allowed = set(桶子资源) | set(对象子资源) | set(响应覆盖参数) | {
        "versions", "versionId", "location", "uploads", "uploadId", "partNumber", "delete", "list-type",
        "prefix", "delimiter", "max-keys", "marker", "start-after", "continuation-token", "encoding-type", "fetch-owner",
        "max-parts", "part-number-marker", "max-uploads", "key-marker", "upload-id-marker", "version-id-marker", "x-id",
    }
    if any(name not in allowed and not name.startswith("X-Amz-") for name in query):
        raise S3Error("NotImplemented", "查询操作尚未实现", 501)
    if not bucket:
        await 读取空请求(request)
        校验授权(request, principal, "s3:ListAllMyBuckets")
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
    await 锁定文件事务(db)
    await 同步目录索引(db, principal)
    if not key:
        resources = set(query) & set(桶子资源)
        if resources:
            if len(resources) != 1:
                raise S3Error("InvalidRequest", "每个请求只能操作一个子资源")
            return await 处理桶子资源(request, db, principal, resources.pop())
    user = await db.scalar(select(用户).limit(1))
    if not key:
        if method in {"GET", "HEAD"}:
            await 读取空请求(request)
            action = "GetBucketLocation" if "location" in query else "ListBucketMultipartUploads" if "uploads" in query else "ListBucketVersions" if "versions" in query else "ListBucket"
            校验授权(request, principal, "s3:" + action)
            if method == "HEAD":
                return Response(status_code=200)
            if "location" in query:
                return XML响应(元素("LocationConstraint", settings.S3_REGION if settings.S3_REGION != "us-east-1" else None))
            if "uploads" in query:
                return await 列出分片上传(request, db, principal)
            if "versions" in query:
                return await 列出对象版本(request, db, principal)
            return await 列出S3对象(request, db, principal)
        if method == "POST" and "delete" in query:
            return await 批量删除S3对象(request, db, principal, user)
        raise S3Error("MethodNotAllowed", "请通过文件页面管理存储桶映射", 405)
    resources = set(query) & set(对象子资源)
    if resources:
        if len(resources) != 1:
            raise S3Error("InvalidRequest", "每个请求只能操作一个子资源")
        version = await 读取对象版本(db, principal, key, query.get("versionId"))
        return await 处理对象子资源(request, db, principal, version, resources.pop())
    if "uploadId" in query:
        action = {"PUT": "PutObject", "GET": "ListMultipartUploadParts", "POST": "PutObject", "DELETE": "AbortMultipartUpload"}.get(method)
        if action:
            校验授权(request, principal, "s3:" + action, key)
        upload_id = query["uploadId"]
        if method == "PUT":
            if "x-amz-copy-source" in request.headers:
                await 读取空请求(request)
                return await 复制上传分片(request, db, principal, key, upload_id)
            return await 上传分片(request, db, principal, key, upload_id)
        if method == "POST":
            return await 完成分片上传(request, db, principal, user, key, upload_id)
        await 读取空请求(request)
        if method == "GET":
            return await 列出上传分片(request, db, principal, key, upload_id)
        if method == "DELETE":
            return await 中止分片上传(db, principal, key, upload_id)
    if method == "POST" and "uploads" in query:
        await 读取空请求(request)
        校验授权(request, principal, "s3:PutObject", key)
        return await 创建分片上传(request, db, principal, key, 读取对象元数据(request), await 对象写入选项(request, principal, key))
    if method in {"GET", "HEAD"}:
        await 读取空请求(request)
        return await 读取对象(request, db, principal, key)
    if method == "PUT":
        if "x-amz-copy-source" in request.headers:
            await 读取空请求(request)
            return await 复制S3对象(request, db, principal, user, key)
        return await 上传对象(request, db, principal, user, key)
    if method == "DELETE":
        await 读取空请求(request)
        return await 删除S3对象(request, db, principal, user, key)
    raise S3Error("MethodNotAllowed", "该操作不支持此方法", 405)


async def S3入口(request: Request, path: str = "", db: AsyncSession = Depends(get_db)):
    """管理请求上下文、认证及 S3 错误映射。"""
    virtual = getattr(request.state, "s3_virtual_bucket", None)
    bucket, _, key = path.partition("/")
    if virtual:
        bucket, key = virtual, path
    request.state.s3_bucket, request.state.s3_key = bucket, key
    token = 加密上下文.set(None)
    principal = None
    cors_headers = {}
    try:
        if request.method == "OPTIONS":
            principal = await 匿名主体(request, db)
            response = Response(status_code=200, headers=CORS响应头(request, principal))
        elif request.method == "POST" and request.headers.get("content-type", "").startswith("multipart/form-data"):
            from app.modules.files.s3_post import 表单上传
            response, principal = await 表单上传(request, db, bucket, key)
        else:
            principal = await 认证S3请求(request, db)
            设置请求加密上下文(request)
            response = await 分发S3请求(request, db, principal, bucket, key)
            await db.commit()
        if principal and request.method != "OPTIONS":
            cors_headers = CORS响应头(request, principal)
    except S3Error as exc:
        if principal:
            cors_headers = CORS响应头(request, principal)
        await db.rollback()
        logger.warning("S3 请求失败：method=%s bucket=%s key=%s code=%s", request.method, bucket, key, exc.code)
        response = 错误响应(exc)
    except (FileError, HTTPException) as exc:
        if principal:
            cors_headers = CORS响应头(request, principal)
        await db.rollback()
        status = exc.status_code
        code = "PreconditionFailed" if status == 412 else "AccessDenied" if status == 423 else "EntityTooLarge" if status == 413 else "InvalidRequest"
        response = 错误响应(S3Error(code, str(exc), status))
    except (StorageError, StaleDataError) as exc:
        if principal:
            cors_headers = CORS响应头(request, principal)
        await db.rollback()
        logger.exception("S3 存储或并发操作失败：bucket=%s key=%s", bucket, key)
        response = 错误响应(S3Error("OperationAborted" if isinstance(exc, StaleDataError) else "InternalError", "操作失败，请重试", 409 if isinstance(exc, StaleDataError) else 503))
    except Exception:
        if principal:
            cors_headers = CORS响应头(request, principal)
        await db.rollback()
        logger.exception("S3 请求处理异常：method=%s bucket=%s key=%s", request.method, bucket, key)
        response = 错误响应(S3Error("InternalError", "文件操作失败，请查看后端日志", 500))
    finally:
        加密上下文.reset(token)
    response.headers["x-amz-bucket-region"] = settings.S3_REGION
    response.headers.update(cors_headers)
    if request.method == "HEAD":
        return Response(status_code=response.status_code, headers=dict(response.headers))
    return response


for route in ("", "/{path:path}"):
    router.add_api_route(route, S3入口, methods=["GET", "HEAD", "PUT", "POST", "DELETE", "OPTIONS"], include_in_schema=False)
