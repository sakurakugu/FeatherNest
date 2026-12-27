"""多协议共用的文件节点、内容、访问空间与上传会话。"""

from __future__ import annotations

import enum
from contextvars import ContextVar
from datetime import datetime
from itertools import chain
from uuid import UUID

from sqlalchemy import BigInteger, Boolean, CheckConstraint, DateTime, Enum, ForeignKey, Index, JSON, String, Text, event, text, update
from sqlalchemy.dialects.postgresql import UUID as PG_UUID
from typing import TYPE_CHECKING

from sqlalchemy.orm import Mapped, Session, mapped_column, relationship, synonym

if TYPE_CHECKING:
    from app.modules.articles.models import 文章

from app.shared.db.session import Base
from app.shared.db.timestamps import utcnow
from app.utils.uuid import generate_uuid7


class FilePurpose(str, enum.Enum):
    """文件所属的业务用途。"""

    file = "file"
    article_image = "article_image"
    moment_image = "moment_image"


class FileNode(Base):
    """文件与目录共用的路径、版本和回收站元数据。"""

    __tablename__ = "file_nodes"
    __table_args__ = (
        CheckConstraint("kind IN ('file', 'folder')", name="ck_file_nodes_kind"),
        CheckConstraint("parent_id IS NULL OR parent_id <> id", name="ck_file_nodes_parent"),
        CheckConstraint(
            "(is_deleted = FALSE AND deleted_at IS NULL AND purge_after IS NULL) OR "
            "(is_deleted = TRUE AND deleted_at IS NOT NULL AND purge_after IS NOT NULL)",
            name="ck_file_nodes_deleted_state",
        ),
        Index(
            "uq_file_nodes_active_name", "parent_id", "name", unique=True,
            postgresql_nulls_not_distinct=True,
            postgresql_where=text("is_deleted = false"),
        ),
        Index("ix_file_nodes_parent_deleted", "parent_id", "is_deleted"),
        Index("ix_file_nodes_purge_after", "is_deleted", "purge_after"),
        Index(
            "uq_file_nodes_system_key", "system_key", unique=True,
            postgresql_where=text("system_key IS NOT NULL"),
        ),
        Index("ix_file_nodes_article_id", "article_id"),
    )

    id: Mapped[UUID] = mapped_column(PG_UUID(as_uuid=True), primary_key=True, default=generate_uuid7)
    kind: Mapped[str] = mapped_column(String(10), nullable=False)
    parent_id: Mapped[UUID | None] = mapped_column(PG_UUID(as_uuid=True), ForeignKey("file_nodes.id"))
    name: Mapped[str] = mapped_column(String(500), nullable=False)
    purpose: Mapped[FilePurpose] = mapped_column(Enum(FilePurpose, name="filepurpose"), default=FilePurpose.file, nullable=False)
    system_key: Mapped[str | None] = mapped_column(String(50))
    article_id: Mapped[UUID | None] = mapped_column(
        PG_UUID(as_uuid=True), ForeignKey("articles.id", ondelete="SET NULL")
    )
    revision: Mapped[int] = mapped_column(BigInteger, nullable=False, default=1)
    is_deleted: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    purge_after: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    purged_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)
    parent: Mapped[FileNode | None] = relationship(remote_side=[id], back_populates="children")
    children: Mapped[list[FileNode]] = relationship(back_populates="parent", passive_deletes="all")
    article: Mapped["文章 | None"] = relationship("文章", foreign_keys=[article_id], lazy="selectin")

    __mapper_args__ = {"polymorphic_on": kind, "version_id_col": revision}


class FileFolder(FileNode):
    """目录节点，与文件共用同级名称约束。"""

    __mapper_args__ = {"polymorphic_identity": "folder"}


class File(FileNode):
    """文件节点，其字节内容信息独立保存在内容表。"""

    __tablename__ = "file_blobs"
    __mapper_args__ = {"polymorphic_identity": "file"}

    id: Mapped[UUID] = mapped_column(PG_UUID(as_uuid=True), ForeignKey("file_nodes.id", ondelete="CASCADE"), primary_key=True)
    storage_key: Mapped[str] = mapped_column(String(500), unique=True, nullable=False)
    size: Mapped[int] = mapped_column(BigInteger, nullable=False)
    mime_type: Mapped[str] = mapped_column(String(100), nullable=False)
    is_executable: Mapped[bool] = mapped_column(Boolean, default=False, server_default=text("false"))
    etag: Mapped[str | None] = mapped_column(String(80))
    object_metadata: Mapped[dict] = mapped_column(JSON, default=dict, nullable=False)
    folder_id = synonym("parent_id")
    original_name = synonym("name")
    folder = synonym("parent")


