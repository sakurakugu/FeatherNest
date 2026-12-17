"""精简单人使用的 AI 运行参数。"""

from alembic import op
import sqlalchemy as sa

revision = "20261218_01"
down_revision = "20261218_00"
branch_labels = None
depends_on = None


def upgrade() -> None:
    """移除温度和每日配额，输出预算默认交由模型决定。"""
    op.drop_column("ai_settings", "temperature")
    op.drop_column("ai_settings", "daily_limit")
    op.alter_column("ai_settings", "max_output_tokens", nullable=True, server_default=None)
    op.alter_column("ai_settings", "max_tool_rounds", server_default="8")
    op.alter_column("ai_settings", "timeout_seconds", server_default="300")
    op.execute(
        "UPDATE ai_settings SET max_output_tokens = NULL, max_tool_rounds = 8, timeout_seconds = 300"
    )


def downgrade() -> None:
    """恢复迁移前的字段结构和默认值。"""
    op.execute("UPDATE ai_settings SET max_output_tokens = 4096 WHERE max_output_tokens IS NULL")
    op.alter_column("ai_settings", "max_output_tokens", nullable=False, server_default="4096")
    op.alter_column("ai_settings", "max_tool_rounds", server_default="4")
    op.alter_column("ai_settings", "timeout_seconds", server_default="120")
    op.add_column("ai_settings", sa.Column("temperature", sa.Float(), nullable=True))
    op.add_column(
        "ai_settings",
        sa.Column("daily_limit", sa.Integer(), nullable=False, server_default="1000"),
    )
