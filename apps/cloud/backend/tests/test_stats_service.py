"""统计服务测试。"""

from __future__ import annotations

import unittest
from datetime import date
from types import SimpleNamespace
from unittest.mock import AsyncMock, Mock, patch
from uuid import uuid4

from app.modules.articles.models import 文章状态
from app.modules.stats.api import post_pageview
from app.modules.stats.service import (
    _构建待办完成历史响应,
    _构建博客统计可见文章条件,
    _构建最近访问趋势,
    _博客统计缓存键,
    _限制单个待办单日得分,
    哈希客户端IP,
    构建访客键,
    记录页面浏览,
    迭代日期,
    待办完成聚合记录,
    近期访问聚合记录,
)
from app.modules.system.schemas import 页面浏览记录请求
from app.modules.users.models import 用户
from app.shared.engagement import 是否自动化客户端
from app.utils.uuid import generate_uuid7


class 统计服务测试(unittest.TestCase):
    """统计服务纯逻辑测试。"""

    def test_会生成闭区间日期列表(self) -> None:
        days = 迭代日期(date(2026, 3, 28), date(2026, 3, 30))
        self.assertEqual(days, [date(2026, 3, 28), date(2026, 3, 29), date(2026, 3, 30)])

    def test_ip_hash_稳定且长度固定(self) -> None:
        first = 哈希客户端IP("127.0.0.1")
        second = 哈希客户端IP("127.0.0.1")
        third = 哈希客户端IP("192.168.0.1")

        self.assertEqual(first, second)
        self.assertEqual(len(first), 16)
        self.assertNotEqual(first, third)

    def test_访客键在信息完全相同时稳定且任一字段变化即区分(self) -> None:
        基准 = 构建访客键("127.0.0.1", "Mozilla/5.0", "/blog/demo")
        self.assertEqual(基准, 构建访客键("127.0.0.1", "Mozilla/5.0", "/blog/demo"))
        self.assertEqual(len(基准), 64)
        self.assertNotEqual(基准, 构建访客键("127.0.0.2", "Mozilla/5.0", "/blog/demo"))
        self.assertNotEqual(基准, 构建访客键("127.0.0.1", "Mozilla/5.0 Safari", "/blog/demo"))
        self.assertNotEqual(基准, 构建访客键("127.0.0.1", "Mozilla/5.0", "/blog/other"))

    def test_单个待办单日得分会被限制在零到一之间(self) -> None:
        self.assertEqual(_限制单个待办单日得分(-0.5), 0.0)
        self.assertEqual(_限制单个待办单日得分(0.25), 0.25)
        self.assertEqual(_限制单个待办单日得分(1.5), 1.0)

    def test_匿名博客统计仅统计公开文章(self) -> None:
        condition = _构建博客统计可见文章条件(None)
        compiled = condition.compile()
        condition_text = str(compiled)
        param_values = set(compiled.params.values())

        self.assertIn("articles.is_deleted IS false", condition_text)
        self.assertIn("blog_publications.status = :status_1", condition_text)
        self.assertEqual(param_values, {文章状态.public})

    def test_登录后博客统计包含公开和登录可见文章(self) -> None:
        user = 用户(
            id=generate_uuid7(),
            username="user",
            password_hash="x",
        )

        condition = _构建博客统计可见文章条件(user)
        compiled = condition.compile()
        condition_text = str(compiled)
        param_values = compiled.params

        self.assertIn("articles.is_deleted IS false", condition_text)
        self.assertIn("blog_publications.is_published IS true", condition_text)
        self.assertEqual(param_values, {})

    def test_博客统计缓存键会按登录态分桶(self) -> None:
        user = 用户(
            id=generate_uuid7(),
            username="user",
            password_hash="x",
        )

        self.assertEqual(_博客统计缓存键(None), "stats:blog:anonymous")
        self.assertEqual(_博客统计缓存键(user), "stats:blog:authenticated")

    def test_完成历史响应会按归一化得分汇总(self) -> None:
        todo_a = uuid4()
        todo_b = uuid4()
        response = _构建待办完成历史响应(
            [
                待办完成聚合记录(
                    occurred_on=date(2026, 4, 1),
                    todo_id=todo_a,
                    title="晨间拉伸",
                    completed_count=1,
                    normalized_score=0.25,
                ),
                待办完成聚合记录(
                    occurred_on=date(2026, 4, 1),
                    todo_id=todo_b,
                    title="喝水",
                    completed_count=5,
                    normalized_score=1.25,
                ),
            ],
            start_date=date(2026, 4, 1),
            end_date=date(2026, 4, 2),
        )

        self.assertEqual(response.max_completed_count, 6)
        self.assertEqual(response.total_completed_count, 6)
        self.assertEqual(response.max_score, 1.25)
        self.assertEqual(response.total_score, 1.25)
        self.assertEqual(response.days[0].score, 1.25)
        self.assertEqual(response.days[0].items[0].normalized_score, 0.25)
        self.assertEqual(response.days[0].items[1].normalized_score, 1.0)
        self.assertEqual(response.days[1].completed_count, 0)
        self.assertEqual(response.days[1].score, 0.0)

    def test_最近访问趋势会按日期补零(self) -> None:
        trend = _构建最近访问趋势(
            [
                近期访问聚合记录(viewed_on=date(2026, 4, 2), count=3),
                近期访问聚合记录(viewed_on=date(2026, 4, 4), count=1),
            ],
            start_date=date(2026, 4, 1),
            end_date=date(2026, 4, 4),
        )

        self.assertEqual(
            trend,
            [
                {"date": "2026-04-01", "count": 0},
                {"date": "2026-04-02", "count": 3},
                {"date": "2026-04-03", "count": 0},
                {"date": "2026-04-04", "count": 1},
            ],
        )

    def test_可识别常见自动化客户端(self) -> None:
        self.assertTrue(是否自动化客户端(None))
        self.assertTrue(是否自动化客户端("Mozilla/5.0 HeadlessChrome/131.0.0.0 Safari/537.36"))
        self.assertTrue(是否自动化客户端("python-httpx/0.28.1"))
        self.assertTrue(是否自动化客户端("curl/8.4.0"))
        self.assertFalse(
            是否自动化客户端(
                "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
                "(KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
            )
        )


