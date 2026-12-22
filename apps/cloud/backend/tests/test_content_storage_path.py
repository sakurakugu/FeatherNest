"""业务图片对象存储路径测试。"""

from __future__ import annotations

import unittest
from uuid import UUID

from app.shared.storage.client import 构建内容存储键


class 内容存储路径测试(unittest.TestCase):
    """业务图片路径只保留归属内容 ID，不再包含用户 ID。"""

    def test_文章图片路径不包含用户_id(self) -> None:
        storage_key = 构建内容存储键("photo.webp", directory="articles/article-1")

        parts = storage_key.split("/")
        self.assertEqual(parts[:2], ["articles", "article-1"])
        self.assertEqual(len(parts), 3)
        UUID(parts[2].removesuffix(".webp"))
        self.assertTrue(storage_key.endswith(".webp"))

    def test_空目录会被拒绝(self) -> None:
        with self.assertRaises(ValueError):
            构建内容存储键("photo.webp", directory=" / ")


if __name__ == "__main__":
    unittest.main()
