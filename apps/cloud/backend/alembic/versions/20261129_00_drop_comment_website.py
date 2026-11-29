"""删除评论的个人网址字段。

Revision ID: 20261129_00
Revises: 20261128_03
Create Date: 2026-11-29 12:50:00
"""

from __future__ import annotations

import sqlalchemy as sa
from alembic import op

# revision identifiers, used by Alembic.
revision = "20261129_00"
down_revision = "20261128_03"
branch_labels = None
depends_on = None


def upgrade() -> None:
    """升级数据库结构：删除不再使用的个人网址列。"""
    op.drop_column("comments", "website")


def downgrade() -> None:
    """回滚数据库结构：恢复个人网址列（历史值无法还原）。"""
    op.add_column("comments", sa.Column("website", sa.String(length=500), nullable=True))
