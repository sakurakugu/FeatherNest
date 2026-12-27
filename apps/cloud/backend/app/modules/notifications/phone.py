"""单用户手机通知流。每台手机保存自己的进度，连接等待期间释放数据库会话。"""

from collections.abc import AsyncIterator
import asyncio
import json
import time
from typing import cast
from uuid import UUID, uuid4

from anyio import CancelScope
from fastapi import HTTPException
import redis.asyncio as aioredis
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.redis import get_redis
from app.modules.auth.device_models import 用户设备会话, 设备会话类型, 设备会话范围
from app.modules.notifications.schemas import 手机接收设备, 手机接收设置
from app.shared.db.session import async_session_factory
from app.shared.db.timestamps import utcnow
from app.shared.kernel.logger import get_logger

logger = get_logger(__name__)
消息流 = "notifications:phone"
保留秒数 = 24 * 3600
确认秒数 = 5
消息批次 = list[tuple[str, list[tuple[str, dict[str, str]]]]]


def _确认键(ticket: UUID) -> str:
    return f"notifications:phone:claim:{ticket}"


async def 确认接收(session: 用户设备会话, ticket: UUID) -> None:
    """仅当前目标设备能领取一次，过期或重复请求不能再显示通知。"""
    校验手机会话(session)
    redis = await get_redis()
    if not session.phone_push_enabled or not await redis.eval(
        """
        if redis.call('GET', KEYS[1]) ~= ARGV[1] then return 0 end
        redis.call('SET', KEYS[1], 'accepted', 'EX', 30)
        return 1
        """, 1, _确认键(ticket), str(session.id),
    ):
        raise HTTPException(status_code=409, detail="通知已过期或已由设备接收")


async def _入队(redis: aioredis.Redis, message: dict[str, str]) -> None:
    async with redis.pipeline() as pipe:
        pipe.xadd(消息流, dict(message.items()), maxlen=200, approximate=False)
        pipe.expire(消息流, 保留秒数)
        results = await pipe.execute()
    logger.info("手机通知已入队 id=%s icon=%s", results[0], message["icon"])


async def _尝试手机(redis: aioredis.Redis, session_id: UUID, message: dict[str, str]) -> bool:
    ticket = uuid4()
    key = _确认键(ticket)
    await redis.set(key, str(session_id), ex=确认秒数)
    await _入队(redis, {**message, "target": str(session_id), "ticket": str(ticket)})
    # 以 Redis 过期为界，防止切到下一台后迟到的确认仍然生效。
    while True:
        state = await redis.get(key)
        if state == "accepted":
            logger.info("手机已确认接收 session_id=%s", session_id)
            return True
        if state is None:
            logger.warning("手机接收确认超时 session_id=%s", session_id)
            return False
        await asyncio.sleep(0.1)


async def 发布手机消息(title: str, content: str, icon: str, mode: str) -> bool:
    redis = await get_redis()
    message = {"title": title, "content": content[:4000], "icon": icon}
    async with async_session_factory() as db:
        devices = await 读取手机设备(db)
    enabled = [device for device in devices if device.enabled]
    if not enabled:
        return False
    if mode == "parallel":
        # 并发广播保留断线续收能力。
        await _入队(redis, message)
        return True
    for device in enabled:
        if device.online and await _尝试手机(redis, device.session_id, message):
            return True
    logger.warning("手机串行推送无人确认 devices=%d", len(enabled))
    return False


def 校验手机会话(session: 用户设备会话) -> None:
    if session.device_type != 设备会话类型.phone or session.scope != 设备会话范围.full_client:
        raise HTTPException(status_code=403, detail="仅手机登录会话可订阅推送")


def _有效手机条件():
    return (
        用户设备会话.revoked_at.is_(None),
        用户设备会话.expires_at > utcnow(),
        用户设备会话.device_type == 设备会话类型.phone,
        用户设备会话.scope == 设备会话范围.full_client,
    )


def _在线键(session_id: UUID) -> str:
    return f"notifications:phone:online:{session_id}"


async def 读取手机设备(db: AsyncSession) -> list[手机接收设备]:
    sessions = (await db.scalars(
        select(用户设备会话).where(*_有效手机条件()).order_by(
            用户设备会话.phone_push_position.asc().nulls_last(), 用户设备会话.created_at.desc(), 用户设备会话.id,
        )
    )).all()
    if not sessions:
        return []
    redis = await get_redis()
    async with redis.pipeline(transaction=False) as pipe:
        now = time.time()
        for session in sessions:
            pipe.zcount(_在线键(session.id), now, "+inf")
        counts = await pipe.execute()
    return [
        手机接收设备(
            session_id=session.id, device_name=session.device_name, created_at=session.created_at,
            note=session.phone_push_note or "", enabled=session.phone_push_enabled, online=count > 0,
        )
        for session, count in zip(sessions, counts, strict=True)
    ]


