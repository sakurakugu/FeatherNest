"""单用户手机通知流。每台手机保存自己的进度，连接等待期间释放数据库会话。"""

from collections.abc import AsyncIterator
import asyncio
import json
import math
import time
from typing import cast
from uuid import UUID, uuid4

from anyio import CancelScope
from fastapi import HTTPException
import redis.asyncio as aioredis
from redis.exceptions import RedisError
from sqlalchemy import func, select, text
import markdown
from bs4 import BeautifulSoup
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.redis import get_redis, 项目键
from app.modules.auth.device_models import 用户设备会话, 设备会话类型, 设备会话范围
from app.modules.notifications.models import 手机投递, 推送记录
from app.modules.notifications.schemas import 手机接收设备, 手机接收设置
from app.shared.db.session import async_session_factory
from app.shared.db.timestamps import utcnow
from app.shared.kernel.logger import get_logger

logger = get_logger("feathernest.notifications.phone")
消息流 = 项目键("notifications:phone:wake")
保留秒数 = 24 * 3600
确认秒数 = 5
初始心跳秒数 = 120
最长心跳秒数 = 300
心跳步长秒数 = 60
消息批次 = list[tuple[str, list[tuple[str, dict[str, str]]]]]


def _确认键(ticket: UUID) -> str:
    return 项目键(f"notifications:phone:claim:{ticket}")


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


async def _最新位置(db: AsyncSession) -> int:
    return await db.scalar(select(func.max(手机投递.position))) or 0


def _游标(position: int) -> str:
    millis, sequence = divmod(position, 1000)
    return f"{millis}-{sequence}"


def _位置(cursor: str) -> int:
    millis, sequence = cursor.split("-")
    return min(int(millis) * 1000 + int(sequence), 2**63 - 1)


