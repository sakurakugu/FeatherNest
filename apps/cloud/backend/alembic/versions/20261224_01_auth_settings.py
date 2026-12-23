"""新增认证扩展配置表。"""

from alembic import op
import sqlalchemy as sa

revision = "20261224_01"
down_revision = "20261224_00"
branch_labels = None
depends_on = None


def upgrade() -> None:
    """创建认证扩展配置表。"""
    op.create_table(
        "auth_settings",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("captcha_provider", sa.String(length=32), nullable=True),
        sa.Column("turnstile_site_key", sa.String(length=255), nullable=True),
        sa.Column("turnstile_secret_ciphertext", sa.Text(), nullable=True),
        sa.Column("tencent_captcha_app_id", sa.String(length=100), nullable=True),
        sa.Column("tencent_captcha_app_secret_ciphertext", sa.Text(), nullable=True),
        sa.Column("tencent_captcha_region", sa.String(length=64), nullable=True),
        sa.Column("aliyun_captcha_access_key_id", sa.String(length=255), nullable=True),
        sa.Column("aliyun_captcha_access_key_secret_ciphertext", sa.Text(), nullable=True),
        sa.Column("aliyun_captcha_scene_id", sa.String(length=100), nullable=True),
        sa.Column("aliyun_captcha_prefix", sa.String(length=255), nullable=True),
        sa.Column("aliyun_captcha_endpoint", sa.String(length=255), nullable=True),
        sa.Column("oidc_issuer", sa.String(length=500), nullable=True),
        sa.Column("oidc_client_id", sa.String(length=255), nullable=True),
        sa.Column("oidc_client_secret_ciphertext", sa.Text(), nullable=True),
        sa.Column("oidc_scopes", sa.String(length=255), nullable=True),
        sa.Column("oidc_provider_name", sa.String(length=100), nullable=True),
        sa.Column("oidc_allowed_emails", sa.Text(), nullable=True),
        sa.Column("oidc_allowed_subjects", sa.Text(), nullable=True),
        sa.Column("oidc_redirect_uri", sa.String(length=500), nullable=True),
        sa.Column("oidc_redirect_path", sa.String(length=255), nullable=True),
        sa.Column("qr_login_enabled", sa.Boolean(), nullable=True),
        sa.Column("qr_login_expire_seconds", sa.Integer(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
    )


def downgrade() -> None:
    """删除认证扩展配置表。"""
    op.drop_table("auth_settings")
