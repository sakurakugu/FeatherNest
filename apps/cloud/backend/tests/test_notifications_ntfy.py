"""ntfy 兼容推送接口测试。"""

from __future__ import annotations

import base64
import unittest
from email.header import Header
from types import SimpleNamespace
from unittest.mock import AsyncMock, patch
from uuid import UUID

import httpx
from fastapi import FastAPI, HTTPException

from app.modules.notifications.ntfy_api import ntfy_root_router, ntfy_router
from app.modules.notifications.schemas import 推送结果项
from app.shared.db.session import get_db


def _构建测试应用() -> FastAPI:
    app = FastAPI()
    app.include_router(ntfy_router, prefix="/api/v1/notifications/ntfy")
    app.include_router(ntfy_router, prefix="/ntfy")
    app.include_router(ntfy_root_router)

    async def _fake_db():
        yield SimpleNamespace()

    app.dependency_overrides[get_db] = _fake_db
    return app


class Ntfy兼容接口测试(unittest.IsolatedAsyncioTestCase):
    async def test_标准文本主题发布与RFC2047中文标题(self) -> None:
        app = _构建测试应用()
        fake_token = SimpleNamespace(id=UUID("018f0000-0000-7000-8000-000000000010"))
        encoded_title = Header("任务完成通知", "utf-8").encode()
        mock_send = AsyncMock(
            return_value=[
                推送结果项(
                    channel_id=UUID("018f0000-0000-7000-8000-000000000011"),
                    name="WXPusher",
                    success=True,
                )
            ]
        )

        with (
            patch("app.modules.notifications.ntfy_api.验证令牌", new=AsyncMock(return_value=fake_token)) as mock_verify,
            patch("app.modules.notifications.ntfy_api.发送消息", new=mock_send),
        ):
            async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test") as client:
                response = await client.post(
                    "/api/v1/notifications/ntfy/cindy-alerts",
                    content="构建已完成".encode("utf-8"),
                    headers={
                        "Authorization": "Bearer fn_push_test_token",
                        "Title": encoded_title,
                        "Priority": "high",
                        "Tags": "white_check_mark,rocket,todo",
                        "Click": "https://www.sakurakugu.com",
                        "Markdown": "yes",
                    },
                )

        self.assertEqual(response.status_code, 200)
        body = response.json()
        self.assertEqual(body["event"], "message")
        self.assertEqual(body["topic"], "cindy-alerts")
        self.assertEqual(body["title"], "任务完成通知")
        self.assertEqual(body["message"], "构建已完成")
        self.assertEqual(body["priority"], 4)
        self.assertEqual(body["tags"], ["white_check_mark", "rocket", "todo"])
        self.assertEqual(body["click"], "https://www.sakurakugu.com")
        self.assertIsInstance(body["id"], str)
        self.assertIsInstance(body["time"], int)
        mock_verify.assert_awaited_once()
        sent_msg = mock_send.await_args.args[2]
        self.assertEqual(sent_msg.title, "任务完成通知")
        self.assertEqual(sent_msg.icon, "todo")
        self.assertEqual(sent_msg.content_type, "markdown")
        self.assertIn("[打开链接](https://www.sakurakugu.com)", sent_msg.content)

    async def test_纯域名根路径与JSON发布以及Basic认证(self) -> None:
        app = _构建测试应用()
        fake_token = SimpleNamespace(id=UUID("018f0000-0000-7000-8000-000000000020"))
        mock_send = AsyncMock(
            return_value=[
                推送结果项(
                    channel_id=UUID("018f0000-0000-7000-8000-000000000021"),
                    name="Bark",
                    success=True,
                )
            ]
        )
        basic = base64.b64encode(b":fn_push_basic_secret").decode("ascii")

        with (
            patch("app.modules.notifications.ntfy_api.验证令牌", new=AsyncMock(return_value=fake_token)) as mock_verify,
            patch("app.modules.notifications.ntfy_api.发送消息", new=mock_send),
        ):
            async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test") as client:
                r1 = await client.post(
                    "/my_topic",
                    content="来自根路径".encode("utf-8"),
                    headers={"Authorization": f"Basic {basic}"},
                )
                r2 = await client.post(
                    "/",
                    json={"topic": "json-topic", "title": "JSON 标题", "message": "JSON 正文"},
                    headers={"Authorization": "Bearer fn_push_json_secret"},
                )

        self.assertEqual(r1.status_code, 200)
        self.assertEqual(r1.json()["title"], "my_topic")
        self.assertEqual(r2.status_code, 200)
        self.assertEqual(r2.json()["topic"], "json-topic")
        self.assertEqual(mock_verify.await_args_list[0].args[1], "fn_push_basic_secret")
        self.assertEqual(mock_verify.await_args_list[1].args[1], "fn_push_json_secret")

    async def test_缺少令牌或令牌无效返回401(self) -> None:
        app = _构建测试应用()
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test") as client:
            r_missing = await client.post("/ntfy/demo", content=b"hello")
        self.assertEqual(r_missing.status_code, 401)

        with patch(
            "app.modules.notifications.ntfy_api.验证令牌",
            new=AsyncMock(side_effect=HTTPException(status_code=401, detail="推送令牌无效或已停用")),
        ):
            async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test") as client:
                r_invalid = await client.post(
                    "/ntfy/demo",
                    content=b"hello",
                    headers={"Authorization": "Bearer invalid"},
                )
        self.assertEqual(r_invalid.status_code, 401)

    async def test_保留根路径不会被ntfy根路由劫持(self) -> None:
        app = _构建测试应用()
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test") as client:
            response = await client.post("/mcp", content=b"hello", headers={"Authorization": "Bearer x"})
        self.assertEqual(response.status_code, 404)

    async def test_全部推送渠道失败返回502(self) -> None:
        app = _构建测试应用()
        fake_token = SimpleNamespace(id=UUID("018f0000-0000-7000-8000-000000000030"))
        mock_send = AsyncMock(
            return_value=[
                推送结果项(
                    channel_id=UUID("018f0000-0000-7000-8000-000000000031"),
                    name="WXPusher",
                    success=False,
                    error="上游超时",
                )
            ]
        )

        with (
            patch("app.modules.notifications.ntfy_api.验证令牌", new=AsyncMock(return_value=fake_token)),
            patch("app.modules.notifications.ntfy_api.发送消息", new=mock_send),
        ):
            async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test") as client:
                response = await client.post(
                    "/ntfy/demo",
                    content=b"hello",
                    headers={"Authorization": "Bearer fn_push_test"},
                )

        self.assertEqual(response.status_code, 502)

    async def test_健康检查返回healthy(self) -> None:
        app = _构建测试应用()
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test") as client:
            r1 = await client.get("/ntfy/v1/health")
            r2 = await client.get("/api/v1/notifications/ntfy/v1/health")
        self.assertEqual(r1.status_code, 200)
        self.assertEqual(r1.json(), {"healthy": True})
        self.assertEqual(r2.status_code, 200)
        self.assertEqual(r2.json(), {"healthy": True})
