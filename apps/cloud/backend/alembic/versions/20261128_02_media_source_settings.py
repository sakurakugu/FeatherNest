"""新增文娱外部数据源配置表。

Revision ID: 20261128_02
Revises: 20261128_01
"""

from __future__ import annotations

import sqlalchemy as sa
from alembic import op


revision = "20261128_02"
down_revision = "20261128_01"
branch_labels = None
depends_on = None


def upgrade() -> None:
    """创建单行数据源配置，并把原 env 中的网络参数设为默认值。"""
    op.create_table(
        "media_source_settings",
        sa.Column("id", sa.Integer(), primary_key=True, nullable=False),
        sa.Column("tmdb_enabled", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("tmdb_token_ciphertext", sa.Text(), nullable=True),
        sa.Column("tmdb_token_updated_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("rawg_enabled", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("rawg_api_key_ciphertext", sa.Text(), nullable=True),
        sa.Column("rawg_api_key_updated_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("igdb_enabled", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("igdb_client_id", sa.String(length=255), nullable=False, server_default=""),
        sa.Column("igdb_access_token_ciphertext", sa.Text(), nullable=True),
        sa.Column("igdb_access_token_updated_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("proxy_url", sa.String(length=500), nullable=False, server_default=""),
        sa.Column("request_timeout_seconds", sa.Float(), nullable=False, server_default="8"),
        sa.Column("image_max_bytes", sa.Integer(), nullable=False, server_default="8388608"),
        sa.Column("cache_ttl_seconds", sa.Integer(), nullable=False, server_default="3600"),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("now()"),
        ),
        sa.CheckConstraint("id = 1", name="ck_media_source_settings_singleton"),
    )
    op.execute(
        """
        INSERT INTO media_source_settings (
            id,
            tmdb_enabled,
            rawg_enabled,
            igdb_enabled,
            igdb_client_id,
            proxy_url,
            request_timeout_seconds,
            image_max_bytes,
            cache_ttl_seconds,
            updated_at
        )
        VALUES (1, FALSE, FALSE, FALSE, '', '', 8, 8388608, 3600, now())
        """
    )


def downgrade() -> None:
    """删除文娱外部数据源配置表。"""
    op.drop_table("media_source_settings")
