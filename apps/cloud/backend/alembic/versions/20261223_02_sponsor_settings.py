"""新增赞赏设置与打赏记录，替代前端静态赞助配置。"""

from __future__ import annotations

import json

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision = "20261223_02"
down_revision = "20261223_01"
branch_labels = None
depends_on = None


def upgrade() -> None:
    """创建赞赏设置、打赏记录表并写入默认赞赏方式。"""
    op.create_table(
        "sponsor_settings",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("title", sa.String(200), nullable=False),
        sa.Column("description", sa.Text(), nullable=False),
        sa.Column("usage", sa.Text(), nullable=False),
        sa.Column("show_sponsors_list", sa.Boolean(), nullable=False),
        sa.Column("show_button_in_post", sa.Boolean(), nullable=False),
        sa.Column("methods", postgresql.JSONB(), nullable=False, server_default=sa.text("'[]'::jsonb")),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint("id = 1", name="ck_sponsor_settings_singleton"),
    )
    op.create_table(
        "sponsor_records",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("name", sa.String(100), nullable=False),
        sa.Column("amount", sa.String(50)),
        sa.Column("sponsored_at", sa.Date()),
        sa.Column("sort_order", sa.Integer(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_sponsor_records_sort_order", "sponsor_records", ["sort_order", "created_at"])
    default_methods = [
        {
            "name": "支付宝",
            "icon": "fa6-brands:alipay",
            "qr_code": "/sponsor/alipay.png",
            "link": "",
            "description": "使用 支付宝 扫码赞助",
            "enabled": True,
        },
        {
            "name": "微信",
            "icon": "fa6-brands:weixin",
            "qr_code": "/sponsor/wechat.png",
            "link": "",
            "description": "使用 微信 扫码赞助",
            "enabled": True,
        },
        {
            "name": "ko-fi",
            "icon": "simple-icons:kofi",
            "qr_code": "",
            "link": "",
            "description": "Buy a Coffee for FeatherNest",
            "enabled": True,
        },
        {
            "name": "爱发电",
            "icon": "simple-icons:afdian",
            "qr_code": "",
            "link": "",
            "description": "通过 爱发电 进行赞助",
            "enabled": True,
        },
    ]
    connection = op.get_bind()
    connection.execute(
        sa.text(
            "INSERT INTO sponsor_settings "
            "(id, title, description, usage, show_sponsors_list, show_button_in_post, methods, updated_at) "
            "VALUES (1, :title, :description, :usage, :show_sponsors_list, :show_button_in_post, CAST(:methods AS jsonb), now())"
        ),
        {
            "title": "",
            "description": "",
            "usage": "您的赞助将用于服务器维护、内容创作和功能开发，帮助我持续提供优质内容。",
            "show_sponsors_list": True,
            "show_button_in_post": True,
            "methods": json.dumps(default_methods, ensure_ascii=False),
        },
    )


def downgrade() -> None:
    """移除赞赏设置与打赏记录表。"""
    op.drop_index("ix_sponsor_records_sort_order", table_name="sponsor_records")
    op.drop_table("sponsor_records")
    op.drop_table("sponsor_settings")
