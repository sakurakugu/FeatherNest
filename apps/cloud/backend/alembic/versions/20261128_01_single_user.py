"""将多用户表收缩为单行账号配置。

Revision ID: 20261128_01
Revises: 20261128_00
"""

from __future__ import annotations

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql


revision = "20261128_01"
down_revision = "20261128_00"
branch_labels = None
depends_on = None


用户字段 = (
    ("ai_call_logs", "user_id"),
    ("announcements", "created_by"),
    ("articles", "author_id"),
    ("bill_accounts", "user_id"),
    ("bill_categories", "user_id"),
    ("bill_records", "user_id"),
    ("bill_templates", "user_id"),
    ("blog_publications", "author_id"),
    ("feed_items", "author_id"),
    ("file_folders", "user_id"),
    ("file_folders", "deleted_by"),
    ("files", "user_id"),
    ("files", "deleted_by"),
    ("material_tags", "user_id"),
    ("materials", "user_id"),
    ("mcp_operation_logs", "user_id"),
    ("media_assets", "user_id"),
    ("media_items", "user_id"),
    ("moments", "user_id"),
    ("todo_completion_events", "user_id"),
    ("todo_tags", "user_id"),
    ("todos", "user_id"),
    ("user_device_sessions", "user_id"),
)


def upgrade() -> None:
    """创建单行 user 表并移除所有用户维度字段。"""
    op.create_table(
        "user",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("username", sa.String(length=50), nullable=False),
        sa.Column("password_hash", sa.String(length=255), nullable=False),
        sa.Column("about", sa.Text(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_user_username", "user", ["username"], unique=True)
    op.execute('CREATE UNIQUE INDEX uq_user_singleton ON "user" ((true))')
    op.execute(
        """
        INSERT INTO "user" (id, username, password_hash, about, created_at, updated_at)
        SELECT id, username, password_hash, about, created_at, updated_at
        FROM users
        ORDER BY created_at ASC, id ASC
        LIMIT 1
        """
    )

    # 删除回收站状态约束中对 deleted_by 的引用，删除字段后再按新结构重建。
    op.drop_constraint("ck_file_folders_deleted_state", "file_folders", type_="check")
    op.drop_constraint("ck_files_deleted_state", "files", type_="check")
    for table_name, column_name in 用户字段:
        op.drop_column(table_name, column_name)

    op.drop_table("users")

    op.create_check_constraint(
        "ck_file_folders_deleted_state",
        "file_folders",
        "(is_deleted = FALSE AND deleted_at IS NULL AND purge_after IS NULL) "
        "OR (is_deleted = TRUE AND deleted_at IS NOT NULL AND purge_after IS NOT NULL)",
    )
    op.create_check_constraint(
        "ck_files_deleted_state",
        "files",
        "(is_deleted = FALSE AND deleted_at IS NULL AND purge_after IS NULL AND purged_at IS NULL) "
        "OR (is_deleted = TRUE AND deleted_at IS NOT NULL AND purge_after IS NOT NULL)",
    )

    op.create_unique_constraint("uq_bill_accounts_name", "bill_accounts", ["name"])
    op.create_unique_constraint("uq_bill_categories_type_name", "bill_categories", ["type", "name"])
    op.create_unique_constraint("uq_material_tags_name", "material_tags", ["name"])
    op.create_unique_constraint("uq_todo_tags_name", "todo_tags", ["name"])
    op.create_index(
        "ux_moments_single_draft",
        "moments",
        [sa.text("(true)")],
        unique=True,
        postgresql_where=sa.text("is_published = FALSE AND is_deleted = FALSE"),
    )

    op.create_index("ix_bill_templates_is_active_created_at", "bill_templates", ["is_active", "created_at"])
    op.create_index("ix_bill_categories_type_sort_order", "bill_categories", ["type", "sort_order"])
    op.create_index("ix_bill_records_occurred_at", "bill_records", ["occurred_at"])
    op.create_index("ix_todos_is_deleted_is_pinned_created_at", "todos", ["is_deleted", "is_pinned", "created_at"])
    op.create_index("ix_todos_status", "todos", ["status"])
    op.create_index("ix_todo_tags_name", "todo_tags", ["name"])
    op.create_index("ix_todo_completion_events_occurred_on", "todo_completion_events", ["occurred_on"])
    op.create_index("ix_materials_is_deleted_status_created_at", "materials", ["is_deleted", "status", "created_at"])
    op.create_index("ix_materials_is_deleted_type_created_at", "materials", ["is_deleted", "type", "created_at"])
    op.create_index("ix_material_tags_name", "material_tags", ["name"])
    op.create_index(
        "ix_media_items_is_deleted_media_type_status_created_at",
        "media_items",
        ["is_deleted", "media_type", "status", "created_at"],
    )
    op.create_index("ix_media_items_is_deleted_status_created_at", "media_items", ["is_deleted", "status", "created_at"])
    op.create_index("ix_media_items_is_deleted_rating_created_at", "media_items", ["is_deleted", "rating", "created_at"])
    op.create_index("ix_file_folders_parent_id_created_at", "file_folders", ["parent_id", "created_at"])
    op.create_index(
        "ix_file_folders_is_deleted_parent_id_created_at",
        "file_folders",
        ["is_deleted", "parent_id", "created_at"],
    )
    op.create_index("ix_files_purpose_folder_id_created_at", "files", ["purpose", "folder_id", "created_at"])
    op.create_index(
        "ix_files_is_deleted_purpose_folder_id_created_at",
        "files",
        ["is_deleted", "purpose", "folder_id", "created_at"],
    )


def downgrade() -> None:
    """单用户收缩不可逆，数据恢复需使用部署前备份。"""
    pass
