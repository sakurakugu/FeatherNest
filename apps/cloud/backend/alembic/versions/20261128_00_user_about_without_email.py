"""用户资料移除邮箱，并将简介列改为关于我。

Revision ID: 20261128_00
Revises: 20261116_00
"""

from __future__ import annotations

import sqlalchemy as sa
from alembic import op

revision = "20261128_00"
down_revision = "20261116_00"
branch_labels = None
depends_on = None


def upgrade() -> None:
    """升级数据库结构。"""
    op.alter_column("users", "bio", new_column_name="about")
    # 邮箱不再参与登录、资料展示或接口返回，直接移除。
    op.drop_column("users", "email")


def downgrade() -> None:
    """回滚数据库结构。"""
    op.add_column("users", sa.Column("email", sa.String(length=255), nullable=True))
    op.execute("UPDATE users SET email = username || '@local'")
    op.alter_column("users", "email", nullable=False)
    op.create_unique_constraint("users_email_key", "users", ["email"])
    op.create_index("ix_users_email", "users", ["email"])
    op.alter_column("users", "about", new_column_name="bio")
