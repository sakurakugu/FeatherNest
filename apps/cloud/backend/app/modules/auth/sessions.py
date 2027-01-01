"""服务端 Session 管理。"""

from __future__ import annotations

from collections.abc import Awaitable
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
import hashlib
import json
import secrets
from typing import TypeVar, cast

from app.core.redis import get_redis, 项目键
from app.shared.kernel.config import settings

T = TypeVar("T")
_会话活跃刷新间隔秒数 = 300
_浏览器会话集合键 = 项目键("browser_sessions")


@dataclass(slots=True)
class 会话数据:
    """已解析的会话数据。"""

    session_id: str
    csrf_token: str
    created_at: datetime | None = None
    last_used_at: datetime | None = None
    last_ip: str | None = None
    last_user_agent: str | None = None
    auth_source: str | None = None


@dataclass(slots=True)
class 浏览器会话:
    """用于账号页展示的浏览器会话。"""

    public_id: str
    session_id: str
    created_at: datetime
    last_used_at: datetime
    last_ip: str | None
    last_user_agent: str | None
    expires_at: datetime


def _utcnow() -> datetime:
    """返回当前 UTC 时间。"""
    return datetime.now(timezone.utc)


def 构建会话TTL秒数() -> int:
    """返回 Session 的统一有效期。"""
    return settings.AUTH_SESSION_EXPIRE_DAYS * 86400


def 构建会话键(session_id: str) -> str:
    """构造 Session 存储键。"""
    return 项目键(f"session:{session_id}")


def 浏览器会话公开ID(session_id: str) -> str:
    """由 Session ID 派生可展示的公开标识，避免直接返回登录凭证。"""
    return hashlib.sha256(session_id.encode("utf-8")).hexdigest()[:32]


def _解析时间(value: object) -> datetime | None:
    """解析会话载荷中的 ISO 时间。"""
    if not isinstance(value, str) or not value:
        return None
    try:
        parsed = datetime.fromisoformat(value)
    except ValueError:
        return None
    if parsed.tzinfo is None:
        parsed = parsed.replace(tzinfo=timezone.utc)
    return parsed


def _序列化会话载荷(session: 会话数据) -> str:
    """序列化会话载荷。"""
    return json.dumps(
        {
            "csrf_token": session.csrf_token,
            "created_at": session.created_at.isoformat() if session.created_at else None,
            "last_used_at": session.last_used_at.isoformat() if session.last_used_at else None,
            "last_ip": session.last_ip,
            "last_user_agent": session.last_user_agent,
            "auth_source": session.auth_source,
        },
        ensure_ascii=True,
    )


def _反序列化会话载荷(session_id: str, payload: str) -> 会话数据 | None:
    """反序列化会话载荷。"""
    try:
        data = json.loads(payload)
    except json.JSONDecodeError:
        return None

    csrf_token = data.get("csrf_token")
    if not isinstance(csrf_token, str) or not csrf_token:
        return None

    created_at = _解析时间(data.get("created_at"))
    last_used_at = _解析时间(data.get("last_used_at"))
    if created_at is None or last_used_at is None:
        return None

    last_ip = data.get("last_ip")
    last_user_agent = data.get("last_user_agent")
    return 会话数据(
        session_id=session_id,
        csrf_token=csrf_token,
        created_at=created_at,
        last_used_at=last_used_at,
        last_ip=last_ip if isinstance(last_ip, str) and last_ip else None,
        last_user_agent=last_user_agent if isinstance(last_user_agent, str) and last_user_agent else None,
        auth_source=data.get("auth_source") if isinstance(data.get("auth_source"), str) else None,
    )


async def _解析_redis_结果(value: Awaitable[T] | T) -> T:
    """兼容 redis 类型声明里的同步/异步联合返回值。"""
    if isinstance(value, Awaitable):
        return await cast(Awaitable[T], value)
    return value


async def _读取会话(session_id: str) -> 会话数据 | None:
    """读取并校验单个会话。"""
    redis = await get_redis()
    payload = await redis.get(构建会话键(session_id))
    if not isinstance(payload, str) or not payload:
        return None

    session = _反序列化会话载荷(session_id, payload)
    if session is None:
        await redis.delete(构建会话键(session_id))
        return None
    return session


async def _刷新会话活跃时间(session: 会话数据) -> None:
    """在保留原 TTL 的前提下写回最近活跃时间。"""
    redis = await get_redis()
    ttl = await _解析_redis_结果(redis.ttl(构建会话键(session.session_id)))
    if not isinstance(ttl, int) or ttl <= 0:
        return
    await redis.setex(
        构建会话键(session.session_id),
        ttl,
        _序列化会话载荷(session),
    )


async def 创建用户会话(
    *,
    last_ip: str | None = None,
    last_user_agent: str | None = None,
    auth_source: str | None = None,
) -> 会话数据:
    """创建新的服务端 Session。"""
    now = _utcnow()
    session = 会话数据(
        session_id=secrets.token_urlsafe(32),
        csrf_token=secrets.token_urlsafe(32),
        created_at=now,
        last_used_at=now,
        last_ip=last_ip,
        last_user_agent=last_user_agent,
        auth_source=auth_source,
    )
    ttl = 构建会话TTL秒数()
    redis = await get_redis()

    await redis.setex(
        构建会话键(session.session_id),
        ttl,
        _序列化会话载荷(session),
    )
    await _解析_redis_结果(redis.sadd(_浏览器会话集合键, session.session_id))
    return session


