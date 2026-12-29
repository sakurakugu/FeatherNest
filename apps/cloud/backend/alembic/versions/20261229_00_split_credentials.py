"""拆分访问凭证表：WebDAV/MCP 独立存储，S3/Git 表统一改名。"""

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision = "20261229_00"
down_revision = "20261228_02"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.rename_table("file_credentials", "credentials_s3")
    op.rename_table("file_git_credentials", "credentials_git")

    op.create_table(
        "credentials_webdav",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("token_hash", sa.String(64), nullable=False, unique=True),
        sa.Column("username", sa.String(100), nullable=False),
        sa.Column(
            "root_folder_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("file_nodes.id", ondelete="SET NULL"),
        ),
        sa.Column(
            "expose_root_folder",
            sa.Boolean(),
            nullable=False,
            server_default=sa.text("true"),
        ),
        sa.Column("last_ip", sa.String(64)),
        sa.Column("last_user_agent", sa.String(500)),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("last_used_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("revoked_at", sa.DateTime(timezone=True)),
    )

    op.create_table(
        "credentials_mcp",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("token_hash", sa.String(64), nullable=False, unique=True),
        sa.Column("name", sa.String(100), nullable=False),
        sa.Column("scope", sa.String(20), nullable=False, server_default="mcp_readonly"),
        sa.Column("mcp_modules", postgresql.JSONB(astext_type=sa.Text())),
        sa.Column("client_version", sa.String(50)),
        sa.Column("platform", sa.String(50)),
        sa.Column("last_ip", sa.String(64)),
        sa.Column("last_user_agent", sa.String(500)),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("last_used_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("revoked_at", sa.DateTime(timezone=True)),
    )
    op.create_index("ix_credentials_mcp_created_at", "credentials_mcp", ["created_at"])

    op.execute(
        """
        INSERT INTO credentials_webdav (
            id, token_hash, username, root_folder_id, expose_root_folder,
            last_ip, last_user_agent, expires_at, last_used_at, created_at, revoked_at
        )
        SELECT
            id, token_hash, device_name, webdav_root_folder_id, webdav_expose_root_folder,
            last_ip, last_user_agent, expires_at, last_used_at, created_at, revoked_at
        FROM user_device_sessions
        WHERE device_type::text = 'webdav'
        """
    )
    op.execute(
        """
        INSERT INTO credentials_mcp (
            id, token_hash, name, scope, mcp_modules, client_version, platform,
            last_ip, last_user_agent, expires_at, last_used_at, created_at, revoked_at
        )
        SELECT
            id, token_hash, device_name, scope::text, mcp_modules, client_version, platform,
            last_ip, last_user_agent, expires_at, last_used_at, created_at, revoked_at
        FROM user_device_sessions
        WHERE device_type::text = 'mcp'
        """
    )

    op.execute(
        "ALTER TABLE mcp_operation_logs "
        "DROP CONSTRAINT IF EXISTS mcp_operation_logs_device_session_id_fkey"
    )
    op.create_foreign_key(
        "mcp_operation_logs_device_session_id_fkey",
        "mcp_operation_logs",
        "credentials_mcp",
        ["device_session_id"],
        ["id"],
        ondelete="SET NULL",
    )

    op.execute(
        "DELETE FROM user_device_sessions WHERE device_type::text IN ('webdav', 'mcp')"
    )
    op.drop_column("user_device_sessions", "webdav_root_folder_id")
    op.drop_column("user_device_sessions", "webdav_expose_root_folder")
    op.drop_column("user_device_sessions", "mcp_modules")


def downgrade() -> None:
    op.add_column(
        "user_device_sessions",
        sa.Column("webdav_root_folder_id", postgresql.UUID(as_uuid=True)),
    )
    op.create_foreign_key(
        "user_device_sessions_webdav_root_folder_id_fkey",
        "user_device_sessions",
        "file_nodes",
        ["webdav_root_folder_id"],
        ["id"],
        ondelete="SET NULL",
    )
    op.add_column(
        "user_device_sessions",
        sa.Column(
            "webdav_expose_root_folder",
            sa.Boolean(),
            nullable=False,
            server_default=sa.text("true"),
        ),
    )
    op.add_column(
        "user_device_sessions",
        sa.Column("mcp_modules", postgresql.JSONB(astext_type=sa.Text())),
    )

    op.execute(
        """
        INSERT INTO user_device_sessions (
            id, token_hash, device_name, device_type, scope, webdav_root_folder_id,
            webdav_expose_root_folder, last_ip, last_user_agent, expires_at,
            last_used_at, created_at, revoked_at
        )
        SELECT
            id, token_hash, username, 'webdav', 'full_client', root_folder_id,
            expose_root_folder, last_ip, last_user_agent, expires_at,
            last_used_at, created_at, revoked_at
        FROM credentials_webdav
        """
    )
    op.execute(
        """
        INSERT INTO user_device_sessions (
            id, token_hash, device_name, device_type, scope, mcp_modules,
            client_version, platform, last_ip, last_user_agent, expires_at,
            last_used_at, created_at, revoked_at
        )
        SELECT
            id, token_hash, name, 'mcp', scope::devicesessionscope, mcp_modules,
            client_version, platform, last_ip, last_user_agent, expires_at,
            last_used_at, created_at, revoked_at
        FROM credentials_mcp
        """
    )

    op.execute(
        "ALTER TABLE mcp_operation_logs "
        "DROP CONSTRAINT IF EXISTS mcp_operation_logs_device_session_id_fkey"
    )
    op.create_foreign_key(
        "mcp_operation_logs_device_session_id_fkey",
        "mcp_operation_logs",
        "user_device_sessions",
        ["device_session_id"],
        ["id"],
        ondelete="SET NULL",
    )

    op.drop_index("ix_credentials_mcp_created_at", table_name="credentials_mcp")
    op.drop_table("credentials_mcp")
    op.drop_table("credentials_webdav")
    op.rename_table("credentials_git", "file_git_credentials")
    op.rename_table("credentials_s3", "file_credentials")
