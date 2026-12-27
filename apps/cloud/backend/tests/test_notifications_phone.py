"""手机通知流鉴权、续传和空闲连接回归测试。"""

import unittest
from datetime import UTC, datetime
from unittest.mock import AsyncMock, MagicMock, patch
from uuid import uuid4

from fastapi import HTTPException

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