class 页面浏览上报测试(unittest.IsolatedAsyncioTestCase):
    """页面浏览上报的登录态与自动化过滤测试。"""

    def _构造请求(self, user_agent: str = "Mozilla/5.0 Chrome/131.0.0.0 Safari/537.36"):
        return SimpleNamespace(
            client=SimpleNamespace(host="127.0.0.1"),
            headers={"user-agent": user_agent},
        )

    async def test_匿名浏览器上报会写入记录并发放访客标识(self) -> None:
        body = 页面浏览记录请求(path="/blog/demo")
        request = self._构造请求()
        response = Mock()
        with (
            patch("app.modules.stats.api.记录页面浏览", AsyncMock()) as 记录,
            patch("app.modules.stats.api.确保访客ID", return_value="visitor-1") as 发放,
        ):
            await post_pageview(body=body, request=request, response=response, user=None, db=AsyncMock())

        发放.assert_called_once_with(request, response)
        记录.assert_awaited_once_with(
            unittest.mock.ANY,
            body=body,
            client_ip="127.0.0.1",
            user_agent="Mozilla/5.0 Chrome/131.0.0.0 Safari/537.36",
        )

    async def test_登录用户访问不写入记录(self) -> None:
        user = 用户(id=generate_uuid7(), username="owner", password_hash="x")
        with (
            patch("app.modules.stats.api.记录页面浏览", AsyncMock()) as 记录,
            patch("app.modules.stats.api.确保访客ID") as 发放,
        ):
            await post_pageview(
                body=页面浏览记录请求(path="/blog/demo"),
                request=self._构造请求(),
                response=Mock(),
                user=user,
                db=AsyncMock(),
            )

        记录.assert_not_awaited()
        发放.assert_not_called()

    async def test_自动化客户端访问不写入记录(self) -> None:
        with (
            patch("app.modules.stats.api.记录页面浏览", AsyncMock()) as 记录,
            patch("app.modules.stats.api.确保访客ID") as 发放,
        ):
            await post_pageview(
                body=页面浏览记录请求(path="/blog/demo"),
                request=self._构造请求(user_agent="python-httpx/0.28.1"),
                response=Mock(),
                user=None,
                db=AsyncMock(),
            )

        记录.assert_not_awaited()
        发放.assert_not_called()


class 访客记录写入测试(unittest.IsolatedAsyncioTestCase):
    """访客记录写入行为测试。"""

    async def test_记录页面浏览会同时写入页面访问与访客访问记录(self) -> None:
        db = AsyncMock()
        body = 页面浏览记录请求(path="/blog/demo")
        await 记录页面浏览(
            db,
            body=body,
            client_ip="127.0.0.1",
            user_agent="Mozilla/5.0 Chrome/131.0.0.0 Safari/537.36",
        )

        db.add.assert_called_once()
        db.execute.assert_awaited_once()
        语句 = db.execute.await_args.args[0]
        self.assertIn("ON CONFLICT", str(语句))
        self.assertIn("visit_count", str(语句))


if __name__ == "__main__":
    unittest.main()
