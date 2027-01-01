"""通用 OIDC SSO 登录。

通过后台管理页面配置任意符合 OpenID Connect Discovery 的
身份提供方（Keycloak、Authentik、自建 IdP 等），授权码 + PKCE 流程完成后
绑定并登录站内唯一用户。
"""

from __future__ import annotations

import base64
import hashlib
import json
import logging
import secrets
import time
from typing import Any
from urllib.parse import urlencode

import jwt
from fastapi import Request, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.http import 创建外部HTTP客户端
from app.core.redis import get_redis, 项目键
from app.modules.auth.settings_schemas import 认证运行配置
from app.modules.auth.settings_service import 读取认证运行配置
from app.modules.users.models import 用户

logger = logging.getLogger(__name__)

OIDC状态键前缀 = 项目键("oidc:state:")
OIDC状态有效期秒数 = 600
OIDC发现缓存秒数 = 3600
发现文档缓存: dict[str, tuple[float, dict[str, Any]]] = {}
JWKS缓存: dict[str, tuple[float, dict[str, Any]]] = {}


class OIDC错误(Exception):
    """可向用户展示的 OIDC 登录错误。"""

    def __init__(self, message: str, status_code: int = status.HTTP_400_BAD_REQUEST):
        super().__init__(message)
        self.message = message
        self.status_code = status_code


def 是否启用OIDC(配置: 认证运行配置) -> bool:
    """OIDC 是否已开启且完成基本配置。"""
    return bool(
        配置.oidc_enabled
        and 配置.oidc_issuer.strip()
        and 配置.oidc_client_id.strip()
        and 配置.oidc_client_secret.strip()
    )


def 获取OIDC公开配置(配置: 认证运行配置) -> dict[str, str] | None:
    """返回登录页需要的 OIDC 公开信息。"""
    if not 是否启用OIDC(配置):
        return None
    return {"provider_name": 配置.oidc_provider_name.strip() or "统一身份认证"}


def _清理缓存(cache: dict[str, tuple[float, dict[str, Any]]], key: str) -> None:
    """清理超时缓存项，避免多 Issuer 或轮换密钥后占用内存。"""
    now = time.time()
    stale = [item for item, (expire_at, _) in cache.items() if expire_at <= now]
    for item in stale:
        cache.pop(item, None)
    if key in cache:
        cache.pop(key, None)


async def _获取JSON(url: str) -> dict[str, Any]:
    """请求外部 JSON 文档。"""
    try:
        async with 创建外部HTTP客户端(timeout=10.0) as client:
            response = await client.get(url)
    except Exception as exc:  # noqa: BLE001 - 统一转成 OIDC 错误
        logger.warning("OIDC 请求失败 url=%s err=%s", url, type(exc).__name__)
        raise OIDC错误("身份提供方连接失败，请稍后重试", status.HTTP_502_BAD_GATEWAY) from exc
    if not response.is_success:
        logger.warning("OIDC 请求返回异常状态 url=%s status=%s", url, response.status_code)
        raise OIDC错误("身份提供方返回异常，请检查 OIDC 配置", status.HTTP_502_BAD_GATEWAY)
    try:
        data: Any = response.json()
    except ValueError as exc:
        raise OIDC错误("身份提供方响应不是合法 JSON", status.HTTP_502_BAD_GATEWAY) from exc
    if not isinstance(data, dict):
        raise OIDC错误("身份提供方响应格式异常", status.HTTP_502_BAD_GATEWAY)
    return data


