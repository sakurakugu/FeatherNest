"""人机验证服务。

支持 Cloudflare Turnstile、腾讯云验证码、阿里云验证码 2.0 三种方案，
可在后台管理页面切换（配置保存在数据库）；
留空时不启用，登录页也不会展示验证组件。
仅用于密码登录接口，服务端校验失败一律拒绝登录。
"""

from __future__ import annotations

from datetime import datetime, timezone
import hashlib
import hmac
import json
import logging
import secrets
import time
from typing import Any

from fastapi import HTTPException, Request, status

from app.core.http import 创建外部HTTP客户端
from app.modules.auth.settings_schemas import 认证运行配置

logger = logging.getLogger(__name__)

支持的验证方案 = ("turnstile", "tencent", "aliyun")
腾讯云验证码服务地址 = "https://captcha.tencentcloudapi.com"
腾讯云验证码版本 = "2018-07-24"
腾讯云验证码动作 = "DescribeCaptchaResult"
阿里云验证码版本 = "2023-03-05"
阿里云验证码动作 = "VerifyIntelligentCaptcha"
Turnstile校验地址 = "https://challenges.cloudflare.com/turnstile/v0/siteverify"


def 当前验证方案(配置: 认证运行配置) -> str:
    """返回当前生效的验证方案；未配置或缺少必要密钥时返回空字符串。"""
    provider = 配置.captcha_provider.strip().lower()
    if provider not in 支持的验证方案:
        return ""
    if provider == "turnstile":
        return provider if 配置.turnstile_site_key and 配置.turnstile_secret_key else ""
    if provider == "tencent":
        return (
            provider
            if 配置.tencent_captcha_app_id and 配置.tencent_captcha_app_secret_key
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


def 获取人机验证公开配置(配置: 认证运行配置) -> dict[str, str] | None:
    """返回可下发给登录页的公开验证配置，不包含任何服务端密钥。"""
    provider = 当前验证方案(配置)
    if not provider:
        return None
    if provider == "turnstile":
        return {"provider": "turnstile", "site_key": 配置.turnstile_site_key.strip()}
    if provider == "tencent":
        return {"provider": "tencent", "app_id": 配置.tencent_captcha_app_id.strip()}
    return {
        "provider": "aliyun",
        "scene_id": 配置.aliyun_captcha_scene_id.strip(),
        "prefix": 配置.aliyun_captcha_prefix.strip(),
    }


async def _校验Turnstile(token: str, remote_ip: str | None, 配置: 认证运行配置) -> bool:
    """向 Cloudflare 校验 Turnstile 令牌。"""
    payload = {"secret": 配置.turnstile_secret_key.strip(), "response": token}
    if remote_ip:
        payload["remoteip"] = remote_ip
    async with 创建外部HTTP客户端() as client:
        response = await client.post(Turnstile校验地址, data=payload)
    response.raise_for_status()
    data: Any = response.json()
    return bool(isinstance(data, dict) and data.get("success") is True)


def _计算腾讯云TC3签名(
    *,
    secret_id: str,
    secret_key: str,
    service: str,
    host: str,
    action: str,
    version: str,
    region: str,
    payload: str,
    timestamp: int,
) -> str:
    """计算腾讯云 API 3.0 的 TC3-HMAC-SHA256 Authorization 头。"""
    date = datetime.fromtimestamp(timestamp, tz=timezone.utc).strftime("%Y-%m-%d")
    content_type = "application/json; charset=utf-8"
    canonical_headers = f"content-type:{content_type}\nhost:{host}\n"
    signed_headers = "content-type;host"
    canonical_request = (
        f"POST\n/\n\n{canonical_headers}\n{signed_headers}\n"
        f"{hashlib.sha256(payload.encode('utf-8')).hexdigest()}"
    )
    credential_scope = f"{date}/{service}/tc3_request"
    string_to_sign = (
        f"TC3-HMAC-SHA256\n{timestamp}\n{credential_scope}\n"
        f"{hashlib.sha256(canonical_request.encode('utf-8')).hexdigest()}"
    )
    secret_date = hmac.new(
        f"TC3{secret_key}".encode("utf-8"), date.encode("utf-8"), hashlib.sha256
    ).digest()
    secret_service = hmac.new(secret_date, service.encode("utf-8"), hashlib.sha256).digest()
    secret_signing = hmac.new(secret_service, b"tc3_request", hashlib.sha256).digest()
    signature = hmac.new(secret_signing, string_to_sign.encode("utf-8"), hashlib.sha256).hexdigest()
    return (
        f"TC3-HMAC-SHA256 Credential={secret_id}/{credential_scope}, "
        f"SignedHeaders={signed_headers}, Signature={signature}"
    )


async def _校验腾讯云验证码(
    token: str,
    randstr: str | None,
    remote_ip: str | None,
    配置: 认证运行配置,
) -> bool:
    """调用腾讯云 DescribeCaptchaResult 校验票据。"""
    app_id = 配置.tencent_captcha_app_id.strip()
    app_secret_key = 配置.tencent_captcha_app_secret_key.strip()
    region = 配置.tencent_captcha_region.strip() or "ap-guangzhou"
    host = "captcha.tencentcloudapi.com"
    timestamp = int(time.time())
    body = {
        "CaptchaType": 9,
        "Ticket": token,
        "UserIp": remote_ip or "127.0.0.1",
        "Randstr": randstr or "",
        "CaptchaAppId": int(app_id) if app_id.isdigit() else app_id,
        "AppSecretKey": app_secret_key,
    }
    payload = json.dumps(body, separators=(",", ":"), ensure_ascii=False)
    authorization = _计算腾讯云TC3签名(
        secret_id=app_id,
        secret_key=app_secret_key,
        service="captcha",
        host=host,
        action=腾讯云验证码动作,
        version=腾讯云验证码版本,
        region=region,
        payload=payload,
        timestamp=timestamp,
    )
    headers = {
        "Authorization": authorization,
        "Content-Type": "application/json; charset=utf-8",
        "Host": host,
        "X-TC-Action": 腾讯云验证码动作,
        "X-TC-Timestamp": str(timestamp),
        "X-TC-Version": 腾讯云验证码版本,
        "X-TC-Region": region,
    }
    async with 创建外部HTTP客户端() as client:
        response = await client.post(
            腾讯云验证码服务地址, content=payload.encode("utf-8"), headers=headers
        )
    response.raise_for_status()
    data: Any = response.json()
    result = data.get("Response") if isinstance(data, dict) else None
    if not isinstance(result, dict):
        raise ValueError("腾讯云验证码响应格式异常")
    if "Error" in result:
        logger.warning("腾讯云验证码接口报错 code=%s", result["Error"].get("Code"))
        raise ValueError("腾讯云验证码接口报错")
    return int(result.get("CaptchaCode", -1)) == 1


def _计算阿里云ACS3签名(
    *,
    access_key_id: str,
    access_key_secret: str,
    host: str,
    action: str,
    version: str,
    payload: str,
    timestamp: str,
    nonce: str,
) -> str:
    """计算阿里云 OpenAPI V3 的 ACS3-HMAC-SHA256 Authorization 头。"""
    content_type = "application/json"
    payload_hash = hashlib.sha256(payload.encode("utf-8")).hexdigest()
    canonical_headers = (
        f"content-type:{content_type}\n"
        f"host:{host}\n"
        f"x-acs-action:{action}\n"
        f"x-acs-content-sha256:{payload_hash}\n"
        f"x-acs-date:{timestamp}\n"
        f"x-acs-signature-nonce:{nonce}\n"
        f"x-acs-version:{version}\n"
    )
    signed_headers = (
        "content-type;host;x-acs-action;x-acs-content-sha256;"
        "x-acs-date;x-acs-signature-nonce;x-acs-version"
    )
    canonical_request = (
        f"POST\n/\n\n{canonical_headers}\n{signed_headers}\n{payload_hash}"
    )
    string_to_sign = (
        f"ACS3-HMAC-SHA256\n{hashlib.sha256(canonical_request.encode('utf-8')).hexdigest()}"
    )
    signature = hmac.new(
        access_key_secret.encode("utf-8"), string_to_sign.encode("utf-8"), hashlib.sha256
    ).hexdigest()
    return (
        f"ACS3-HMAC-SHA256 Credential={access_key_id}, "
        f"SignedHeaders={signed_headers}, Signature={signature}"
    )


async def _校验阿里云验证码(token: str, 配置: 认证运行配置) -> bool:
    """调用阿里云 VerifyIntelligentCaptcha 校验验证码参数。"""
    host = 配置.aliyun_captcha_endpoint.strip() or "captcha.cn-shanghai.aliyuncs.com"
    timestamp = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    nonce = secrets.token_hex(16)
    body = {
        "CaptchaVerifyParam": token,
        "SceneId": 配置.aliyun_captcha_scene_id.strip(),
    }
    payload = json.dumps(body, separators=(",", ":"), ensure_ascii=False)
    access_key_id = 配置.aliyun_captcha_access_key_id.strip()
    access_key_secret = 配置.aliyun_captcha_access_key_secret.strip()
    authorization = _计算阿里云ACS3签名(
        access_key_id=access_key_id,
        access_key_secret=access_key_secret,
        host=host,
        action=阿里云验证码动作,
        version=阿里云验证码版本,
        payload=payload,
        timestamp=timestamp,
        nonce=nonce,
    )
    headers = {
        "Authorization": authorization,
        "Content-Type": "application/json",
        "Host": host,
        "x-acs-action": 阿里云验证码动作,
        "x-acs-version": 阿里云验证码版本,
        "x-acs-date": timestamp,
        "x-acs-signature-nonce": nonce,
        "x-acs-content-sha256": hashlib.sha256(payload.encode("utf-8")).hexdigest(),
    }
    async with 创建外部HTTP客户端() as client:
        response = await client.post(
            f"https://{host}/",
            content=payload.encode("utf-8"),
            headers=headers,
        )
    response.raise_for_status()
    data: Any = response.json()
    if not isinstance(data, dict):
        raise ValueError("阿里云验证码响应格式异常")
    result = data.get("Result")
    if not isinstance(result, dict):
        raise ValueError("阿里云验证码响应缺少 Result")
    return result.get("VerifyResult") is True


async def 校验人机验证(
    request: Request,
    *,
    captcha_token: str | None,
    captcha_randstr: str | None = None,
    配置: 认证运行配置,
) -> None:
    """按当前方案校验登录请求携带的人机验证凭证。

    未配置人机验证时直接放行；配置后任何缺失或失败都拒绝登录。
    """
    provider = 当前验证方案(配置)
    if not provider:
        return
    token = (captcha_token or "").strip()
    if not token:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="请先完成人机验证")
    remote_ip = request.client.host if request.client else None
    try:
        if provider == "turnstile":
            passed = await _校验Turnstile(token, remote_ip, 配置)
        elif provider == "tencent":
            passed = await _校验腾讯云验证码(token, captcha_randstr, remote_ip, 配置)
        else:
            passed = await _校验阿里云验证码(token, 配置)
    except Exception:  # noqa: BLE001 - 上游异常统一按验证服务不可用处理
        logger.exception("人机验证服务调用失败 provider=%s", provider)
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="人机验证服务暂不可用，请稍后重试",
        ) from None
    if not passed:
        logger.warning("人机验证未通过 provider=%s", provider)
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="人机验证未通过，请重试")
