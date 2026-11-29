"""浏览器登录会话测试。"""

from __future__ import annotations

from datetime import datetime, timezone
import unittest
from unittest.mock import patch

from app.modules.auth.sessions import (
    浏览器会话公开ID,
    会话数据,
    _反序列化会话载荷,
    _序列化会话载荷,
    创建用户会话,
    删除同环境开发浏览器会话,
    get_session,
    解析浏览器信息,
)


class FakeRedis:
    """提供浏览器会话测试所需的最小 Redis 行为。"""

    def __init__(self) -> None:
        self.values: dict[str, str] = {}
        self.members: set[str] = set()

    async def setex(self, key: str, _ttl: int, value: str) -> None:
        self.values[key] = value

    async def sadd(self, _key: str, value: str) -> None:
        self.members.add(value)

    async def smembers(self, _key: str) -> set[str]:
        return self.members.copy()

    async def get(self, key: str) -> str | None:
        return self.values.get(key)

    async def delete(self, key: str) -> None:
        self.values.pop(key, None)

    async def srem(self, _key: str, value: str) -> None:
        self.members.discard(value)


class 浏览器会话测试(unittest.TestCase):
    """浏览器会话纯逻辑测试。"""

    def test_解析常见浏览器与平台(self) -> None:
        cases = [
            (
                "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
                "(KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
                ("Chrome · Windows", "Windows"),
            ),
            (
                "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
                "(KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0",
                ("Edge · Windows", "Windows"),
            ),
            (
                "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 "
                "(KHTML, like Gecko) Version/18.1 Safari/605.1.15",
                ("Safari · macOS", "macOS"),
            ),
            (
                "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 "
                "(KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1",
                ("Safari · iOS", "iOS"),
            ),
        ]
        for user_agent, expected in cases:
            with self.subTest(user_agent=user_agent):
                self.assertEqual(解析浏览器信息(user_agent), expected)

    def test_未记录_user_agent(self) -> None:
        self.assertEqual(解析浏览器信息(None), ("未知浏览器", None))

    def test_公开标识不暴露原始_session_id(self) -> None:
        public_id = 浏览器会话公开ID("secret-session-id")
        self.assertEqual(len(public_id), 32)
        self.assertNotIn("secret", public_id)
        self.assertEqual(public_id, 浏览器会话公开ID("secret-session-id"))
        self.assertNotEqual(public_id, 浏览器会话公开ID("another-session-id"))

    def test_缺少会话时间的旧载荷会被拒绝(self) -> None:
        session = _反序列化会话载荷(
            "session-1",
            '{"csrf_token": "csrf-1"}',
        )
        self.assertIsNone(session)

    def test_会话载荷保留浏览器元数据(self) -> None:
        created_at = datetime(2026, 11, 28, 10, 0, tzinfo=timezone.utc)
        session = 会话数据(
            session_id="session-2",
            csrf_token="csrf-2",
            created_at=created_at,
            last_used_at=created_at,
            last_ip="127.0.0.1",
            last_user_agent="Mozilla/5.0 Chrome/131.0.0.0",
        )
        restored = _反序列化会话载荷("session-2", _序列化会话载荷(session))
        self.assertEqual(restored, session)


class 开发浏览器会话清理测试(unittest.IsolatedAsyncioTestCase):
    """开发登录重复会话清理测试。"""

    async def test_只清理同IP和同浏览器的旧会话(self) -> None:
        redis = FakeRedis()
        user_agent = "测试浏览器"
        with patch("app.modules.auth.sessions.get_redis", return_value=redis):
            excluded = await 创建用户会话(
                last_ip="127.0.0.1",
                last_user_agent=user_agent,
                auth_source="developer",
            )
            duplicate = await 创建用户会话(
                last_ip="127.0.0.1",
                last_user_agent=user_agent,
                auth_source="developer",
            )
            other_ip = await 创建用户会话(last_ip="127.0.0.2", last_user_agent=user_agent)
            other_browser = await 创建用户会话(last_ip="127.0.0.1", last_user_agent="其他浏览器")

            removed = await 删除同环境开发浏览器会话(
                last_ip="127.0.0.1",
                last_user_agent=user_agent,
                exclude_session_id=excluded.session_id,
            )

            self.assertEqual(removed, 1)
            self.assertIsNotNone(await get_session(excluded.session_id))
            self.assertIsNone(await get_session(duplicate.session_id))
            self.assertIsNotNone(await get_session(other_ip.session_id))
            self.assertIsNotNone(await get_session(other_browser.session_id))
