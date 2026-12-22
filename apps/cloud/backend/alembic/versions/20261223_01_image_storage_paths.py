"""图片对象存储路径去掉用户 ID。

文章、动态和文娱业务图片原本以 {用户ID}/articles|moments|media/... 保存。
单用户场景下归属已由文章、动态或文娱条目 ID 区分，迁移为不带用户前缀的路径，
并同步搬运对象存储中的文件及正文中的 /files/ 引用。
"""

from __future__ import annotations

import logging
from uuid import UUID

from alembic import op
import sqlalchemy as sa

revision = "20261223_01"
down_revision = "20261223_00"
branch_labels = None
depends_on = None

logger = logging.getLogger(__name__)

_图片表 = ("article_images", "moment_images", "media_assets")
_含文件引用的列 = (
    ("articles", "content"),
    ("articles", "cover_url"),
    ("blog_publications", "content"),
    ("blog_publications", "cover_url"),
)


def _去掉用户前缀(storage_key: str) -> str | None:
    """把 {用户ID}/业务目录/... 转换为 业务目录/...，不符合格式时返回 None。"""
    if "/" not in storage_key:
        return None
    prefix, rest = storage_key.split("/", 1)
    try:
        UUID(prefix)
    except ValueError:
        return None
    if not rest or rest.split("/", 1)[0] not in {"articles", "moments", "media"}:
        return None
    return rest


def _加上用户前缀(storage_key: str, user_id: str) -> str | None:
    """降级时把业务目录路径还原为用户 ID 前缀。"""
    if storage_key.split("/", 1)[0] not in {"articles", "moments", "media"}:
        return None
    return f"{user_id}/{storage_key}"


def _收集存储键(connection: sa.Connection) -> dict[str, str]:
    """收集三张业务图片表中带用户前缀的存储键。"""
    映射: dict[str, str] = {}
    for table in _图片表:
        rows = connection.execute(
            sa.text(f"SELECT storage_key FROM {table} WHERE storage_key IS NOT NULL")
        ).scalars()
        for storage_key in rows:
            new_key = _去掉用户前缀(storage_key)
            if new_key:
                映射[storage_key] = new_key
    return 映射


def _搬运对象(映射: dict[str, str]) -> set[str]:
    """复制对象到新路径，返回成功的旧存储键集合。"""
    from app.shared.storage.client import 复制对象

    成功: set[str] = set()
    for old_key, new_key in 映射.items():
        try:
            复制对象(source_key=old_key, dest_key=new_key)
            成功.add(old_key)
        except Exception:
            logger.exception("图片对象迁移失败，已保留旧路径：%s -> %s", old_key, new_key)
    return 成功


def _替换文本引用(connection: sa.Connection, 映射: dict[str, str]) -> None:
    """同步更新正文与封面中引用已迁移对象的 /files/ 地址。"""
    for old_key, new_key in 映射.items():
        old_url = f"/files/{old_key}"
        new_url = f"/files/{new_key}"
        for table, column in _含文件引用的列:
            connection.execute(
                sa.text(f"UPDATE {table} SET {column} = replace({column}, :old_url, :new_url) WHERE {column} LIKE :pattern"),
                {"old_url": old_url, "new_url": new_url, "pattern": f"%{old_url}%"},
            )


def upgrade() -> None:
    """去掉业务图片存储键中的用户 ID 并搬迁对象。"""
    connection = op.get_bind()
    候选映射 = _收集存储键(connection)
    if not 候选映射:
        return
    成功键 = _搬运对象(候选映射)
    已迁移 = {old: new for old, new in 候选映射.items() if old in 成功键}
    if not 已迁移:
        return
    for table in _图片表:
        for old_key, new_key in 已迁移.items():
            connection.execute(
                sa.text(f"UPDATE {table} SET storage_key = :new_key WHERE storage_key = :old_key"),
                {"old_key": old_key, "new_key": new_key},
            )
    _替换文本引用(connection, 已迁移)
    from app.shared.storage.client import 尽力删除多个对象

    尽力删除多个对象(list(已迁移))
    logger.info("已迁移 %s 个业务图片存储路径（去掉用户 ID）", len(已迁移))


def downgrade() -> None:
    """恢复业务图片存储键中的用户 ID 前缀并搬回对象。"""
    connection = op.get_bind()
    user_id = connection.execute(sa.text('SELECT id::text FROM "user" ORDER BY created_at LIMIT 1')).scalar()
    if not user_id:
        return
    候选映射: dict[str, str] = {}
    for table in _图片表:
        rows = connection.execute(
            sa.text(f"SELECT storage_key FROM {table} WHERE storage_key IS NOT NULL")
        ).scalars()
        for storage_key in rows:
            old_key = _加上用户前缀(storage_key, user_id)
            if old_key:
                候选映射[old_key] = storage_key
    if not 候选映射:
        return
    from app.shared.storage.client import 复制对象, 尽力删除多个对象

    成功键: set[str] = set()
    for old_key, new_key in 候选映射.items():
        try:
            复制对象(source_key=new_key, dest_key=old_key)
            成功键.add(old_key)
        except Exception:
            logger.exception("图片对象降级迁移失败，已保留当前路径：%s -> %s", new_key, old_key)
    已迁移 = {old: new for old, new in 候选映射.items() if old in 成功键}
    if not 已迁移:
        return
    for table in _图片表:
        for old_key, new_key in 已迁移.items():
            connection.execute(
                sa.text(f"UPDATE {table} SET storage_key = :new_key WHERE storage_key = :old_key"),
                {"old_key": new_key, "new_key": old_key},
            )
    反向文本映射 = {new: old for old, new in 已迁移.items()}
    _替换文本引用(connection, 反向文本映射)
    尽力删除多个对象(list(已迁移.values()))
    logger.info("已降级 %s 个业务图片存储路径（恢复用户 ID 前缀）", len(已迁移))
