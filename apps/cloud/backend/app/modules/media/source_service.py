"""文娱外部数据源配置读写与连通性测试。"""

from __future__ import annotations

import base64
from dataclasses import replace
import hashlib
import logging
import time

from cryptography.fernet import Fernet, InvalidToken
from fastapi import HTTPException
import httpx
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.integrations.media_sources.config import 文娱数据源运行时配置
from app.modules.media.source_models import 文娱数据源设置
from app.modules.media.source_schemas import (
    文娱数据源设置信息,
    文娱数据源设置更新,
    文娱数据源测试结果,
    文娱数据源测试请求,
)
from app.shared.db.timestamps import utcnow

logger = logging.getLogger(__name__)

可测试数据源 = {"tmdb", "rawg", "igdb"}
默认可测试UA = "feathernest/1.0"


def _加密器() -> Fernet:
    """使用认证主密钥派生的 Fernet 加密器。"""
    digest = hashlib.sha256(settings.AUTH_SECRET_KEY.encode("utf-8")).digest()
    return Fernet(base64.urlsafe_b64encode(digest))


def _加密文本(value: str) -> str:
    """加密凭据文本。"""
    return _加密器().encrypt(value.encode("utf-8")).decode("ascii")


def _尝试解密(ciphertext: str | None) -> str:
    """解密凭据；主密钥变化时降级为空并记录错误，避免外部请求整体不可用。"""
    if not ciphertext:
        return ""
    try:
        return _加密器().decrypt(ciphertext.encode("ascii")).decode("utf-8")
    except (InvalidToken, ValueError):
        logger.error("文娱数据源凭据解密失败，请在后台重新保存")
        return ""


async def _读取记录(db: AsyncSession) -> 文娱数据源设置:
    """读取单行配置，不存在时创建默认记录。"""
    record = await db.get(文娱数据源设置, 1)
    if record is not None:
        return record

    record = 文娱数据源设置(id=1)
    db.add(record)
    try:
        await db.commit()
    except IntegrityError:
        # 多 worker 首次同时读取时由主键兜底，回滚后重读已有记录。
        await db.rollback()
        record = await db.get(文娱数据源设置, 1)
        if record is None:
            raise
    else:
        await db.refresh(record)
    return record


def 构建运行时配置(record: 文娱数据源设置) -> 文娱数据源运行时配置:
    """将数据库记录转换为外部数据源运行时配置。"""
    return 文娱数据源运行时配置(
        tmdb_enabled=record.tmdb_enabled,
        tmdb_token=_尝试解密(record.tmdb_token_ciphertext),
        rawg_enabled=record.rawg_enabled,
        rawg_api_key=_尝试解密(record.rawg_api_key_ciphertext),
        igdb_enabled=record.igdb_enabled,
        igdb_client_id=(record.igdb_client_id or "").strip(),
        igdb_access_token=_尝试解密(record.igdb_access_token_ciphertext),
        proxy_url=(record.proxy_url or "").strip(),
        request_timeout_seconds=float(record.request_timeout_seconds),
        image_max_bytes=int(record.image_max_bytes),
        cache_ttl_seconds=int(record.cache_ttl_seconds),
        version=record.updated_at.isoformat() if record.updated_at else "",
    )


def 构建设置信息(record: 文娱数据源设置) -> 文娱数据源设置信息:
    """构造只暴露配置状态的响应。"""
    return 文娱数据源设置信息(
        tmdb_enabled=record.tmdb_enabled,
        tmdb_configured=bool(record.tmdb_token_ciphertext),
        tmdb_token_updated_at=record.tmdb_token_updated_at,
        rawg_enabled=record.rawg_enabled,
        rawg_configured=bool(record.rawg_api_key_ciphertext),
        rawg_api_key_updated_at=record.rawg_api_key_updated_at,
        igdb_enabled=record.igdb_enabled,
        igdb_client_id=record.igdb_client_id or "",
        igdb_configured=bool(
            (record.igdb_client_id or "").strip() and record.igdb_access_token_ciphertext
        ),
        igdb_access_token_updated_at=record.igdb_access_token_updated_at,
        proxy_url=record.proxy_url or "",
        request_timeout_seconds=float(record.request_timeout_seconds),
        image_max_bytes=int(record.image_max_bytes),
        cache_ttl_seconds=int(record.cache_ttl_seconds),
        updated_at=record.updated_at,
    )


async def 读取文娱数据源运行时配置(db: AsyncSession) -> 文娱数据源运行时配置:
    """读取并解密运行时配置。"""
    return 构建运行时配置(await _读取记录(db))


async def 读取文娱数据源设置信息(db: AsyncSession) -> 文娱数据源设置信息:
    """读取后台展示用配置状态。"""
    return 构建设置信息(await _读取记录(db))


async def 更新文娱数据源设置(
    db: AsyncSession,
    body: 文娱数据源设置更新,
) -> 文娱数据源设置信息:
    """更新配置；凭据留空表示清除，未提供表示保持不变。"""
    record = await _读取记录(db)

    for field in (
        "tmdb_enabled",
        "rawg_enabled",
        "igdb_enabled",
        "request_timeout_seconds",
        "image_max_bytes",
        "cache_ttl_seconds",
    ):
        value = getattr(body, field)
        if value is not None:
            setattr(record, field, value)

    if body.igdb_client_id is not None:
        record.igdb_client_id = body.igdb_client_id.strip()
    if body.proxy_url is not None:
        record.proxy_url = body.proxy_url.strip()

    for input_field, ciphertext_field, updated_field in (
        ("tmdb_token", "tmdb_token_ciphertext", "tmdb_token_updated_at"),
        ("rawg_api_key", "rawg_api_key_ciphertext", "rawg_api_key_updated_at"),
        ("igdb_access_token", "igdb_access_token_ciphertext", "igdb_access_token_updated_at"),
    ):
        value = getattr(body, input_field)
        if value is None:
            continue
        normalized = value.strip()
        if normalized:
            setattr(record, ciphertext_field, _加密文本(normalized))
            setattr(record, updated_field, utcnow())
        else:
            setattr(record, ciphertext_field, None)
            setattr(record, updated_field, None)

    await db.commit()
    await db.refresh(record)
    logger.info(
        "文娱数据源配置已更新 tmdb=%s rawg=%s igdb=%s proxy=%s",
        record.tmdb_enabled,
        record.rawg_enabled,
        record.igdb_enabled,
        bool(record.proxy_url),
    )
    return 构建设置信息(record)


