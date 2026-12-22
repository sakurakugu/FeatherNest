"""所有文件入口共用的写锁与事务串行化。"""

from __future__ import annotations

import time
from contextvars import ContextVar
from dataclasses import dataclass
from uuid import uuid4
import xml.etree.ElementTree as ET

from sqlalchemy import select, text

请求锁令牌 = ContextVar("file_lock_tokens", default=frozenset())
入口锁前缀 = ContextVar("file_lock_prefix", default=())
入口暴露目录 = ContextVar("file_lock_exposed", default=False)


@dataclass
class WebDAV锁:
    """内存中的 WebDAV 写锁。"""

    token: str
    path: tuple[str, ...]
    depth: int | None  # None 表示 infinity
    scope: str  # exclusive / shared
    owner: str | None
    expires_at: float
    timeout_seconds: int

    def 覆盖(self, path: tuple[str, ...]) -> bool:
        """判断锁是否覆盖指定路径。"""
        if path[: len(self.path)] != self.path:
            return False
        if len(path) == len(self.path):
            return True
        return self.depth is None

    def 剩余秒数(self) -> int:
        """返回锁剩余有效秒数。"""
        return max(1, int(self.expires_at - time.monotonic()))


class WebDAV锁管理器:
    """单进程内存锁管理器，与单 worker 部署保持一致。"""

    def __init__(self) -> None:
        self._locks: dict[str, WebDAV锁] = {}

    def _清理过期(self) -> None:
        """清理已过期锁。"""
        now = time.monotonic()
        expired = [token for token, lock in self._locks.items() if lock.expires_at <= now]
        for token in expired:
            self._locks.pop(token, None)

    def 覆盖路径的锁(self, path: tuple[str, ...]) -> list[WebDAV锁]:
        """返回覆盖指定路径的全部有效锁。"""
        self._清理过期()
        return [lock for lock in self._locks.values() if lock.覆盖(path)]

    def 查找冲突(self, path: tuple[str, ...], depth: int | None, scope: str) -> WebDAV锁 | None:
        """查找与新锁冲突的现有锁。"""
        self._清理过期()
        for lock in self._locks.values():
            existing_covers_new = lock.覆盖(path)
            new_covers_existing = lock.path[: len(path)] == path and (
                len(lock.path) == len(path) or depth is None
            )
            if not existing_covers_new and not new_covers_existing:
                continue
            if lock.scope == "exclusive" or scope == "exclusive":
                return lock
        return None

    def 创建锁(
        self,
        *,
        path: tuple[str, ...],
        depth: int | None,
        scope: str,
        owner: str | None,
        timeout_seconds: int,
    ) -> WebDAV锁:
        """创建新锁。"""
        token = f"opaquelocktoken:{uuid4()}"
        lock = WebDAV锁(
            token=token,
            path=path,
            depth=depth,
            scope=scope,
            owner=owner,
            expires_at=time.monotonic() + timeout_seconds,
            timeout_seconds=timeout_seconds,
        )
        self._locks[token] = lock
        return lock

    def 刷新锁(self, token: str, timeout_seconds: int) -> WebDAV锁 | None:
        """刷新已有锁并返回。"""
        self._清理过期()
        lock = self._locks.get(token)
        if lock is None:
            return None
        lock.timeout_seconds = timeout_seconds
        lock.expires_at = time.monotonic() + timeout_seconds
        return lock

    def 获取锁(self, token: str) -> WebDAV锁 | None:
        """按令牌获取有效锁。"""
        self._清理过期()
        return self._locks.get(token)

    def 释放锁(self, token: str) -> bool:
        """释放指定锁。"""
        self._清理过期()
        return self._locks.pop(token, None) is not None

    def 校验写权限(self, path: tuple[str, ...], request_tokens: set[str]) -> bool:
        """校验请求是否携带覆盖该路径的锁令牌。"""
        covering = self.覆盖路径的锁(path)
        if not covering:
            return True
        return any(lock.token in request_tokens for lock in covering)

    def 构建锁发现元素(self, locks: list[WebDAV锁]) -> ET.Element:
        """构造 lockdiscovery XML 元素。"""
        from app.modules.webdav.protocol import 创建XML元素

        discovery = 创建XML元素("lockdiscovery")
        for lock in locks:
            active_lock = 创建XML元素("activelock")
            lock_type = 创建XML元素("locktype")
            lock_type.append(创建XML元素("write"))
            active_lock.append(lock_type)
            lock_scope = 创建XML元素("lockscope")
            lock_scope.append(创建XML元素(lock.scope))
            active_lock.append(lock_scope)
            active_lock.append(
                创建XML元素("depth", "infinity" if lock.depth is None else str(lock.depth))
            )
            if lock.owner:
                active_lock.append(创建XML元素("owner", lock.owner))
            active_lock.append(创建XML元素("timeout", f"Second-{lock.剩余秒数()}"))
            lock_token = 创建XML元素("locktoken")
            lock_token.append(创建XML元素("href", lock.token))
            active_lock.append(lock_token)
            lock_root = 创建XML元素("lockroot")
            lock_root.append(创建XML元素("href", "/"))
            active_lock.append(lock_root)
            discovery.append(active_lock)
        return discovery


全局锁管理器 = WebDAV锁管理器()


async def 获取绝对目录路径(db, folder_id) -> tuple[str, ...]:
    """通过数据库父链计算跨入口一致的锁路径。"""
    from app.modules.files.models import FileFolder

    parts = []
    visited = set()
    while folder_id is not None and folder_id not in visited:
        visited.add(folder_id)
        folder = await db.scalar(select(FileFolder).where(FileFolder.id == folder_id))
        if folder is None:
            break
        parts.append(folder.name)
        folder_id = folder.parent_id
    return tuple(reversed(parts))


async def 锁定文件事务(db) -> None:
    """用数据库事务锁统一串行化目录变更，提交后自动释放。"""
    await db.execute(text("SELECT pg_advisory_xact_lock(714837205)"))


async def 校验节点写权限(db, parent_id, name: str, *, recursive: bool = False) -> None:
    """页面与协议写入共用路径锁，包括目录子树中的锁。"""
    from app.modules.files.errors import FileLocked

    path = (*await 获取绝对目录路径(db, parent_id), name)
    全局锁管理器._清理过期()
    tokens = 请求锁令牌.get()
    for lock in 全局锁管理器._locks.values():
        covered = lock.覆盖(path) or (recursive and lock.path[: len(path)] == path)
        if covered and lock.token not in tokens:
            raise FileLocked()
