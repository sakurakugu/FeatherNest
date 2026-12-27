"""文件夹 Git 映射、事务变更队列与可重建裸仓库的增量包。"""

from datetime import datetime
from typing import NamedTuple
from uuid import UUID

from sqlalchemy import (
    BigInteger,
    Boolean,
    DateTime,
    ForeignKey,
    Index,
    LargeBinary,
    String,
    Text,
    event,
    func,
    select,
    text,
)
from sqlalchemy.dialects.postgresql import ARRAY, JSONB
from sqlalchemy.orm import Mapped, Session, mapped_column

from app.shared.db.session import Base
from app.shared.db.timestamps import utcnow
from app.utils.uuid import generate_uuid7
from .errors import FileError

主分支 = "refs/heads/main"
单文件限制 = 100 * 1024 * 1024


class GitRepository(Base):
    """主分支对应目录内容。停用时保留历史和最后一次同步清单。"""

    __tablename__ = "file_git_repositories"

    id: Mapped[UUID] = mapped_column(primary_key=True, default=generate_uuid7)
    name: Mapped[str] = mapped_column(String(63))
    __table_args__ = (Index("uq_file_git_repositories_lower_name", func.lower(name), unique=True),)

    root_folder_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("file_nodes.id", ondelete="SET NULL"), unique=True
    )
    enabled: Mapped[bool] = mapped_column(Boolean, default=True)
    refs: Mapped[dict] = mapped_column(JSONB, default=dict)
    manifest: Mapped[dict] = mapped_column(JSONB, default=dict)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class GitCredential(Base):
    """仓库专用令牌只保存摘要。"""

    __tablename__ = "file_git_credentials"

    id: Mapped[UUID] = mapped_column(primary_key=True, default=generate_uuid7)
    repo_id: Mapped[UUID] = mapped_column(
        ForeignKey("file_git_repositories.id", ondelete="CASCADE"), index=True
    )
    label: Mapped[str] = mapped_column(String(100))
    last_ip: Mapped[str | None] = mapped_column(String(64))
    last_user_agent: Mapped[str | None] = mapped_column(String(500))
    last_used_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    revoked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    digest: Mapped[str] = mapped_column(String(64), unique=True)
    read_only: Mapped[bool] = mapped_column(Boolean)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class GitChange(Base):
    """一次成功的文件事务对应一条记录。内容转入 Git 包前保留对象引用。"""

    __tablename__ = "file_git_changes"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    repo_id: Mapped[UUID] = mapped_column(
        ForeignKey("file_git_repositories.id", ondelete="CASCADE"), index=True
    )
    changes: Mapped[dict] = mapped_column(JSONB)
    message: Mapped[str] = mapped_column(Text)
    pins: Mapped[list[str]] = mapped_column(ARRAY(String(500)))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class GitPack(Base):
    """标准独立增量对象包，和引用在同一数据库事务中落盘。"""

    __tablename__ = "file_git_packs"

    repo_id: Mapped[UUID] = mapped_column(
        ForeignKey("file_git_repositories.id", ondelete="CASCADE"), primary_key=True
    )
    checksum: Mapped[str] = mapped_column(String(40), primary_key=True)
    data: Mapped[bytes] = mapped_column(LargeBinary, deferred=True)


def 校验片段(name):
    """保留 Git 管理路径，禁止把其他仓库的内部数据纳入备份。"""
    if name.rstrip(" .").casefold() in {".git", "git~1"}:
        raise FileError("Git 映射内不能包含 .git 目录或文件")


class 目录文件(NamedTuple):
    node_id: UUID
    key: str
    is_executable: bool


def 构建清单(files: dict[str, 目录文件]) -> dict:
    """把存储键和可执行位一起写入快照，排队期间文件可能再次改变。"""
    return {path: [file.key, file.is_executable] for path, file in files.items()}


