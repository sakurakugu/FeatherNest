"""文章和博客发布快照增加系列名称与系列内序号。"""

from alembic import op
import sqlalchemy as sa

revision = "20261222_00"
down_revision = "20261218_02"
branch_labels = None
depends_on = None


def upgrade() -> None:
    """为文章与发布快照补充系列字段。"""
    op.add_column("articles", sa.Column("series", sa.String(length=100), nullable=True))
    op.add_column("articles", sa.Column("series_order", sa.Integer(), nullable=True))
    op.add_column("blog_publications", sa.Column("series", sa.String(length=100), nullable=True))
    op.add_column("blog_publications", sa.Column("series_order", sa.Integer(), nullable=True))


def downgrade() -> None:
    """移除文章与发布快照的系列字段。"""
    op.drop_column("blog_publications", "series_order")
    op.drop_column("blog_publications", "series")
    op.drop_column("articles", "series_order")
    op.drop_column("articles", "series")
