"""ntfy 协议兼容推送接口。

将标准 ntfy 发布请求转换为 FeatherNest 内部推送消息并复用现有推送令牌与渠道。
"""

from __future__ import annotations

import base64
import json
import re
import secrets
import string
import time
from email.header import decode_header, make_header
from typing import Any, cast, get_args

from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import JSONResponse
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.notifications.schemas import 手机图标, 推送消息
from app.modules.notifications.service import 发送消息, 验证令牌
from app.shared.db.session import get_db
from app.shared.kernel.logger import get_logger

logger = get_logger(__name__)

_TOPIC_RE = re.compile(r"^[-_A-Za-z0-9]{1,64}$")
_ID_ALPHABET = string.ascii_letters + string.digits
_保留根路径 = frozenset({"api", "files", "mcp", "v1", "admin", "docs", "redoc", "openapi.json"})
_优先级映射: dict[str, int] = {
    "1": 1,
    "min": 1,
    "2": 2,
    "low": 2,
    "3": 3,
    "default": 3,
    "4": 4,
    "high": 4,
    "5": 5,
    "max": 5,
    "urgent": 5,
}
_真值集合 = frozenset({"1", "true", "yes", "on"})

ntfy_router = APIRouter(tags=["notifications-ntfy"])
ntfy_root_router = APIRouter(tags=["notifications-ntfy"], include_in_schema=False)


def _ntfy错误响应(status_code: int, code: int, message: str) -> JSONResponse:
    return JSONResponse(
        status_code=status_code,
        content={"code": code, "http": status_code, "error": message},
    )


def _解码头部文本(raw: str | None) -> str | None:
    """解码可能包含 RFC 2047 编码的 HTTP 请求头值。"""
    if raw is None:
        return None
    text = raw.strip()
    if not text:
        return None
    if "=?" in text and "?=" in text:
        try:
            return str(make_header(decode_header(text))).strip() or None
        except Exception:
            return text
    return text


def _读取头部(request: Request, *names: str) -> str | None:
    for name in names:
        value = request.headers.get(name)
        if value is not None and value.strip():
            return _解码头部文本(value)
    return None


def _读取查询参数(request: Request, *names: str) -> str | None:
    for name in names:
        value = request.query_params.get(name)
        if value is not None and value.strip():
            return value.strip()
    return None


def _解析认证头(authorization: str | None) -> str | None:
    if not authorization:
        return None
    raw = authorization.strip()
    if raw.lower().startswith("bearer "):
        token = raw[7:].strip()
        return token or None
    if raw.lower().startswith("basic "):
        encoded = raw[6:].strip()
        if not encoded:
            return None
        try:
            decoded = base64.b64decode(encoded).decode("utf-8")
        except Exception:
            return None
        if ":" in decoded:
            _, password = decoded.split(":", 1)
            return password.strip() or None
        return decoded.strip() or None
    return None


def _提取推送令牌(request: Request) -> str | None:
    token = _解析认证头(request.headers.get("authorization"))
    if token:
        return token
    auth_param = request.query_params.get("auth")
    if auth_param:
        padded = auth_param + "=" * (-len(auth_param) % 4)
        try:
            decoded = base64.b64decode(padded).decode("utf-8")
        except Exception:
            return None
        return _解析认证头(decoded)
    return None


def _解析优先级(raw: Any) -> int | None:
    if raw is None:
        return None
    return _优先级映射.get(str(raw).strip().lower())


def _解析标签(raw: Any) -> list[str]:
    if raw is None:
        return []
    if isinstance(raw, list):
        return [str(item).strip() for item in raw if str(item).strip()]
    return [item.strip() for item in str(raw).split(",") if item.strip()]


def _解析布尔(raw: Any) -> bool:
    if isinstance(raw, bool):
        return raw
    if raw is None:
        return False
    return str(raw).strip().lower() in _真值集合


def _校验主题(topic: str | None) -> str:
    value = (topic or "").strip()
    if not _TOPIC_RE.match(value):
        raise HTTPException(status_code=400, detail="ntfy 主题名称无效，仅支持 1-64 位字母、数字、- 和 _")
    return value


def _生成消息ID() -> str:
    return "".join(secrets.choice(_ID_ALPHABET) for _ in range(12))


