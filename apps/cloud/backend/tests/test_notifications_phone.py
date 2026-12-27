"""手机通知流鉴权、续传和空闲连接回归测试。"""

import asyncio
import json
import os
import unittest
from datetime import UTC, datetime
from unittest.mock import AsyncMock, MagicMock, patch
from uuid import UUID, uuid4

from fastapi import HTTPException
from redis.asyncio import Redis

from app.modules.auth.device_models import 用户设备会话, 设备会话类型, 设备会话范围
from app.modules.notifications import phone


class 手机通知流测试(unittest.IsolatedAsyncioTestCase):
    def setUp(self) -> None:
        self.redis = AsyncMock()
        self.redis.pipeline = MagicMock()
        self.redis.pipeline.return_value.__aenter__.return_value = MagicMock(execute=AsyncMock())
        self.session = 用户设备会话(
            id=uuid4(), created_at=datetime.now(UTC),
            device_type=设备会话类型.phone, scope=设备会话范围.full_client,
        )

    async def test_手机串行跳过停收离线并仅在失败后继续(self):
        devices = [phone.手机接收设备(session_id=uuid4(), device_name=str(i), created_at=datetime.now(UTC),
                                  enabled=i != 0, online=i != 1) for i in range(5)]
        with (
            patch.object(phone, "get_redis", return_value=self.redis),
            patch.object(phone, "读取手机设备", return_value=devices),
            patch.object(phone, "_尝试手机", side_effect=[False, True]) as attempt,
            patch.object(phone, "_入队") as broadcast,
        ):
            self.assertTrue(await phone.发布手机消息("标题", "内容", "bell", "sequential"))
            self.assertEqual([call.args[1] for call in attempt.await_args_list], [item.session_id for item in devices[2:4]])
            broadcast.assert_not_awaited()
            self.assertTrue(await phone.发布手机消息("标题", "内容", "bell", "parallel"))
            broadcast.assert_awaited_once_with(self.redis, {"title": "标题", "content": "内容", "icon": "bell"})
            for device in devices:
                device.online = False
            self.assertFalse(await phone.发布手机消息("标题", "内容", "bell", "sequential"))

    async def test_串行通知仅交给目标设备并跳过过期消息(self):
        cursor = f"{int(self.session.created_at.timestamp() * 1000)}-1"
        other = {"target": str(uuid4()), "ticket": str(uuid4()), "title": "其他设备"}
        expired = {"target": str(self.session.id), "ticket": str(uuid4()), "title": "过期"}
        active = {"target": str(self.session.id), "ticket": str(uuid4()), "title": "待确认"}
        self.redis.xread.return_value = [(phone.消息流, [("2-0", other), ("3-0", expired), ("4-0", active)])]
        self.redis.get.side_effect = [None, str(self.session.id)]
        with (
            patch.object(phone.aioredis, "from_url") as connect,
            patch.object(phone, "_读取接收状态", return_value=(True, None)),
        ):
            connect.return_value.__aenter__.return_value = self.redis
            stream = phone.手机通知流(self.session, cursor, True)
            await anext(stream)
            message = await anext(stream)
            self.assertIn(active["ticket"], message)
            self.assertNotIn("target", message)
            await stream.aclose()

    def test_拒绝非手机会话(self) -> None:
        self.session.device_type = 设备会话类型.desktop
        with self.assertRaises(HTTPException) as error:
            phone.校验手机会话(self.session)
        self.assertEqual(error.exception.status_code, 403)

    async def test_从流尾开始并在会话撤销后丢弃新消息(self) -> None:
        redis = self.redis
        cursor = f"{int(self.session.created_at.timestamp() * 1000)}-3"
        redis.xrevrange.return_value = [(cursor, {})]
        redis.xread.side_effect = [[], [(phone.消息流, [("1-0", {"title": "撤销后不可见"})])]]
        with (
            patch.object(phone.aioredis, "from_url") as connect,
            patch.object(phone, "_读取接收状态", side_effect=[(True, None), None]),
        ):
            connect.return_value.__aenter__.return_value = redis
            stream = phone.手机通知流(self.session, None)
            self.assertIn(f"id: {cursor}", await anext(stream))
            self.assertIn("keepalive", await anext(stream))
            read = redis.xread.await_args
            self.assertEqual(read.args[0], {phone.消息流: cursor})
            self.assertGreater(connect.call_args.kwargs["socket_timeout"] * 1000, read.kwargs["block"])
            with self.assertRaises(StopAsyncIteration):
                await anext(stream)

    async def test_在线停收及恢复后均跳过停收期间的消息(self) -> None:
        millis = int(self.session.created_at.timestamp() * 1000)
        ids = [f"{millis}-{n}" for n in (8, 9, 10, 11)]
        self.redis.xread.side_effect = [
            [(phone.消息流, [(ids[1], {"title": "停收期间"})])],
            [(phone.消息流, [(ids[2], {"title": "积压通知"}), (ids[3], {"title": "恢复后"})])],
        ]
        with (
            patch.object(phone.aioredis, "from_url") as connect,
            patch.object(phone, "_读取接收状态", side_effect=[(False, None), (True, ids[2])]),
        ):
            connect.return_value.__aenter__.return_value = self.redis
            stream = phone.手机通知流(self.session, ids[0])
            await anext(stream)
            self.assertIn("keepalive", await anext(stream))
            self.assertIn("恢复后", await anext(stream))
            await stream.aclose()
            self.redis.zrem.assert_awaited_once()

    async def test_断线重连仅接收上次进度之后的消息(self) -> None:
        redis = self.redis
        millis = int(self.session.created_at.timestamp() * 1000)
        cursor = f"{millis}-1"
        next_id = f"{millis}-2"
        redis.xread.return_value = [(phone.消息流, [(next_id, {"icon": "todo"})])]
        with (
            patch.object(phone.aioredis, "from_url") as connect,
            patch.object(phone, "_读取接收状态", return_value=(True, None)),
        ):
            connect.return_value.__aenter__.return_value = redis
            stream = phone.手机通知流(self.session, cursor)
            await anext(stream)
            message = await anext(stream)
            self.assertIn(f"id: {next_id}", message)
            self.assertIn("todo", message)
            self.assertEqual(redis.xread.await_args.args[0], {phone.消息流: cursor})
            redis.xrevrange.assert_not_awaited()
            await stream.aclose()


