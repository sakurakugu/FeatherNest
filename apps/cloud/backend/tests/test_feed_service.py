"""首页 Feed 服务测试。"""

from __future__ import annotations

import unittest
from unittest.mock import AsyncMock, patch

from app.modules.feed.service import (
    _构建Feed首页缓存键,
    _获取Feed首页缓存版本,
    _规范化Feed缓存版本,
    是否在文章流中显示未发布文章,
    解析未发布文章显示设置,
    清除Feed首页缓存,
)
from app.modules.system.models import SYSTEM_SETTING_FEED_SHOW_UNPUBLISHED, 系统设置


class Feed服务测试(unittest.IsolatedAsyncioTestCase):
    """Feed 服务纯逻辑测试。"""

    def test_缓存版本为空时会回退到零(self) -> None:
        self.assertEqual(_规范化Feed缓存版本(None), "0")
        self.assertEqual(_规范化Feed缓存版本(""), "0")
        self.assertEqual(_规范化Feed缓存版本("3"), "3")

    def test_缓存键会包含版本和访客信息(self) -> None:
        cache_key = _构建Feed首页缓存键(
            2,
            20,
            None,
            version="5",
            visitor_id="visitor-1",
        )

        self.assertEqual(cache_key, "feed:home:v=5:page=2:size=20:viewer=guest:visitor=visitor-1")

    def test_缓存键会区分内容类型(self) -> None:
        cache_key = _构建Feed首页缓存键(
            1,
            10,
            None,
            version="5",
            visitor_id=None,
            feed_type="moment",
        )

        self.assertEqual(
            cache_key,
            "feed:home:v=5:page=1:size=10:viewer=guest:visitor=anon:type=moment",
        )

    async def test_读取缓存版本时缺省为零(self) -> None:
        redis = AsyncMock()
        redis.get.return_value = None

        with patch("app.modules.feed.service.get_redis", AsyncMock(return_value=redis)):
            version = await _获取Feed首页缓存版本()

        self.assertEqual(version, "0")

    async def test_失效缓存时只递增版本号(self) -> None:
        redis = AsyncMock()

        with patch("app.modules.feed.service.get_redis", AsyncMock(return_value=redis)):
            await 清除Feed首页缓存()

        redis.incr.assert_awaited_once_with("feed:home:version")

    def test_未配置时默认不在文章流展示未发布文章(self) -> None:
        self.assertFalse(解析未发布文章显示设置(None))
        self.assertFalse(解析未发布文章显示设置(系统设置(key="test", bool_value=None)))
        self.assertFalse(
            解析未发布文章显示设置(系统设置(key="test", bool_value=False))
        )
        self.assertTrue(解析未发布文章显示设置(系统设置(key="test", bool_value=True)))

    async def test_游客不会读取未发布文章显示设置(self) -> None:
        db = AsyncMock()

        self.assertFalse(await 是否在文章流中显示未发布文章(db, None))

        db.get.assert_not_awaited()

    async def test_登录用户按系统设置决定是否展示未发布文章(self) -> None:
        db = AsyncMock()
        db.get.return_value = 系统设置(
            key=SYSTEM_SETTING_FEED_SHOW_UNPUBLISHED,
            bool_value=True,
        )

        self.assertTrue(await 是否在文章流中显示未发布文章(db, object()))

        db.get.assert_awaited_once_with(系统设置, SYSTEM_SETTING_FEED_SHOW_UNPUBLISHED)


if __name__ == "__main__":
    unittest.main()
