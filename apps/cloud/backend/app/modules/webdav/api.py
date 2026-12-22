"""WebDAV 协议路由。"""

from __future__ import annotations

import functools
import html
import xml.etree.ElementTree as ET
from email.utils import format_datetime

from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy.ext.asyncio import AsyncSession
from starlette.concurrency import run_in_threadpool
from starlette.responses import Response, StreamingResponse

from app.modules.files.models import File
from app.modules.users.models import 用户
from app.modules.webdav.auth import WebDAV认证主体, 获取WebDAV用户
from app.modules.webdav.protocol import (
    DAV_命名空间,
    WebDAV路径错误,
    IfMatch通过,
    IfModifiedSince未修改,
    IfNoneMatch通过,
    IfUnmodifiedSince通过,
    从If头提取锁令牌,
    从LockToken头提取令牌,
    创建XML元素,
    全局锁管理器,
    字节范围错误,
    构建Href,
    构建多状态响应,
    构建路径片段,
    构建资源响应,
    文件记录ETag,
    解析Propfind请求体,
    解析字节范围,
    解析目标路径,
    解析锁请求体,
    解析锁定超时,
    规范化HTTP时间,
    序列化XML,
)
from app.modules.webdav.service import (
    删除临时文件,
    删除资源,
    创建文件夹资源,
    复制资源,
    接收上传临时文件,
    移动资源,
    解析父目录,
    解析资源,
    路径在入口范围内,
    保存WebDAV文件,
    构建目录条目,
    父路径不存在,
    目标名称冲突,
    目标已存在,
    非法移动,
)
from app.shared.db.session import get_db
from app.shared.kernel.config import settings
from app.shared.kernel.logger import get_logger
from app.shared.storage.client import 打开对象流
from minio.error import S3Error

logger = get_logger(__name__)

router = APIRouter(prefix="/dav", tags=["webdav"])

WebDAV允许方法 = "OPTIONS, GET, HEAD, PROPFIND, PROPPATCH, PUT, DELETE, MKCOL, COPY, MOVE, LOCK, UNLOCK"
WebDAV方法列表 = [
    "OPTIONS",
    "GET",
    "HEAD",
    "PROPFIND",
    "PROPPATCH",
    "PUT",
    "DELETE",
    "MKCOL",
    "COPY",
    "MOVE",
    "LOCK",
    "UNLOCK",
]


def 文本响应(status_code: int, message: str, *, headers: dict[str, str] | None = None) -> Response:
    """返回 WebDAV 错误信息。"""
    return Response(
        content=message,
        status_code=status_code,
        media_type="text/plain; charset=utf-8",
        headers=headers,
    )


def 空响应(status_code: int, *, headers: dict[str, str] | None = None) -> Response:
    """返回无响应体的状态码。"""
    return Response(status_code=status_code, headers=headers or {})


def XML响应(status_code: int, body: bytes, *, headers: dict[str, str] | None = None) -> Response:
    """返回 XML 响应体。"""
    merged_headers = {"Content-Type": "application/xml; charset=utf-8"}
    if headers:
        merged_headers.update(headers)
    return Response(content=body, status_code=status_code, headers=merged_headers)


def 获取请求锁令牌(request: Request) -> set[str]:
    """汇总请求携带的锁令牌。"""
    tokens = 从If头提取锁令牌(request.headers.get("if"))
    lock_token = 从LockToken头提取令牌(request.headers.get("lock-token"))
    if lock_token:
        tokens.add(lock_token)
    return tokens


def 构造锁路径(路径: tuple[str, ...], root_folder) -> tuple[str, ...]:
    """按入口文件夹命名空间隔离锁路径，避免不同入口同名目录冲突。"""
    if root_folder is None:
        return 路径
    return (f"entry:{root_folder.id}", *路径)


def 校验写锁(
    request: Request,
    *paths: tuple[str, ...],
    root_folder=None,
) -> Response | None:
    """检查写锁，返回错误响应或 None。"""
    tokens = 获取请求锁令牌(request)
    for path in paths:
        if not 全局锁管理器.校验写权限(构造锁路径(path, root_folder), tokens):
            return 文本响应(status.HTTP_423_LOCKED, "资源已被锁定")
    return None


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


