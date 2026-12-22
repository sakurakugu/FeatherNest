"""增加 S3 对象版本、存储桶配置、临时凭证与事件队列。

Revision ID: 20261222_07
Revises: 20261222_06
"""

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision = "20261222_07"
down_revision = "20261222_06"
branch_labels = None
depends_on = None


def upgrade():
    """保留已有目录和密钥，首次访问时索引原文件。"""
    op.add_column("file_spaces", sa.Column("configuration", sa.JSON(), nullable=False, server_default="{}"))
    op.add_column("file_multipart_uploads", sa.Column("options", sa.JSON(), nullable=False, server_default="{}"))
    op.add_column("file_credentials", sa.Column("parent_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("file_credentials.id", ondelete="CASCADE")))
    op.add_column("file_credentials", sa.Column("session_token_hash", sa.String(64)))
    op.add_column("file_credentials", sa.Column("expires_at", sa.DateTime(timezone=True)))
    op.add_column("file_credentials", sa.Column("session_policy", sa.JSON()))
    op.create_table(
        "file_s3_versions",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("space_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("file_spaces.id", ondelete="CASCADE"), nullable=False),
        sa.Column("object_key", sa.String(1024), nullable=False),
        sa.Column("version_id", sa.String(40), nullable=False),
        sa.Column("is_current", sa.Boolean(), nullable=False),
        sa.Column("delete_marker", sa.Boolean(), nullable=False),
        sa.Column("node_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("file_nodes.id", ondelete="SET NULL")),
        sa.Column("storage_key", sa.String(500)),
        sa.Column("size", sa.BigInteger(), nullable=False),
        sa.Column("mime_type", sa.String(100), nullable=False),
        sa.Column("etag", sa.String(80)),
        sa.Column("object_metadata", sa.JSON(), nullable=False),
        sa.Column("options", sa.JSON(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("uq_file_s3_current", "file_s3_versions", ["space_id", "object_key"], unique=True, postgresql_where=sa.text("is_current"))
    op.create_index("uq_file_s3_version", "file_s3_versions", ["space_id", "object_key", "version_id"], unique=True)
    op.create_index("ix_file_s3_storage_key", "file_s3_versions", ["storage_key"])
    op.create_table(
        "file_s3_events",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("space_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("file_spaces.id", ondelete="CASCADE"), nullable=False),
        sa.Column("destination", sa.JSON(), nullable=False),
        sa.Column("payload", sa.JSON(), nullable=False),
        sa.Column("attempts", sa.BigInteger(), nullable=False),
        sa.Column("next_attempt_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_file_s3_events_space_id", "file_s3_events", ["space_id"])
    op.create_index("ix_file_s3_events_next_attempt_at", "file_s3_events", ["next_attempt_at"])


def downgrade():
    """禁止丢弃包含历史版本的存储结构。"""
    raise RuntimeError("该迁移包含对象历史版本，请通过数据库备份恢复")
