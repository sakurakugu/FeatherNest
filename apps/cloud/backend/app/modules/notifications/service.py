"""推送渠道管理与消息转发。"""

from __future__ import annotations

import asyncio
import base64
import hashlib
import hmac
import json
import re
import secrets
import socket
import time
from ipaddress import ip_address
from typing import cast
from urllib.parse import parse_qsl, quote, urlencode, urlsplit, urlunsplit
from uuid import UUID, uuid4

import httpx
import markdown
from bs4 import BeautifulSoup
from cryptography.fernet import Fernet, InvalidToken
from fastapi import HTTPException
from pydantic import ValidationError
from redis.exceptions import RedisError
from app.integrations.email.schemas import 邮件渠道配置, 邮件发送请求
from app.integrations.email.service import 发送邮件, 邮件发送错误
from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.modules.notifications.models import 推送渠道, 推送令牌, 推送记录
from app.modules.todos.models import Todo, TodoReminderSettings
from app.modules.notifications.phone import 发布手机消息, 读取手机设备, 更新手机设备
from app.modules.notifications.schemas import (
    手机推送配置,
    手机推送更新,
    手机图标,
    推送渠道创建,
    推送渠道更新,
    推送令牌创建,
    推送令牌更新,
    发送模式,
    推送文本类型,
    推送消息,
    推送结果项,
)
from app.shared.kernel.logger import get_logger
from app.shared.db.timestamps import utcnow

logger = get_logger("feathernest.notifications.service")
渠道必填配置: dict[str, set[str]] = {
    "bark": {"device_key"},
    "serverchan": {"send_key"},
    "pushplus": {"token"},
    "wxpusher": {"app_token"},
    "ntfy": {"topic"},
    "wecom": {"key"},
    "feishu": {"webhook_url"},
    "dingtalk": {"webhook_url"},
    "webhook": {"url"},
    "resend": {"api_key", "from_address", "to"},
}
_NTFY_主题正则 = re.compile(r"^[-_A-Za-z0-9]{1,64}$")
_NTFY_优先级: dict[str, int] = {
    "1": 1, "min": 1,
    "2": 2, "low": 2,
    "3": 3, "default": 3,
    "4": 4, "high": 4,
    "5": 5, "max": 5, "urgent": 5,
}


def _加密器() -> Fernet:
    digest = hashlib.sha256(settings.AUTH_SECRET_KEY.encode("utf-8")).digest()
    return Fernet(base64.urlsafe_b64encode(digest))


def _加密配置(config: dict[str, str]) -> str:
    return _加密器().encrypt(json.dumps(config, ensure_ascii=False).encode("utf-8")).decode("ascii")


def _解密配置(ciphertext: str) -> dict[str, str]:
    try:
        return json.loads(_加密器().decrypt(ciphertext.encode("ascii")))
    except (InvalidToken, ValueError, json.JSONDecodeError) as exc:
        logger.error("推送渠道配置解密失败")
        raise HTTPException(status_code=400, detail="推送配置无法解密，请重新保存") from exc


async def 确保手机渠道(db: AsyncSession) -> None:
    await db.execute(insert(推送渠道).values(
        name="栖羽手机端", provider="phone", config_ciphertext=_加密配置({}), enabled=True,
    ).on_conflict_do_nothing())


async def _读取手机渠道(db: AsyncSession, *, lock: bool = False) -> 推送渠道:
    query = select(推送渠道).where(推送渠道.provider == "phone")
    if lock:
        query = query.with_for_update()
    return (await db.execute(query)).scalar_one()


async def 新手机默认接收(db: AsyncSession) -> bool:
    channel = await _读取手机渠道(db)
    return _解密配置(channel.config_ciphertext).get("default_enabled") != "false"


async def 读取手机推送配置(db: AsyncSession) -> 手机推送配置:
    channel = await _读取手机渠道(db)
    config = _解密配置(channel.config_ciphertext)
    return 手机推送配置(
        send_mode=cast(发送模式, config.get("send_mode", "parallel")),
        icon=cast(手机图标, config.get("icon", "bell")),
        default_enabled=config.get("default_enabled") != "false",
        devices=await 读取手机设备(db),
    )


