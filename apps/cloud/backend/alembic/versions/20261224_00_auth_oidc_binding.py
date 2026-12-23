"""用户表增加 OIDC 身份绑定字段。"""

from alembic import op
import sqlalchemy as sa

revision = "20261224_00"
down_revision = "20261223_03"
branch_labels = None
depends_on = None


def upgrade() -> None:
    """为唯一用户表补充 OIDC Issuer 与 Subject 绑定字段。"""
    op.add_column("user", sa.Column("oidc_issuer", sa.String(length=255), nullable=True))
    op.add_column("user", sa.Column("oidc_subject", sa.String(length=255), nullable=True))


def downgrade() -> None:
    """移除 OIDC 身份绑定字段。"""
    op.drop_column("user", "oidc_subject")
    op.drop_column("user", "oidc_issuer")
