"""资料库新增待整理状态。

Revision ID: 20261129_01
Revises: 20261129_00
Create Date: 2026-11-29
"""

from __future__ import annotations

from alembic import op

revision = "20261129_01"
down_revision = "20261129_00"
branch_labels = None
depends_on = None


def upgrade() -> None:
    """升级数据库结构：资料状态枚举增加 pending（待整理）。"""
    # 仅追加枚举值，现有 active / archived 数据保持不变
    op.execute("ALTER TYPE materialstatus ADD VALUE IF NOT EXISTS 'pending'")


def downgrade() -> None:
    """回滚数据库结构：把待整理资料归入已整理并还原枚举。"""
    op.execute("UPDATE materials SET status = 'active' WHERE status = 'pending'")
    op.execute("ALTER TYPE materialstatus RENAME TO materialstatus_old")
    op.execute("CREATE TYPE materialstatus AS ENUM ('active', 'archived')")
    op.execute(
        "ALTER TABLE materials ALTER COLUMN status "
        "TYPE materialstatus USING status::text::materialstatus"
    )
    op.execute("DROP TYPE materialstatus_old")