async def 保存手机推送配置(db: AsyncSession, body: 手机推送更新) -> None:
    channel = await _读取手机渠道(db, lock=True)
    await 更新手机设备(db, body.devices)
    channel.config_ciphertext = _加密配置({
        "send_mode": body.send_mode, "icon": body.icon, "default_enabled": "true" if body.default_enabled else "false",
    })
    logger.info("已更新手机推送配置 mode=%s devices=%s default_enabled=%s", body.send_mode, len(body.devices), body.default_enabled)


async def _校验渠道配置(provider: str, config: dict[str, str]) -> None:
    missing = 渠道必填配置[provider] - {key for key, value in config.items() if value.strip()}
    if missing:
        raise HTTPException(status_code=400, detail=f"渠道配置缺少必填项：{', '.join(sorted(missing))}")
    if provider == "resend":
        try:
            邮件渠道配置.从渠道配置(config)
        except ValidationError as exc:
            # 不返回校验器原始错误，避免密钥或邮箱通过错误响应泄露。
            raise HTTPException(status_code=400, detail="邮件配置无效，请检查密钥、发件地址、收件地址及回复地址；收件人最多 50 个，使用英文逗号分隔") from exc
    if provider in {"feishu", "dingtalk", "webhook"}:
        await _校验公开HTTPS地址(config["webhook_url"] if provider != "webhook" else config["url"])
    if provider == "ntfy":
        base = (config.get("server_url") or "https://ntfy.sh").rstrip("/")
        await _校验公开HTTPS地址(base)
        if not _NTFY_主题正则.match(config["topic"].strip()):
            raise HTTPException(status_code=400, detail="ntfy 主题名称无效，仅支持 1-64 位字母、数字、- 和 _")
        priority = (config.get("priority") or "").strip().lower()
        if priority and priority not in _NTFY_优先级:
            raise HTTPException(status_code=400, detail="ntfy 优先级仅支持 1-5 或 min/low/default/high/max")
    if provider == "webhook":
        method = config.get("method", "POST").upper()
        if method not in {"POST", "PUT", "PATCH", "GET"}:
            raise HTTPException(status_code=400, detail="通用 Webhook 仅支持 POST、PUT、PATCH 或 GET")
        try:
            headers = json.loads(config.get("headers", "{}"))
        except json.JSONDecodeError as exc:
            raise HTTPException(status_code=400, detail="Webhook 请求头必须是 JSON 对象") from exc
        if not isinstance(headers, dict) or any(not isinstance(key, str) or not isinstance(value, str) for key, value in headers.items()):
            raise HTTPException(status_code=400, detail="Webhook 请求头必须是字符串键值组成的 JSON 对象")
    if provider == "wxpusher":
        uids = [item.strip() for item in config.get("uids", "").split(",") if item.strip()]
        topic_ids = [item.strip() for item in config.get("topic_ids", "").split(",") if item.strip()]
        if not uids and not topic_ids:
            raise HTTPException(status_code=400, detail="WXPusher 至少需要填写 UID 或 Topic ID")
        if len(uids) > 2000 or len(topic_ids) > 5:
            raise HTTPException(status_code=400, detail="WXPusher 单次最多支持 2000 个 UID 或 5 个 Topic ID")
        if any(not item.isdecimal() or int(item) <= 0 for item in topic_ids):
            raise HTTPException(status_code=400, detail="WXPusher Topic ID 必须是正整数")



async def _校验公开HTTPS地址(url: str) -> None:
    parsed = urlsplit(url)
    if parsed.scheme != "https" or not parsed.hostname or parsed.username or parsed.password:
        raise HTTPException(status_code=400, detail="Webhook 地址必须是有效的 HTTPS URL")
    try:
        records = await asyncio.to_thread(socket.getaddrinfo, parsed.hostname, parsed.port or 443)
        addresses = {ip_address(item[4][0]) for item in records}
    except (OSError, ValueError) as exc:
        raise HTTPException(status_code=400, detail="Webhook 域名无法解析") from exc
    if not addresses or any(not address.is_global for address in addresses):
        raise HTTPException(status_code=400, detail="Webhook 地址不能指向内网或本机")


