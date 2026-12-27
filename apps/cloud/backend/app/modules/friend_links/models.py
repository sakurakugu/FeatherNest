"""友链模型。"""

from __future__ import annotations

import enum
from datetime import date, datetime, timezone
from uuid import UUID

from sqlalchemy import Boolean, CheckConstraint, Date, DateTime, Enum, ForeignKey, Index, Integer, String, Text, text
from sqlalchemy.dialects.postgresql import UUID as PG_UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.shared.db.session import Base
from app.utils.uuid import generate_uuid7


def utcnow() -> datetime:
    """返回当前 UTC 时间。"""
    return datetime.now(timezone.utc)


class 友链状态(str, enum.Enum):
    """友链状态枚举。"""

    pending = "pending"
    approved = "approved"
    rejected = "rejected"


class 友链每日任务(Base):
    """友链每日处理记录。"""

    __tablename__ = "friend_link_daily_jobs"

    day: Mapped[date] = mapped_column(Date, primary_key=True)


class 友链通知渠道(Base):
    """友链每日汇总选择的推送渠道。"""

    __tablename__ = "friend_link_notification_channels"

    channel_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("notification_channels.id", ondelete="CASCADE"),
        primary_key=True,
    )
    position: Mapped[int] = mapped_column(Integer)
    default_position: Mapped[int | None] = mapped_column(Integer)


class 友链通知待发(Base):
    """友链每日汇总待发送的通知。"""

    __tablename__ = "friend_link_notification_outbox"

    day: Mapped[date] = mapped_column(Date, primary_key=True)
    channel_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("notification_channels.id", ondelete="CASCADE"),
        primary_key=True,
    )
    send_mode: Mapped[str] = mapped_column(String(16), default="parallel")
    content: Mapped[str] = mapped_column(Text, nullable=False)
    sent: Mapped[bool] = mapped_column(
        Boolean,
        default=False,
        server_default=text("false"),
        nullable=False,
    )


class 友链(Base):
    """友情链接模型。"""

    __tablename__ = "friend_links"
    __table_args__ = (
        CheckConstraint(
            "(is_deleted = FALSE AND deleted_at IS NULL) OR (is_deleted = TRUE AND deleted_at IS NOT NULL)",
            name="ck_friend_links_deleted_state",
        ),
        Index("ix_friend_links_is_deleted_status_created_at", "is_deleted", "status", "created_at"),
        Index("ux_friend_links_url_active", "url", unique=True, postgresql_where=text("is_deleted = FALSE")),
    )

    id: Mapped[UUID] = mapped_column(PG_UUID(as_uuid=True), primary_key=True, default=generate_uuid7)
    name: Mapped[str] = mapped_column(String(100), nullable=False)
    url: Mapped[str] = mapped_column(String(500), nullable=False)
    description: Mapped[str | None] = mapped_column(String(200))
    logo_url: Mapped[str | None] = mapped_column(String(500))
    category: Mapped[str | None] = mapped_column(String(50), index=True)
    status: Mapped[友链状态] = mapped_column(
        Enum(友链状态, name="linkstatus"),
        default=友链状态.pending,
        nullable=False,
    )
    is_auto_exchange: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    is_deleted: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    backlink_url: Mapped[str | None] = mapped_column(String(500))
    backlink_days: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    backlink_missing_days: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    backlink_checked_on: Mapped[date | None] = mapped_column(Date)
    auto_approved_on: Mapped[date | None] = mapped_column(Date)
    contact_email: Mapped[str | None] = mapped_column(String(255))
    contact_name: Mapped[str | None] = mapped_column(String(100))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=utcnow,
        onupdate=utcnow,
        nullable=False,
    )