async def 删除同环境开发浏览器会话(
    *,
    last_ip: str | None,
    last_user_agent: str | None,
    exclude_session_id: str | None = None,
) -> int:
    """清理开发环境重复登录留下的同浏览器会话。"""
    if not last_ip or not last_user_agent:
        return 0

    removed = 0
    for session_id in await _获取会话ID列表():
        if session_id == exclude_session_id:
            continue
        session = await _读取会话(session_id)
        if session is None:
            continue
        if session.auth_source != "developer":
            continue
        if session.last_ip != last_ip or session.last_user_agent != last_user_agent:
            continue
        await delete_session(session_id)
        removed += 1
    return removed


async def get_session(
    session_id: str | None,
    *,
    last_ip: str | None = None,
    last_user_agent: str | None = None,
) -> 会话数据 | None:
    """按 Session ID 读取会话，并按需补齐请求信息与刷新活跃时间。"""
    if not session_id:
        return None

    session = await _读取会话(session_id)
    if session is None:
        return None

    now = _utcnow()
    changed = False
    if last_ip and not session.last_ip:
        session.last_ip = last_ip
        changed = True
    if last_user_agent and not session.last_user_agent:
        session.last_user_agent = last_user_agent
        changed = True
    if (
        session.last_used_at is None
        or (now - session.last_used_at).total_seconds() >= _会话活跃刷新间隔秒数
    ):
        session.last_used_at = now
        changed = True
    if changed:
        await _刷新会话活跃时间(session)
    return session


async def delete_session(session_id: str | None) -> None:
    """删除指定 Session。"""
    if not session_id:
        return

    redis = await get_redis()
    await redis.delete(构建会话键(session_id))
    await _解析_redis_结果(redis.srem(_浏览器会话集合键, session_id))


async def _获取会话ID列表() -> list[str]:
    """读取全部浏览器会话索引。"""
    redis = await get_redis()
    session_ids = await _解析_redis_结果(redis.smembers(_浏览器会话集合键))
    return [str(session_id) for session_id in session_ids]


async def 列出浏览器会话() -> list[浏览器会话]:
    """列出当前有效的浏览器会话。"""
    session_ids = await _获取会话ID列表()
    now = _utcnow()
    result: list[浏览器会话] = []
    for session_id in session_ids:
        session = await _读取会话(session_id)
        if session is None:
            redis = await get_redis()
            await _解析_redis_结果(redis.srem(_浏览器会话集合键, session_id))
            continue

        if session.created_at is None or session.last_used_at is None:
            await delete_session(session_id)
            continue

        redis = await get_redis()
        ttl = await _解析_redis_结果(redis.ttl(构建会话键(session_id)))
        if not isinstance(ttl, int) or ttl <= 0:
            await delete_session(session_id)
            continue

        result.append(
            浏览器会话(
                public_id=浏览器会话公开ID(session_id),
                session_id=session_id,
                created_at=session.created_at,
                last_used_at=session.last_used_at,
                last_ip=session.last_ip,
                last_user_agent=session.last_user_agent,
                expires_at=now + timedelta(seconds=ttl),
            )
        )

    result.sort(
        key=lambda item: item.created_at or datetime.min.replace(tzinfo=timezone.utc),
        reverse=True,
    )
    return result


async def 删除浏览器会话(public_id: str) -> bool:
    """按公开标识删除浏览器会话。"""
    for session in await 列出浏览器会话():
        if session.public_id != public_id:
            continue
        await delete_session(session.session_id)
        return True
    return False


async def 撤销浏览器会话(
    *,
    exclude_session_id: str | None = None,
) -> int:
    """撤销浏览器会话，可排除当前会话。"""
    removed = 0
    for session_id in await _获取会话ID列表():
        if exclude_session_id and session_id == exclude_session_id:
            continue
        await delete_session(session_id)
        removed += 1
    return removed


async def 撤销全部会话() -> None:
    """撤销全部浏览器 Session。"""
    await 撤销浏览器会话()


def 解析浏览器信息(user_agent: str | None) -> tuple[str, str | None]:
    """从 User-Agent 提取可读的浏览器名称与平台。"""
    if not user_agent:
        return "未知浏览器", None

    ua = user_agent.lower()
    if "micromessenger" in ua:
        browser = "微信内置浏览器"
    elif "edg/" in ua:
        browser = "Edge"
    elif "opr/" in ua or "opera" in ua:
        browser = "Opera"
    elif "firefox/" in ua:
        browser = "Firefox"
    elif "samsungbrowser/" in ua:
        browser = "Samsung Internet"
    elif "chrome/" in ua or "crios/" in ua:
        browser = "Chrome"
    elif "safari/" in ua:
        browser = "Safari"
    else:
        browser = "未知浏览器"

    if "windows" in ua:
        platform = "Windows"
    elif "iphone" in ua or "ipad" in ua:
        platform = "iOS"
    elif "android" in ua:
        platform = "Android"
    elif "mac os x" in ua or "macintosh" in ua:
        platform = "macOS"
    elif "linux" in ua:
        platform = "Linux"
    else:
        platform = None

    device_name = f"{browser} · {platform}" if platform else browser
    return device_name, platform