async def 列出渠道(db: AsyncSession) -> list[dict]:
    channels = (await db.execute(select(推送渠道).order_by(推送渠道.created_at))).scalars().all()
    return [
        {
            "id": item.id,
            "name": item.name,
            "provider": item.provider,
            "enabled": item.enabled,
            "has_config": bool(item.config_ciphertext),
            "created_at": item.created_at,
            "updated_at": item.updated_at,
        }
        for item in channels
    ]


async def 创建渠道(db: AsyncSession, body: 推送渠道创建) -> dict:
    await _校验渠道配置(body.provider, body.config)
    channel = 推送渠道(
        name=body.name,
        provider=body.provider,
        config_ciphertext=_加密配置(body.config),
        enabled=body.enabled,
    )
    db.add(channel)
    try:
        await db.flush()
    except IntegrityError as exc:
        raise HTTPException(status_code=409, detail="渠道名称已存在") from exc
    return {
        "id": channel.id,
        "name": channel.name,
        "provider": channel.provider,
        "enabled": channel.enabled,
        "has_config": True,
        "created_at": channel.created_at,
        "updated_at": channel.updated_at,
    }


async def 更新渠道(db: AsyncSession, channel_id: UUID, body: 推送渠道更新) -> dict:
    channel = await db.get(推送渠道, channel_id)
    if channel is None:
        raise HTTPException(status_code=404, detail="推送渠道不存在")
    if channel.provider == "phone":
        if body.name is not None and body.name != channel.name:
            raise HTTPException(status_code=409, detail="内置手机渠道不能重命名")
        if body.config is not None:
            raise HTTPException(status_code=400, detail="请通过手机推送设置修改接收设备和图标")
    if body.name is not None:
        channel.name = body.name
    if body.config is not None:
        config = body.config
        if channel.provider in {"wxpusher", "resend"}:
            config = {**_解密配置(channel.config_ciphertext), **config}
        await _校验渠道配置(channel.provider, config)
        channel.config_ciphertext = _加密配置(config)
    if body.enabled is not None:
        channel.enabled = body.enabled
    try:
        await db.flush()
    except IntegrityError as exc:
        raise HTTPException(status_code=409, detail="渠道名称已存在") from exc
    return {
        "id": channel.id,
        "name": channel.name,
        "provider": channel.provider,
        "enabled": channel.enabled,
        "has_config": bool(channel.config_ciphertext),
        "created_at": channel.created_at,
        "updated_at": channel.updated_at,
    }


async def 删除渠道(db: AsyncSession, channel_id: UUID) -> None:
    channel = await db.get(推送渠道, channel_id)
    if channel is None:
        raise HTTPException(status_code=404, detail="推送渠道不存在")
    if channel.provider == "phone":
        raise HTTPException(status_code=409, detail="内置手机渠道不能删除，如需停止推送请停用该渠道")
    tokens = (await db.execute(select(推送令牌))).scalars().all()
    for token in tokens:
        token.channel_ids = [item for item in token.channel_ids if item != str(channel_id)]
        token.default_channel_ids = [item for item in token.default_channel_ids if item != str(channel_id)]
        if not token.channel_ids:
            token.enabled = False
    # 删除最后一个指定渠道时关闭该待办的提醒，避免改投其他默认渠道。
    cid = str(channel_id)
    todos = await db.scalars(select(Todo).where(Todo.reminder_channel_ids.contains([cid])).with_for_update())
    for todo in todos:
        todo.reminder_channel_ids = [value for value in todo.reminder_channel_ids or [] if value != cid] or None
        if todo.reminder_channel_ids is None:
            todo.reminders = []
    defaults = await db.get(TodoReminderSettings, 1, with_for_update=True)
    if defaults and cid in defaults.config["channel_ids"]:
        ids = [value for value in defaults.config["channel_ids"] if value != cid]
        defaults.config = {**defaults.config, "channel_ids": ids}
    await db.delete(channel)


