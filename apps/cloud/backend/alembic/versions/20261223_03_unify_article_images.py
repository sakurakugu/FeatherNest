"""文章图片迁入统一文件节点并按文章分文件夹。"""

from __future__ import annotations

import uuid

from alembic import op
import sqlalchemy as sa

revision = "20261223_03"
down_revision = "20261223_02"
branch_labels = None
depends_on = None

文章图片系统键 = "article_images"
其他图片系统键 = "other_images"


def _清理名称(value: str, default: str) -> str:
    """清理文件名/文件夹名，保证可写入文件节点。"""
    normalized = (value or "").strip().replace("/", "／").replace("\\", "＼")
    normalized = "".join(char for char in normalized if ord(char) >= 32 and ord(char) != 127).strip()
    return (normalized or default)[:500]


def _唯一名称(desired: str, used: set[str]) -> str:
    """在已使用名称集合中生成不重复名称。"""
    if desired not in used:
        used.add(desired)
        return desired
    stem, dot, suffix = desired.rpartition(".")
    if not dot:
        stem, suffix = desired, ""
    index = 2
    while True:
        candidate = f"{stem} ({index}).{suffix}" if suffix else f"{stem} ({index})"
        if candidate not in used:
            used.add(candidate)
            return candidate
        index += 1


def _确保根分类(conn: sa.Connection, system_key: str, name: str) -> uuid.UUID:
    """确保根目录下存在指定系统分类文件夹，返回其 ID。"""
    row = conn.execute(
        sa.text("SELECT id FROM file_nodes WHERE system_key = :key AND is_deleted = false"),
        {"key": system_key},
    ).first()
    if row is not None:
        return row[0]
    row = conn.execute(
        sa.text(
            "SELECT id FROM file_nodes WHERE kind = 'folder' AND parent_id IS NULL "
            "AND is_deleted = false AND name = :name LIMIT 1"
        ),
        {"name": name},
    ).first()
    if row is not None:
        conn.execute(
            sa.text("UPDATE file_nodes SET system_key = :key WHERE id = :id"),
            {"key": system_key, "id": row[0]},
        )
        return row[0]
    used = {
        item[0]
        for item in conn.execute(
            sa.text("SELECT name FROM file_nodes WHERE parent_id IS NULL AND is_deleted = false")
        )
    }
    unique_name = _唯一名称(name, used)
    folder_id = uuid.uuid4()
    conn.execute(
        sa.text(
            "INSERT INTO file_nodes (id, kind, parent_id, name, purpose, revision, is_deleted, "
            "created_at, updated_at, system_key) VALUES "
            "(:id, 'folder', NULL, :name, 'file', 1, false, now(), now(), :key)"
        ),
        {"id": folder_id, "name": unique_name, "key": system_key},
    )
    return folder_id


