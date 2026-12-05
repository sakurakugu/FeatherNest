"""移除定时任务超时和数据库日志字段。"""

from alembic import op
import sqlalchemy as sa
import os
from pathlib import Path

revision = "20261129_03"
down_revision = "20261129_02"
branch_labels = None
depends_on = None


def upgrade() -> None:
    log_root = Path(os.getenv("SCHEDULED_TASKS_DIR", ".cache/scheduled-tasks")).resolve() / "runs"
    rows = op.get_bind().execute(sa.text("SELECT id, output FROM scheduled_task_runs WHERE output <> ''"))
    for run_id, output in rows:
        log_dir = log_root / str(run_id)
        log_dir.mkdir(parents=True, exist_ok=True)
        (log_dir / "output.log").write_text(output, encoding="utf-8")
    op.drop_column("scheduled_tasks", "timeout_seconds")
    op.drop_column("scheduled_task_runs", "output")


def downgrade() -> None:
    op.add_column("scheduled_tasks", sa.Column("timeout_seconds", sa.Integer(), nullable=False, server_default="300"))
    op.add_column("scheduled_task_runs", sa.Column("output", sa.Text(), nullable=False, server_default=""))
