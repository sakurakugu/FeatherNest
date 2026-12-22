"""修正文章分类标签的唯一索引结构，消除模型与数据库的漂移。

Revision ID: 20261222_08
Revises: 20261222_07
"""

from alembic import op
import sqlalchemy as sa

revision = "20261222_08"
down_revision = "20261222_07"
branch_labels = None
depends_on = None


SLUG_TABLES = (
    ("articles", "articles_slug_key", "ix_articles_slug"),
    ("categories", "categories_slug_key", "ix_categories_slug"),
    ("tags", "tags_slug_key", "ix_tags_slug"),
)


def upgrade() -> None:
    """将唯一约束合并为唯一索引，与模型声明保持一致。"""
    for table, constraint, index in SLUG_TABLES:
        op.drop_constraint(constraint, table, type_="unique")
        op.drop_index(index, table_name=table)
        op.create_index(index, table, ["slug"], unique=True)


def downgrade() -> None:
    """恢复唯一约束与普通索引的旧结构。"""
    for table, constraint, index in SLUG_TABLES:
        op.drop_index(index, table_name=table)
        op.create_index(index, table, ["slug"], unique=False)
        op.create_unique_constraint(constraint, table, ["slug"])
