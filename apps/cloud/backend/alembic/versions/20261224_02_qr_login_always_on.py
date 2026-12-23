"""扫码登录始终开启并默认 30 秒有效期。"""

from alembic import op
import sqlalchemy as sa

revision = "20261224_02"
down_revision = "20261224_01"
branch_labels = None
depends_on = None


def upgrade() -> None:
    """移除扫码登录开关字段，并把已有配置的有效期重置为默认 30 秒。"""
    op.drop_column("auth_settings", "qr_login_enabled")
    op.execute("UPDATE auth_settings SET qr_login_expire_seconds = 30")


def downgrade() -> None:
    """恢复扫码登录开关字段，并把有效期恢复为原先的默认 120 秒。"""
    op.add_column(
        "auth_settings",
        sa.Column("qr_login_enabled", sa.Boolean(), nullable=True),
    )
    op.execute("UPDATE auth_settings SET qr_login_enabled = TRUE, qr_login_expire_seconds = 120")
