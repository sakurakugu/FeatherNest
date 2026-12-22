"""多协议共用的文件节点、内容、访问空间与上传会话。"""

from __future__ import annotations

import enum
from datetime import datetime
from uuid import UUID

from sqlalchemy import BigInteger, Boolean, CheckConstraint, DateTime, Enum, ForeignKey, Index, JSON, String, Text, text
from sqlalchemy.dialects.postgresql import UUID as PG_UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship, synonym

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
            postgresql_where=text("is_deleted = false AND purpose = 'file'"),
        ),
        Index("ix_file_nodes_parent_deleted", "parent_id", "is_deleted"),
        Index("ix_file_nodes_purge_after", "is_deleted", "purge_after"),
    )

    id: Mapped[UUID] = mapped_column(PG_UUID(as_uuid=True), primary_key=True, default=generate_uuid7)
    kind: Mapped[str] = mapped_column(String(10), nullable=False)
    parent_id: Mapped[UUID | None] = mapped_column(PG_UUID(as_uuid=True), ForeignKey("file_nodes.id"))
    name: Mapped[str] = mapped_column(String(500), nullable=False)
    purpose: Mapped[FilePurpose] = mapped_column(Enum(FilePurpose, name="filepurpose"), default=FilePurpose.file, nullable=False)
    revision: Mapped[int] = mapped_column(BigInteger, nullable=False, default=1)
    is_deleted: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    purge_after: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    purged_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)
    parent: Mapped[FileNode | None] = relationship(remote_side=[id], back_populates="children")
    children: Mapped[list[FileNode]] = relationship(back_populates="parent", passive_deletes="all")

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
    last_used_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    revoked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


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
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)


class StorageCleanup(Base):
    """与文件变更同事务提交的对象清理任务。"""

    __tablename__ = "file_storage_cleanup"

    storage_key: Mapped[str] = mapped_column(String(500), primary_key=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
