"""为设备会话保存稳定的客户端安装标识。

Revision ID: 20261129_02
Revises: 20261129_01
"""

from __future__ import annotations

import sqlalchemy as sa
from alembic import op


revision = "20261129_02"
down_revision = "20261129_01"
branch_labels = None
depends_on = None


def upgrade() -> None:
    """新增客户端安装标识并约束每个安装最多一个未吊销会话。"""
    op.add_column("user_device_sessions", sa.Column("client_device_id", sa.String(length=64)))
    op.create_index(
        "uq_user_device_sessions_client_device_id_active",
        "user_device_sessions",
        ["client_device_id"],
        unique=True,
        postgresql_where=sa.text("client_device_id IS NOT NULL AND revoked_at IS NULL"),
    )


def downgrade() -> None:
    """移除客户端安装标识。"""
    op.drop_index(
        "uq_user_device_sessions_client_device_id_active",
        table_name="user_device_sessions",
    )
    op.drop_column("user_device_sessions", "client_device_id")