async def 获取OIDC发现文档(配置: 认证运行配置) -> dict[str, Any]:
    """读取并缓存 OIDC Discovery 文档。"""
    issuer = 配置.oidc_issuer.strip().rstrip("/")
    cached = 发现文档缓存.get(issuer)
    if cached and cached[0] > time.time():
        return cached[1]
    _清理缓存(发现文档缓存, issuer)
    document = await _获取JSON(f"{issuer}/.well-known/openid-configuration")
    required = ("authorization_endpoint", "token_endpoint", "issuer", "jwks_uri")
    if any(not isinstance(document.get(field), str) for field in required):
        raise OIDC错误("OIDC 发现文档缺少必要字段，请检查 Issuer 配置", status.HTTP_502_BAD_GATEWAY)
    if str(document["issuer"]).rstrip("/") != issuer:
        raise OIDC错误("OIDC 发现文档的 Issuer 与配置不一致", status.HTTP_502_BAD_GATEWAY)
    发现文档缓存[issuer] = (time.time() + OIDC发现缓存秒数, document)
    return document


async def 获取JWKS(jwks_uri: str) -> dict[str, Any]:
    """读取并缓存身份提供方公钥集合。"""
    cached = JWKS缓存.get(jwks_uri)
    if cached and cached[0] > time.time():
        return cached[1]
    _清理缓存(JWKS缓存, jwks_uri)
    data = await _获取JSON(jwks_uri)
    if not isinstance(data.get("keys"), list):
        raise OIDC错误("OIDC 公钥集合格式异常", status.HTTP_502_BAD_GATEWAY)
    JWKS缓存[jwks_uri] = (time.time() + OIDC发现缓存秒数, data)
    return data


def _生成PKCE() -> tuple[str, str]:
    """生成 PKCE code_verifier 与 S256 code_challenge。"""
    verifier = secrets.token_urlsafe(64)
    digest = hashlib.sha256(verifier.encode("ascii")).digest()
    challenge = base64.urlsafe_b64encode(digest).rstrip(b"=").decode("ascii")
    return verifier, challenge


def 解析回调地址(request: Request, 配置: 认证运行配置) -> str:
    """确定 OIDC 回调地址，优先使用显式配置。"""
    configured = 配置.oidc_redirect_uri.strip()
    if configured:
        return configured
    base = str(request.base_url).rstrip("/")
    return f"{base}/api/v1/auth/oidc/callback"


def _校验跳转路径(value: str | None, 配置: 认证运行配置) -> str:
    """只允许站内相对路径，避免开放重定向。"""
    默认值 = 配置.oidc_redirect_path.strip() or "/"
    if not value or not value.startswith("/") or value.startswith("//"):
        return 默认值
    return value


async def 构建OIDC授权地址(
    db: AsyncSession,
    request: Request,
    redirect_path: str | None = None,
) -> str:
    """生成带 state、nonce、PKCE 的授权地址。"""
    配置 = await 读取认证运行配置(db)
    if not 是否启用OIDC(配置):
        raise OIDC错误("OIDC 登录未启用", status.HTTP_404_NOT_FOUND)
    document = await 获取OIDC发现文档(配置)
    state = secrets.token_urlsafe(32)
    nonce = secrets.token_urlsafe(32)
    verifier, challenge = _生成PKCE()
    redirect_uri = 解析回调地址(request, 配置)
    redis = await get_redis()
    payload = json.dumps(
        {
            "nonce": nonce,
            "code_verifier": verifier,
            "redirect_uri": redirect_uri,
            "redirect_path": _校验跳转路径(redirect_path, 配置),
        },
        ensure_ascii=True,
    )
    await redis.setex(f"{OIDC状态键前缀}{state}", OIDC状态有效期秒数, payload)
    scopes = 配置.oidc_scopes.strip() or "openid profile email"
    params = {
        "response_type": "code",
        "client_id": 配置.oidc_client_id.strip(),
        "redirect_uri": redirect_uri,
        "scope": scopes if "openid" in scopes.split() else f"openid {scopes}",
        "state": state,
        "nonce": nonce,
        "code_challenge": challenge,
        "code_challenge_method": "S256",
    }
    endpoint = str(document["authorization_endpoint"])
    separator = "&" if "?" in endpoint else "?"
    return f"{endpoint}{separator}{urlencode(params)}"


