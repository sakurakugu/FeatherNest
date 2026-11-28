"""文娱外部数据源配置模型。"""

from __future__ import annotations

from datetime import datetime

from sqlalchemy import Boolean, CheckConstraint, DateTime, Float, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.shared.db.session import Base
from app.shared.db.timestamps import utcnow


class 文娱数据源设置(Base):
    """单行保存文娱外部数据源凭据与网络参数。"""

    __tablename__ = "media_source_settings"
    __table_args__ = (
        CheckConstraint("id = 1", name="ck_media_source_settings_singleton"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, default=1)
    tmdb_enabled: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    tmdb_token_ciphertext: Mapped[str | None] = mapped_column(Text)
    tmdb_token_updated_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    rawg_enabled: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    rawg_api_key_ciphertext: Mapped[str | None] = mapped_column(Text)
    rawg_api_key_updated_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    igdb_enabled: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    igdb_client_id: Mapped[str] = mapped_column(String(255), default="", nullable=False)
    igdb_access_token_ciphertext: Mapped[str | None] = mapped_column(Text)
    igdb_access_token_updated_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    proxy_url: Mapped[str] = mapped_column(String(500), default="", nullable=False)
    request_timeout_seconds: Mapped[float] = mapped_column(Float, default=8.0, nullable=False)
    image_max_bytes: Mapped[int] = mapped_column(Integer, default=8 * 1024 * 1024, nullable=False)
    cache_ttl_seconds: Mapped[int] = mapped_column(Integer, default=3600, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=utcnow,
        onupdate=utcnow,
        nullable=False,
    )
