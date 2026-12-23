"""统一身份认证改为开关控制。"""

from alembic import op
import sqlalchemy as sa

revision = "20261224_04"
down_revision = "20261224_03"
branch_labels = None
depends_on = None


def upgrade() -> None:
    """新增 OIDC 开关字段，并按已有完整配置自动开启。"""
    op.add_column(
        "auth_settings",
        sa.Column("oidc_enabled", sa.Boolean(), nullable=True),
    )
    op.execute(
        """
        UPDATE auth_settings
        SET oidc_enabled = TRUE
        WHERE COALESCE(oidc_issuer, '') <> ''
          AND COALESCE(oidc_client_id, '') <> ''
          AND COALESCE(oidc_client_secret_ciphertext, '') <> ''
        """
    )


def downgrade() -> None:
    """删除 OIDC 开关字段。"""
    op.drop_column("auth_settings", "oidc_enabled")
