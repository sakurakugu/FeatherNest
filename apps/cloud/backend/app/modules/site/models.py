"""站点运营内容模型。"""

from __future__ import annotations

from datetime import datetime
from typing import Any

from sqlalchemy import DateTime, Integer
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.shared.db.session import Base
from app.shared.db.timestamps import utcnow

站点内容单行ID = 1


class 站点内容(Base):
    """站点运营内容：固定单行，整份配置以 JSONB 保存。"""

    __tablename__ = "site_content"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, default=站点内容单行ID)
    content: Mapped[dict[str, Any]] = mapped_column(JSONB, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=utcnow,
        onupdate=utcnow,
        nullable=False,
    )
