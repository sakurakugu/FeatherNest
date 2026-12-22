"""WebDAV 凭证支持配置是否在根目录暴露入口文件夹。

Revision ID: 20261222_04
Revises: 20261222_03
Create Date: 2026-12-22 16:00:00
"""

from __future__ import annotations

from alembic import op
import sqlalchemy as sa


revision = "20261222_04"
down_revision = "20261222_03"
branch_labels = None
depends_on = None


def upgrade() -> None:
    """升级数据库结构。"""
    # 旧凭证保持原有行为：入口文件夹作为 WebDAV 根目录下的第一层显示。
    op.add_column(
        "user_device_sessions",
        sa.Column(
            "webdav_expose_root_folder",
            sa.Boolean(),
            nullable=False,
            server_default=sa.text("true"),
        ),
    )


def downgrade() -> None:
    """回滚数据库结构。"""
    op.drop_column("user_device_sessions", "webdav_expose_root_folder")
