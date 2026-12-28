"""手机通知流鉴权、续传和空闲连接回归测试。"""

import asyncio
import json
import os
import unittest
from datetime import UTC, datetime, timedelta
from unittest.mock import AsyncMock, MagicMock, patch
from uuid import UUID, uuid4

from fastapi import FastAPI, HTTPException
from httpx import ASGITransport, AsyncClient
from redis.asyncio import Redis
from sqlalchemy import select, text
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

from app.modules.auth.device_models import 用户设备会话, 设备会话类型, 设备会话范围
from app.modules.notifications import api, history, phone, service
from app.modules.notifications.models import 手机投递, 推送记录, 推送渠道, 推送令牌


class 手机通知流测试(unittest.IsolatedAsyncioTestCase):
    def setUp(self) -> None:
        self.redis = AsyncMock()
        self.redis.xrevrange.return_value = []
        self.redis.pipeline = MagicMock()
        self.redis.pipeline.return_value.__aenter__.return_value = MagicMock(execute=AsyncMock())
        self.session = 用户设备会话(
            id=uuid4(), created_at=datetime.now(UTC),
            device_type=设备会话类型.phone, scope=设备会话范围.full_client,
        )

    async def test_手机串行跳过停收离线并仅在失败后继续(self):
        record_id = uuid4()
        devices = [phone.手机接收设备(session_id=uuid4(), device_name=str(i), created_at=datetime.now(UTC),
                                  enabled=i != 0, online=i != 1) for i in range(5)]
        with (
            patch.object(phone, "get_redis", return_value=self.redis),
            patch.object(phone, "读取手机设备", return_value=devices),
            patch.object(phone, "_尝试手机", side_effect=[False, True]) as attempt,
            patch.object(phone, "_入队") as broadcast,
        ):
            self.assertTrue(await phone.发布手机消息(record_id, "bell", "sequential"))
            self.assertEqual([call.args[1] for call in attempt.await_args_list], [item.session_id for item in devices[2:4]])
            broadcast.assert_not_awaited()
            self.assertTrue(await phone.发布手机消息(record_id, "bell", "parallel"))
            broadcast.assert_awaited_once_with(self.redis, record_id, "bell")
            for device in devices:
                device.online = False
            self.assertFalse(await phone.发布手机消息(record_id, "bell", "sequential"))

    async def test_串行通知仅交给目标设备并跳过过期消息(self):
        cursor = f"{int(self.session.created_at.timestamp() * 1000)}-1"
        other = {"target": str(uuid4()), "ticket": str(uuid4()), "title": "其他设备"}
        expired = {"target": str(self.session.id), "ticket": str(uuid4()), "title": "过期"}
        active = {"target": str(self.session.id), "ticket": str(uuid4()), "title": "待确认"}
        self.redis.get.side_effect = [None, str(self.session.id)]
        with (
            patch.object(phone.aioredis, "from_url") as connect,
            patch.object(phone, "_读取投递", return_value=[(2, other), (3, expired), (4, active)]),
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
        cursor = phone._游标(int(self.session.created_at.timestamp() * 1_000_000) + 3)
        redis.xrevrange.return_value = [(cursor, {})]
        redis.xread.return_value = []
        with (
            patch.object(phone.aioredis, "from_url") as connect,
            patch.object(phone, "_最新位置", return_value=phone._位置(cursor)),
            patch.object(phone, "_读取投递", side_effect=[[], [(1, {"title": "撤销后不可见"})]]),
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

    async def test_其他设备的通知不推迟本机心跳(self) -> None:
        self.redis.xread.side_effect = [[(phone.消息流, [("1-0", {})])], []]
        other = {"target": str(uuid4())}
        with (
            patch.object(phone.aioredis, "from_url") as connect,
            patch.object(phone, "time") as clock,
            patch.object(phone, "_读取投递", side_effect=[[], [(1, other)]]),
            patch.object(phone, "_读取接收状态", return_value=(True, None)),
        ):
            clock.time.return_value = self.session.created_at.timestamp()
            clock.monotonic.side_effect = [0, 0, 119]
            connect.return_value.__aenter__.return_value = self.redis
            stream = phone.手机通知流(self.session, "0-0", True)
            try:
                await anext(stream)
                self.assertIn("keepalive", await anext(stream))
                waits = [call.kwargs["block"] for call in self.redis.xread.await_args_list]
                self.assertEqual(waits, [120_000, 1_000])
                pipe = self.redis.pipeline.return_value.__aenter__.return_value
                self.assertEqual(pipe.expire.call_args.args[1], 630)
                self.assertEqual(next(iter(pipe.zadd.call_args.args[1].values())), clock.time() + 270)
            finally:
                await stream.aclose()

    async def test_按网络上限逐档延长心跳并刷新在线时间(self) -> None:
        self.redis.xread.return_value = []
        pipe = self.redis.pipeline.return_value.__aenter__.return_value
        with (
            patch.object(phone.aioredis, "from_url") as connect,
            patch.object(phone, "time") as clock,
            patch.object(phone, "_读取投递", return_value=[]),
            patch.object(phone, "_读取接收状态", return_value=(True, None)),
        ):
            clock.time.return_value = self.session.created_at.timestamp()
            clock.monotonic.return_value = 0
            connect.return_value.__aenter__.return_value = self.redis
            for limit, intervals in (
                (120, [120, 120, 120, 120]),
                (180, [120, 120, 180, 180, 180]),
                (300, [120, 120, 180, 180, 240, 240, 300, 300]),
            ):
                stream = phone.手机通知流(self.session, "0-0", heartbeat_limit=limit)
                try:
                    await anext(stream)
                    self.assertEqual(connect.call_args.kwargs["socket_timeout"], limit + 30)
                    for current, following in zip(intervals, intervals[1:]):
                        self.assertEqual(await anext(stream), f": keepalive {following}\n\n")
                        self.assertEqual(self.redis.xread.await_args.kwargs["block"], current * 1000)
                        expires = next(iter(pipe.zadd.call_args.args[1].values()))
                        self.assertEqual(expires, clock.time() + 2 * current + 30)
                finally:
                    await stream.aclose()

    async def test_订阅校验并传递心跳上限(self) -> None:
        app = FastAPI()
        app.include_router(api.router)
        with (
            patch.object(api, "async_session_factory"),
            patch.object(api, "获取当前设备会话", return_value=self.session),
            patch.object(api, "手机通知流", return_value=iter([])) as stream,
        ):
            async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
                for limit in ("0", "121", "360", "abc"):
                    response = await client.get("/notifications/phone/stream", headers={"X-Phone-Heartbeat-Max": limit})
                    self.assertEqual(response.status_code, 422)
                stream.assert_not_called()
                response = await client.get("/notifications/phone/stream", headers={
                    "X-Phone-Heartbeat-Max": "240", "X-Phone-Claim": "1", "Last-Event-ID": "123-4",
                })
                self.assertEqual(response.status_code, 200)
                stream.assert_called_once_with(self.session, "123-4", True, heartbeat_limit=240)

    async def test_在线停收及恢复后均跳过停收期间的消息(self) -> None:
        millis = int(self.session.created_at.timestamp() * 1000) + 1
        ids = [f"{millis}-{n}" for n in (8, 9, 10, 11)]
        self.redis.xread.return_value = []
        with (
            patch.object(phone.aioredis, "from_url") as connect,
            patch.object(phone, "_读取投递", side_effect=[
                [(phone._位置(ids[1]), {"title": "停收期间"})],
                [(phone._位置(ids[2]), {"title": "积压通知"}), (phone._位置(ids[3]), {"title": "恢复后"})],
            ]),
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
        millis = int(self.session.created_at.timestamp() * 1000) + 1
        cursor = f"{millis}-1"
        next_id = f"{millis}-2"
        with (
            patch.object(phone.aioredis, "from_url") as connect,
            patch.object(phone, "_读取投递", return_value=[(phone._位置(next_id), {"icon": "todo"})]) as read,
            patch.object(phone, "_读取接收状态", return_value=(True, None)),
        ):
            connect.return_value.__aenter__.return_value = redis
            stream = phone.手机通知流(self.session, cursor)
            await anext(stream)
            message = await anext(stream)
            self.assertIn(f"id: {next_id}", message)
            self.assertIn("todo", message)
            read.assert_awaited_once_with(phone._位置(cursor))
            redis.xread.assert_not_awaited()
            await stream.aclose()


@unittest.skipUnless(os.getenv("FEATHERNEST_TEST_REDIS_URL") and os.getenv("FEATHERNEST_TEST_DATABASE_URL"),
                     "手机推送集成测试需要 Redis 和 PostgreSQL")
class 手机确认测试(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.schema = "push_test_" + uuid4().hex
        self.engine = create_async_engine(os.environ["FEATHERNEST_TEST_DATABASE_URL"])
        async with self.engine.begin() as conn:
            await conn.execute(text(f'CREATE SCHEMA "{self.schema}"'))
        engine = self.engine.execution_options(schema_translate_map={None: self.schema})
        async with engine.begin() as conn:
            for model in (推送记录, 手机投递, 推送渠道, 推送令牌):
                await conn.run_sync(model.__table__.create)
        self.sessions = async_sessionmaker(engine, expire_on_commit=False)
        self.enterContext(patch.object(phone, "async_session_factory", self.sessions))

    async def asyncTearDown(self):
        async with self.engine.begin() as conn:
            await conn.execute(text(f'DROP SCHEMA "{self.schema}" CASCADE'))
        await self.engine.dispose()

    async def test_断线补发跨越两百条并过滤一天前的投递(self):
        now = datetime.now(UTC)
        session = 用户设备会话(id=uuid4(), created_at=now - timedelta(days=2),
                         device_type=设备会话类型.phone, scope=设备会话范围.full_client)
        start = int((now - timedelta(minutes=1)).timestamp() * 1_000_000)
        async with self.sessions.begin() as db:
            record = 推送记录(title="离线", content="正文", content_type="text", source="渠道测试",
                          send_mode="parallel", channels=[], created_at=now - timedelta(hours=2))
            db.add(record)
            await db.flush()
            self.assertTrue(record.interrupted)
            db.add(手机投递(history_id=record.id, position=start - 86400 * 1_000_000, icon="alert"))
            db.add_all([手机投递(history_id=record.id, position=start + i, icon="bell") for i in range(201)])
        with (
            patch.object(phone, "消息流", "test:phone:" + uuid4().hex),
            patch.object(phone.settings, "REDIS_URL", os.environ["FEATHERNEST_TEST_REDIS_URL"]),
            patch.object(phone, "_读取接收状态", return_value=(True, None)),
        ):
            stream = phone.手机通知流(session, "0-0")
            try:
                async with asyncio.timeout(5):
                    await anext(stream)
                    for i in range(201):
                        frame = await anext(stream)
                        self.assertEqual(frame.splitlines()[0], "id: " + phone._游标(start + i))
            finally:
                await stream.aclose()

    async def test_发送查询重发与清理及丢失唤醒后的补发(self):
        url = os.environ["FEATHERNEST_TEST_REDIS_URL"]
        key = "test:phone:" + uuid4().hex
        session = 用户设备会话(id=uuid4(), created_at=datetime.now(UTC) - timedelta(days=2),
                         device_type=设备会话类型.phone, scope=设备会话范围.full_client)
        device = phone.手机接收设备(session_id=session.id, device_name="手机", created_at=session.created_at,
                                enabled=True, online=False)
        async with self.sessions.begin() as db:
            channel = 推送渠道(id=uuid4(), name="手机", provider="phone", config_ciphertext=service._加密配置({}))
            ids = [str(channel.id)]
            token = 推送令牌(name="测试来源", token_hash=uuid4().hex, channel_ids=ids, default_channel_ids=ids)
            db.add_all([channel, token])

        async def 获取会话():
            async with self.sessions() as db:
                yield db

        app = FastAPI()
        app.include_router(api.router)
        app.dependency_overrides[api.get_db] = 获取会话
        app.dependency_overrides[api.要求当前用户] = lambda: object()
        payload = {"title": "测试标题", "content": "<p>完成 75%</p>", "content_type": "html", "icon": "todo"}
        async with (
            Redis.from_url(url, decode_responses=True) as redis,
            AsyncClient(transport=ASGITransport(app=app), base_url="http://test/notifications/") as client,
        ):
            self.enterContext(patch.object(api, "验证令牌", return_value=token))
            self.enterContext(patch.object(phone, "消息流", key))
            self.enterContext(patch.object(phone.settings, "REDIS_URL", url))
            self.enterContext(patch.object(phone, "get_redis", return_value=redis))
            self.enterContext(patch.object(phone, "读取手机设备", return_value=[device]))
            self.enterContext(patch.object(phone, "_读取接收状态", return_value=(True, None)))
            try:
                response = await client.post("send", json=payload, headers={"Authorization": "Bearer test"})
                self.assertTrue(response.json()["results"][0]["success"])
                page = (await client.get("history", params={"keyword": "75%"})).json()
                self.assertEqual(page["total"], 1)
                row = page["items"][0]
                self.assertNotIn("content", row)
                self.assertEqual(row["token_name"], token.name)
                self.assertEqual((await redis.xrange(key))[0][1], {"id": row["id"]})
                path = "history/" + row["id"]
                self.assertEqual((await client.get(path)).json()["content"], payload["content"])
                await redis.delete(key)
                stream = phone.手机通知流(session, "0-0")
                try:
                    await anext(stream)
                    frame = await asyncio.wait_for(anext(stream), timeout=3)
                    self.assertEqual(json.loads(frame.split("data: ")[1]),
                                     {"title": "测试标题", "content": "完成 75%", "icon": "todo"})
                finally:
                    await stream.aclose()
                self.assertTrue((await client.post(path + "/resend")).json()["results"][0]["success"])
                latest = (await client.get("history", params={"size": 1})).json()
                self.assertEqual(latest["total"], 2)
                self.assertEqual(latest["items"][0]["resend_of"], row["id"])
                async with self.sessions.begin() as db:
                    origin = await history.读取记录(db, UUID(row["id"]))
                    origin.created_at -= timedelta(days=8)
                    token.enabled = False
                    await db.merge(token)
                self.assertEqual((await client.get(path)).status_code, 404)
                resend_path = "history/" + latest["items"][0]["id"] + "/resend"
                self.assertEqual((await client.post(resend_path)).status_code, 409)
                async with self.sessions.begin() as db:
                    await history.清理过期记录(db)
                    self.assertEqual((await db.scalars(select(手机投递.history_id))).all(),
                                     [UUID(latest["items"][0]["id"])])
            finally:
                await redis.delete(key)

    async def test_首台超时后切换且拒绝越权重复及迟到确认(self):
        async with self.sessions.begin() as db:
            record = 推送记录(title="测试标题", content="测试正文", content_type="text", source="渠道测试",
                          send_mode="parallel", channels=[])
            db.add(record)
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
                send = asyncio.create_task(phone.发布手机消息(record.id, "bell", "sequential"))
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
