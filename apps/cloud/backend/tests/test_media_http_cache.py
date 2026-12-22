"""公开文娱列表条件缓存测试：仅生产环境启用。"""

from __future__ import annotations

from datetime import datetime, timezone
import unittest
from unittest.mock import AsyncMock, patch

from app.core.config import settings
from app.modules.media.api import 列出公开文娱
from app.modules.media.schemas import 文娱列表响应, 文娱筛选项


def utc_dt(year: int, month: int, day: int, hour: int = 0, minute: int = 0) -> datetime:
    """构造 UTC 时间。"""
    return datetime(year, month, day, hour, minute, tzinfo=timezone.utc)


class 公开文娱列表缓存测试(unittest.IsolatedAsyncioTestCase):
    """公开文娱列表只在生产环境返回 ETag 等条件缓存响应头。"""

    @patch("app.modules.media.api.列出公开文娱_service")
    async def test_生产环境支持_etag_与_last_modified_条件缓存(
        self, 列出公开文娱_service: AsyncMock
    ) -> None:
        列出公开文娱_service.return_value = 文娱列表响应(
            items=[],
            total=0,
            page=1,
            page_size=48,
            pages=0,
            all_data_updated_at=utc_dt(2026, 12, 21, 9, 20),
            media_type_counts=[文娱筛选项(name="anime", count=689)],
            status_counts=[文娱筛选项(name="doing", count=485)],
        )
        common_params = {
            "page": 1,
            "page_size": 48,
            "media_type": "anime",
            "status": None,
            "rating": None,
            "keyword": None,
            "genre": None,
            "tag": None,
            "personal_tag": None,
        }
        with patch.object(settings, "APP_ENV", "production"):
            response = await 列出公开文娱(**common_params, db=AsyncMock())
            cached_response = await 列出公开文娱(
                **common_params,
                if_none_match=response.headers["etag"],
                db=AsyncMock(),
            )
            last_modified_response = await 列出公开文娱(
                **common_params,
                if_modified_since=response.headers["last-modified"],
                db=AsyncMock(),
            )

        self.assertEqual(response.status_code, 200)
        self.assertIn("etag", response.headers)
        self.assertIn("last-modified", response.headers)
        self.assertIn("max-age=60", response.headers["cache-control"])
        self.assertEqual(cached_response.status_code, 304)
        self.assertEqual(last_modified_response.status_code, 304)

    @patch("app.modules.media.api.列出公开文娱_service")
    async def test_开发环境不返回任何缓存响应头(
        self, 列出公开文娱_service: AsyncMock
    ) -> None:
        列出公开文娱_service.return_value = 文娱列表响应(
            items=[],
            total=0,
            page=1,
            page_size=48,
            pages=0,
            all_data_updated_at=utc_dt(2026, 12, 21, 9, 20),
        )
        with patch.object(settings, "APP_ENV", "development"):
            response = await 列出公开文娱(
                page=1,
                page_size=48,
                media_type="anime",
                status=None,
                rating=None,
                keyword=None,
                genre=None,
                tag=None,
                personal_tag=None,
                db=AsyncMock(),
            )

        self.assertEqual(response.total, 0)
        self.assertFalse(hasattr(response, "headers"))


if __name__ == "__main__":
    unittest.main()