async def _取出并删除状态(state: str) -> dict[str, Any]:
    """一次性读取授权状态。"""
    redis = await get_redis()
    key = f"{OIDC状态键前缀}{state}"
    payload = await redis.get(key)
    await redis.delete(key)
    if not isinstance(payload, str) or not payload:
        raise OIDC错误("登录状态已失效，请重新发起登录")
    try:
        data: Any = json.loads(payload)
    except json.JSONDecodeError as exc:
        raise OIDC错误("登录状态数据异常，请重新发起登录") from exc
    if not isinstance(data, dict) or not data.get("code_verifier") or not data.get("nonce"):
        raise OIDC错误("登录状态数据不完整，请重新发起登录")
    return data


async def _交换令牌(
    document: dict[str, Any],
    code: str,
    state_data: dict[str, Any],
    配置: 认证运行配置,
) -> str:
    """用授权码交换 ID Token。"""
    token_endpoint = str(document["token_endpoint"])
    client_id = 配置.oidc_client_id.strip()
    client_secret = 配置.oidc_client_secret.strip()
    form = {
        "grant_type": "authorization_code",
        "code": code,
        "redirect_uri": str(state_data.get("redirect_uri") or ""),
        "code_verifier": str(state_data["code_verifier"]),
    }
    auth: tuple[str, str] | None = None
    supported = document.get("token_endpoint_auth_methods_supported")
    if isinstance(supported, list) and "client_secret_basic" in supported and "client_secret_post" not in supported:
        auth = (client_id, client_secret)
    else:
        form["client_id"] = client_id
        form["client_secret"] = client_secret
    try:
        async with 创建外部HTTP客户端(timeout=10.0) as client:
            response = await client.post(token_endpoint, data=form, auth=auth)
    except Exception as exc:  # noqa: BLE001
        logger.warning("OIDC 令牌请求失败 err=%s", type(exc).__name__)
        raise OIDC错误("身份提供方令牌接口连接失败", status.HTTP_502_BAD_GATEWAY) from exc
    if not response.is_success:
        logger.warning("OIDC 令牌接口拒绝请求 status=%s", response.status_code)
        raise OIDC错误("身份提供方拒绝令牌请求，请检查客户端配置与回调地址")
    try:
        data: Any = response.json()
    except ValueError as exc:
        raise OIDC错误("身份提供方令牌响应格式异常", status.HTTP_502_BAD_GATEWAY) from exc
    id_token = data.get("id_token") if isinstance(data, dict) else None
    if not isinstance(id_token, str) or not id_token:
        raise OIDC错误("身份提供方未返回 ID Token", status.HTTP_502_BAD_GATEWAY)
    return id_token


def _构造验签密钥(jwks: dict[str, Any], kid: str | None, alg: str) -> Any:
    """从 JWKS 中挑选匹配的验签公钥。"""
    keys = jwks.get("keys") if isinstance(jwks, dict) else None
    if not isinstance(keys, list):
        raise OIDC错误("OIDC 公钥集合格式异常", status.HTTP_502_BAD_GATEWAY)
    candidates = [item for item in keys if isinstance(item, dict)]
    if kid:
        matched = [item for item in candidates if item.get("kid") == kid]
        candidates = matched or candidates
    for key_data in candidates:
        if key_data.get("use") not in (None, "sig"):
            continue
        try:
            key = jwt.PyJWK(key_data, algorithm=alg).key
            return key
        except Exception:  # noqa: BLE001 - 跳过不支持的密钥类型
            continue
    raise OIDC错误("未找到匹配的 ID Token 验签公钥", status.HTTP_502_BAD_GATEWAY)


