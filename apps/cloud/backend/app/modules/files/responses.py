"""页面和文件协议共用的条件下载与范围响应。"""

import functools
from email.utils import format_datetime
from fastapi import status
from starlette.concurrency import run_in_threadpool
from starlette.responses import Response, StreamingResponse
from minio.error import S3Error
from app.modules.files.models import File
from app.modules.files.conditions import (
    文件记录ETag,
    IfMatch通过,
    IfNoneMatch通过,
    IfUnmodifiedSince通过,
    IfModifiedSince未修改,
    字节范围错误,
    解析字节范围,
    规范化HTTP时间,
)
from app.shared.kernel.logger import get_logger
from app.shared.storage.client import 打开对象流

logger = get_logger(__name__)


def 文本响应(status_code, message):
    return Response(message, status_code=status_code, media_type="text/plain")


def 空响应(status_code, *, headers=None):
    return Response(status_code=status_code, headers=headers)


def 构建文件响应头(record: File, *, content_length: int) -> dict[str, str]:
    """构造 GET/HEAD 响应头。"""
    updated_at = record.updated_at or record.created_at
    return {
        "Content-Type": record.mime_type or "application/octet-stream",
        "Content-Length": str(content_length),
        "Accept-Ranges": "bytes",
        "ETag": 文件记录ETag(record),
        "Last-Modified": format_datetime(规范化HTTP时间(updated_at), usegmt=True),
    }


async def 构建文件下载响应(request, record: File, *, head_only: bool = False):
    etag = 文件记录ETag(record)
    updated_at = record.updated_at or record.created_at

    if request.headers.get("if-match") is not None and not IfMatch通过(
        request.headers.get("if-match"), etag
    ):
        return 文本响应(status.HTTP_412_PRECONDITION_FAILED, "ETag 不匹配")
    if request.headers.get("if-unmodified-since") is not None and not IfUnmodifiedSince通过(
        request.headers.get("if-unmodified-since"), updated_at
    ):
        return 文本响应(status.HTTP_412_PRECONDITION_FAILED, "文件已被修改")

    if_none_match = request.headers.get("if-none-match")
    if if_none_match is not None:
        if not IfNoneMatch通过(if_none_match, etag):
            return 空响应(
                status.HTTP_304_NOT_MODIFIED,
                headers={
                    "ETag": etag,
                    "Last-Modified": format_datetime(规范化HTTP时间(updated_at), usegmt=True),
                },
            )
    elif IfModifiedSince未修改(request.headers.get("if-modified-since"), updated_at):
        return 空响应(
            status.HTTP_304_NOT_MODIFIED,
            headers={
                "ETag": etag,
                "Last-Modified": format_datetime(规范化HTTP时间(updated_at), usegmt=True),
            },
        )

    try:
        byte_range = 解析字节范围(request.headers.get("range"), record.size)
    except 字节范围错误:
        return 空响应(
            status.HTTP_416_RANGE_NOT_SATISFIABLE,
            headers={"Content-Range": f"bytes */{record.size}"},
        )

    content_length = byte_range.length if byte_range is not None else record.size
    headers = 构建文件响应头(record, content_length=content_length)
    if byte_range is not None:
        headers["Content-Range"] = f"bytes {byte_range.start}-{byte_range.end}/{record.size}"

    if head_only:
        return 空响应(
            status.HTTP_206_PARTIAL_CONTENT if byte_range is not None else status.HTTP_200_OK,
            headers=headers,
        )

    offset = byte_range.start if byte_range is not None else 0
    length = byte_range.length if byte_range is not None else 0
    try:
        stream = await run_in_threadpool(
            functools.partial(
                打开对象流,
                record.storage_key,
                offset=offset,
                length=length,
            )
        )
    except S3Error as exc:
        logger.warning("文件读取对象失败：key=%s error=%s", record.storage_key, exc)
        return 文本响应(status.HTTP_404_NOT_FOUND, "文件内容不存在")
    except Exception:
        logger.exception("文件读取对象异常：key=%s", record.storage_key)
        return 文本响应(status.HTTP_500_INTERNAL_SERVER_ERROR, "读取文件失败")

    return StreamingResponse(
        stream.chunks,
        status_code=status.HTTP_206_PARTIAL_CONTENT
        if byte_range is not None
        else status.HTTP_200_OK,
        headers=headers,
    )
