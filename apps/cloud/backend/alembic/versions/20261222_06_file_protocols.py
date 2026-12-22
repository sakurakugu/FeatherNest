"""统一文件节点并增加 S3 访问空间、密钥与上传会话。

Revision ID: 20261222_06
Revises: 20261222_05
"""

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision = "20261222_06"
down_revision = "20261222_05"
branch_labels = None
depends_on = None


def upgrade() -> None:
    """保留节点 ID 和对象键，将旧文件与目录迁入统一目录树。"""
    for statement in """
        CREATE TABLE file_nodes (
            id uuid PRIMARY KEY, kind varchar(10) NOT NULL, parent_id uuid,
            name varchar(500) NOT NULL, purpose filepurpose NOT NULL DEFAULT 'file',
            revision bigint NOT NULL DEFAULT 1, is_deleted boolean NOT NULL DEFAULT false,
            deleted_at timestamptz, purge_after timestamptz, purged_at timestamptz,
            created_at timestamptz NOT NULL, updated_at timestamptz NOT NULL,
            CONSTRAINT ck_file_nodes_kind CHECK (kind IN ('file', 'folder')),
            CONSTRAINT ck_file_nodes_parent CHECK (parent_id IS NULL OR parent_id <> id),
            CONSTRAINT ck_file_nodes_deleted_state CHECK (
                (is_deleted = false AND deleted_at IS NULL AND purge_after IS NULL) OR
                (is_deleted = true AND deleted_at IS NOT NULL AND purge_after IS NOT NULL))
        );
        INSERT INTO file_nodes
            (id, kind, parent_id, name, is_deleted, deleted_at, purge_after, created_at, updated_at)
        SELECT id, 'folder', parent_id, name, is_deleted, deleted_at, purge_after, created_at, updated_at
        FROM file_folders;
        INSERT INTO file_nodes
            (id, kind, parent_id, name, purpose, is_deleted, deleted_at, purge_after, purged_at, created_at, updated_at)
        SELECT id, 'file', folder_id, original_name, purpose, is_deleted, deleted_at, purge_after, purged_at, created_at, updated_at
        FROM files;
        ALTER TABLE file_nodes ADD FOREIGN KEY (parent_id) REFERENCES file_nodes(id);
        CREATE TABLE file_blobs (
            id uuid PRIMARY KEY REFERENCES file_nodes(id) ON DELETE CASCADE,
            storage_key varchar(500) UNIQUE NOT NULL, size bigint NOT NULL,
            mime_type varchar(100) NOT NULL, etag varchar(80), object_metadata json NOT NULL DEFAULT '{}'
        );
        INSERT INTO file_blobs (id, storage_key, size, mime_type)
        SELECT id, storage_key, size, mime_type FROM files;
    """.split(";"):
        if statement.strip():
            op.execute(statement)
    # 旧版允许文件与目录重名，也允许重复文件；逐一改名并保留所有内容。
    op.execute("""
        DO $$
        DECLARE item record; candidate text; suffix integer;
        BEGIN
            FOR item IN
                SELECT id, parent_id, name FROM (
                    SELECT *, row_number() OVER (PARTITION BY parent_id, name ORDER BY kind DESC, created_at, id) AS position
                    FROM file_nodes WHERE is_deleted = false AND purpose = 'file'
                ) ranked WHERE position > 1
            LOOP
                suffix := 0;
                candidate := left(item.name, 455) || '~' || item.id::text;
                WHILE EXISTS (SELECT 1 FROM file_nodes WHERE parent_id IS NOT DISTINCT FROM item.parent_id
                    AND name = candidate AND is_deleted = false AND purpose = 'file') LOOP
                    suffix := suffix + 1;
                    candidate := left(item.name, 445) || '~' || item.id::text || '-' || suffix::text;
                END LOOP;
                UPDATE file_nodes SET name = candidate WHERE id = item.id;
                RAISE NOTICE '迁移重名文件节点 % 为 %', item.id, candidate;
            END LOOP;
        END $$;
    """)
    for statement in """
        CREATE UNIQUE INDEX uq_file_nodes_active_name ON file_nodes (parent_id, name)
            NULLS NOT DISTINCT WHERE is_deleted = false AND purpose = 'file';
        CREATE INDEX ix_file_nodes_parent_deleted ON file_nodes(parent_id, is_deleted);
        CREATE INDEX ix_file_nodes_purge_after ON file_nodes(is_deleted, purge_after);
    """.split(";"):
        if statement.strip():
            op.execute(statement)
    for table, column in [("user_device_sessions", "webdav_root_folder_id"), ("material_assets", "file_id")]:
        inspector = sa.inspect(op.get_bind())
        if not inspector.has_table(table):
            continue
        for fk in inspector.get_foreign_keys(table):
            if fk["constrained_columns"] == [column]:
                op.drop_constraint(fk["name"], table, type_="foreignkey")
        op.create_foreign_key(None, table, "file_nodes", [column], ["id"],
                              ondelete="SET NULL" if table == "user_device_sessions" else "CASCADE")
    op.drop_table("files")
    op.drop_table("file_folders")
    uuid = postgresql.UUID(as_uuid=True)
    op.create_table(
        "file_spaces", sa.Column("id", uuid, primary_key=True),
        sa.Column("name", sa.String(63), nullable=False, unique=True),
        sa.Column("root_folder_id", uuid, sa.ForeignKey("file_nodes.id", ondelete="CASCADE"), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_table(
        "file_credentials", sa.Column("id", uuid, primary_key=True),
        sa.Column("space_id", uuid, sa.ForeignKey("file_spaces.id", ondelete="CASCADE"), nullable=False, index=True),
        sa.Column("name", sa.String(100), nullable=False),
        sa.Column("access_key_id", sa.String(40), unique=True, nullable=False),
        sa.Column("encrypted_secret", sa.Text(), nullable=False),
        sa.Column("read_only", sa.Boolean(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("last_used_at", sa.DateTime(timezone=True)),
        sa.Column("revoked_at", sa.DateTime(timezone=True)),
    )
    op.create_table(
        "file_multipart_uploads", sa.Column("id", uuid, primary_key=True),
        sa.Column("credential_id", uuid, sa.ForeignKey("file_credentials.id", ondelete="CASCADE"), nullable=False, index=True),
        sa.Column("space_id", uuid, sa.ForeignKey("file_spaces.id", ondelete="CASCADE"), nullable=False),
        sa.Column("object_key", sa.String(1024), nullable=False),
        sa.Column("mime_type", sa.String(100), nullable=False),
        sa.Column("object_metadata", sa.JSON(), nullable=False),
        sa.Column("parts", sa.JSON(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_table(
        "file_storage_cleanup", sa.Column("storage_key", sa.String(500), primary_key=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )


def downgrade() -> None:
    """多协议文件模型采用单向迁移，回退时应恢复迁移前的数据库备份。"""
    raise RuntimeError("该迁移合并了文件与目录模型，请通过数据库备份恢复旧结构")