async def _解析并校验IDToken(
    document: dict[str, Any],
    id_token: str,
    nonce: str,
    配置: 认证运行配置,
) -> dict[str, Any]:
    """校验 ID Token 签名、签发方、受众、有效期与 nonce。"""
    try:
        header: Any = jwt.get_unverified_header(id_token)
    except jwt.InvalidTokenError as exc:
        raise OIDC错误("ID Token 格式不正确") from exc
    alg = header.get("alg") if isinstance(header, dict) else None
    if not isinstance(alg, str) or alg.lower() == "none":
        raise OIDC错误("ID Token 签名算法不受支持")
    jwks = await 获取JWKS(str(document["jwks_uri"]))
    key = _构造验签密钥(jwks, header.get("kid") if isinstance(header, dict) else None, alg)
    try:
        claims = jwt.decode(
            id_token,
            key=key,
            algorithms=[alg],
            audience=配置.oidc_client_id.strip(),
            issuer=配置.oidc_issuer.strip().rstrip("/"),
            options={"require": ["sub", "exp", "iat"]},
        )
    except jwt.PyJWTError as exc:
        logger.warning("OIDC ID Token 校验失败 err=%s", type(exc).__name__)
        raise OIDC错误("ID Token 校验失败，请重新登录") from exc
    token_nonce = claims.get("nonce")
    if not isinstance(token_nonce, str) or not secrets.compare_digest(token_nonce, nonce):
        raise OIDC错误("ID Token nonce 校验失败，请重新登录")
    return claims


def _解析名单(value: str) -> set[str]:
    """解析逗号分隔的白名单配置。"""
    return {item.strip().lower() for item in value.split(",") if item.strip()}


def 校验OIDC登录权限(
    user: 用户,
    issuer: str,
    subject: str,
    email: str | None,
    配置: 认证运行配置,
) -> None:
    """判断 OIDC 身份是否允许登录当前唯一用户并完成绑定。"""
    绑定主体 = (user.oidc_subject or "").strip()
    绑定签发方 = (user.oidc_issuer or "").strip().rstrip("/")
    if 绑定主体:
        if 绑定主体 != subject or (绑定签发方 and 绑定签发方 != issuer):
            raise OIDC错误("该身份已被其他账号绑定，无法登录", status.HTTP_403_FORBIDDEN)
        return
    allowed_subjects = _解析名单(配置.oidc_allowed_subjects)
    allowed_emails = _解析名单(配置.oidc_allowed_emails)
    if allowed_subjects or allowed_emails:
        邮箱匹配 = bool(email and email.lower() in allowed_emails)
        主体匹配 = subject.lower() in allowed_subjects
        if not (邮箱匹配 or 主体匹配):
            raise OIDC错误("当前 OIDC 身份不在允许登录的白名单中", status.HTTP_403_FORBIDDEN)


async def 处理OIDC回调(db: AsyncSession, request: Request, code: str, state: str) -> str:
    """处理 OIDC 授权回调，返回登录成功后的站内跳转路径。"""
    配置 = await 读取认证运行配置(db)
    if not 是否启用OIDC(配置):
        raise OIDC错误("OIDC 登录未启用", status.HTTP_404_NOT_FOUND)
    if not code or not state:
        raise OIDC错误("回调参数不完整")
    state_data = await _取出并删除状态(state)
    document = await 获取OIDC发现文档(配置)
    id_token = await _交换令牌(document, code, state_data, 配置)
    claims = await _解析并校验IDToken(document, id_token, str(state_data["nonce"]), 配置)
    subject = str(claims.get("sub") or "").strip()
    if not subject:
        raise OIDC错误("ID Token 缺少用户标识")
    email_raw = claims.get("email")
    email = email_raw.strip() if isinstance(email_raw, str) and email_raw.strip() else None
    issuer = 配置.oidc_issuer.strip().rstrip("/")
    from app.modules.users.common import 获取唯一用户

    user = await 获取唯一用户(db)
    校验OIDC登录权限(user, issuer, subject, email, 配置)
    changed = False
    if not (user.oidc_subject or "").strip():
        user.oidc_subject = subject[:255]
        user.oidc_issuer = issuer[:255]
        changed = True
    if changed:
        await db.commit()
        await db.refresh(user)
        logger.info("OIDC 身份首次绑定到唯一用户 email=%s", email)
    else:
        logger.info("OIDC 登录校验通过 subject=%s", subject)
    return _校验跳转路径(
        state_data.get("redirect_path") if isinstance(state_data.get("redirect_path"), str) else None,
        配置,
    )
