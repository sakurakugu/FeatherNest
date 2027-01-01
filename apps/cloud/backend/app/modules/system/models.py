"""系统设置模型与常量。"""

from __future__ import annotations

from datetime import datetime

from sqlalchemy import Boolean, DateTime, String
from sqlalchemy.orm import Mapped, mapped_column

from app.shared.db.session import Base

SYSTEM_SETTING_COMMENTS_ENABLED = "comments_enabled"
SYSTEM_SETTING_COMMENTS_HIDDEN = "comments_hidden"
SYSTEM_SETTING_COMMENTS_REQUIRE_APPROVAL = "comments_require_approval"
SYSTEM_SETTING_TOOLS_ENABLED = "tools_enabled"
SYSTEM_SETTING_AI_CHAT_ENABLED = "ai_chat_enabled"
SYSTEM_SETTING_SSG_UPDATE_MODE = "ssg_update_mode"
SYSTEM_SETTING_SSG_SCHEDULE_INTERVAL_MINUTES = "ssg_schedule_interval_minutes"
SYSTEM_SETTING_FEED_SHOW_UNPUBLISHED = "feed_show_unpublished"
SYSTEM_SETTING_SITE_AUTHOR = "site_author"

# 站点作者名（昵称）的默认值：通用名称，仅在本站从未配置过时使用；
# 具体站点的作者名请在后台设置或直接写入数据库。
DEFAULT_SITE_AUTHOR = "FeatherNest"

SSG_UPDATE_MODE_ON_PUBLISH = "on_publish"
SSG_UPDATE_MODE_SCHEDULED = "scheduled"
SSG_UPDATE_MODES = (SSG_UPDATE_MODE_ON_PUBLISH, SSG_UPDATE_MODE_SCHEDULED)
DEFAULT_SSG_SCHEDULE_INTERVAL_MINUTES = 60


def utcnow() -> datetime:
    """返回当前 UTC 时间。"""
    from datetime import timezone

    return datetime.now(timezone.utc)


class 系统设置(Base):
    """系统设置模型。"""

    __tablename__ = "system_settings"

    key: Mapped[str] = mapped_column(String(100), primary_key=True)
    bool_value: Mapped[bool | None] = mapped_column(Boolean, nullable=True)
    str_value: Mapped[str | None] = mapped_column(String(255), nullable=True)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=utcnow,
        onupdate=utcnow,
        nullable=False,
    )
