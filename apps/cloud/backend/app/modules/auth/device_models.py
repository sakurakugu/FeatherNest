"""设备会话模型。"""

from __future__ import annotations

import enum
from datetime import datetime, timezone
from uuid import UUID

from sqlalchemy import Boolean, DateTime, Enum, ForeignKey, Index, Integer, String, text
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.dialects.postgresql import UUID as PG_UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.shared.db.session import Base
from app.utils.uuid import generate_uuid7


def utcnow() -> datetime:
    """返回当前 UTC 时间。"""
    return datetime.now(timezone.utc)


class 设备会话类型(str, enum.Enum):
    """设备会话类型。"""

    desktop = "desktop"
    mcp = "mcp"
    phone = "phone"
    webdav = "webdav"
    other = "other"


class 设备会话范围(str, enum.Enum):
    """设备会话权限范围。"""

    full_client = "full_client"
    mcp_readonly = "mcp_readonly"
    mcp_full = "mcp_full"


class 用户设备会话(Base):
    """用户设备会话。"""

    __tablename__ = "user_device_sessions"
    __table_args__ = (
        Index("ix_user_device_sessions_expires_at", "expires_at"),
        Index(
            "uq_user_device_sessions_client_device_id_active",
            "client_device_id",
            unique=True,
            postgresql_where=text("client_device_id IS NOT NULL AND revoked_at IS NULL"),
        ),
    )

    id: Mapped[UUID] = mapped_column(PG_UUID(as_uuid=True), primary_key=True, default=generate_uuid7)
    token_hash: Mapped[str] = mapped_column(String(64), unique=True, nullable=False)
    device_name: Mapped[str] = mapped_column(String(100), nullable=False)
    phone_push_enabled: Mapped[bool] = mapped_column(Boolean, default=True, server_default=text("true"), nullable=False)
    phone_push_position: Mapped[int | None] = mapped_column(Integer)
    phone_push_note: Mapped[str | None] = mapped_column(String(60))
    # 重新开启时的消息流位置，避免重连后补发停收期间的消息。
    phone_push_after: Mapped[str | None] = mapped_column(String(41))
    client_device_id: Mapped[str | None] = mapped_column(String(64))
    device_type: Mapped[设备会话类型] = mapped_column(
        Enum(设备会话类型, name="devicesessiontype"),
        nullable=False,
    )
    scope: Mapped[设备会话范围] = mapped_column(
        Enum(设备会话范围, name="devicesessionscope"),
        nullable=False,
    )
    # MCP 令牌可用的工具模块；为空表示启用全部模块。
    mcp_modules: Mapped[list[str] | None] = mapped_column(JSONB)
    client_version: Mapped[str | None] = mapped_column(String(50))
    platform: Mapped[str | None] = mapped_column(String(50))
    webdav_root_folder_id: Mapped[UUID | None] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("file_nodes.id", ondelete="SET NULL"),
    )
    # 为 True 时入口文件夹作为 WebDAV 根目录下的第一层显示；为 False 时入口文件夹本身就是根目录。
    webdav_expose_root_folder: Mapped[bool] = mapped_column(
        Boolean,
        nullable=False,
        default=True,
        server_default=text("true"),
    )
    last_ip: Mapped[str | None] = mapped_column(String(64))
    last_user_agent: Mapped[str | None] = mapped_column(String(500))
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    last_used_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utcnow)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utcnow)
    revoked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
