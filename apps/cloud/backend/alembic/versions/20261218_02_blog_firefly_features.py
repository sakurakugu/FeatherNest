"""博客动态补充定位、置顶与可见性，文章补充置顶。"""

from alembic import op
import sqlalchemy as sa

revision = "20261218_02"
down_revision = "20261218_01"
branch_labels = None
depends_on = None


def upgrade() -> None:
    """为动态与文章补齐 Firefly 式展示字段，并回填 Feed 置顶状态。"""
    op.add_column(
        "moments",
        sa.Column("pinned", sa.Boolean(), nullable=False, server_default=sa.false()),
    )
    op.add_column("moments", sa.Column("location", sa.String(length=100), nullable=True))
    op.add_column(
        "moments",
        sa.Column("visibility", sa.String(length=20), nullable=False, server_default="login_required"),
    )
    op.create_check_constraint(
        "ck_moments_visibility",
        "moments",
        "visibility IN ('login_required', 'public')",
    )
    op.create_index("ix_moments_pinned_published_at", "moments", ["pinned", "published_at"])
    op.drop_column("moments", "title")

    op.add_column(
        "articles",
        sa.Column("pinned", sa.Boolean(), nullable=False, server_default=sa.false()),
    )
    op.add_column(
        "blog_publications",
        sa.Column("pinned", sa.Boolean(), nullable=False, server_default=sa.false()),
    )
    op.add_column(
        "feed_items",
        sa.Column("pinned", sa.Boolean(), nullable=False, server_default=sa.false()),
    )

    op.execute(
        "UPDATE feed_items SET pinned = COALESCE(bp.pinned, false) "
        "FROM blog_publications bp "
        "WHERE feed_items.type = 'article' AND feed_items.source_id = bp.id"
    )
    op.execute(
        "UPDATE feed_items SET pinned = COALESCE(m.pinned, false) "
        "FROM moments m "
        "WHERE feed_items.type = 'moment' AND feed_items.source_id = m.id"
    )


def downgrade() -> None:
    """移除动态定位/置顶/可见性与文章置顶字段。"""
    op.add_column("moments", sa.Column("title", sa.String(length=100), nullable=True))
    op.drop_index("ix_moments_pinned_published_at", table_name="moments")
    op.drop_constraint("ck_moments_visibility", "moments", type_="check")
    op.drop_column("moments", "visibility")
    op.drop_column("moments", "location")
    op.drop_column("moments", "pinned")

    op.drop_column("feed_items", "pinned")
    op.drop_column("blog_publications", "pinned")
    op.drop_column("articles", "pinned")