async def 处理OPTIONS() -> Response:
    """返回 WebDAV 能力声明。"""
    return 空响应(
        status.HTTP_200_OK,
        headers={
            "Allow": WebDAV允许方法,
            "DAV": "1, 2",
            "MS-Author-Via": "DAV",
            "Accept-Ranges": "bytes",
        },
    )


async def 处理PROPFIND(
    request: Request,
    db: AsyncSession,
    segments: tuple[str, ...],
    *,
    root_folder=None,
) -> Response:
    """处理 PROPFIND 目录查询。"""
    depth = (request.headers.get("depth") or "infinity").strip().lower()
    if depth not in {"0", "1", "infinity"}:
        return 文本响应(status.HTTP_400_BAD_REQUEST, "不支持的 Depth 值")
    body = await request.body()
    mode = 解析Propfind请求体(body)
    resource = await 解析资源(db, segments, root_folder=root_folder)
    if not resource.exists:
        return 文本响应(status.HTTP_404_NOT_FOUND, "资源不存在")

    entries = await 构建目录条目(
        db,
        segments=segments,
        resource=resource,
        depth=depth,
        root_folder=root_folder,
    )
    response_items: list[ET.Element] = []
    for entry in entries:
        is_collection = entry.is_collection
        href = 构建Href(request, entry.segments, is_collection=is_collection)
        locked = bool(全局锁管理器.覆盖路径的锁(构造锁路径(entry.segments, root_folder)))
        if entry.is_root:
            response_items.append(
                构建资源响应(
                    href,
                    displayname=entry.name,
                    is_collection=True,
                    locked=locked,
                    propname_only=mode == "propname",
                )
            )
        elif entry.folder is not None:
            response_items.append(
                构建资源响应(
                    href,
                    displayname=entry.folder.name,
                    is_collection=True,
                    updated_at=entry.folder.updated_at or entry.folder.created_at,
                    created_at=entry.folder.created_at,
                    locked=locked,
                    propname_only=mode == "propname",
                )
            )
        elif entry.file is not None:
            record = entry.file
            response_items.append(
                构建资源响应(
                    href,
                    displayname=record.original_name,
                    is_collection=False,
                    size=record.size,
                    mime_type=record.mime_type,
                    updated_at=record.updated_at or record.created_at,
                    created_at=record.created_at,
                    etag=文件记录ETag(record),
                    locked=locked,
                    propname_only=mode == "propname",
                )
            )
    return XML响应(
        status.HTTP_207_MULTI_STATUS,
        构建多状态响应(response_items),
        headers={"DAV": "1, 2"},
    )


def 格式化文件大小(size: int | None) -> str:
    """将字节数格式化为易读文本。"""
    if size is None:
        return "-"
    units = ["B", "KB", "MB", "GB", "TB"]
    value = float(size)
    unit_index = 0
    while value >= 1024 and unit_index < len(units) - 1:
        value /= 1024
        unit_index += 1
    if unit_index == 0:
        return f"{int(value)} {units[0]}"
    return f"{value:.1f} {units[unit_index]}"


def 格式化目录时间(value) -> str:
    """将目录条目时间格式化为业务时区时间。"""
    if value is None:
        return "-"
    return value.astimezone(settings.app_timezone).strftime("%Y-%m-%d %H:%M")


