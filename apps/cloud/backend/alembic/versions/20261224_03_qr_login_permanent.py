"""扫码登录改为永久有效，移除有效期配置。"""

from alembic import op
import sqlalchemy as sa

revision = "20261224_03"
down_revision = "20261224_02"
branch_labels = None
depends_on = None


def upgrade() -> None:
    """删除二维码有效期字段。"""
    op.drop_column("auth_settings", "qr_login_expire_seconds")


def downgrade() -> None:
    """恢复二维码有效期字段，默认 30 秒。"""
    op.add_column(
        "auth_settings",
        sa.Column("qr_login_expire_seconds", sa.Integer(), nullable=True),
    )
    op.execute("UPDATE auth_settings SET qr_login_expire_seconds = 30")
