"""重构 AI 协议、工具权限与调用观测字段。"""

from alembic import op
import sqlalchemy as sa

revision = "20261218_00"
down_revision = "20261129_03"
branch_labels = None
depends_on = None


def upgrade() -> None:
    """升级 AI 管理配置与日志。"""
    op.drop_column("ai_settings", "access_policy")
    op.drop_column("ai_settings", "provider")
    op.drop_column("ai_settings", "allow_attachments")
    op.drop_column("ai_settings", "max_attachment_size_mb")
    op.alter_column(
        "ai_settings", "max_tokens", new_column_name="max_output_tokens", server_default="4096"
    )
    op.alter_column(
        "ai_settings", "daily_limit_per_user", new_column_name="daily_limit", server_default="1000"
    )
    op.alter_column("ai_settings", "timeout_seconds", server_default="120")
    op.add_column(
        "ai_settings",
        sa.Column("api_format", sa.String(32), nullable=False, server_default="chat_completions"),
    )
    op.alter_column("ai_settings", "api_format", server_default="responses")
    op.add_column(
        "ai_settings",
        sa.Column("reasoning_effort", sa.String(32), nullable=False, server_default=""),
    )
    op.add_column("ai_settings", sa.Column("temperature", sa.Float(), nullable=True))
    op.add_column(
        "ai_settings",
        sa.Column("tool_scope", sa.String(16), nullable=False, server_default="readonly"),
    )
    op.add_column(
        "ai_settings",
        sa.Column("max_tool_rounds", sa.Integer(), nullable=False, server_default="4"),
    )
    op.drop_column("ai_call_logs", "provider")
    op.drop_column("ai_call_logs", "attachment_count")
    op.add_column(
        "ai_call_logs",
        sa.Column("api_format", sa.String(32), nullable=False, server_default="chat_completions"),
    )
    op.add_column(
        "ai_call_logs",
        sa.Column("source", sa.String(100), nullable=False, server_default="历史调用"),
    )
    for name in ("cached_tokens", "reasoning_tokens", "first_token_ms"):
        op.add_column("ai_call_logs", sa.Column(name, sa.Integer(), nullable=True))
    op.add_column(
        "ai_call_logs", sa.Column("tool_calls", sa.Integer(), nullable=False, server_default="0")
    )
    op.add_column("ai_call_logs", sa.Column("finish_reason", sa.String(100), nullable=True))


def downgrade() -> None:
    """恢复升级前的字段结构。"""
    for name in (
        "api_format",
        "source",
        "cached_tokens",
        "reasoning_tokens",
        "first_token_ms",
        "tool_calls",
        "finish_reason",
    ):
        op.drop_column("ai_call_logs", name)
    op.add_column(
        "ai_call_logs",
        sa.Column("provider", sa.String(64), nullable=False, server_default="openai_compatible"),
    )
    op.add_column(
        "ai_call_logs",
        sa.Column("attachment_count", sa.Integer(), nullable=False, server_default="0"),
    )
    for name in ("api_format", "reasoning_effort", "temperature", "tool_scope", "max_tool_rounds"):
        op.drop_column("ai_settings", name)
    op.alter_column(
        "ai_settings", "max_output_tokens", new_column_name="max_tokens", server_default="1024"
    )
    op.alter_column(
        "ai_settings", "daily_limit", new_column_name="daily_limit_per_user", server_default="100"
    )
    op.alter_column("ai_settings", "timeout_seconds", server_default="30")
    op.add_column(
        "ai_settings",
        sa.Column("provider", sa.String(64), nullable=False, server_default="openai_compatible"),
    )
    op.add_column(
        "ai_settings",
        sa.Column("access_policy", sa.String(32), nullable=False, server_default="login"),
    )
    op.add_column(
        "ai_settings",
        sa.Column("allow_attachments", sa.Boolean(), nullable=False, server_default=sa.false()),
    )
    op.add_column(
        "ai_settings",
        sa.Column("max_attachment_size_mb", sa.Integer(), nullable=False, server_default="10"),
    )