async def 测试渠道(db: AsyncSession, channel_id: UUID) -> 推送结果项:
    channel = await db.get(推送渠道, channel_id)
    if channel is None:
        raise HTTPException(status_code=404, detail="推送渠道不存在")
    results = await 按模式发送(
        db, [channel_id], "parallel", "FeatherNest 推送测试", "推送渠道配置测试成功。", source="渠道测试",
    )
    return results[0]


async def 列出令牌(db: AsyncSession) -> list[dict]:
    items = (await db.execute(select(推送令牌).order_by(推送令牌.created_at.desc()))).scalars().all()
    return [
        {
            "id": item.id,
            "name": item.name,
            "channel_ids": [UUID(value) for value in item.channel_ids],
            "default_channel_ids": [UUID(value) for value in item.default_channel_ids],
            "send_mode": item.send_mode,
            "default_content_type": item.default_content_type,
            "enabled": item.enabled,
            "last_used_at": item.last_used_at,
            "created_at": item.created_at,
        }
        for item in items
    ]


async def _校验令牌渠道(db: AsyncSession, channel_ids: list[UUID]) -> None:
    channels = (await db.execute(select(推送渠道).where(推送渠道.id.in_(channel_ids)))).scalars().all()
    if len(channels) != len(channel_ids):
        raise HTTPException(status_code=400, detail="包含不存在的推送渠道")
    if any(not channel.enabled for channel in channels):
        raise HTTPException(status_code=400, detail="不能选择已停用的推送渠道")


async def 创建令牌(db: AsyncSession, body: 推送令牌创建) -> dict:
    if not set(body.default_channel_ids).issubset(body.channel_ids):
        raise HTTPException(status_code=400, detail="默认渠道必须包含在允许渠道中")
    await _校验令牌渠道(db, body.channel_ids)
    token_value = f"fn_push_{secrets.token_urlsafe(32)}"
    token = 推送令牌(
        name=body.name,
        token_hash=hashlib.sha256(token_value.encode()).hexdigest(),
        channel_ids=[str(value) for value in body.channel_ids],
        default_channel_ids=[str(value) for value in body.default_channel_ids],
        send_mode=body.send_mode,
        default_content_type=body.default_content_type,
        enabled=True,
    )
    db.add(token)
    await db.flush()
    return {
        "id": token.id,
        "name": token.name,
        "channel_ids": body.channel_ids,
        "default_channel_ids": body.default_channel_ids,
        "send_mode": token.send_mode,
        "default_content_type": token.default_content_type,
        "enabled": token.enabled,
        "last_used_at": token.last_used_at,
        "created_at": token.created_at,
        "token": token_value,
    }


async def 更新令牌(db: AsyncSession, token_id: UUID, body: 推送令牌更新) -> None:
    token = await db.get(推送令牌, token_id)
    if token is None:
        raise HTTPException(status_code=404, detail="推送令牌不存在")
    if body.channel_ids is not None or body.default_channel_ids is not None:
        permitted = {str(value) for value in body.channel_ids} if body.channel_ids is not None else set(token.channel_ids)
        defaults = {str(value) for value in body.default_channel_ids} if body.default_channel_ids is not None else set(token.default_channel_ids)
        if not defaults.issubset(permitted):
            raise HTTPException(status_code=400, detail="默认渠道必须包含在允许渠道中")
    if body.channel_ids is not None:
        if {str(value) for value in body.channel_ids} != set(token.channel_ids):
            await _校验令牌渠道(db, body.channel_ids)
        token.channel_ids = [str(value) for value in body.channel_ids]
    if body.default_channel_ids is not None:
        token.default_channel_ids = [str(value) for value in body.default_channel_ids]
    if body.name is not None:
        token.name = body.name
    if body.send_mode is not None:
        token.send_mode = body.send_mode
    if body.default_content_type is not None:
        token.default_content_type = body.default_content_type
    if body.enabled is not None:
        token.enabled = body.enabled
    logger.info("推送令牌配置已更新 token_id=%s fields=%s", token.id, sorted(body.model_fields_set))


