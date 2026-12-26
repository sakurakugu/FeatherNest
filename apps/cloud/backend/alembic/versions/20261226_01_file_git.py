"""为目录添加 Git 仓库、专用凭证、变更队列和历史包。"""

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import ARRAY, JSONB

revision = "20261226_01"
down_revision = "20261226_00"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "file_git_repositories",
        sa.Column("id", sa.UUID(), primary_key=True),
        sa.Column("name", sa.String(63), nullable=False, unique=True),
        sa.Column(
            "root_folder_id",
            sa.UUID(),
            sa.ForeignKey("file_nodes.id", ondelete="SET NULL"),
            unique=True,
        ),
        sa.Column("enabled", sa.Boolean(), nullable=False),
        sa.Column("refs", JSONB(), nullable=False),
        sa.Column("manifest", JSONB(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )

    def repo_id(**kwargs):
        return sa.Column(
            "repo_id",
            sa.UUID(),
            sa.ForeignKey("file_git_repositories.id", ondelete="CASCADE"),
            nullable=False,
            **kwargs,
        )

    op.create_table(
        "file_git_credentials",
        sa.Column("id", sa.UUID(), primary_key=True),
        repo_id(index=True),
        sa.Column("label", sa.String(100), nullable=False),
        sa.Column("digest", sa.String(64), nullable=False, unique=True),
        sa.Column("read_only", sa.Boolean(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_table(
        "file_git_changes",
        sa.Column("id", sa.BigInteger(), primary_key=True),
        repo_id(index=True),
        sa.Column("changes", JSONB(), nullable=False),
        sa.Column("pins", ARRAY(sa.String(500)), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_table(
        "file_git_packs",
        repo_id(primary_key=True),
        sa.Column("checksum", sa.String(40), primary_key=True),
        sa.Column("data", sa.LargeBinary(), nullable=False),
    )


def downgrade():
    for table in ("packs", "changes", "credentials", "repositories"):
        op.drop_table("file_git_" + table)
