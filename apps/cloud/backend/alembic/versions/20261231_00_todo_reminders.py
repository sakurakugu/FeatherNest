"""待办提醒规则、全局配置和按触发时间去重的投递记录。"""

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import JSONB, UUID

from app.shared.kernel.config import settings

revision = "20261231_00"
down_revision = "20261229_00"
branch_labels = None
depends_on = None


def upgrade() -> None:
    for name in ("start_date_only", "end_date_only"):
        op.add_column("todos", sa.Column(name, sa.Boolean(), nullable=False, server_default=sa.false()))
    op.add_column("todos", sa.Column("reminders", JSONB()))
    op.add_column("todos", sa.Column("reminder_channel_ids", JSONB()))
    # 旧表单把纯日期保存为本地零点。已有截止日期的待办由用户手动开启提醒。
    op.execute(sa.text("""
        UPDATE todos SET
            start_date_only = coalesce((start_date AT TIME ZONE :zone)::time = '00:00', false),
            end_date_only = coalesce((end_date AT TIME ZONE :zone)::time = '00:00', false),
            reminders = CASE WHEN end_date IS NOT NULL THEN '[]'::jsonb END
    """).bindparams(zone=settings.APP_TIMEZONE))
    op.create_table(
        "todo_reminder_settings",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=False),
        sa.Column("config", JSONB(), nullable=False),
    )
    op.create_table(
        "todo_reminders",
        sa.Column("todo_id", UUID(), sa.ForeignKey("todos.id", ondelete="CASCADE"), primary_key=True),
        sa.Column("remind_at", sa.DateTime(timezone=True), primary_key=True),
        sa.Column("status", sa.String(16), nullable=False),
        sa.Column("claimed_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("history_id", UUID(), nullable=False),
        sa.Column("succeeded", JSONB(), nullable=False),
        sa.Column("retry_count", sa.Integer(), nullable=False),
        sa.Column("next_retry_at", sa.DateTime(timezone=True)),
        sa.Column("sent_at", sa.DateTime(timezone=True)),
    )


def downgrade() -> None:
    op.drop_table("todo_reminders")
    op.drop_table("todo_reminder_settings")
    for name in ("reminder_channel_ids", "reminders", "end_date_only", "start_date_only"):
        op.drop_column("todos", name)
