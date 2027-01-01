"""手机扫码登录票据服务。

网页登录页生成二维码票据，已登录的手机端 App 扫码确认后，
网页轮询到确认状态即签发浏览器会话。票据保存在 Redis 中，永久有效，使用后清理。
"""

from __future__ import annotations

import hashlib
import json
import logging
import secrets
from datetime import datetime, timezone
from typing import Any

from app.core.redis import get_redis, 项目键

logger = logging.getLogger(__name__)

扫码票据键前缀 = 项目键("qr_login:ticket:")
扫码令牌键前缀 = 项目键("qr_login:token:")
扫码登录协议前缀 = "feathernest://qr-login?token="


def _utcnow() -> datetime:
    """返回当前 UTC 时间。"""
    return datetime.now(timezone.utc)


def _哈希(value: str) -> str:
    """计算票据凭证哈希，避免明文凭证落库。"""
    return hashlib.sha256(value.encode("utf-8")).hexdigest()


def _票据键(qr_id: str) -> str:
    return f"{扫码票据键前缀}{qr_id}"


def _令牌键(token_hash: str) -> str:
    return f"{扫码令牌键前缀}{token_hash}"


def _序列化(data: dict[str, Any]) -> str:
    return json.dumps(data, ensure_ascii=True)


async def _读取票据(qr_id: str) -> dict[str, Any] | None:
    """读取单个票据，过期自动失效。"""
    redis = await get_redis()
    payload = await redis.get(_票据键(qr_id))
    if not isinstance(payload, str) or not payload:
        return None
    try:
        data: Any = json.loads(payload)
    except json.JSONDecodeError:
        return None
    return data if isinstance(data, dict) else None


async def _写回票据(qr_id: str, data: dict[str, Any]) -> None:
    """写回票据（永久有效）。"""
    redis = await get_redis()
    await redis.set(_票据键(qr_id), _序列化(data))


async def 创建扫码登录票据(
    *,
    last_ip: str | None,
    last_user_agent: str | None,
) -> dict[str, Any]:
    """创建扫码登录票据并返回二维码内容与轮询凭证，票据永久有效。"""
    now = _utcnow()
    qr_id = secrets.token_urlsafe(16)
    confirm_token = secrets.token_urlsafe(32)
    poll_secret = secrets.token_urlsafe(32)
    data = {
        "poll_secret_hash": _哈希(poll_secret),
        "status": "pending",
        "created_at": now.isoformat(),
        "last_ip": last_ip,
        "last_user_agent": last_user_agent,
        "confirmed_at": None,
        "confirmed_channel": None,
        "scanned_at": None,
    }
    redis = await get_redis()
    token_hash = _哈希(confirm_token)
    await redis.set(_票据键(qr_id), _序列化(data))
    await redis.set(_令牌键(token_hash), qr_id)
    return {
        "qr_id": qr_id,
        "poll_secret": poll_secret,
        "qr_content": f"{扫码登录协议前缀}{confirm_token}",
    }


async def 校验轮询凭证(qr_id: str, poll_secret: str) -> dict[str, Any] | None:
    """校验网页轮询凭证并返回票据数据。"""
    data = await _读取票据(qr_id)
    if data is None:
        return None
    if not secrets.compare_digest(str(data.get("poll_secret_hash") or ""), _哈希(poll_secret)):
        return None
    return data


async def 消费已确认票据(qr_id: str) -> None:
    """浏览器会话签发后立即清理票据，防止重复使用。"""
    redis = await get_redis()
    await redis.delete(_票据键(qr_id))


async def 按令牌查找票据(confirm_token: str) -> tuple[str, dict[str, Any]] | None:
    """手机端凭证查找票据。"""
    token_hash = _哈希(confirm_token)
    redis = await get_redis()
    qr_id = await redis.get(_令牌键(token_hash))
    if not isinstance(qr_id, str) or not qr_id:
        return None
    data = await _读取票据(qr_id)
    if data is None:
        await redis.delete(_令牌键(token_hash))
        return None
    return qr_id, data


async def 标记手机已扫描(qr_id: str, data: dict[str, Any]) -> None:
    """记录手机端已查看该扫码请求。"""
    if data.get("scanned_at"):
        return
    data["scanned_at"] = _utcnow().isoformat()
    await _写回票据(qr_id, data)


async def 确认扫码登录(qr_id: str, data: dict[str, Any], *, channel: str) -> None:
    """手机端确认登录，标记票据已确认。"""
    if data.get("status") == "confirmed":
        return
    now = _utcnow()
    data["status"] = "confirmed"
    data["confirmed_at"] = now.isoformat()
    data["confirmed_channel"] = channel
    await _写回票据(qr_id, data)
    logger.info("扫码登录已确认 qr_id=%s channel=%s", qr_id, channel)
