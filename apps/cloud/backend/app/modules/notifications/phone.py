"""单用户手机通知流。每台手机保存自己的进度，连接等待期间释放数据库会话。"""

from collections.abc import AsyncIterator
import json
import time
from typing import cast
from uuid import UUID

from fastapi import HTTPException
import redis.asyncio as aioredis
from sqlalchemy import select

from app.core.config import settings
from app.core.redis import get_redis
from app.modules.auth.device_models import 用户设备会话, 设备会话类型, 设备会话范围
from app.shared.db.session import async_session_factory
from app.shared.db.timestamps import utcnow
from app.shared.kernel.logger import get_logger

logger = get_logger(__name__)
消息流 = "notifications:phone"
保留秒数 = 24 * 3600
消息批次 = list[tuple[str, list[tuple[str, dict[str, str]]]]]


async def 发布手机消息(title: str, content: str, icon: str) -> None:
    redis = await get_redis()
    async with redis.pipeline() as pipe:
        pipe.xadd(消息流, {"title": title, "content": content[:4000], "icon": icon}, maxlen=200, approximate=False)
        pipe.expire(消息流, 保留秒数)
        results = await pipe.execute()
    logger.info("手机通知已入队 id=%s icon=%s", results[0], icon)


def 校验手机会话(session: 用户设备会话) -> None:
    if session.device_type != 设备会话类型.phone or session.scope != 设备会话范围.full_client:
        raise HTTPException(status_code=403, detail="仅手机登录会话可订阅推送")


async def _会话有效(session_id: UUID) -> bool:
    async with async_session_factory() as db:
        return await db.scalar(select(用户设备会话.id).where(
            用户设备会话.id == session_id,
            用户设备会话.revoked_at.is_(None),
            用户设备会话.expires_at > utcnow(),
            用户设备会话.device_type == 设备会话类型.phone,
            用户设备会话.scope == 设备会话范围.full_client,
        )) is not None


async def 手机通知流(session: 用户设备会话, last_id: str | None) -> AsyncIterator[str]:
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
        yield f"id: {cursor}\ndata: {{}}\n\n"
        logger.info("手机推送已连接 session_id=%s", session.id)
        try:
            while True:
                batches = cast(消息批次, await redis.xread({消息流: cursor}, count=20, block=45000))
                if not await _会话有效(session.id):
                    return
                if not batches:
                    yield ": keepalive\n\n"
                    continue
                for _, messages in batches:
                    for cursor, message in messages:
                        yield f"id: {cursor}\ndata: {json.dumps(message, ensure_ascii=False)}\n\n"
        finally:
            logger.info("手机推送已断开 session_id=%s", session.id)