class FileSpace(Base):
    """把文件目录发布为 S3 存储桶的访问空间。"""

    __tablename__ = "file_spaces"

    id: Mapped[UUID] = mapped_column(PG_UUID(as_uuid=True), primary_key=True, default=generate_uuid7)
    name: Mapped[str] = mapped_column(String(63), unique=True, nullable=False)
    root_folder_id: Mapped[UUID] = mapped_column(PG_UUID(as_uuid=True), ForeignKey("file_nodes.id", ondelete="CASCADE"), nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
    configuration: Mapped[dict] = mapped_column(JSON, default=dict, nullable=False)
    index_dirty: Mapped[bool] = mapped_column(Boolean, server_default=text("true"), nullable=False)


S3内部写入: ContextVar[UUID | None] = ContextVar("s3_internal_write", default=None)


@event.listens_for(Session, "after_flush")
def 标记目录索引变更(session, flush_context):
    """同一目录可能映射到多个桶，目录移动也会影响原路径和新路径。"""
    changes = chain(session.new, session.dirty, session.deleted)
    if not any(isinstance(node, FileNode) for node in changes):
        return
    session.info["git_files_changed"] = True
    stmt = update(FileSpace).where(FileSpace.index_dirty.is_(False))
    # S3 发布文件时已直接维护自己的版本。隐式父目录在进入发布上下文前创建。
    space_id = S3内部写入.get()
    if space_id is not None:
        stmt = stmt.where(FileSpace.id != space_id)
    session.connection().execute(stmt.values(index_dirty=True))


class FileCredential(Base):
    """S3 访问密钥及绑定空间，秘密密钥加密保存。"""

    __tablename__ = "file_credentials"

    id: Mapped[UUID] = mapped_column(PG_UUID(as_uuid=True), primary_key=True, default=generate_uuid7)
    space_id: Mapped[UUID] = mapped_column(PG_UUID(as_uuid=True), ForeignKey("file_spaces.id", ondelete="CASCADE"), nullable=False, index=True)
    name: Mapped[str] = mapped_column(String(100), nullable=False)
    access_key_id: Mapped[str] = mapped_column(String(40), unique=True, nullable=False)
    encrypted_secret: Mapped[str] = mapped_column(Text, nullable=False)
    read_only: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
    last_ip: Mapped[str | None] = mapped_column(String(64))
    last_user_agent: Mapped[str | None] = mapped_column(String(500))
    last_used_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    revoked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    parent_id: Mapped[UUID | None] = mapped_column(PG_UUID(as_uuid=True), ForeignKey("file_credentials.id", ondelete="CASCADE"))
    session_token_hash: Mapped[str | None] = mapped_column(String(64))
    expires_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    session_policy: Mapped[dict | None] = mapped_column(JSON)


class FileMultipartUpload(Base):
    """可跨请求恢复的 S3 分片上传，分片暂存在内容存储。"""

    __tablename__ = "file_multipart_uploads"

    id: Mapped[UUID] = mapped_column(PG_UUID(as_uuid=True), primary_key=True, default=generate_uuid7)
    credential_id: Mapped[UUID] = mapped_column(PG_UUID(as_uuid=True), ForeignKey("file_credentials.id", ondelete="CASCADE"), nullable=False, index=True)
    space_id: Mapped[UUID] = mapped_column(PG_UUID(as_uuid=True), ForeignKey("file_spaces.id", ondelete="CASCADE"), nullable=False)
    object_key: Mapped[str] = mapped_column(String(1024), nullable=False)
    mime_type: Mapped[str] = mapped_column(String(100), nullable=False)
    object_metadata: Mapped[dict] = mapped_column(JSON, default=dict, nullable=False)
    parts: Mapped[dict] = mapped_column(JSON, default=dict, nullable=False)
    options: Mapped[dict] = mapped_column(JSON, default=dict, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)


class StorageCleanup(Base):
    """与文件变更同事务提交的对象清理任务。"""

    __tablename__ = "file_storage_cleanup"

    storage_key: Mapped[str] = mapped_column(String(500), primary_key=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)


class S3ObjectVersion(Base):
    """原样保存 S3 对象键、不可变内容引用和各版本的独立属性。"""

    __tablename__ = "file_s3_versions"
    __table_args__ = (
        Index("uq_file_s3_current", "space_id", "object_key", unique=True, postgresql_where=text("is_current")),
        Index("uq_file_s3_version", "space_id", "object_key", "version_id", unique=True),
        Index("ix_file_s3_storage_key", "storage_key"),
    )

    id: Mapped[UUID] = mapped_column(PG_UUID(as_uuid=True), primary_key=True, default=generate_uuid7)
    space_id: Mapped[UUID] = mapped_column(PG_UUID(as_uuid=True), ForeignKey("file_spaces.id", ondelete="CASCADE"), nullable=False)
    object_key: Mapped[str] = mapped_column(String(1024), nullable=False)
    version_id: Mapped[str] = mapped_column(String(40), nullable=False, default="null")
    is_current: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    delete_marker: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    node_id: Mapped[UUID | None] = mapped_column(PG_UUID(as_uuid=True), ForeignKey("file_nodes.id", ondelete="SET NULL"))
    storage_key: Mapped[str | None] = mapped_column(String(500))
    size: Mapped[int] = mapped_column(BigInteger, default=0, nullable=False)
    mime_type: Mapped[str] = mapped_column(String(100), default="application/octet-stream", nullable=False)
    etag: Mapped[str | None] = mapped_column(String(80))
    object_metadata: Mapped[dict] = mapped_column(JSON, default=dict, nullable=False)
    options: Mapped[dict] = mapped_column(JSON, default=dict, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)

    @property
    def updated_at(self):
        """复用统一文件条件读取实现。"""
        return self.created_at


Index(
    "ix_file_s3_list",
    S3ObjectVersion.space_id,
    S3ObjectVersion.object_key.collate("C"),
    postgresql_where=text("is_current AND NOT delete_marker"),
)


class S3Event(Base):
    """与对象变更同事务落库、可重试投递的事件。"""

    __tablename__ = "file_s3_events"

    id: Mapped[UUID] = mapped_column(PG_UUID(as_uuid=True), primary_key=True, default=generate_uuid7)
    space_id: Mapped[UUID] = mapped_column(PG_UUID(as_uuid=True), ForeignKey("file_spaces.id", ondelete="CASCADE"), nullable=False, index=True)
    destination: Mapped[dict] = mapped_column(JSON, nullable=False)
    payload: Mapped[dict] = mapped_column(JSON, nullable=False)
    attempts: Mapped[int] = mapped_column(BigInteger, default=0, nullable=False)
    next_attempt_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False, index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
