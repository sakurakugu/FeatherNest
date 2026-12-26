"""按 UTF-8 字节序分页列出可见对象，记录目录索引是否需要刷新。"""

from alembic import op
import sqlalchemy as sa

revision = "20261226_00"
down_revision = "20261224_06"
branch_labels = None
depends_on = None


def upgrade() -> None:
    """已有桶和新桶都在首次访问时同步目录。"""
    op.add_column(
        "file_spaces",
        sa.Column("index_dirty", sa.Boolean(), server_default=sa.true(), nullable=False),
    )
    op.create_index(
        "ix_file_s3_list",
        "file_s3_versions",
        ["space_id", sa.text('object_key COLLATE "C"')],
        postgresql_where=sa.text("is_current AND NOT delete_marker"),
    )


def downgrade() -> None:
    """移除列表索引和刷新标记。"""
    op.drop_index("ix_file_s3_list", table_name="file_s3_versions")
    op.drop_column("file_spaces", "index_dirty")