@unittest.skipUnless(os.getenv("FEATHERNEST_TEST_REDIS_URL"), "手机推送集成测试需要独立测试消息流")
class 手机确认测试(unittest.IsolatedAsyncioTestCase):
    async def test_首台超时后切换且拒绝越权重复及迟到确认(self):
        url = os.environ["FEATHERNEST_TEST_REDIS_URL"]
        key = "test:phone:" + uuid4().hex
        first, second = [
            用户设备会话(id=uuid4(), created_at=datetime.now(UTC), device_type=设备会话类型.phone,
                     scope=设备会话范围.full_client, phone_push_enabled=True)
            for _ in range(2)
        ]
        devices = [
            phone.手机接收设备(session_id=s.id, device_name="手机", created_at=s.created_at, enabled=True, online=True)
            for s in [first, second]
        ]

        async def 读取领取码(stream):
            while True:
                frame = await anext(stream)
                if "data: " in frame:
                    return UUID(json.loads(frame.split("data: ")[1])["ticket"])

        async with Redis.from_url(url, decode_responses=True) as redis:
            with (
                patch.object(phone, "消息流", key),
                patch.object(phone.settings, "REDIS_URL", url),
                patch.object(phone, "get_redis", return_value=redis),
                patch.object(phone, "读取手机设备", return_value=devices),
                patch.object(phone, "_读取接收状态", return_value=(True, None)),
            ):
                a, b = phone.手机通知流(first, None, True), phone.手机通知流(second, None, True)
                await anext(a)
                await anext(b)
                send = asyncio.create_task(phone.发布手机消息("测试标题", "测试正文", "bell", "sequential"))
                try:
                    async with asyncio.timeout(12):
                        expired = await 读取领取码(a)
                        with self.assertRaises(HTTPException):
                            await phone.确认接收(second, expired)
                        active = await 读取领取码(b)
                        with self.assertRaises(HTTPException):
                            await phone.确认接收(first, expired)
                        await phone.确认接收(second, active)
                        with self.assertRaises(HTTPException):
                            await phone.确认接收(second, active)
                        self.assertTrue(await send)
                        self.assertEqual(await redis.xlen(key), 2)
                finally:
                    send.cancel()
                    await asyncio.gather(send, return_exceptions=True)
                    await a.aclose()
                    await b.aclose()
                    await redis.delete(key)
