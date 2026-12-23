"""认证相关 Schema。"""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, field_validator

from app.shared.kernel.validation import 校验用户名


class 人机验证配置信息(BaseModel):
    """下发给登录页的人机验证公开配置。"""

    provider: Literal["turnstile", "tencent", "aliyun"]
    site_key: str | None = None
    app_id: str | None = None
    scene_id: str | None = None
    prefix: str | None = None


class OIDC登录配置信息(BaseModel):
    """下发给登录页的 OIDC 登录入口信息。"""

    provider_name: str
    authorize_path: str = "/auth/oidc/authorize"


class 扫码登录配置信息(BaseModel):
    """下发给登录页的扫码登录配置。"""

    scheme_prefix: str = "feathernest://qr-login?token="


class 认证能力信息(BaseModel):
    """登录页需要知道的公开认证能力。"""

    captcha: 人机验证配置信息 | None = None
    oidc: OIDC登录配置信息 | None = None
    qr_login: 扫码登录配置信息


class 登录请求(BaseModel):
    """登录请求。"""

    username: str
    password: str
    captcha_token: str | None = None
    captcha_randstr: str | None = None

    @field_validator("username")
    @classmethod
    def 校验用户名字段(cls, value: str) -> str:
        """规范化用户名。"""
        return 校验用户名(value)

