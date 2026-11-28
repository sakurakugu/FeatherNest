"""评论模型。

评论使用 ``target_path`` 描述目标页面（如 ``/blog/slug``、``/guestbook``），
并支持两级嵌套：一级评论的 ``parent_id`` 为空，回复统一挂在所属一级评论下，
``reply_to_id`` 指向被直接回复的评论。
"""

from __future__ import annotations

import enum
from datetime import datetime, timezone
from uuid import UUID

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    DateTime,
    Enum,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
)
from sqlalchemy.dialects.postgresql import UUID as PG_UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.shared.db.session import Base
from app.utils.uuid import generate_uuid7


def utcnow() -> datetime:
    """返回当前 UTC 时间。"""
    return datetime.now(timezone.utc)


class 评论状态(str, enum.Enum):
    """评论审核状态。"""

    pending = "pending"
    approved = "approved"
    rejected = "rejected"


class 评论(Base):
    """评论模型。"""

    __tablename__ = "comments"
    __table_args__ = (
        # 删除状态必须保持一致：未删除时无删除时间，已删除时必须有删除时间。
        CheckConstraint(
            "(is_deleted = FALSE AND deleted_at IS NULL) OR (is_deleted = TRUE AND deleted_at IS NOT NULL)",
            name="ck_comments_deleted_state",
        ),
        Index("ix_comments_target_path_status", "target_path", "status"),
        Index("ix_comments_parent_id", "parent_id"),
        Index("ix_comments_is_deleted_created_at", "is_deleted", "created_at"),
    )

    id: Mapped[UUID] = mapped_column(PG_UUID(as_uuid=True), primary_key=True, default=generate_uuid7)
    # 评论目标路径，如 /blog/slug、/guestbook
    target_path: Mapped[str] = mapped_column(String(500), nullable=False)
    # 目标标题（文章标题/页面名），后台展示用
    target_title: Mapped[str | None] = mapped_column(String(200))
    # 所属一级评论；一级评论为 NULL
    parent_id: Mapped[UUID | None] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("comments.id", ondelete="CASCADE"),
    )
    # 被直接回复的评论
    reply_to_id: Mapped[UUID | None] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("comments.id", ondelete="SET NULL"),
    )
    nickname: Mapped[str] = mapped_column(String(100), nullable=False)
    # 邮箱仅后台展示，不公开
    email: Mapped[str | None] = mapped_column(String(255))
    website: Mapped[str | None] = mapped_column(String(500))
    # 纯文本内容，不允许 HTML
    content: Mapped[str] = mapped_column(Text, nullable=False)
    is_admin: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    status: Mapped[评论状态] = mapped_column(
        Enum(评论状态, name="commentstatus"),
        default=评论状态.pending,
        nullable=False,
    )
    like_count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    ip_address: Mapped[str | None] = mapped_column(String(64))
    user_agent: Mapped[str | None] = mapped_column(String(500))
    is_deleted: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=utcnow,
        onupdate=utcnow,
        nullable=False,
    )