async def 重置令牌(db: AsyncSession, token_id: UUID) -> dict:
    token = await db.get(推送令牌, token_id)
    if token is None:
        raise HTTPException(status_code=404, detail="推送令牌不存在")
    token_value = f"fn_push_{secrets.token_urlsafe(32)}"
    token.token_hash = hashlib.sha256(token_value.encode()).hexdigest()
    token.last_used_at = None
    return {
        "id": token.id,
        "name": token.name,
        "channel_ids": [UUID(value) for value in token.channel_ids],
        "default_channel_ids": [UUID(value) for value in token.default_channel_ids],
        "send_mode": token.send_mode,
        "default_content_type": token.default_content_type,
        "enabled": token.enabled,
        "last_used_at": token.last_used_at,
        "created_at": token.created_at,
        "token": token_value,
    }


async def 删除令牌(db: AsyncSession, token_id: UUID) -> None:
    token = await db.get(推送令牌, token_id)
    if token is None:
        raise HTTPException(status_code=404, detail="推送令牌不存在")
    await db.delete(token)


async def 验证令牌(db: AsyncSession, token_value: str) -> 推送令牌:
    digest = hashlib.sha256(token_value.encode()).hexdigest()
    token = (await db.execute(select(推送令牌).where(推送令牌.token_hash == digest))).scalar_one_or_none()
    if token is None or not token.enabled:
        raise HTTPException(status_code=401, detail="推送令牌无效或已停用")
    token.last_used_at = utcnow()
    return token


async def 发送消息(db: AsyncSession, token: 推送令牌, body: 推送消息, *, source: str = "调用令牌") -> list[推送结果项]:
    channel_ids = body.channel_ids if body.channel_ids is not None else [UUID(value) for value in token.default_channel_ids]
    if not channel_ids:
        raise HTTPException(status_code=400, detail="令牌没有默认渠道，请先编辑令牌配置")
    content_type = body.content_type or cast(推送文本类型, token.default_content_type)
    permitted = set(token.channel_ids)
    requested = {str(item) for item in channel_ids}
    if not requested.issubset(permitted):
        raise HTTPException(status_code=403, detail="推送令牌无权使用请求中的渠道")
    logger.info("推送请求 token_id=%s default_channels=%s", token.id, body.channel_ids is None)
    return await 按模式发送(
        db, channel_ids, token.send_mode, body.title, body.content, content_type,
        icon=body.icon, source=source, token_id=token.id, token_name=token.name,
    )


async def 按模式发送(
    db: AsyncSession, channel_ids: list[UUID], mode: str, title: str, content: str,
    content_type: 推送文本类型 = "text", *, icon: 手机图标 | None = None,
    source: str, token_id: UUID | None = None, token_name: str | None = None, resend_of: UUID | None = None,
    history_id: UUID | None = None,
) -> list[推送结果项]:
    """按配置顺序返回尝试结果，串行模式在首次成功后停止。"""
    if not channel_ids:
        return []
    channels = (await db.execute(select(推送渠道).where(推送渠道.id.in_(channel_ids)))).scalars().all()
    by_id = {item.id: item for item in channels}
    record = 推送记录(
        title=title, content=content, content_type=content_type, icon=icon, send_mode=mode,
        source=source, token_id=token_id, token_name=token_name, resend_of=resend_of,
        channels=[{"id": str(cid), "name": by_id[cid].name if cid in by_id else ""} for cid in channel_ids],
    )
    if history_id is not None:
        record.id = history_id
    # 手机投递和订阅各用独立连接，发送前必须先提交正文。
    db.add(record)
    await db.commit()

    async def 尝试发送(channel_id: UUID) -> 推送结果项:
        channel = by_id.get(channel_id)
        if channel is None or (not channel.enabled and source != "渠道测试"):
            return 推送结果项(channel_id=channel_id, name=channel.name if channel else "", success=False, error="渠道不存在或已停用")
        try:
            return await _发送单渠道(channel, title, content, content_type, icon=icon, history_id=record.id)
        except Exception as exc:
            logger.error("推送渠道发送异常 channel_id=%s error_type=%s", channel_id, type(exc).__name__)
            return 推送结果项(channel_id=channel_id, name=channel.name, success=False, error="发送异常，请检查后端日志")

    results: list[推送结果项] = []
    if mode == "sequential":
        for channel_id in channel_ids:
            result = await 尝试发送(channel_id)
            results.append(result)
            if result.success:
                break
    else:
        results = await asyncio.gather(*(尝试发送(channel_id) for channel_id in channel_ids))
    record.results = [item.model_dump(mode="json") for item in results]
    record.finished_at = utcnow()
    await db.commit()
    logger.info("推送完成 history_id=%s mode=%s channels=%d attempted=%d succeeded=%d", record.id,
                mode, len(channel_ids), len(results), sum(item.success for item in results))
    return results


