"""认证扩展配置的请求与响应模型。"""

from __future__ import annotations

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field


class 认证运行配置(BaseModel):
    """运行时生效的认证扩展配置（含明文密钥，仅服务端内部使用）。"""

    captcha_provider: str = ""
    turnstile_site_key: str = ""
    turnstile_secret_key: str = ""
    tencent_captcha_app_id: str = ""
    tencent_captcha_app_secret_key: str = ""
    tencent_captcha_region: str = "ap-guangzhou"
    aliyun_captcha_access_key_id: str = ""
    aliyun_captcha_access_key_secret: str = ""
    aliyun_captcha_scene_id: str = ""
    aliyun_captcha_prefix: str = ""
    aliyun_captcha_endpoint: str = "captcha.cn-shanghai.aliyuncs.com"
    oidc_enabled: bool = False
    oidc_issuer: str = ""
    oidc_client_id: str = ""
    oidc_client_secret: str = ""
    oidc_scopes: str = "openid profile email"
    oidc_provider_name: str = "统一身份认证"
    oidc_allowed_emails: str = ""
    oidc_allowed_subjects: str = ""
    oidc_redirect_uri: str = ""
    oidc_redirect_path: str = "/"


class 认证设置更新(BaseModel):
    """后台保存认证配置；密钥字段省略表示沿用，空字符串表示清除。"""

    captcha_provider: Literal["", "turnstile", "tencent", "aliyun"] = ""
    turnstile_site_key: str = Field(default="", max_length=255)
    turnstile_secret_key: str | None = Field(default=None, max_length=10000)
    tencent_captcha_app_id: str = Field(default="", max_length=100)
    tencent_captcha_app_secret_key: str | None = Field(default=None, max_length=10000)
    tencent_captcha_region: str = Field(default="ap-guangzhou", max_length=64)
    aliyun_captcha_access_key_id: str = Field(default="", max_length=255)
    aliyun_captcha_access_key_secret: str | None = Field(default=None, max_length=10000)
    aliyun_captcha_scene_id: str = Field(default="", max_length=100)
    aliyun_captcha_prefix: str = Field(default="", max_length=255)
    aliyun_captcha_endpoint: str = Field(
        default="captcha.cn-shanghai.aliyuncs.com", max_length=255
    )
    oidc_enabled: bool = False
    oidc_issuer: str = Field(default="", max_length=500)
    oidc_client_id: str = Field(default="", max_length=255)
    oidc_client_secret: str | None = Field(default=None, max_length=10000)
    oidc_scopes: str = Field(default="openid profile email", max_length=255)
    oidc_provider_name: str = Field(default="统一身份认证", max_length=100)
    oidc_allowed_emails: str = Field(default="", max_length=2000)
    oidc_allowed_subjects: str = Field(default="", max_length=2000)
    oidc_redirect_uri: str = Field(default="", max_length=500)
    oidc_redirect_path: str = Field(default="/", max_length=255)


class 认证设置读取(BaseModel):
    """后台读取的认证配置，仅返回密钥是否已配置。"""

    captcha_provider: str = ""
    turnstile_site_key: str = ""
    has_turnstile_secret: bool = False
    tencent_captcha_app_id: str = ""
    has_tencent_captcha_app_secret: bool = False
    tencent_captcha_region: str = "ap-guangzhou"
    aliyun_captcha_access_key_id: str = ""
    has_aliyun_captcha_access_key_secret: bool = False
    aliyun_captcha_scene_id: str = ""
    aliyun_captcha_prefix: str = ""
    aliyun_captcha_endpoint: str = "captcha.cn-shanghai.aliyuncs.com"
    oidc_enabled: bool = False
    oidc_issuer: str = ""
    oidc_client_id: str = ""
    has_oidc_client_secret: bool = False
    oidc_scopes: str = "openid profile email"
    oidc_provider_name: str = "统一身份认证"
    oidc_allowed_emails: str = ""
    oidc_allowed_subjects: str = ""
    oidc_redirect_uri: str = ""
    oidc_redirect_path: str = "/"
    captcha_ready: bool = False
    oidc_ready: bool = False
    updated_at: datetime | None = None