async def 处理目录浏览(
    request: Request,
    db: AsyncSession,
    segments: tuple[str, ...],
    resource,
    *,
    head_only: bool,
    root_folder=None,
) -> Response:
    """为浏览器直接打开目录提供简单的 HTML 文件列表。"""
    entries = await 构建目录条目(
        db,
        segments=segments,
        resource=resource,
        depth="1",
        root_folder=root_folder,
    )
    children = [entry for entry in entries if entry.segments != segments]
    path_text = "/" + "/".join(segments) if segments else "/"
    parent_href = 构建Href(request, segments[:-1], is_collection=True) if segments else None

    rows: list[str] = []
    if parent_href is not None:
        rows.append(
            '<tr class="parent-row">'
            f'<td><a href="{html.escape(parent_href, quote=True)}">⬆ 上一级</a></td>'
            "<td>-</td><td>-</td></tr>"
        )
    for entry in children:
        href = 构建Href(request, entry.segments, is_collection=entry.is_collection)
        if entry.folder is not None:
            name = entry.folder.name
            size_text = "-"
            updated_text = 格式化目录时间(entry.folder.updated_at or entry.folder.created_at)
            icon = "📁"
        elif entry.file is not None:
            name = entry.file.original_name
            size_text = 格式化文件大小(entry.file.size)
            updated_text = 格式化目录时间(entry.file.updated_at or entry.file.created_at)
            icon = "📄"
        else:
            continue
        rows.append(
            f'<tr><td><span class="icon">{icon}</span>'
            f'<a href="{html.escape(href, quote=True)}">{html.escape(name)}</a></td>'
            f'<td class="muted">{html.escape(size_text)}</td>'
            f'<td class="muted">{html.escape(updated_text)}</td></tr>'
        )

    if not children:
        rows.append('<tr><td colspan="3" class="empty">当前目录为空</td></tr>')

    document = f"""<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{html.escape(path_text)} · FeatherNest WebDAV</title>
<style>
:root {{
  color-scheme: light dark;
  --bg: #f6f6f3;
  --panel: #ffffff;
  --line: #e5e5e1;
  --ink: #242424;
  --muted: #7a7a74;
  --accent: #2563eb;
}}
@media (prefers-color-scheme: dark) {{
  :root {{
    --bg: #171717;
    --panel: #202020;
    --line: #333333;
    --ink: #eeeeee;
    --muted: #9a9a94;
    --accent: #7aa2ff;
  }}
}}
* {{ box-sizing: border-box; }}
body {{
  margin: 0;
  padding: 24px 16px;
  background: var(--bg);
  color: var(--ink);
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif;
}}
main {{
  max-width: 880px;
  margin: 0 auto;
  background: var(--panel);
  border: 1px solid var(--line);
  border-radius: 10px;
  overflow: hidden;
}}
header {{
  padding: 18px 20px;
  border-bottom: 1px solid var(--line);
}}
header h1 {{
  margin: 0;
  font-size: 16px;
  font-weight: 600;
}}
.path {{
  margin: 6px 0 0;
  color: var(--muted);
  font-size: 12px;
  word-break: break-all;
}}
.table-wrap {{ overflow-x: auto; }}
table {{
  width: 100%;
  border-collapse: collapse;
  font-size: 13px;
}}
th, td {{
  padding: 10px 14px;
  text-align: left;
  border-bottom: 1px solid var(--line);
  white-space: nowrap;
}}
th {{
  color: var(--muted);
  font-size: 11px;
  font-weight: 500;
}}
tr:last-child td {{ border-bottom: 0; }}
a {{
  color: var(--accent);
  text-decoration: none;
}}
a:hover {{ text-decoration: underline; }}
.icon {{ margin-right: 6px; }}
.muted {{ color: var(--muted); }}
.empty {{ color: var(--muted); text-align: center; padding: 28px 14px; }}
</style>
</head>
<body>
<main>
<header>
<h1>FeatherNest WebDAV 文件</h1>
<p class="path">{html.escape(path_text)}</p>
</header>
<div class="table-wrap">
<table>
<thead><tr><th>名称</th><th>大小</th><th>修改时间</th></tr></thead>
<tbody>
{''.join(rows)}
</tbody>
</table>
</div>
</main>
</body>
</html>"""

    body = document.encode("utf-8")
    headers = {
        "Content-Type": "text/html; charset=utf-8",
        "Content-Length": str(len(body)),
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'",
    }
    if head_only:
        return 空响应(status.HTTP_200_OK, headers=headers)
    return Response(content=body, status_code=status.HTTP_200_OK, headers=headers)


