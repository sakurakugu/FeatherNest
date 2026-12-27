"""保存推送历史和手机断线续收游标。"""

from alembic import op
import sqlalchemy as sa

revision = "20261228_02"
down_revision = "20261228_01"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "notification_history",
        sa.Column("id", sa.UUID(), primary_key=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("finished_at", sa.DateTime(timezone=True)),
        sa.Column("source", sa.String(32), nullable=False),
        sa.Column("token_id", sa.UUID()),
        sa.Column("token_name", sa.String(100)),
        sa.Column("resend_of", sa.UUID(), index=True),
        sa.Column("title", sa.Text(), nullable=False),
        sa.Column("content", sa.Text(), nullable=False),
        sa.Column("content_type", sa.String(16), nullable=False),
        sa.Column("icon", sa.String(16)),
        sa.Column("send_mode", sa.String(16), nullable=False),
        sa.Column("channels", sa.JSON(), nullable=False),
        sa.Column("results", sa.JSON(), nullable=False),
    )
    op.create_index("ix_notification_history_created", "notification_history", ["created_at", "id"])
    op.create_table(
        "notification_phone_events",
        sa.Column("position", sa.BigInteger(), primary_key=True, autoincrement=False),
        sa.Column("history_id", sa.UUID(), sa.ForeignKey("notification_history.id", ondelete="CASCADE"), nullable=False, index=True),
        sa.Column("icon", sa.String(16), nullable=False),
        sa.Column("target", sa.UUID()),
        sa.Column("ticket", sa.UUID()),
    )


def downgrade() -> None:
    op.drop_table("notification_phone_events")
    op.drop_table("notification_history")
