"""认证扩展配置服务。

配置完全保存在 auth_settings 单行表中，未保存过的字段使用默认值，
不再从配置文件或环境变量读取，避免出现两套配置来源。
密钥字段使用由 AUTH_SECRET_KEY 派生的 Fernet 密钥加密后存储。
"""

from __future__ import annotations

import base64
import hashlib
import logging
from typing import Any

from cryptography.fernet import Fernet, InvalidToken
from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.auth.settings_model import 认证设置
from app.modules.auth.settings_schemas import 认证设置更新, 认证设置读取, 认证运行配置
from app.shared.kernel.config import settings

logger = logging.getLogger(__name__)

密钥字段对应关系 = {
    "turnstile_secret_key": "turnstile_secret_ciphertext",
    "tencent_captcha_app_secret_key": "tencent_captcha_app_secret_ciphertext",
    "aliyun_captcha_access_key_secret": "aliyun_captcha_access_key_secret_ciphertext",
    "oidc_client_secret": "oidc_client_secret_ciphertext",
}


def _密钥加密器() -> Fernet:
    """使用认证主密钥派生加密器。"""
    digest = hashlib.sha256(settings.AUTH_SECRET_KEY.encode("utf-8")).digest()
    return Fernet(base64.urlsafe_b64encode(digest))


def _加密(value: str) -> str:
    """加密明文密钥。"""
    return _密钥加密器().encrypt(value.encode()).decode()


def _解密(ciphertext: str) -> str:
    """解密密文，密文损坏时记录告警并按未配置处理。"""
    if not ciphertext:
        return ""
    try:
        return _密钥加密器().decrypt(ciphertext.encode()).decode()
    except InvalidToken:
        logger.warning("认证设置中的密钥无法解密，已按未配置处理")
        return ""


async def 读取认证设置行(db: AsyncSession) -> 认证设置 | None:
    """读取认证设置行（不自动创建）。"""
    result = await db.execute(select(认证设置).where(认证设置.id == 1))
    return result.scalar_one_or_none()


def 构建运行配置(row: 认证设置 | None) -> 认证运行配置:
    """把数据库行转换为运行时配置，未保存的字段使用模型默认值。"""
    数据: dict[str, Any] = {}
    if row is not None:
        for 字段 in 认证运行配置.model_fields:
            if 字段 in 密钥字段对应关系:
                continue
            库值 = getattr(row, 字段)
            if 库值 is not None:
                数据[字段] = 库值
        for 字段, 密文字段 in 密钥字段对应关系.items():
            if getattr(row, 密文字段) is not None:
                数据[字段] = _解密(getattr(row, 密文字段))
    return 认证运行配置(**数据)


async def 读取认证运行配置(db: AsyncSession) -> 认证运行配置:
    """读取当前生效的认证扩展配置。"""
    return 构建运行配置(await 读取认证设置行(db))


async def 读取认证设置(db: AsyncSession) -> 认证设置读取:
    """读取后台可见的认证配置（不含明文密钥）。"""
    row = await 读取认证设置行(db)
    配置 = 构建运行配置(row)
    数据 = 配置.model_dump()
    数据.pop("turnstile_secret_key")
    数据.pop("tencent_captcha_app_secret_key")
    数据.pop("aliyun_captcha_access_key_secret")
    数据.pop("oidc_client_secret")
    return 认证设置读取(
        **数据,
        has_turnstile_secret=bool(配置.turnstile_secret_key),
        has_tencent_captcha_app_secret=bool(配置.tencent_captcha_app_secret_key),
        has_aliyun_captcha_access_key_secret=bool(配置.aliyun_captcha_access_key_secret),
        has_oidc_client_secret=bool(配置.oidc_client_secret),
        captcha_ready=bool(_可用验证方案(配置)),
        oidc_ready=bool(
            配置.oidc_enabled
            and 配置.oidc_issuer
            and 配置.oidc_client_id
            and 配置.oidc_client_secret
        ),
        updated_at=row.updated_at if row is not None else None,
    )


def _可用验证方案(配置: 认证运行配置) -> str:
    """返回配置完整、可生效的验证方案。"""
    provider = 配置.captcha_provider.strip().lower()
    if provider == "turnstile":
        return provider if (配置.turnstile_site_key and 配置.turnstile_secret_key) else ""
    if provider == "tencent":
        return (
            provider
            if (配置.tencent_captcha_app_id and 配置.tencent_captcha_app_secret_key)
            else ""
        )
    if provider == "aliyun":
        required = (
            配置.aliyun_captcha_access_key_id,
            配置.aliyun_captcha_access_key_secret,
            配置.aliyun_captcha_scene_id,
            配置.aliyun_captcha_prefix,
        )
        return provider if all(required) else ""
    return ""


