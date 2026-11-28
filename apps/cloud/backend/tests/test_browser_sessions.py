"""浏览器登录会话测试。"""

from __future__ import annotations

from datetime import datetime, timezone
import unittest

from app.modules.auth.sessions import (
    浏览器会话公开ID,
    会话数据,
    _反序列化会话载荷,
    _序列化会话载荷,
    解析浏览器信息,
)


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
            '{"user_id": "user-1", "csrf_token": "csrf-1"}',
        )
        self.assertIsNone(session)

    def test_会话载荷保留浏览器元数据(self) -> None:
        created_at = datetime(2026, 11, 28, 10, 0, tzinfo=timezone.utc)
        session = 会话数据(
            session_id="session-2",
            user_id="user-2",
            csrf_token="csrf-2",
            created_at=created_at,
            last_used_at=created_at,
            last_ip="127.0.0.1",
            last_user_agent="Mozilla/5.0 Chrome/131.0.0.0",
        )
        restored = _反序列化会话载荷("session-2", _序列化会话载荷(session))
        self.assertEqual(restored, session)