async def _入队(
    redis: aioredis.Redis, history_id: UUID, icon: str,
    target: UUID | None = None, ticket: UUID | None = None,
) -> None:
    async with async_session_factory.begin() as db:
        # 分配位置和提交必须同序，否则并发发送时手机可能越过尚未提交的消息。
        await db.execute(text("SELECT pg_advisory_xact_lock(hashtext('notifications:phone'))"))
        position = max(time.time_ns() // 1000, await _最新位置(db) + 1)
        db.add(手机投递(position=position, history_id=history_id, icon=icon, target=target, ticket=ticket))
    try:
        async with redis.pipeline() as pipe:
            pipe.xadd(消息流, {"id": str(history_id)}, maxlen=200, approximate=False)
            pipe.expire(消息流, 保留秒数)
            await pipe.execute()
    except RedisError:
        # 广播已持久化，在线设备下次心跳仍可取回，避免调用方重复补发。
        logger.warning("手机通知唤醒失败 history_id=%s", history_id)
    logger.info("手机通知已入队 history_id=%s position=%s", history_id, position)


async def _尝试手机(redis: aioredis.Redis, session_id: UUID, history_id: UUID, icon: str) -> bool:
    ticket = uuid4()
    key = _确认键(ticket)
    await redis.set(key, str(session_id), ex=确认秒数)
    await _入队(redis, history_id, icon, session_id, ticket)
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


async def 发布手机消息(history_id: UUID, icon: str, mode: str) -> bool:
    redis = await get_redis()
    async with async_session_factory() as db:
        devices = await 读取手机设备(db)
    enabled = [device for device in devices if device.enabled]
    if not enabled:
        return False
    if mode == "parallel":
        # 并发广播保留断线续收能力。
        await _入队(redis, history_id, icon)
        return True
    for device in enabled:
        if device.online and await _尝试手机(redis, device.session_id, history_id, icon):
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
    return 项目键(f"notifications:phone:online:{session_id}")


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
                tail = _游标(await _最新位置(db))
            session.phone_push_after = tail
        session.phone_push_enabled = item.enabled
        session.phone_push_note = item.note.strip() or None


async def _读取接收状态(session_id: UUID) -> tuple[bool, str | None] | None:
    async with async_session_factory() as db:
        row = (await db.execute(select(
            用户设备会话.phone_push_enabled, 用户设备会话.phone_push_after,
        ).where(用户设备会话.id == session_id, *_有效手机条件()))).one_or_none()
        return (row[0], row[1]) if row else None


async def _读取投递(position: int) -> list[tuple[int, dict[str, str]]]:
    async with async_session_factory() as db:
        rows = (await db.execute(
            select(手机投递, 推送记录).join(推送记录).where(手机投递.position > position)
            .order_by(手机投递.position).limit(20)
        )).all()
    events = []
    for event, record in rows:
        content = record.content
        if record.content_type != "text":
            html = markdown.markdown(content) if record.content_type == "markdown" else content
            content = BeautifulSoup(html, "html.parser").get_text(separator="\n").strip() or record.title
        message = {"title": record.title, "content": content[:4000], "icon": event.icon}
        if event.target:
            message.update(target=str(event.target), ticket=str(event.ticket))
        events.append((event.position, message))
    return events


async def 手机通知流(
    session: 用户设备会话, last_id: str | None, can_claim: bool = False,
    *, heartbeat_limit: int = 初始心跳秒数,
) -> AsyncIterator[str]:
    # 阻塞读取使用独立连接，超时必须长于心跳周期，避免影响普通缓存请求。
    async with aioredis.from_url(
        settings.REDIS_URL, decode_responses=True, socket_timeout=heartbeat_limit + 30, protocol=2,
    ) as redis:
        # 先取得唤醒位置，再读数据库，覆盖查询与阻塞等待之间到达的消息。
        latest = await redis.xrevrange(消息流, count=1)
        wake_cursor = str(latest[0][0]) if latest else "0-0"
        if last_id is None:
            async with async_session_factory() as db:
                position = await _最新位置(db)
        else:
            position = _位置(last_id)
        position = max(position, int(session.created_at.timestamp() * 1_000_000),
                       int((time.time() - 保留秒数) * 1_000_000))
        # 快速重连可能有两个连接短暂共存，每条连接只清理自己的在线记录。
        online_key = _在线键(session.id)
        connection = uuid4().hex
        try:
            logger.info("手机推送已连接 session_id=%s heartbeat_limit=%d", session.id, heartbeat_limit)
            first = True
            interval = 初始心跳秒数
            heartbeats = 0
            next_heartbeat = time.monotonic() + interval
            while True:
                now = time.time()
                async with redis.pipeline(transaction=False) as pipe:
                    pipe.zremrangebyscore(online_key, "-inf", now)
                    pipe.zadd(online_key, {connection: now + 2 * interval + 30})
                    # 同一会话的不同连接共用键，短心跳连接不能提前清掉长心跳连接的记录。
                    pipe.expire(online_key, 2 * 最长心跳秒数 + 30)
                    await pipe.execute()
                if first:
                    yield f"id: {_游标(position)}\ndata: {{}}\n\n"
                    first = False
                events = await _读取投递(position)
                state = await _读取接收状态(session.id)
                if state is None:
                    return
                enabled, after = state
                for position, message in events:
                    if not enabled or (after and position <= _位置(after)):
                        continue
                    if "target" in message:
                        if not can_claim or message.pop("target") != str(session.id):
                            continue
                        if await redis.get(_确认键(UUID(message["ticket"]))) != str(session.id):
                            continue
                    yield f"id: {_游标(position)}\ndata: {json.dumps(message, ensure_ascii=False)}\n\n"
                    next_heartbeat = time.monotonic() + interval
                # 其他设备的定向投递也会唤醒 Redis，只有实际下发给本机的数据才重置心跳。
                remaining_ms = math.ceil((next_heartbeat - time.monotonic()) * 1000)
                if remaining_ms > 0:
                    if len(events) == 20:
                        continue
                    batches = cast(消息批次, await redis.xread({消息流: wake_cursor}, count=200, block=remaining_ms))
                    if batches:
                        wake_cursor = batches[-1][1][-1][0]
                        continue
                # 每两次完整空闲等待后延长一档，随心跳告知手机下一档，便于断线时回退。
                if interval < heartbeat_limit:
                    heartbeats += 1
                    if heartbeats == 2:
                        interval = min(interval + 心跳步长秒数, heartbeat_limit)
                        heartbeats = 0
                        logger.info("手机推送延长心跳 session_id=%s heartbeat_seconds=%d", session.id, interval)
                yield f": keepalive {interval}\n\n"
                next_heartbeat = time.monotonic() + interval
        finally:
            with CancelScope(shield=True):
                await redis.zrem(online_key, connection)
            logger.info("手机推送已断开 session_id=%s", session.id)