async def 处理GET或HEAD(
    request: Request,
    db: AsyncSession,
    segments: tuple[str, ...],
    *,
    head_only: bool,
    root_folder=None,
) -> Response:
    """处理普通文件下载、元数据查询与目录浏览页面。"""
    resource = await 解析资源(db, segments, root_folder=root_folder)
    if not resource.exists:
        return 文本响应(status.HTTP_404_NOT_FOUND, "资源不存在")
    if resource.is_collection or resource.file is None:
        return await 处理目录浏览(
            request,
            db,
            segments,
            resource,
            head_only=head_only,
            root_folder=root_folder,
        )

    record = resource.file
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
        logger.warning("WebDAV 读取对象失败：key=%s error=%s", record.storage_key, exc)
        return 文本响应(status.HTTP_404_NOT_FOUND, "文件内容不存在")
    except Exception:
        logger.exception("WebDAV 读取对象异常：key=%s", record.storage_key)
        return 文本响应(status.HTTP_500_INTERNAL_SERVER_ERROR, "读取文件失败")

    return StreamingResponse(
        stream.chunks,
        status_code=status.HTTP_206_PARTIAL_CONTENT if byte_range is not None else status.HTTP_200_OK,
        headers=headers,
    )


async def 处理PUT(
    request: Request,
    db: AsyncSession,
    user: 用户,
    segments: tuple[str, ...],
    *,
    root_folder=None,
) -> Response:
    """处理文件上传与覆盖。"""
    if not segments:
        return 文本响应(status.HTTP_405_METHOD_NOT_ALLOWED, "不能覆盖根目录")

    lock_error = 校验写锁(request, segments, root_folder=root_folder)
    if lock_error is not None:
        return lock_error

    existing = await 解析资源(db, segments, root_folder=root_folder)
    if existing.folder is not None:
        return 文本响应(status.HTTP_405_METHOD_NOT_ALLOWED, "目标是文件夹")

    existing_file = existing.file
    etag = 文件记录ETag(existing_file) if existing_file is not None else None
    updated_at = (existing_file.updated_at or existing_file.created_at) if existing_file is not None else None

    if request.headers.get("if-match") is not None and not IfMatch通过(
        request.headers.get("if-match"), etag
    ):
        return 文本响应(status.HTTP_412_PRECONDITION_FAILED, "ETag 不匹配")
    if request.headers.get("if-none-match") is not None and not IfNoneMatch通过(
        request.headers.get("if-none-match"), etag
    ):
        return 文本响应(status.HTTP_412_PRECONDITION_FAILED, "资源已存在")
    if updated_at is not None and request.headers.get("if-unmodified-since") is not None and not IfUnmodifiedSince通过(
        request.headers.get("if-unmodified-since"), updated_at
    ):
        return 文本响应(status.HTTP_412_PRECONDITION_FAILED, "文件已被修改")

    try:
        parent_id = await 解析父目录(db, segments[:-1], root_folder=root_folder)
    except 父路径不存在:
        return 文本响应(status.HTTP_409_CONFLICT, "父目录不存在")

    try:
        temp_path, size = await 接收上传临时文件(
            request,
            max_bytes=settings.WEBDAV_MAX_UPLOAD_BYTES,
        )
    except HTTPException as exc:
        return 文本响应(status.HTTP_413_CONTENT_TOO_LARGE, str(exc.detail))

    try:
        record, created = await 保存WebDAV文件(
            db,
            user,
            parent_id=parent_id,
            name=segments[-1],
            mime_type=request.headers.get("content-type"),
            temp_path=temp_path,
            size=size,
        )
    except 目标名称冲突 as exc:
        return 文本响应(status.HTTP_409_CONFLICT, str(exc))
    finally:
        删除临时文件(temp_path)

    logger.info("WebDAV PUT：user_id=%s path=%s size=%s created=%s", user.id, "/".join(segments), size, created)
    return 空响应(
        status.HTTP_201_CREATED if created else status.HTTP_204_NO_CONTENT,
        headers={"ETag": 文件记录ETag(record)},
    )


