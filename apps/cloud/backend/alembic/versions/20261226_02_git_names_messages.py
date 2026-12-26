"""仓库名忽略大小写判重，变更入队时保存提交消息。"""

from alembic import op
import sqlalchemy as sa

revision = "20261226_02"
down_revision = "20261226_01"
branch_labels = None
depends_on = None


def upgrade():
    op.create_index(
        "uq_file_git_repositories_lower_name",
        "file_git_repositories",
        [sa.text("lower(name)")],
        unique=True,
    )
    op.drop_constraint("file_git_repositories_name_key", "file_git_repositories", type_="unique")
    op.add_column("file_git_changes", sa.Column("message", sa.Text()))
    # 迁移前入队的记录没有旧清单，只能确定变更路径数。
    op.execute("""
        UPDATE file_git_changes
        SET message = '同步: ' || (SELECT count(*) FROM jsonb_object_keys(changes)) || ' 项变更'
    """)
    op.alter_column("file_git_changes", "message", nullable=False)


def downgrade():
    op.drop_column("file_git_changes", "message")
    op.create_unique_constraint("file_git_repositories_name_key", "file_git_repositories", ["name"])
    op.drop_index("uq_file_git_repositories_lower_name", table_name="file_git_repositories")