async def _发送单渠道(
    channel: 推送渠道, title: str, content: str, content_type: 推送文本类型 = "text", *, icon: 手机图标 | None = None,
    history_id: UUID | None = None,
) -> 推送结果项:
    config = _解密配置(channel.config_ciphertext)
    try:
        if channel.provider == "phone":
            if history_id is None:
                raise ValueError("手机推送缺少记录编号")
            accepted = await 发布手机消息(history_id, icon or config.get("icon", "bell"), config.get("send_mode", "parallel"))
            if not accepted:
                return 推送结果项(channel_id=channel.id, name=channel.name, success=False, error="没有可接收的手机或设备未及时确认")
            return 推送结果项(channel_id=channel.id, name=channel.name, success=True)
        if channel.provider == "resend":
            mail_config = 邮件渠道配置.从渠道配置(config)
            html = markdown.markdown(content) if content_type == "markdown" else content if content_type == "html" else None
            text = BeautifulSoup(html, "html.parser").get_text(separator="\n") if html else content
            # 纯图片或其他无可见文本的 HTML 仍提供可读的纯文本版本。
            body = 邮件发送请求(to=mail_config.to, subject=title, text=text.strip() or title, html=html)
            await 发送邮件(body, config=mail_config, idempotency_key=f"push/{channel.id}/{uuid4()}")
            logger.info("邮件推送已受理 channel_id=%s", channel.id)
            return 推送结果项(channel_id=channel.id, name=channel.name, success=True)
        async with httpx.AsyncClient(timeout=10, follow_redirects=False, trust_env=False) as client:
            response = await _构建请求(client, channel.provider, config, title, content, content_type)
        response.raise_for_status()
        payload = response.json() if response.content and channel.provider != "webhook" else {}
        if not isinstance(payload, dict):
            if channel.provider == "wxpusher":
                logger.warning(
                    "WXPusher 返回非对象响应 channel_id=%s status_code=%s",
                    channel.id,
                    response.status_code,
                )
                return 推送结果项(
                    channel_id=channel.id,
                    name=channel.name,
                    success=False,
                    error=f"WXPusher 返回了无法识别的响应格式（HTTP {response.status_code}）",
                )
            raise ValueError("推送平台返回了非对象响应")
        if not _响应成功(channel.provider, payload):
            if channel.provider == "wxpusher":
                code = payload.get("code", "未知")
                message = payload.get("msg") or payload.get("message")
                error = f"WXPusher 返回失败（code={code}）"
                if isinstance(message, str) and message:
                    error += f"：{message[:200]}"
                logger.warning("WXPusher 推送失败 channel_id=%s code=%s", channel.id, code)
                return 推送结果项(channel_id=channel.id, name=channel.name, success=False, error=error)
            raise ValueError("推送平台返回失败状态")
    except RedisError:
        logger.exception("手机推送入队失败 channel_id=%s", channel.id)
        return 推送结果项(channel_id=channel.id, name=channel.name, success=False, error="手机推送队列暂不可用")
    except 邮件发送错误 as exc:
        logger.warning("邮件推送失败 channel_id=%s status_code=%s", channel.id, exc.status_code)
        return 推送结果项(channel_id=channel.id, name=channel.name, success=False, error=str(exc))
    except httpx.ConnectError as exc:
        logger.warning("推送渠道连接失败 channel_id=%s provider=%s error_type=%s", channel.id, channel.provider, type(exc).__name__)
        return 推送结果项(channel_id=channel.id, name=channel.name, success=False, error="无法连接推送平台，请检查服务器网络或 DNS")
    except httpx.TimeoutException as exc:
        logger.warning("推送渠道请求超时 channel_id=%s provider=%s error_type=%s", channel.id, channel.provider, type(exc).__name__)
        return 推送结果项(channel_id=channel.id, name=channel.name, success=False, error="推送平台响应超时")
    except httpx.HTTPStatusError as exc:
        logger.warning(
            "推送平台返回 HTTP 错误 channel_id=%s provider=%s status_code=%s",
            channel.id,
            channel.provider,
            exc.response.status_code,
        )
        return 推送结果项(
            channel_id=channel.id,
            name=channel.name,
            success=False,
            error=f"推送平台返回 HTTP {exc.response.status_code}",
        )
    except json.JSONDecodeError:
        logger.warning(
            "推送平台返回无效 JSON channel_id=%s provider=%s status_code=%s",
            channel.id,
            channel.provider,
            response.status_code,
        )
        error = (
            f"WXPusher 返回了非 JSON 响应（HTTP {response.status_code}）"
            if channel.provider == "wxpusher"
            else "推送平台请求失败"
        )
        return 推送结果项(channel_id=channel.id, name=channel.name, success=False, error=error)
    except (httpx.HTTPError, ValueError, KeyError, TypeError, json.JSONDecodeError) as exc:
        logger.warning("推送渠道发送失败 channel_id=%s provider=%s error_type=%s", channel.id, channel.provider, type(exc).__name__)
        return 推送结果项(channel_id=channel.id, name=channel.name, success=False, error="推送平台请求失败")
    logger.info("推送发送成功 channel_id=%s provider=%s", channel.id, channel.provider)
    return 推送结果项(channel_id=channel.id, name=channel.name, success=True)


