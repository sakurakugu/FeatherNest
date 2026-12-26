"""保存文件可执行位，并从已有主分支回填文件和待提交快照。"""

import logging
import os
import subprocess
from tempfile import TemporaryDirectory

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import JSONB

revision = "20261226_03"
down_revision = "20261226_02"
branch_labels = None
depends_on = None

logger = logging.getLogger("alembic.runtime.migration")


def _读取可执行路径(db, repo_id, head):
    """只读取树，不检出工作区，也不修改仓库引用或历史包。"""
    if not head:
        return set()
    env = {k: v for k, v in os.environ.items() if not k.upper().startswith("GIT_")}
    env.update(GIT_CONFIG_GLOBAL=os.devnull, GIT_CONFIG_NOSYSTEM="1")
    with TemporaryDirectory() as tmp:

        def git(*args, data=b""):
            return subprocess.run(
                ["git", *args],
                cwd=tmp,
                env=env,
                input=data,
                capture_output=True,
                check=True,
                timeout=180,
            ).stdout

        git("init", "--bare", "--template=", "--object-format=sha1")
        for checksum in db.scalars(
            sa.text("SELECT checksum FROM file_git_packs WHERE repo_id=:id"), {"id": repo_id}
        ):
            pack = db.scalar(
                sa.text("SELECT data FROM file_git_packs WHERE repo_id=:id AND checksum=:checksum"),
                {"id": repo_id, "checksum": checksum},
            )
            git("index-pack", "--stdin", data=pack)
        return {
            row.split(b"\t", 1)[1].decode()
            for row in git("ls-tree", "-rz", head).split(b"\0")
            if row.startswith(b"100755 blob ")
        }


def _更新快照(db, table, column, row_id, snapshot):
    db.execute(
        sa.text(f"UPDATE {table} SET {column}=:snapshot WHERE id=:id").bindparams(
            sa.bindparam("snapshot", type_=JSONB)
        ),
        {"id": row_id, "snapshot": snapshot},
    )


def upgrade():
    op.add_column(
        "file_blobs",
        sa.Column("is_executable", sa.Boolean(), nullable=False, server_default=sa.false()),
    )
    db = op.get_bind()
    for repo_id, head, manifest in db.execute(
        sa.text("""
        SELECT id, refs->>'refs/heads/main', manifest FROM file_git_repositories FOR UPDATE
    """)
    ):
        executable = _读取可执行路径(db, repo_id, head)
        # 旧队列仅有路径和新存储键。覆盖沿用该路径的权限，删除后重建默认不可执行。
        for change_id, changes in db.execute(
            sa.text("SELECT id, changes FROM file_git_changes WHERE repo_id=:id ORDER BY id"),
            {"id": repo_id},
        ):
            delta = {}
            for path, key in changes.items():
                if key is None:
                    executable.discard(path)
                    delta[path] = None
                else:
                    delta[path] = [key, path in executable]
            _更新快照(db, "file_git_changes", "changes", change_id, delta)
        snapshot = {path: [key, path in executable] for path, key in manifest.items()}
        _更新快照(db, "file_git_repositories", "manifest", repo_id, snapshot)
        keys = [manifest[path] for path in executable if path in manifest]
        if keys:
            db.execute(
                sa.text(
                    "UPDATE file_blobs SET is_executable=true WHERE storage_key=ANY(CAST(:keys AS text[]))"
                ),
                {"keys": keys},
            )
        logger.info("已迁移 Git 可执行位：repo=%s 可执行文件数=%d", repo_id, len(keys))


def downgrade():
    for table, column in (("file_git_repositories", "manifest"), ("file_git_changes", "changes")):
        op.execute(f"""
            UPDATE {table} SET {column}=COALESCE((
                SELECT jsonb_object_agg(key, value->0) FROM jsonb_each({column})
            ), '{{}}'::jsonb)
        """)
    op.drop_column("file_blobs", "is_executable")