async def _处理发布请求(
    request: Request,
    db: AsyncSession,
    *,
    path_topic: str | None = None,
) -> JSONResponse:
    token_value = _提取推送令牌(request)
    if not token_value:
        logger.warning("ntfy 推送缺少认证令牌 path=%s", request.url.path)
        return _ntfy错误响应(401, 40100, "unauthorized")

    try:
        token = await 验证令牌(db, token_value)
    except HTTPException as exc:
        logger.warning("ntfy 推送认证失败 path=%s detail=%s", request.url.path, exc.detail)
        return _ntfy错误响应(exc.status_code, 40100 if exc.status_code == 401 else 40300, str(exc.detail))

    raw_bytes = await request.body()
    content_type_header = (request.headers.get("content-type") or "").lower()
    json_payload: dict[str, Any] | None = None
    body_text = raw_bytes.decode("utf-8", errors="replace") if raw_bytes else ""

    if path_topic is None or "application/json" in content_type_header:
        if body_text.strip():
            try:
                parsed = json.loads(body_text)
                if isinstance(parsed, dict):
                    json_payload = parsed
            except json.JSONDecodeError:
                if path_topic is None:
                    return _ntfy错误响应(400, 40000, "invalid json body")

    topic_raw = path_topic or (json_payload.get("topic") if json_payload else None) or _读取查询参数(request, "topic")
    try:
        topic = _校验主题(str(topic_raw) if topic_raw is not None else None)
    except HTTPException as exc:
        return _ntfy错误响应(400, 40000, str(exc.detail))

    title = (
        (str(json_payload.get("title")).strip() if json_payload and json_payload.get("title") is not None else None)
        or _读取头部(request, "title", "x-title", "t")
        or _读取查询参数(request, "title", "t")
        or topic
    )
    message = (
        (str(json_payload.get("message")) if json_payload and json_payload.get("message") is not None else None)
        or (body_text if json_payload is None and body_text else None)
        or _读取头部(request, "message", "x-message", "m")
        or _读取查询参数(request, "message", "m")
        or ""
    ).strip()
    if not message:
        return _ntfy错误响应(400, 40000, "message cannot be empty")

    priority = _解析优先级(
        (json_payload.get("priority") if json_payload else None)
        or _读取头部(request, "priority", "x-priority", "p")
        or _读取查询参数(request, "priority", "p")
    )
    tags = _解析标签(
        (json_payload.get("tags") if json_payload else None)
        or _读取头部(request, "tags", "x-tags", "tag", "x-tag", "ta")
        or _读取查询参数(request, "tags", "tag", "ta")
    )
    click = (
        (str(json_payload.get("click")).strip() if json_payload and json_payload.get("click") else None)
        or _读取头部(request, "click", "x-click")
        or _读取查询参数(request, "click")
    )
    is_markdown = _解析布尔(
        (json_payload.get("markdown") if json_payload else None)
        or _读取头部(request, "markdown", "x-markdown", "md")
        or _读取查询参数(request, "markdown", "md")
    )

    final_content = message
    if click:
        final_content = f"{message}\n\n[打开链接]({click})" if is_markdown else f"{message}\n\n{click}"

    final_title = title[:200]
    if len(final_content) > 20000:
        return _ntfy错误响应(413, 41300, "message too large")

    payload = 推送消息(
        icon=next((cast(手机图标, tag) for tag in tags if tag in get_args(手机图标)), None),
        title=final_title,
        content=final_content,
        content_type="markdown" if is_markdown else None,
    )
    try:
        results = await 发送消息(db, token, payload, source="ntfy")
    except HTTPException as exc:
        logger.error("ntfy 转发推送失败 topic=%s token_id=%s detail=%s", topic, token.id, exc.detail)
        return _ntfy错误响应(exc.status_code, exc.status_code * 100, str(exc.detail))

    succeeded = [item for item in results if item.success]
    if not succeeded:
        errors = "; ".join(f"{item.name or item.channel_id}: {item.error or '发送失败'}" for item in results)
        logger.error("ntfy 转发所有推送渠道均失败 topic=%s token_id=%s errors=%s", topic, token.id, errors)
        return _ntfy错误响应(502, 50200, f"all notification channels failed: {errors}")

    now_ts = int(time.time())
    msg_id = _生成消息ID()
    logger.info(
        "ntfy 推送已转发 msg_id=%s topic=%s token_id=%s success=%s/%s",
        msg_id,
        topic,
        token.id,
        len(succeeded),
        len(results),
    )

    response_body: dict[str, Any] = {
        "id": msg_id,
        "time": now_ts,
        "expires": now_ts + 43200,
        "event": "message",
        "topic": topic,
        "title": final_title,
        "message": message,
    }
    if priority is not None:
        response_body["priority"] = priority
    if tags:
        response_body["tags"] = tags
    if click:
        response_body["click"] = click
    return JSONResponse(status_code=200, content=response_body)


@ntfy_router.get("/v1/health")
async def ntfy健康检查() -> dict[str, bool]:
    return {"healthy": True}


@ntfy_router.post("")
@ntfy_router.post("/")
async def ntfy根路径发布(request: Request, db: AsyncSession = Depends(get_db)) -> JSONResponse:
    return await _处理发布请求(request, db, path_topic=None)


@ntfy_router.post("/{topic}")
@ntfy_router.put("/{topic}")
async def ntfy主题发布(topic: str, request: Request, db: AsyncSession = Depends(get_db)) -> JSONResponse:
    return await _处理发布请求(request, db, path_topic=topic)


@ntfy_root_router.post("/")
async def ntfy应用根路径发布(request: Request, db: AsyncSession = Depends(get_db)) -> JSONResponse:
    return await _处理发布请求(request, db, path_topic=None)


@ntfy_root_router.post("/{topic}")
@ntfy_root_router.put("/{topic}")
async def ntfy应用根主题发布(topic: str, request: Request, db: AsyncSession = Depends(get_db)) -> JSONResponse:
    if topic.lower() in _保留根路径:
        raise HTTPException(status_code=404, detail="Not Found")
    return await _处理发布请求(request, db, path_topic=topic)