def _校验配置(配置: 认证运行配置) -> 认证运行配置:
    """校验保存后的配置是否完整可用。"""
    provider = 配置.captcha_provider.strip().lower()
    配置.captcha_provider = provider
    if provider == "turnstile":
        if not 配置.turnstile_site_key or not 配置.turnstile_secret_key:
            raise HTTPException(400, "启用 Turnstile 需要填写 Site Key 与 Secret Key")
    elif provider == "tencent":
        if not 配置.tencent_captcha_app_id or not 配置.tencent_captcha_app_secret_key:
            raise HTTPException(400, "启用腾讯云验证码需要填写 CaptchaAppId 与 AppSecretKey")
        配置.tencent_captcha_region = 配置.tencent_captcha_region.strip() or "ap-guangzhou"
    elif provider == "aliyun":
        required = (
            配置.aliyun_captcha_access_key_id,
            配置.aliyun_captcha_access_key_secret,
            配置.aliyun_captcha_scene_id,
            配置.aliyun_captcha_prefix,
        )
        if not all(required):
            raise HTTPException(
                400, "启用阿里云验证码需要填写 AccessKey、SceneId 与 Prefix"
            )
        配置.aliyun_captcha_endpoint = (
            配置.aliyun_captcha_endpoint.strip() or "captcha.cn-shanghai.aliyuncs.com"
        )
    elif provider:
        raise HTTPException(400, "CAPTCHA_PROVIDER 只能为空、turnstile、tencent 或 aliyun")

    配置.oidc_issuer = 配置.oidc_issuer.strip().rstrip("/")
    配置.oidc_client_id = 配置.oidc_client_id.strip()
    配置.oidc_client_secret = 配置.oidc_client_secret.strip()
    if 配置.oidc_enabled:
        if not (配置.oidc_issuer and 配置.oidc_client_id and 配置.oidc_client_secret):
            raise HTTPException(400, "启用 OIDC 需要同时填写 Issuer、Client ID 与 Client Secret")
        if not 配置.oidc_issuer.startswith(("http://", "https://")):
            raise HTTPException(400, "OIDC Issuer 必须是完整的 http(s) 地址")
    配置.oidc_scopes = 配置.oidc_scopes.strip() or "openid profile email"
    配置.oidc_provider_name = 配置.oidc_provider_name.strip() or "统一身份认证"
    配置.oidc_redirect_path = 配置.oidc_redirect_path.strip() or "/"
    if not 配置.oidc_redirect_path.startswith("/") or 配置.oidc_redirect_path.startswith("//"):
        raise HTTPException(400, "OIDC 登录成功跳转路径必须是站内相对路径")
    return 配置


def _应用保存值(行: 认证设置, body: 认证设置更新) -> None:
    """把请求数据写入配置行；密钥字段按 None=沿用、空串=清除处理。"""
    for 字段 in 认证设置更新.model_fields:
        if 字段 in 密钥字段对应关系:
            continue
        setattr(行, 字段, getattr(body, 字段))
    for 字段, 密文字段 in 密钥字段对应关系.items():
        新值 = getattr(body, 字段)
        if 新值 is None:
            continue
        清理后 = 新值.strip()
        setattr(行, 密文字段, "" if not 清理后 else _加密(清理后))


async def 更新认证设置(db: AsyncSession, body: 认证设置更新) -> 认证设置读取:
    """保存认证扩展配置并返回最新配置。"""
    row = await 读取认证设置行(db)
    if row is None:
        await db.execute(
            insert(认证设置).values(id=1).on_conflict_do_nothing(index_elements=["id"])
        )
        row = await 读取认证设置行(db)
    assert row is not None
    _应用保存值(row, body)
    # 用更新后的配置行模拟新配置，再进行完整性校验
    模拟 = 构建运行配置(row)
    _校验配置(模拟)
    for 字段 in 认证运行配置.model_fields:
        if 字段 in 密钥字段对应关系:
            continue
        setattr(row, 字段, getattr(模拟, 字段))
    await db.flush()
    logger.info(
        "认证扩展配置已保存 captcha_provider=%s oidc_enabled=%s",
        模拟.captcha_provider,
        模拟.oidc_enabled,
    )
    return await 读取认证设置(db)
