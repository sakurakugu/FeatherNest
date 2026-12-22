"""新增访客访问记录表：相同 IP、UA 与路径合并为一条并累计访问次数。

Revision ID: 20261222_02
Revises: 20261222_01
Create Date: 2026-12-22 00:00:00
"""

from __future__ import annotations

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


revision = "20261222_02"
down_revision = "20261222_01"
branch_labels = None
depends_on = None


def upgrade() -> None:
    """升级数据库结构。"""
    op.create_table(
        "visitor_accesses",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("visitor_key", sa.String(length=64), nullable=False),
        sa.Column("ip", sa.String(length=64), nullable=False),
        sa.Column("user_agent", sa.String(length=500), nullable=False),
        sa.Column("path", sa.String(length=500), nullable=False),
        sa.Column("visit_count", sa.Integer(), nullable=False),
        sa.Column("first_visited_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("last_visited_at", sa.DateTime(timezone=True), nullable=False),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "ix_visitor_accesses_visitor_key",
        "visitor_accesses",
        ["visitor_key"],
        unique=True,
    )
    op.create_index("ix_visitor_accesses_ip", "visitor_accesses", ["ip"], unique=False)
    op.create_index(
        "ix_visitor_accesses_last_visited_at",
        "visitor_accesses",
        ["last_visited_at"],
        unique=False,
    )
    op.create_index(
        "ix_visitor_accesses_visit_count",
        "visitor_accesses",
        ["visit_count"],
        unique=False,
    )


def downgrade() -> None:
    """回滚数据库结构。"""
    op.drop_index("ix_visitor_accesses_visit_count", table_name="visitor_accesses")
    op.drop_index("ix_visitor_accesses_last_visited_at", table_name="visitor_accesses")
    op.drop_index("ix_visitor_accesses_ip", table_name="visitor_accesses")
    op.drop_index("ix_visitor_accesses_visitor_key", table_name="visitor_accesses")
    op.drop_table("visitor_accesses")