def upgrade() -> None:
    """把 article_images 迁移为统一文件节点并建立文章专属文件夹。"""
    conn = op.get_bind()
    op.add_column("file_nodes", sa.Column("system_key", sa.String(50), nullable=True))
    op.add_column("file_nodes", sa.Column("article_id", sa.Uuid(), nullable=True))
    op.create_index(
        "uq_file_nodes_system_key", "file_nodes", ["system_key"], unique=True,
        postgresql_where=sa.text("system_key IS NOT NULL"),
    )
    op.create_foreign_key(
        "fk_file_nodes_article_id_articles", "file_nodes", "articles",
        ["article_id"], ["id"], ondelete="SET NULL",
    )
    op.create_index("ix_file_nodes_article_id", "file_nodes", ["article_id"])

    article_root = _确保根分类(conn, 文章图片系统键, "文章图片")
    _确保根分类(conn, 其他图片系统键, "其他图片")

    existing_tree = conn.execute(
        sa.text(
            "SELECT n.id, n.article_id, n.name FROM file_nodes n "
            "JOIN file_nodes p ON n.parent_id = p.id "
            "WHERE p.system_key = :key AND n.is_deleted = false"
        ),
        {"key": 文章图片系统键},
    ).all()
    folder_by_article = {row[1]: row[0] for row in existing_tree if row[1] is not None}
    used_names = {row[2] for row in existing_tree}

    articles = conn.execute(
        sa.text(
            "SELECT DISTINCT a.id, a.title FROM articles a "
            "JOIN article_images ai ON ai.article_id = a.id"
        )
    ).all()
    for article_id, title in articles:
        if article_id in folder_by_article:
            continue
        folder_name = _唯一名称(_清理名称(title, "未命名文章"), used_names)
        folder_id = uuid.uuid4()
        conn.execute(
            sa.text(
                "INSERT INTO file_nodes (id, kind, parent_id, name, purpose, revision, is_deleted, "
                "created_at, updated_at, article_id) VALUES "
                "(:id, 'folder', :parent, :name, 'file', 1, false, now(), now(), :article_id)"
            ),
            {
                "id": folder_id,
                "parent": article_root,
                "name": folder_name,
                "article_id": article_id,
            },
        )
        folder_by_article[article_id] = folder_id

    images = conn.execute(
        sa.text(
            "SELECT id, article_id, original_name, storage_key, size, mime_type, created_at "
            "FROM article_images ORDER BY article_id, created_at, id"
        )
    ).all()
    names_by_folder: dict[uuid.UUID, set[str]] = {}
    for image_id, article_id, original_name, storage_key, size, mime_type, created_at in images:
        folder_id = folder_by_article.get(article_id)
        if folder_id is None:
            continue
        used = names_by_folder.setdefault(folder_id, set())
        name = _唯一名称(_清理名称(original_name, "未命名图片"), used)
        conn.execute(
            sa.text(
                "INSERT INTO file_nodes (id, kind, parent_id, name, purpose, revision, is_deleted, "
                "created_at, updated_at, article_id) VALUES "
                "(:id, 'file', :parent, :name, 'article_image', 1, false, :created_at, :created_at, :article_id)"
            ),
            {
                "id": image_id,
                "parent": folder_id,
                "name": name,
                "created_at": created_at,
                "article_id": article_id,
            },
        )
        conn.execute(
            sa.text(
                "INSERT INTO file_blobs (id, storage_key, size, mime_type, etag, object_metadata) "
                "VALUES (:id, :storage_key, :size, :mime_type, NULL, CAST('{}' AS json))"
            ),
            {"id": image_id, "storage_key": storage_key, "size": size, "mime_type": mime_type},
        )

    # 文章图片并入目录树后，同一目录下的文件与文件夹统一保证名称唯一。
    op.drop_index("uq_file_nodes_active_name", table_name="file_nodes")
    op.create_index(
        "uq_file_nodes_active_name", "file_nodes", ["parent_id", "name"], unique=True,
        postgresql_nulls_not_distinct=True,
        postgresql_where=sa.text("is_deleted = false"),
    )
    op.drop_table("article_images")


def downgrade() -> None:
    """把文章图片退回独立表，并移除系统分类字段。"""
    conn = op.get_bind()
    op.create_table(
        "article_images",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("article_id", sa.Uuid(), sa.ForeignKey("articles.id", ondelete="CASCADE"), nullable=False),
        sa.Column("original_name", sa.String(500), nullable=False),
        sa.Column("storage_key", sa.String(500), nullable=False, unique=True),
        sa.Column("size", sa.Integer(), nullable=False),
        sa.Column("mime_type", sa.String(100), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_article_images_article_id_created_at", "article_images", ["article_id", "created_at"])
    op.create_index("ix_article_images_storage_key", "article_images", ["storage_key"])
    conn.execute(
        sa.text(
            "INSERT INTO article_images (id, article_id, original_name, storage_key, size, mime_type, created_at) "
            "SELECT n.id, n.article_id, n.name, b.storage_key, b.size, b.mime_type, n.created_at "
            "FROM file_nodes n JOIN file_blobs b ON b.id = n.id "
            "WHERE n.purpose = 'article_image' AND n.article_id IS NOT NULL"
        )
    )

    op.drop_index("uq_file_nodes_active_name", table_name="file_nodes")
    conn.execute(
        sa.text(
            "DELETE FROM file_blobs WHERE id IN "
            "(SELECT id FROM file_nodes WHERE purpose = 'article_image')"
        )
    )
    conn.execute(sa.text("DELETE FROM file_nodes WHERE purpose = 'article_image'"))
    op.create_index(
        "uq_file_nodes_active_name", "file_nodes", ["parent_id", "name"], unique=True,
        postgresql_nulls_not_distinct=True,
        postgresql_where=sa.text("is_deleted = false AND purpose = 'file'"),
    )
    conn.execute(sa.text("DELETE FROM file_nodes WHERE kind = 'folder' AND article_id IS NOT NULL"))
    conn.execute(sa.text("UPDATE file_nodes SET system_key = NULL WHERE system_key IS NOT NULL"))
    op.drop_index("ix_file_nodes_article_id", table_name="file_nodes")
    op.drop_constraint("fk_file_nodes_article_id_articles", "file_nodes", type_="foreignkey")
    op.drop_index("uq_file_nodes_system_key", table_name="file_nodes")
    op.drop_column("file_nodes", "article_id")
    op.drop_column("file_nodes", "system_key")
