"""记录文件凭证最近访问来源和 Git 令牌吊销历史。"""

from alembic import op
import sqlalchemy as sa

revision = "20261228_01"
down_revision = "20261228_00"
branch_labels = None
depends_on = None


def upgrade() -> None:
    for table in ("file_credentials", "file_git_credentials"):
        op.add_column(table, sa.Column("last_ip", sa.String(64)))
        op.add_column(table, sa.Column("last_user_agent", sa.String(500)))
    for column in ("last_used_at", "revoked_at"):
        op.add_column("file_git_credentials", sa.Column(column, sa.DateTime(timezone=True)))


def downgrade() -> None:
    # 旧版按记录是否存在判断令牌有效性，回退前必须移除已吊销的令牌。
    op.execute("DELETE FROM file_git_credentials WHERE revoked_at IS NOT NULL")
    for column in ("last_used_at", "revoked_at"):
        op.drop_column("file_git_credentials", column)
    for table in ("file_credentials", "file_git_credentials"):
        op.drop_column(table, "last_ip")
        op.drop_column(table, "last_user_agent")