async def _构建请求(client: httpx.AsyncClient, provider: str, config: dict[str, str], title: str, content: str, content_type: 推送文本类型 = "text") -> httpx.Response:
    if (provider in {"bark", "feishu"} and content_type != "text") or (
        provider in {"serverchan", "wecom", "dingtalk"} and content_type == "html"
    ):
        html = markdown.markdown(content) if content_type == "markdown" else content
        content = BeautifulSoup(html, "html.parser").get_text(separator="\n")
    if provider == "bark":
        base = config.get("server_url", "https://api.day.app").rstrip("/")
        await _校验公开HTTPS地址(base)
        return await client.post(f"{base}/{quote(config['device_key'], safe='')}", json={"title": title, "body": content})
    if provider == "serverchan":
        return await client.post(f"https://sctapi.ftqq.com/{quote(config['send_key'], safe='')}.send", data={"title": title, "desp": content})
    if provider == "pushplus":
        return await client.post("https://www.pushplus.plus/send", json={"token": config["token"], "title": title, "content": content, "template": {"text": "txt", "markdown": "markdown", "html": "html"}[content_type]})
    if provider == "ntfy":
        base = (config.get("server_url") or "https://ntfy.sh").rstrip("/")
        await _校验公开HTTPS地址(base)
        topic = config["topic"].strip()
        body: dict[str, object] = {"topic": topic, "title": title, "message": content}
        if content_type == "markdown":
            body["markdown"] = True
        elif content_type == "html":
            body["message"] = BeautifulSoup(content, "html.parser").get_text(separator="\n").strip() or title
        priority = (config.get("priority") or "").strip().lower()
        if priority:
            body["priority"] = _NTFY_优先级[priority]
        tags = [item.strip() for item in (config.get("tags") or "").split(",") if item.strip()]
        if tags:
            body["tags"] = tags
        click = (config.get("click") or "").strip()
        if click:
            body["click"] = click
        headers = {}
        token = (config.get("token") or "").strip()
        if token:
            headers["Authorization"] = f"Bearer {token}"
        return await client.post(f"{base}/{quote(topic, safe='')}", json=body, headers=headers)
    if provider == "wxpusher":
        body = {
            "appToken": config["app_token"],
            "content": content,
            "summary": title[:100],
            "contentType": {"text": 1, "html": 2, "markdown": 3}[content_type],
        }
        uids = [item.strip() for item in config.get("uids", "").split(",") if item.strip()]
        topic_ids = [int(item.strip()) for item in config.get("topic_ids", "").split(",") if item.strip()]
        if uids:
            body["uids"] = uids
        if topic_ids:
            body["topicIds"] = topic_ids
        return await client.post("https://wxpusher.zjiecode.com/api/send/message", json=body)
    if provider == "wecom":
        url = f"https://qyapi.weixin.qq.com/cgi-bin/webhook/send?key={quote(config['key'], safe='')}"
        if content_type == "markdown":
            return await client.post(url, json={"msgtype": "markdown", "markdown": {"content": f"{title}\n{content}"}})
        return await client.post(url, json={"msgtype": "text", "text": {"content": f"{title}\n{content}"}})
    if provider == "feishu":
        await _校验公开HTTPS地址(config["webhook_url"])
        return await client.post(config["webhook_url"], json={"msg_type": "text", "content": {"text": f"{title}\n{content}"}})
    if provider == "dingtalk":
        url = config["webhook_url"]
        await _校验公开HTTPS地址(url)
        secret = config.get("secret", "")
        if secret:
            timestamp = str(int(time.time() * 1000))
            sign = base64.b64encode(hmac.new(secret.encode(), f"{timestamp}\n{secret}".encode(), hashlib.sha256).digest()).decode()
            parsed = urlsplit(url)
            query = dict(parse_qsl(parsed.query, keep_blank_values=True))
            query.update({"timestamp": timestamp, "sign": sign})
            url = urlunsplit((parsed.scheme, parsed.netloc, parsed.path, urlencode(query), parsed.fragment))
        if content_type == "markdown":
            return await client.post(url, json={"msgtype": "markdown", "markdown": {"title": title, "text": content}})
        return await client.post(url, json={"msgtype": "text", "text": {"content": f"{title}\n{content}"}})
    if provider == "webhook":
        url = config["url"]
        await _校验公开HTTPS地址(url)
        headers = json.loads(config.get("headers", "{}"))
        template = config.get("body_template", '{"title":"{{title}}","content":"{{content}}","content_type":"{{content_type}}"}')
        payload = template.replace("{{content_type}}", content_type).replace("{{title}}", json.dumps(title, ensure_ascii=False)[1:-1]).replace("{{content}}", json.dumps(content, ensure_ascii=False)[1:-1])
        return await client.request(config.get("method", "POST").upper(), url, content=payload, headers={"Content-Type": "application/json", **headers})
    raise ValueError("未知推送平台")


def _响应成功(provider: str, payload: dict) -> bool:
    if provider == "ntfy":
        return bool(payload.get("id"))
    if provider == "wxpusher":
        if payload.get("code") != 1000:
            return False
        data = payload.get("data")
        return data is None or (isinstance(data, list) and all(isinstance(item, dict) and item.get("code") == 1000 for item in data))
    if provider in {"serverchan", "pushplus"}:
        return str(payload.get("code")) in {"0", "200"}
    if provider in {"wecom", "dingtalk"}:
        return int(payload.get("errcode", 0)) == 0
    if provider == "feishu":
        return int(payload.get("code", 0)) == 0
    return True