def 读取目录(db, root):
    """仅查询指定子树的当前内容，路径相对于映射根。"""
    rows = db.execute(
        text("""
        WITH RECURSIVE nodes AS (
          SELECT id, name, kind, ''::text AS path FROM file_nodes
           WHERE id=:root AND NOT is_deleted AND kind='folder'
          UNION ALL
          SELECT n.id, n.name, n.kind, nodes.path || '/' || n.name
          FROM file_nodes n JOIN nodes ON n.parent_id=nodes.id
          WHERE NOT n.is_deleted
        )
        SELECT nodes.id, nodes.name, nodes.path, b.storage_key, b.size, b.is_executable
        FROM nodes LEFT JOIN file_blobs b ON b.id=nodes.id
    """),
        {"root": root},
    )
    files, folders = {}, {}
    for node_id, name, path, key, size, is_executable in rows:
        if path:
            校验片段(name)
        if key is None:
            folders[path[1:]] = node_id
        else:
            if size > 单文件限制:
                raise FileError("Git 映射内单文件不能超过 100 MiB", 413)
            files[path[1:]] = 目录文件(node_id, key, is_executable)
    if files and db.scalar(
        text("""
        SELECT 1 FROM file_s3_versions WHERE is_current AND node_id=ANY(CAST(:ids AS uuid[]))
        AND options->'encryption'->>'algorithm'='SSE-C' LIMIT 1
    """),
        {"ids": [file.node_id for file in files.values()]},
    ):
        raise FileError("使用客户密钥加密的 S3 文件不能加入 Git 映射")
    if "" not in folders:
        raise FileError("请先停用该目录及子目录的 Git 映射")
    return files, folders


def 生成提交消息(previous, delta, *, 首次备份=False):
    """按变更前的清单识别操作，同一存储键从旧路径移到新路径算一次更名。"""
    if 首次备份:
        return f"备份: {len(delta)} 个文件"

    removed = {previous[path][0]: path for path, entry in delta.items() if entry is None}
    added = [path for path in delta if path not in previous]
    modified = len(delta) - len(removed) - len(added)
    renamed = [(removed[delta[path][0]], path) for path in added if delta[path][0] in removed]
    if len(delta) == 1:
        path = next(iter(delta))
        action = "新增" if added else "删除" if removed else "修改"
        return f"{action}: {path}"
    if len(delta) == 2 and renamed:
        old, new = renamed[0]
        return f"更名: {old} → {new}"

    counts = {
        "新增": len(added) - len(renamed),
        "修改": modified,
        "删除": len(removed) - len(renamed),
        "更名": len(renamed),
    }
    return "同步: " + "，".join(f"{action} {n} 个文件" for action, n in counts.items() if n)


def 登记目录变更(db, repo, *, 首次备份=False):
    """重命名、跨入口移动和回收站操作均按事务结束时的真实路径计算。"""
    files, _ = 读取目录(db, repo.root_folder_id)
    current = 构建清单(files)
    if current == repo.manifest:
        return
    delta = {
        path: current.get(path)
        for path in current.keys() | repo.manifest.keys()
        if current.get(path) != repo.manifest.get(path)
    }
    message = 生成提交消息(repo.manifest, delta, 首次备份=首次备份)
    db.add(
        GitChange(
            repo_id=repo.id,
            changes=delta,
            message=message,
            pins=[v[0] for v in delta.values() if v],
        )
    )
    repo.manifest = current


@event.listens_for(Session, "before_commit")
def 记录文件事务(db):
    """先刷新所有节点，再与文件写入一起提交变更；回滚不会产生虚假历史。"""
    if db.in_nested_transaction():
        return
    from .models import FileNode

    if not db.info.get("git_files_changed") and not any(
        isinstance(node, FileNode) for group in (db.new, db.dirty, db.deleted) for node in group
    ):
        return
    db.flush()
    if not db.info.pop("git_files_changed", False):
        return
    for repo in db.scalars(
        select(GitRepository)
        .where(GitRepository.enabled)
        .order_by(GitRepository.id)
        .with_for_update()
    ):
        登记目录变更(db, repo)


@event.listens_for(Session, "after_transaction_end")
def 清空变更标记(db, transaction):
    if transaction.parent is None:
        db.info.pop("git_files_changed", None)
