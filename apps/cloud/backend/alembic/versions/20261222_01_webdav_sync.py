"""新增 WebDAV 应用密码会话类型并扩展文件大小字段。

Revision ID: 20261222_01
Revises: 20261222_00
Create Date: 2026-12-22 00:00:00
"""

from __future__ import annotations

from alembic import op
import sqlalchemy as sa


revision = "20261222_01"
down_revision = "20261222_00"
branch_labels = None
depends_on = None


def upgrade() -> None:
    """升级数据库结构。"""
    op.execute("ALTER TYPE devicesessiontype ADD VALUE IF NOT EXISTS 'webdav'")
    op.alter_column(
        "files",
        "size",
        existing_type=sa.Integer(),
        type_=sa.BigInteger(),
        existing_nullable=False,
    )


def downgrade() -> None:
    """回滚数据库结构。

    PostgreSQL 不方便安全删除 enum value，这里保留 webdav 枚举值。
    """
    op.alter_column(
        "files",
        "size",
        existing_type=sa.BigInteger(),
        type_=sa.Integer(),
        existing_nullable=False,
    )
