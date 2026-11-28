"""文娱外部数据源配置服务测试。"""

from __future__ import annotations

from datetime import datetime, timezone
from types import SimpleNamespace
import unittest
from unittest.mock import AsyncMock, Mock

from app.modules.media.source_models import 文娱数据源设置
from app.modules.media.source_schemas import 文娱数据源设置更新
from app.modules.media.source_service import (
    _加密文本,
    _尝试解密,
    构建运行时配置,
    构建设置信息,
    更新文娱数据源设置,
)


def 构造记录() -> 文娱数据源设置:
    """构造一条完整的配置记录。"""
    return 文娱数据源设置(
        id=1,
        tmdb_enabled=True,
        tmdb_token_ciphertext=_加密文本("tmdb-token"),
        tmdb_token_updated_at=datetime(2026, 11, 28, tzinfo=timezone.utc),
        rawg_enabled=False,
        rawg_api_key_ciphertext=None,
        igdb_enabled=True,
        igdb_client_id="igdb-client",
        igdb_access_token_ciphertext=_加密文本("igdb-token"),
        proxy_url="http://127.0.0.1:7890",
        request_timeout_seconds=8,
        image_max_bytes=8 * 1024 * 1024,
        cache_ttl_seconds=3600,
        updated_at=datetime(2026, 11, 28, 12, 0, tzinfo=timezone.utc),
    )


class 文娱数据源配置测试(unittest.IsolatedAsyncioTestCase):
    """配置加解密、掩码与更新语义测试。"""

    def test_凭据加密后可解密(self) -> None:
        ciphertext = _加密文本("secret-value")
        self.assertNotEqual(ciphertext, "secret-value")
        self.assertEqual(_尝试解密(ciphertext), "secret-value")

    def test_运行时配置会解密凭据(self) -> None:
        config = 构建运行时配置(构造记录())
        self.assertTrue(config.tmdb_enabled)
        self.assertEqual(config.tmdb_token, "tmdb-token")
        self.assertEqual(config.igdb_client_id, "igdb-client")
        self.assertEqual(config.igdb_access_token, "igdb-token")
        self.assertEqual(config.proxy_url, "http://127.0.0.1:7890")
        self.assertTrue(config.version)

    def test_设置信息只返回配置状态(self) -> None:
        info = 构建设置信息(构造记录())
        self.assertTrue(info.tmdb_configured)
        self.assertFalse(info.rawg_configured)
        self.assertTrue(info.igdb_configured)
        self.assertEqual(info.igdb_client_id, "igdb-client")
        self.assertFalse(hasattr(info, "tmdb_token"))

    async def test_更新凭据会加密且空字符串表示清除(self) -> None:
        record = 构造记录()
        db = SimpleNamespace(
            get=AsyncMock(return_value=record),
            add=Mock(),
            commit=AsyncMock(),
            rollback=AsyncMock(),
            refresh=AsyncMock(),
        )

        await 更新文娱数据源设置(
            db,  # type: ignore[arg-type]
            文娱数据源设置更新(
                tmdb_token="new-token",
                rawg_api_key="rawg-key",
                igdb_access_token="",
                proxy_url=" http://10.0.0.2:8888 ",
                cache_ttl_seconds=120,
            ),
        )

        self.assertEqual(_尝试解密(record.tmdb_token_ciphertext), "new-token")
        self.assertEqual(_尝试解密(record.rawg_api_key_ciphertext), "rawg-key")
        self.assertIsNone(record.igdb_access_token_ciphertext)
        self.assertEqual(record.proxy_url, "http://10.0.0.2:8888")
        self.assertEqual(record.cache_ttl_seconds, 120)
        db.commit.assert_awaited_once()  # type: ignore[attr-defined]
        db.refresh.assert_awaited_once_with(record)  # type: ignore[attr-defined]


if __name__ == "__main__":
    unittest.main()
