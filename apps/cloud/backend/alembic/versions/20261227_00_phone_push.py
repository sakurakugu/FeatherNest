"""限制内置手机渠道唯一，并按登录会话保存接收设置。"""

from alembic import op
import sqlalchemy as sa

revision = "20261227_00"
down_revision = "20261226_04"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_index(
        "uq_notification_channels_phone", "notification_channels", ["provider"],
        unique=True, postgresql_where=sa.text("provider = 'phone'"),
    )
    op.add_column("user_device_sessions", sa.Column("phone_push_enabled", sa.Boolean(), nullable=False, server_default=sa.true()))
    op.add_column("user_device_sessions", sa.Column("phone_push_note", sa.String(60)))
    op.add_column("user_device_sessions", sa.Column("phone_push_after", sa.String(41)))


def downgrade() -> None:
    op.drop_column("user_device_sessions", "phone_push_after")
    op.drop_column("user_device_sessions", "phone_push_note")
    op.drop_column("user_device_sessions", "phone_push_enabled")
    op.drop_index("uq_notification_channels_phone", table_name="notification_channels")
