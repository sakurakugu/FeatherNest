"""认证扩展配置模型（人机验证 / OIDC / 扫码登录）。"""

from __future__ import annotations

from datetime import datetime

from sqlalchemy import Boolean, DateTime, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.shared.db.session import Base
from app.shared.db.timestamps import utcnow


class 认证设置(Base):
    """后台可维护的认证扩展配置，单行记录。

    字段为 None 时使用模型默认值；保存后以数据库值为准，不读取配置文件。
    """

    __tablename__ = "auth_settings"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, default=1)
    captcha_provider: Mapped[str | None] = mapped_column(String(32))
    turnstile_site_key: Mapped[str | None] = mapped_column(String(255))
    turnstile_secret_ciphertext: Mapped[str | None] = mapped_column(Text)
    tencent_captcha_app_id: Mapped[str | None] = mapped_column(String(100))
    tencent_captcha_app_secret_ciphertext: Mapped[str | None] = mapped_column(Text)
    tencent_captcha_region: Mapped[str | None] = mapped_column(String(64))
    aliyun_captcha_access_key_id: Mapped[str | None] = mapped_column(String(255))
    aliyun_captcha_access_key_secret_ciphertext: Mapped[str | None] = mapped_column(Text)
    aliyun_captcha_scene_id: Mapped[str | None] = mapped_column(String(100))
    aliyun_captcha_prefix: Mapped[str | None] = mapped_column(String(255))
    aliyun_captcha_endpoint: Mapped[str | None] = mapped_column(String(255))
    oidc_enabled: Mapped[bool | None] = mapped_column(Boolean)
    oidc_issuer: Mapped[str | None] = mapped_column(String(500))
    oidc_client_id: Mapped[str | None] = mapped_column(String(255))
    oidc_client_secret_ciphertext: Mapped[str | None] = mapped_column(Text)
    oidc_scopes: Mapped[str | None] = mapped_column(String(255))
    oidc_provider_name: Mapped[str | None] = mapped_column(String(100))
    oidc_allowed_emails: Mapped[str | None] = mapped_column(Text)
    oidc_allowed_subjects: Mapped[str | None] = mapped_column(Text)
    oidc_redirect_uri: Mapped[str | None] = mapped_column(String(500))
    oidc_redirect_path: Mapped[str | None] = mapped_column(String(255))
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, nullable=False
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=utcnow,
        onupdate=utcnow,
        nullable=False,
    )