async def 处理MKCOL(
    request: Request,
    db: AsyncSession,
    user: 用户,
    segments: tuple[str, ...],
    *,
    root_folder=None,
) -> Response:
    """处理创建目录。"""
    if not segments:
        return 文本响应(status.HTTP_405_METHOD_NOT_ALLOWED, "根目录已存在")
    lock_error = 校验写锁(request, segments, root_folder=root_folder)
    if lock_error is not None:
        return lock_error

    body = await request.body()
    if body.strip():
        return 文本响应(status.HTTP_415_UNSUPPORTED_MEDIA_TYPE, "MKCOL 不支持请求体")

    existing = await 解析资源(db, segments, root_folder=root_folder)
    if existing.exists:
        return 文本响应(status.HTTP_405_METHOD_NOT_ALLOWED, "目标已存在")
    try:
        parent_id = await 解析父目录(db, segments[:-1], root_folder=root_folder)
    except 父路径不存在:
        return 文本响应(status.HTTP_409_CONFLICT, "父目录不存在")

    try:
        await 创建文件夹资源(db, user, parent_id=parent_id, name=segments[-1])
    except 目标已存在:
        return 文本响应(status.HTTP_405_METHOD_NOT_ALLOWED, "目标已存在")
    except 目标名称冲突 as exc:
        return 文本响应(status.HTTP_409_CONFLICT, str(exc))
    except HTTPException as exc:
        return 文本响应(exc.status_code if 400 <= exc.status_code < 500 else 500, str(exc.detail))

    logger.info("WebDAV MKCOL：user_id=%s path=%s", user.id, "/".join(segments))
    return 空响应(status.HTTP_201_CREATED, headers={"Location": 构建Href(request, segments, is_collection=True)})


async def 处理DELETE(
    request: Request,
    db: AsyncSession,
    user: 用户,
    segments: tuple[str, ...],
    *,
    root_folder=None,
) -> Response:
    """处理删除资源（移入回收站）。"""
    if not segments:
        return 文本响应(status.HTTP_403_FORBIDDEN, "不能删除根目录")
    lock_error = 校验写锁(request, segments, root_folder=root_folder)
    if lock_error is not None:
        return lock_error

    resource = await 解析资源(db, segments, root_folder=root_folder)
    if resource.is_entry_root:
        return 文本响应(status.HTTP_403_FORBIDDEN, "不能删除入口文件夹")
    if not resource.exists:
        return 文本响应(status.HTTP_404_NOT_FOUND, "资源不存在")
    etag = 文件记录ETag(resource.file) if resource.file is not None else None
    if request.headers.get("if-match") is not None and not IfMatch通过(
        request.headers.get("if-match"), etag
    ):
        return 文本响应(status.HTTP_412_PRECONDITION_FAILED, "ETag 不匹配")

    try:
        await 删除资源(db, user, resource)
    except 父路径不存在:
        return 文本响应(status.HTTP_404_NOT_FOUND, "资源不存在")
    logger.info("WebDAV DELETE：user_id=%s path=%s", user.id, "/".join(segments))
    return 空响应(status.HTTP_204_NO_CONTENT)


async def 处理MOVE或COPY(
    request: Request,
    db: AsyncSession,
    user: 用户,
    segments: tuple[str, ...],
    *,
    is_move: bool,
    root_folder=None,
) -> Response:
    """处理资源移动或复制。"""
    if not segments:
        return 文本响应(status.HTTP_403_FORBIDDEN, "不能操作根目录")
    try:
        destination = 解析目标路径(request, request.headers.get("destination"))
    except WebDAV路径错误 as exc:
        return 文本响应(status.HTTP_400_BAD_REQUEST, str(exc))
    if not 路径在入口范围内(root_folder, destination) or (
        root_folder is not None and len(destination) == 1
    ):
        return 文本响应(status.HTTP_403_FORBIDDEN, "目标路径超出 WebDAV 访问范围")

    overwrite = (request.headers.get("overwrite") or "T").strip().upper() != "F"
    if is_move:
        lock_error = 校验写锁(request, segments, destination, root_folder=root_folder)
    else:
        lock_error = 校验写锁(request, destination, root_folder=root_folder)
    if lock_error is not None:
        return lock_error

    source = await 解析资源(db, segments, root_folder=root_folder)
    if source.is_entry_root:
        return 文本响应(status.HTTP_403_FORBIDDEN, "不能操作入口文件夹")
    if not source.exists:
        return 文本响应(status.HTTP_404_NOT_FOUND, "源资源不存在")
    etag = 文件记录ETag(source.file) if source.file is not None else None
    if request.headers.get("if-match") is not None and not IfMatch通过(
        request.headers.get("if-match"), etag
    ):
        return 文本响应(status.HTTP_412_PRECONDITION_FAILED, "ETag 不匹配")

    try:
        if is_move:
            overwritten = await 移动资源(
                db,
                user,
                source_segments=segments,
                source=source,
                destination=destination,
                overwrite=overwrite,
                root_folder=root_folder,
            )
        else:
            overwritten = await 复制资源(
                db,
                user,
                source_segments=segments,
                source=source,
                destination=destination,
                overwrite=overwrite,
                depth=request.headers.get("depth") or "infinity",
                root_folder=root_folder,
            )
    except 父路径不存在:
        return 文本响应(status.HTTP_409_CONFLICT, "目标父目录不存在")
    except 目标已存在:
        return 文本响应(status.HTTP_412_PRECONDITION_FAILED, "目标已存在且禁止覆盖")
    except 目标名称冲突 as exc:
        return 文本响应(status.HTTP_409_CONFLICT, str(exc))
    except 非法移动 as exc:
        return 文本响应(status.HTTP_403_FORBIDDEN, str(exc))

    logger.info(
        "WebDAV %s：user_id=%s source=%s destination=%s overwritten=%s",
        "MOVE" if is_move else "COPY",
        user.id,
        "/".join(segments),
        "/".join(destination),
        overwritten,
    )
    return 空响应(
        status.HTTP_204_NO_CONTENT if overwritten else status.HTTP_201_CREATED,
    )


