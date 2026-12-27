"""保存推送发送模式、渠道优先级和手机接收顺序。"""

from alembic import op
import sqlalchemy as sa

revision = "20261228_00"
down_revision = "20261227_00"
branch_labels = None
depends_on = None

模式表 = ("notification_tokens", "scheduled_tasks", "friend_link_notification_outbox")
渠道表 = "friend_link_notification_channels"


def upgrade() -> None:
    for table in 模式表:
        op.add_column(table, sa.Column("send_mode", sa.String(16), nullable=False, server_default="parallel"))
    op.execute("""UPDATE scheduled_task_runs
        SET snapshot = (snapshot::jsonb || '{"send_mode":"parallel"}'::jsonb)::json
        WHERE status IN ('queued', 'running')""")
    op.add_column("user_device_sessions", sa.Column("phone_push_position", sa.Integer()))
    op.add_column(渠道表, sa.Column("position", sa.Integer()))
    op.add_column(渠道表, sa.Column("default_position", sa.Integer()))
    op.execute("""WITH ranked AS (
            SELECT channel_id, row_number() OVER (ORDER BY channel_id) - 1 AS pos
            FROM friend_link_notification_channels
        )
        UPDATE friend_link_notification_channels c
        SET position = ranked.pos, default_position = CASE WHEN c.is_default THEN ranked.pos END
        FROM ranked WHERE c.channel_id = ranked.channel_id""")
    op.alter_column(渠道表, "position", nullable=False)
    op.drop_column(渠道表, "is_default")


def downgrade() -> None:
    op.add_column(渠道表, sa.Column("is_default", sa.Boolean(), nullable=False, server_default=sa.true()))
    op.execute("UPDATE friend_link_notification_channels SET is_default = (default_position IS NOT NULL)")
    op.drop_column(渠道表, "default_position")
    op.drop_column(渠道表, "position")
    op.drop_column("user_device_sessions", "phone_push_position")
    op.execute("DELETE FROM system_settings WHERE key = 'friend_link_send_mode'")
    op.execute("UPDATE scheduled_task_runs SET snapshot = (snapshot::jsonb - 'send_mode')::json WHERE snapshot::jsonb ? 'send_mode'")
    for table in 模式表:
        op.drop_column(table, "send_mode")
