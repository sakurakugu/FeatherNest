"""新增评论系统表。

Revision ID: 20261128_03
Revises: 20261128_02
Create Date: 2026-11-28 23:30:00
"""

from __future__ import annotations

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

# revision identifiers, used by Alembic.
revision = "20261128_03"
down_revision = "20261128_02"
branch_labels = None
depends_on = None

COMMENT_STATUS_ENUM = postgresql.ENUM(
    "pending",
    "approved",
    "rejected",
    name="commentstatus",
    create_type=False,
)


def upgrade() -> None:
    """升级数据库结构：创建评论表、枚举与索引。"""
    bind = op.get_bind()
    COMMENT_STATUS_ENUM.create(bind, checkfirst=True)

    op.create_table(
        "comments",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("target_path", sa.String(length=500), nullable=False),
        sa.Column("target_title", sa.String(length=200), nullable=True),
        sa.Column("parent_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("reply_to_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("nickname", sa.String(length=100), nullable=False),
        sa.Column("email", sa.String(length=255), nullable=True),
        sa.Column("website", sa.String(length=500), nullable=True),
        sa.Column("content", sa.Text(), nullable=False),
        sa.Column("is_admin", sa.Boolean(), nullable=False),
        sa.Column("status", COMMENT_STATUS_ENUM, nullable=False),
        sa.Column("like_count", sa.Integer(), nullable=False),
        sa.Column("ip_address", sa.String(length=64), nullable=True),
        sa.Column("user_agent", sa.String(length=500), nullable=True),
        sa.Column("is_deleted", sa.Boolean(), nullable=False),
        sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["parent_id"], ["comments.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["reply_to_id"], ["comments.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
        sa.CheckConstraint(
            "(is_deleted = FALSE AND deleted_at IS NULL) OR (is_deleted = TRUE AND deleted_at IS NOT NULL)",
            name="ck_comments_deleted_state",
        ),
    )
    op.create_index("ix_comments_target_path_status", "comments", ["target_path", "status"], unique=False)
    op.create_index("ix_comments_parent_id", "comments", ["parent_id"], unique=False)
    op.create_index(
        "ix_comments_is_deleted_created_at",
        "comments",
        ["is_deleted", "created_at"],
        unique=False,
    )


def downgrade() -> None:
    """回滚数据库结构：删除评论表、索引与枚举。"""
    op.drop_index("ix_comments_is_deleted_created_at", table_name="comments")
    op.drop_index("ix_comments_parent_id", table_name="comments")
    op.drop_index("ix_comments_target_path_status", table_name="comments")
    op.drop_table("comments")
    COMMENT_STATUS_ENUM.drop(op.get_bind(), checkfirst=True)