async def 处理PROPPATCH(
    request: Request,
    db: AsyncSession,
    segments: tuple[str, ...],
    *,
    root_folder=None,
) -> Response:
    """响应 PROPPATCH，不支持修改的属性统一返回 403。"""
    lock_error = 校验写锁(request, segments, root_folder=root_folder)
    if lock_error is not None:
        return lock_error
    resource = await 解析资源(db, segments, root_folder=root_folder)
    if not resource.exists:
        return 文本响应(status.HTTP_404_NOT_FOUND, "资源不存在")
    body = await request.body()
    try:
        payload = ET.fromstring(body) if body.strip() else ET.Element(f"{{{DAV_命名空间}}}propertyupdate")
    except ET.ParseError:
        return 文本响应(status.HTTP_400_BAD_REQUEST, "PROPPATCH 请求体不是合法 XML")

    response = 创建XML元素("response")
    response.append(创建XML元素("href", 构建Href(request, segments, is_collection=resource.is_collection)))
    propstat = 创建XML元素("propstat")
    prop = 创建XML元素("prop")
    for prop_element in payload.iter(f"{{{DAV_命名空间}}}prop"):
        for child in list(prop_element):
            clone = ET.Element(child.tag, child.attrib)
            clone.text = child.text
            prop.append(clone)
    propstat.append(prop)
    propstat.append(创建XML元素("status", "HTTP/1.1 403 Forbidden"))
    response.append(propstat)
    return XML响应(status.HTTP_207_MULTI_STATUS, 构建多状态响应([response]))


async def 处理LOCK(
    request: Request,
    db: AsyncSession,
    segments: tuple[str, ...],
    *,
    root_folder=None,
) -> Response:
    """处理资源写锁的创建与刷新。"""
    resource = await 解析资源(db, segments, root_folder=root_folder)
    锁路径 = 构造锁路径(segments, root_folder)
    depth_header = request.headers.get("depth")
    if depth_header is not None:
        normalized_depth = depth_header.strip().lower()
        if normalized_depth == "0":
            depth: int | None = 0
        elif normalized_depth == "infinity":
            depth = None
        else:
            return 文本响应(status.HTTP_400_BAD_REQUEST, "不支持的 Depth 值")
    else:
        depth = None if resource.is_collection else 0

    timeout_seconds = 解析锁定超时(request.headers.get("timeout"))
    body = await request.body()
    request_tokens = 获取请求锁令牌(request)

    # 空请求体表示刷新已有锁。
    if not body.strip():
        for token in request_tokens:
            existing_lock = 全局锁管理器.获取锁(token)
            if existing_lock is not None and existing_lock.path == 锁路径:
                refreshed = 全局锁管理器.刷新锁(token, timeout_seconds)
                if refreshed is None:
                    break
                prop = 创建XML元素("prop")
                prop.append(全局锁管理器.构建锁发现元素([refreshed]))
                return XML响应(
                    status.HTTP_200_OK,
                    序列化XML(prop),
                    headers={"Lock-Token": f"<{refreshed.token}>"},
                )
        return 文本响应(status.HTTP_412_PRECONDITION_FAILED, "缺少有效的锁刷新令牌")

    scope, owner, error_message = 解析锁请求体(body)
    if error_message:
        return 文本响应(status.HTTP_400_BAD_REQUEST, error_message)
    if 全局锁管理器.查找冲突(锁路径, depth, scope) is not None:
        return 文本响应(status.HTTP_423_LOCKED, "资源已被其他锁占用")

    lock = 全局锁管理器.创建锁(
        path=锁路径,
        depth=depth,
        scope=scope,
        owner=owner,
        timeout_seconds=timeout_seconds,
    )
    prop = 创建XML元素("prop")
    prop.append(全局锁管理器.构建锁发现元素([lock]))
    return XML响应(
        status.HTTP_200_OK,
        序列化XML(prop),
        headers={"Lock-Token": f"<{lock.token}>"},
    )


