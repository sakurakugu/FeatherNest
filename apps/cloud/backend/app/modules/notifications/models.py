"""推送渠道与调用令牌模型。"""

from __future__ import annotations

from datetime import datetime, timedelta
from uuid import UUID

from sqlalchemy import BigInteger, Boolean, DateTime, ForeignKey, Index, JSON, String, Text, text
from sqlalchemy.dialects.postgresql import UUID as PG_UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.shared.db.session import Base
from app.shared.db.timestamps import utcnow
from app.utils.uuid import generate_uuid7


class 推送渠道(Base):
    """内置和第三方推送目标。"""

    __tablename__ = "notification_channels"
    __table_args__ = (
        Index("uq_notification_channels_phone", "provider", unique=True, postgresql_where=text("provider = 'phone'")),
    )

    id: Mapped[UUID] = mapped_column(PG_UUID(as_uuid=True), primary_key=True, default=generate_uuid7)
    name: Mapped[str] = mapped_column(String(100), unique=True, nullable=False)
    provider: Mapped[str] = mapped_column(String(32), nullable=False)
    config_ciphertext: Mapped[str] = mapped_column(Text, nullable=False)
    enabled: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)


class 推送令牌(Base):
    """供脚本调用的推送令牌。"""

    __tablename__ = "notification_tokens"
    __table_args__ = (Index("ix_notification_tokens_token_hash", "token_hash", unique=True),)

    id: Mapped[UUID] = mapped_column(PG_UUID(as_uuid=True), primary_key=True, default=generate_uuid7)
    name: Mapped[str] = mapped_column(String(100), nullable=False)
    token_hash: Mapped[str] = mapped_column(String(64), nullable=False)
    send_mode: Mapped[str] = mapped_column(String(16), default="parallel", nullable=False)
    channel_ids: Mapped[list[str]] = mapped_column(JSON, nullable=False)
    default_channel_ids: Mapped[list[str]] = mapped_column(JSON, nullable=False)
    default_content_type: Mapped[str] = mapped_column(String(16), default="text", nullable=False)
    enabled: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    last_used_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)


推送结果等待期 = timedelta(hours=1)


class 推送记录(Base):
    """保存发送时的内容、来源和渠道，配置删除后仍可查阅。"""

    __tablename__ = "notification_history"
    __table_args__ = (Index("ix_notification_history_created", "created_at", "id"),)

    id: Mapped[UUID] = mapped_column(PG_UUID, primary_key=True, default=generate_uuid7)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    finished_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    source: Mapped[str] = mapped_column(String(32))
    token_id: Mapped[UUID | None] = mapped_column(PG_UUID)
    token_name: Mapped[str | None] = mapped_column(String(100))
    resend_of: Mapped[UUID | None] = mapped_column(PG_UUID, index=True)
    title: Mapped[str] = mapped_column(Text)
    content: Mapped[str] = mapped_column(Text)
    content_type: Mapped[str] = mapped_column(String(16))
    icon: Mapped[str | None] = mapped_column(String(16))
    send_mode: Mapped[str] = mapped_column(String(16))
    channels: Mapped[list[dict]] = mapped_column(JSON)
    results: Mapped[list[dict]] = mapped_column(JSON, default=list)

    @property
    def interrupted(self) -> bool:
        """服务异常退出时，实际投递结果无法确定。"""
        return self.finished_at is None and self.created_at < utcnow() - 推送结果等待期


class 手机投递(Base):
    """每次广播或定向投递独占一个递增游标。"""

    __tablename__ = "notification_phone_events"

    position: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=False)
    history_id: Mapped[UUID] = mapped_column(ForeignKey("notification_history.id", ondelete="CASCADE"), index=True)
    icon: Mapped[str] = mapped_column(String(16))
    target: Mapped[UUID | None] = mapped_column(PG_UUID)
    ticket: Mapped[UUID | None] = mapped_column(PG_UUID)
