"""赞赏设置与打赏记录模型。"""

from __future__ import annotations

from datetime import date, datetime, timezone
from uuid import UUID

from sqlalchemy import Boolean, CheckConstraint, Date, DateTime, Index, Integer, String, Text
from sqlalchemy.dialects.postgresql import JSONB, UUID as PG_UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.shared.db.session import Base
from app.utils.uuid import generate_uuid7


def utcnow() -> datetime:
    """返回当前 UTC 时间。"""
    return datetime.now(timezone.utc)


class 赞赏设置(Base):
    """赞赏页面的单例配置，默认只存在 id=1 的一行。"""

    __tablename__ = "sponsor_settings"
    __table_args__ = (
        CheckConstraint("id = 1", name="ck_sponsor_settings_singleton"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, default=1)
    title: Mapped[str] = mapped_column(String(200), default="", nullable=False)
    description: Mapped[str] = mapped_column(Text, default="", nullable=False)
    usage: Mapped[str] = mapped_column(Text, default="", nullable=False)
    show_sponsors_list: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    show_button_in_post: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    methods: Mapped[list] = mapped_column(JSONB, default=list, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False
    )


class 打赏记录(Base):
    """打赏列表中的一条记录。"""

    __tablename__ = "sponsor_records"
    __table_args__ = (
        Index("ix_sponsor_records_sort_order", "sort_order", "created_at"),
    )

    id: Mapped[UUID] = mapped_column(PG_UUID(as_uuid=True), primary_key=True, default=generate_uuid7)
    name: Mapped[str] = mapped_column(String(100), nullable=False)
    amount: Mapped[str | None] = mapped_column(String(50))
    sponsored_at: Mapped[date | None] = mapped_column(Date)
    sort_order: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False
    )