async def 处理UNLOCK(
    request: Request,
    segments: tuple[str, ...],
    *,
    root_folder=None,
) -> Response:
    """释放 WebDAV 写锁。"""
    token = 从LockToken头提取令牌(request.headers.get("lock-token"))
    if token is None:
        token = next(iter(从If头提取锁令牌(request.headers.get("if"))), None)
    if token is None:
        return 文本响应(status.HTTP_400_BAD_REQUEST, "缺少 Lock-Token")
    lock = 全局锁管理器.获取锁(token)
    if lock is None or lock.path != 构造锁路径(segments, root_folder):
        return 文本响应(status.HTTP_409_CONFLICT, "锁不存在或路径不匹配")
    全局锁管理器.释放锁(token)
    return 空响应(status.HTTP_204_NO_CONTENT)


async def WebDAV入口(
    request: Request,
    path: str = "",
    principal: WebDAV认证主体 = Depends(获取WebDAV用户),
    db: AsyncSession = Depends(get_db),
) -> Response:
    """WebDAV 统一方法分发入口。"""
    try:
        segments = 构建路径片段(path)
    except WebDAV路径错误 as exc:
        return 文本响应(status.HTTP_400_BAD_REQUEST, str(exc))

    user = principal.user
    root_folder = principal.root_folder
    method = request.method.upper()
    try:
        if method == "OPTIONS":
            return await 处理OPTIONS()
        if method == "PROPFIND":
            return await 处理PROPFIND(request, db, segments, root_folder=root_folder)
        if method == "GET":
            return await 处理GET或HEAD(request, db, segments, head_only=False, root_folder=root_folder)
        if method == "HEAD":
            return await 处理GET或HEAD(request, db, segments, head_only=True, root_folder=root_folder)
        if method == "PUT":
            return await 处理PUT(request, db, user, segments, root_folder=root_folder)
        if method == "MKCOL":
            return await 处理MKCOL(request, db, user, segments, root_folder=root_folder)
        if method == "DELETE":
            return await 处理DELETE(request, db, user, segments, root_folder=root_folder)
        if method == "MOVE":
            return await 处理MOVE或COPY(request, db, user, segments, is_move=True, root_folder=root_folder)
        if method == "COPY":
            return await 处理MOVE或COPY(request, db, user, segments, is_move=False, root_folder=root_folder)
        if method == "PROPPATCH":
            return await 处理PROPPATCH(request, db, segments, root_folder=root_folder)
        if method == "LOCK":
            return await 处理LOCK(request, db, segments, root_folder=root_folder)
        if method == "UNLOCK":
            return await 处理UNLOCK(request, segments, root_folder=root_folder)
    except HTTPException:
        raise
    except Exception:
        logger.exception("WebDAV 请求处理异常：method=%s path=%s", method, path)
        return 文本响应(status.HTTP_500_INTERNAL_SERVER_ERROR, "WebDAV 内部错误")

    return 文本响应(
        status.HTTP_405_METHOD_NOT_ALLOWED,
        "不支持的 WebDAV 方法",
        headers={"Allow": WebDAV允许方法},
    )


router.add_api_route("", WebDAV入口, methods=WebDAV方法列表, include_in_schema=False)
router.add_api_route("/{path:path}", WebDAV入口, methods=WebDAV方法列表, include_in_schema=False)

__all__ = ["router"]
