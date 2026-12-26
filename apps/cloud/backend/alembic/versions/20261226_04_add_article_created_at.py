"""为文章与发布快照新增文章创建时间。"""

from __future__ import annotations

from alembic import op
import sqlalchemy as sa


revision = "20261226_04"
down_revision = "20261226_03"
branch_labels = None
depends_on = None


def upgrade() -> None:
    """补设文章自身创建时间，历史数据以文件创建时间回填。"""
    op.add_column(
        "articles",
        sa.Column(
            "article_created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("CURRENT_TIMESTAMP"),
        ),
    )
    op.execute(sa.text("UPDATE articles SET article_created_at = created_at"))
    op.alter_column("articles", "article_created_at", server_default=None)

    op.add_column(
        "blog_publications",
        sa.Column(
            "article_created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("CURRENT_TIMESTAMP"),
        ),
    )
    op.execute(
        sa.text(
            "UPDATE blog_publications AS b SET article_created_at = a.article_created_at "
            "FROM articles AS a WHERE a.id = b.id"
        )
    )
    op.alter_column("blog_publications", "article_created_at", server_default=None)


def downgrade() -> None:
    """移除文章创建时间字段。"""
    op.drop_column("blog_publications", "article_created_at")
    op.drop_column("articles", "article_created_at")
