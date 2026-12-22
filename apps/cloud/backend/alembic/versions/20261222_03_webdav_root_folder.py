"""WebDAV 凭证绑定入口文件夹，支持类多用户隔离访问。

Revision ID: 20261222_03
Revises: 20261222_02
Create Date: 2026-12-22 15:04:55
"""

from __future__ import annotations

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


revision = "20261222_03"
down_revision = "20261222_02"
branch_labels = None
depends_on = None


def upgrade() -> None:
    """升级数据库结构。"""
    op.add_column(
        "user_device_sessions",
        sa.Column(
            "webdav_root_folder_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("file_folders.id", ondelete="SET NULL"),
            nullable=True,
        ),
    )
    # 旧版 WebDAV 访问密码没有绑定入口文件夹，统一吊销，避免继续获得全盘访问权限。
    op.execute(
        "UPDATE user_device_sessions SET revoked_at = NOW() "
        "WHERE device_type = 'webdav' AND revoked_at IS NULL"
    )


def downgrade() -> None:
    """回滚数据库结构。"""
    op.drop_column("user_device_sessions", "webdav_root_folder_id")