async def 更新手机设备(db: AsyncSession, devices: list[手机接收设置]) -> None:
    if not devices:
        return
    updates = {item.session_id: (index, item) for index, item in enumerate(devices)}
    sessions = (await db.scalars(select(用户设备会话).where(
        *_有效手机条件(), 用户设备会话.id.in_(updates.keys()),
    ).with_for_update().execution_options(populate_existing=True))).all()
    if len(sessions) != len(updates):
        raise HTTPException(status_code=409, detail="手机登录会话已变化，请刷新设备列表后重试")
    tail = None
    for session in sessions:
        position, item = updates[session.id]
        session.phone_push_position = position
        if item.enabled and not session.phone_push_enabled:
            if tail is None:
                redis = await get_redis()
                latest = await redis.xrevrange(消息流, count=1)
                tail = str(latest[0][0]) if latest else "0-0"
            session.phone_push_after = tail
        session.phone_push_enabled = item.enabled
        session.phone_push_note = item.note.strip() or None


async def _读取接收状态(session_id: UUID) -> tuple[bool, str | None] | None:
    async with async_session_factory() as db:
        row = (await db.execute(select(
            用户设备会话.phone_push_enabled, 用户设备会话.phone_push_after,
        ).where(用户设备会话.id == session_id, *_有效手机条件()))).one_or_none()
        return (row[0], row[1]) if row else None


def _消息顺序(message_id: str) -> tuple[int, int]:
    millis, sequence = message_id.split("-")
    return int(millis), int(sequence)


async def 手机通知流(session: 用户设备会话, last_id: str | None, can_claim: bool = False) -> AsyncIterator[str]:
    # 阻塞读取使用独立连接，超时必须长于心跳周期，避免影响普通缓存请求。
    async with aioredis.from_url(
        settings.REDIS_URL, decode_responses=True, socket_timeout=60, protocol=2,
    ) as redis:
        if last_id is None:
            # 首次启用从流尾开始，关闭期间的旧通知不再弹出。
            latest = await redis.xrevrange(消息流, count=1)
            last_id = str(latest[0][0]) if latest else "0-0"
        earliest = max(int(session.created_at.timestamp() * 1000), int((time.time() - 保留秒数) * 1000))
        cursor = last_id if int(last_id.split("-")[0]) >= earliest else f"{earliest}-0"
        # 快速重连可能有两个连接短暂共存，每条连接只清理自己的在线记录。
        online_key = _在线键(session.id)
        connection = uuid4().hex
        try:
            logger.info("手机推送已连接 session_id=%s", session.id)
            first = True
            while True:
                now = time.time()
                async with redis.pipeline(transaction=False) as pipe:
                    pipe.zremrangebyscore(online_key, "-inf", now)
                    pipe.zadd(online_key, {connection: now + 90})
                    pipe.expire(online_key, 90)
                    await pipe.execute()
                if first:
                    yield f"id: {cursor}\ndata: {{}}\n\n"
                    first = False
                batches = cast(消息批次, await redis.xread({消息流: cursor}, count=20, block=45000))
                state = await _读取接收状态(session.id)
                if state is None:
                    return
                enabled, after = state
                if not batches:
                    yield ": keepalive\n\n"
                    continue
                # 停收时仍推进流位置，重新开启后也要过滤断线期间积压的旧消息。
                delivered = False
                for _, messages in batches:
                    for cursor, message in messages:
                        if not enabled or (after and _消息顺序(cursor) <= _消息顺序(after)):
                            continue
                        if "target" in message:
                            if not can_claim or message["target"] != str(session.id):
                                continue
                            if await redis.get(_确认键(UUID(message["ticket"]))) != str(session.id):
                                continue
                            message = {key: value for key, value in message.items() if key != "target"}
                        delivered = True
                        yield f"id: {cursor}\ndata: {json.dumps(message, ensure_ascii=False)}\n\n"
                if not delivered:
                    yield ": keepalive\n\n"
        finally:
            with CancelScope(shield=True):
                await redis.zrem(online_key, connection)
            logger.info("手机推送已断开 session_id=%s", session.id)
