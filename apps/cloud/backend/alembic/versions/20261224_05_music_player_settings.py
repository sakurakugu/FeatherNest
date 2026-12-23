"""新增音乐播放器配置表。"""

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision = "20261224_05"
down_revision = "20261224_04"
branch_labels = None
depends_on = None


def upgrade() -> None:
    """创建保存音乐播放器配置的单行表。"""
    op.create_table(
        "music_player_settings",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("mode", sa.String(length=20), nullable=False),
        sa.Column("volume", sa.Float(), nullable=False),
        sa.Column("play_mode", sa.String(length=20), nullable=False),
        sa.Column("show_lyrics", sa.Boolean(), nullable=False),
        sa.Column("meting_api", sa.Text(), nullable=False),
        sa.Column("meting_server", sa.String(length=20), nullable=False),
        sa.Column("meting_type", sa.String(length=20), nullable=False),
        sa.Column("meting_id", sa.String(length=200), nullable=False),
        sa.Column("meting_auth_ciphertext", sa.Text(), nullable=True),
        sa.Column("meting_fallback_apis", postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column("meting_cache_ttl_seconds", sa.Integer(), nullable=False),
        sa.Column("local_playlist", postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint("id = 1", name="ck_music_player_settings_singleton"),
        sa.PrimaryKeyConstraint("id"),
    )


def downgrade() -> None:
    """删除音乐播放器配置表。"""
    op.drop_table("music_player_settings")
