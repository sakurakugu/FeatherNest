"""为 MCP 令牌与 AI 配置增加工具模块范围。"""

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision = "20261224_06"
down_revision = "20261224_05"
branch_labels = None
depends_on = None


def upgrade() -> None:
    """新增按模块启用 MCP 工具所需的字段，空值表示启用全部模块。"""
    op.add_column(
        "user_device_sessions",
        sa.Column("mcp_modules", postgresql.JSONB(astext_type=sa.Text()), nullable=True),
    )
    op.add_column(
        "ai_settings",
        sa.Column("tool_modules", postgresql.JSONB(astext_type=sa.Text()), nullable=True),
    )


def downgrade() -> None:
    """移除工具模块范围字段。"""
    op.drop_column("ai_settings", "tool_modules")
    op.drop_column("user_device_sessions", "mcp_modules")
