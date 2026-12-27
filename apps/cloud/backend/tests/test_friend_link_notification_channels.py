"""友链汇总渠道配置测试。"""
import unittest
from datetime import date
from unittest.mock import AsyncMock, Mock, patch
from uuid import uuid4

from fastapi import HTTPException

from app.modules.friend_links.models import 友链通知待发
from app.modules.friend_links.notifications import 读取友链渠道, 发送待发汇总
from app.modules.notifications.schemas import 推送结果项
from app.modules.notifications.api import 友链推送渠道配置, 保存友链推送渠道


class 友链渠道配置测试(unittest.IsolatedAsyncioTestCase):
    async def test_默认渠道必须在允许范围内(self):
        db = Mock()
        db.execute = AsyncMock()
        with self.assertRaises(HTTPException):
            await 保存友链推送渠道(友链推送渠道配置(channel_ids=[uuid4()], default_channel_ids=[uuid4()]), None, db)
        db.execute.assert_not_called()

    async def test_保存允许和默认渠道(self):
        first, second = uuid4(), uuid4()
        db = Mock()
        db.execute = AsyncMock(return_value=Mock(scalars=Mock(return_value=Mock(all=Mock(return_value=[Mock(), Mock()])))))
        db.merge = AsyncMock()
        body = 友链推送渠道配置(channel_ids=[first, second], default_channel_ids=[second, first], send_mode="sequential")
        result = await 保存友链推送渠道(body, None, db)
        self.assertEqual(result, body.model_dump())
        rows = db.add_all.call_args.args[0]
        self.assertEqual([row.default_position for row in rows], [1, 0])
        db.get = AsyncMock(return_value=db.merge.call_args.args[0])
        db.scalars = AsyncMock(return_value=Mock(all=Mock(return_value=rows)))
        self.assertEqual(await 读取友链渠道(db), result)

    async def test_串行成功结清整天并发仅结清成功渠道(self):
        first, second, paused = uuid4(), uuid4(), uuid4()
        for mode, success, expected in [
            ("sequential", True, [True, True, True]),
            ("sequential", False, [False, False, False]),
            ("parallel", True, [False, True, False]),
        ]:
            rows = [友链通知待发(day=date.today(), channel_id=value, send_mode=mode, content="汇总", sent=False)
                    for value in (first, second, paused)]
            db = AsyncMock()
            db.scalars.return_value = Mock(all=Mock(return_value=rows))
            results = [推送结果项(channel_id=first, name="首选", success=False),
                       推送结果项(channel_id=second, name="备选", success=success)]
            with patch("app.modules.friend_links.notifications.按模式发送", return_value=results) as send:
                await 发送待发汇总(db, date.today(), [first, second])
            self.assertEqual(send.await_args.args[1:3], ([first, second], mode))
            self.assertEqual([row.sent for row in rows], expected)
