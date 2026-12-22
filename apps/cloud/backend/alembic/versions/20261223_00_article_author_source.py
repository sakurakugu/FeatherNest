"""文章与发布快照增加作者名、来源链接字段。"""

from alembic import op
import sqlalchemy as sa

revision = "20261223_00"
down_revision = "20261222_08"
branch_labels = None
depends_on = None


def upgrade() -> None:
    """为文章与发布快照补充转载署名信息。"""
    op.add_column("articles", sa.Column("author_name", sa.String(length=100), nullable=True))
    op.add_column("articles", sa.Column("source_url", sa.String(length=500), nullable=True))
    op.add_column("blog_publications", sa.Column("author_name", sa.String(length=100), nullable=True))
    op.add_column("blog_publications", sa.Column("source_url", sa.String(length=500), nullable=True))


def downgrade() -> None:
    """移除文章与发布快照的转载署名信息。"""
    op.drop_column("blog_publications", "source_url")
    op.drop_column("blog_publications", "author_name")
    op.drop_column("articles", "source_url")
    op.drop_column("articles", "author_name")