def _应用测试参数(
    config: 文娱数据源运行时配置,
    body: 文娱数据源测试请求,
) -> 文娱数据源运行时配置:
    """把页面上尚未保存的参数合并进测试配置。"""
    updates: dict[str, object] = {}
    if body.tmdb_token and body.tmdb_token.strip():
        updates["tmdb_token"] = body.tmdb_token.strip()
    if body.rawg_api_key and body.rawg_api_key.strip():
        updates["rawg_api_key"] = body.rawg_api_key.strip()
    if body.igdb_client_id is not None:
        updates["igdb_client_id"] = body.igdb_client_id.strip()
    if body.igdb_access_token and body.igdb_access_token.strip():
        updates["igdb_access_token"] = body.igdb_access_token.strip()
    if body.proxy_url is not None:
        updates["proxy_url"] = body.proxy_url.strip()
    if body.request_timeout_seconds is not None:
        updates["request_timeout_seconds"] = body.request_timeout_seconds
    return replace(config, **updates)


async def _测试TMDB(client: httpx.AsyncClient, token: str) -> None:
    """请求 TMDB 配置接口验证 Token。"""
    response = await client.get(
        "https://api.themoviedb.org/3/configuration",
        headers={"Authorization": f"Bearer {token}"},
    )
    response.raise_for_status()


async def _测试RAWG(client: httpx.AsyncClient, api_key: str) -> None:
    """请求 RAWG 游戏列表验证 Key。"""
    response = await client.get(
        "https://api.rawg.io/api/games",
        params={"key": api_key, "page_size": 1},
    )
    response.raise_for_status()


async def _测试IGDB(client: httpx.AsyncClient, client_id: str, access_token: str) -> None:
    """请求 IGDB 游戏列表验证 Twitch 凭据。"""
    response = await client.post(
        "https://api.igdb.com/v4/games",
        content="fields id; limit 1;",
        headers={
            "Client-ID": client_id,
            "Authorization": f"Bearer {access_token}",
            "Accept": "application/json",
        },
    )
    response.raise_for_status()


async def 测试文娱数据源(
    db: AsyncSession,
    provider: str,
    body: 文娱数据源测试请求,
) -> 文娱数据源测试结果:
    """使用已保存配置或页面临时参数测试单个数据源。"""
    normalized = provider.strip().lower()
    if normalized not in 可测试数据源:
        raise HTTPException(status_code=404, detail="不支持的外部数据源")

    config = _应用测试参数(构建运行时配置(await _读取记录(db)), body)
    if normalized == "tmdb" and not config.tmdb_token:
        return 文娱数据源测试结果(
            provider=normalized,
            ok=False,
            message="请先填写 API Read Access Token",
            latency_ms=0,
        )
    if normalized == "rawg" and not config.rawg_api_key:
        return 文娱数据源测试结果(
            provider=normalized,
            ok=False,
            message="请先填写 RAWG API Key",
            latency_ms=0,
        )
    if normalized == "igdb" and not (config.igdb_client_id and config.igdb_access_token):
        return 文娱数据源测试结果(
            provider=normalized,
            ok=False,
            message="请先填写 Client ID 和 Access Token",
            latency_ms=0,
        )

    start = time.perf_counter()
    ok = False
    message = "连接成功"
    try:
        async with httpx.AsyncClient(
            timeout=httpx.Timeout(config.request_timeout_seconds),
            proxy=config.proxy_url or None,
            trust_env=False,
            follow_redirects=True,
            headers={"User-Agent": 默认可测试UA},
        ) as client:
            if normalized == "tmdb":
                await _测试TMDB(client, config.tmdb_token)
            elif normalized == "rawg":
                await _测试RAWG(client, config.rawg_api_key)
            else:
                await _测试IGDB(client, config.igdb_client_id, config.igdb_access_token)
        ok = True
    except httpx.HTTPStatusError as exc:
        status_code = exc.response.status_code
        if status_code in {401, 403}:
            message = f"HTTP {status_code} · 凭据无效或权限不足"
        elif status_code == 404:
            message = "HTTP 404 · 接口地址不可用"
        elif status_code == 429:
            message = "HTTP 429 · 请求过于频繁，请稍后再试"
        else:
            message = f"HTTP {status_code} · 接口返回异常"
    except httpx.RequestError:
        message = "连接失败，请检查代理和网络"
        logger.warning("文娱数据源测试连接失败 provider=%s", normalized, exc_info=True)
    except Exception:
        message = "测试失败，请稍后重试"
        logger.exception("文娱数据源测试出现未知错误 provider=%s", normalized)

    latency_ms = int((time.perf_counter() - start) * 1000)
    logger.info(
        "文娱数据源连通性测试完成 provider=%s ok=%s latency_ms=%s",
        normalized,
        ok,
        latency_ms,
    )
    return 文娱数据源测试结果(
        provider=normalized,
        ok=ok,
        message=message,
        latency_ms=latency_ms,
    )
