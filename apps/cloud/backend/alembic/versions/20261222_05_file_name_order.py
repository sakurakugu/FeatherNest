"""文件列表按中文和数字自然排序。"""

from alembic import op

revision = "20261222_05"
down_revision = "20261222_04"
branch_labels = None
depends_on = None


def upgrade() -> None:
    """为文件分页创建中文自然排序规则。"""
    op.execute("CREATE COLLATION file_name_zh (provider = icu, locale = 'zh-CN-u-kn-true-ks-level1', deterministic = false)")


def downgrade() -> None:
    """移除文件名排序规则。"""
    op.execute("DROP COLLATION file_name_zh")
