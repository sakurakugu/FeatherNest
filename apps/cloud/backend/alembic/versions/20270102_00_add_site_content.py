"""站点运营内容表：站点标题描述、页脚、个人资料、横幅、许可、书签与项目。"""

from __future__ import annotations

import json

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import JSONB

from app.modules.site.defaults import 默认站点内容数据

revision = "20270102_00"
down_revision = "20261231_00"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "site_content",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=False),
        sa.Column("content", JSONB(), nullable=False),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
    )
    # 以现有硬编码内容作为初始值写入，后台保存后以数据库内容为准。
    op.execute(
        sa.text(
            "INSERT INTO site_content (id, content, updated_at) "
            "VALUES (1, CAST(:content AS jsonb), now())"
        ).bindparams(content=json.dumps(默认站点内容数据(), ensure_ascii=False))
    )


def downgrade() -> None:
    op.drop_table("site_content")
