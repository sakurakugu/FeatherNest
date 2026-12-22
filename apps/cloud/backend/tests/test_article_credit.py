"""文章作者名与来源链接的 Markdown 链接解析测试。"""

from __future__ import annotations

import unittest

from pydantic import ValidationError

from app.modules.articles.credit import 解析文章署名链接
from app.modules.articles.schemas import 文章创建, 文章更新


class 文章署名链接测试(unittest.TestCase):
    """作者名与来源支持展示文字加链接的 Markdown 写法。"""

    def test_markdown_链接只保留展示文字与_href(self) -> None:
        解析 = 解析文章署名链接("[Dan Koe](https://x.com/thedankoe)")
        self.assertEqual(解析.text, "Dan Koe")
        self.assertEqual(解析.href, "https://x.com/thedankoe")

    def test_at_用户名作为关键词进行网页搜索(self) -> None:
        解析 = 解析文章署名链接("[Dan Koe](@thedankoe)")
        self.assertEqual(解析.text, "Dan Koe")
        self.assertEqual(解析.href, "https://www.bing.com/search?q=%40thedankoe")
        self.assertEqual(
            解析文章署名链接("@thedankoe").href,
            "https://www.bing.com/search?q=%40thedankoe",
        )

    def test_纯文本或普通网址保持原样(self) -> None:
        self.assertEqual(解析文章署名链接("原作者").text, "原作者")
        self.assertIsNone(解析文章署名链接("原作者").href)
        纯网址 = 解析文章署名链接("https://example.com/post")
        self.assertEqual(纯网址.text, "https://example.com/post")
        self.assertEqual(纯网址.href, "https://example.com/post")

    def test_不安全或无效链接不会生成_href(self) -> None:
        self.assertIsNone(解析文章署名链接("[点我](javascript:alert(1))").href)
        self.assertIsNone(解析文章署名链接("不是链接").href)
        self.assertEqual(解析文章署名链接(" /about ").href, "/about")

    def test_创建与更新接口接受_markdown_来源链接(self) -> None:
        body = 文章创建(
            title="转载文章",
            author_name="[Dan Koe](@thedankoe)",
            source_url=" [原文名称](https://example.com/post) ",
        )
        self.assertEqual(body.author_name, "[Dan Koe](@thedankoe)")
        self.assertEqual(body.source_url, "[原文名称](https://example.com/post)")
        self.assertEqual(
            文章更新(source_url="[@作者](@thedankoe)").source_url,
            "[@作者](@thedankoe)",
        )

    def test_来源链接仍拒绝无效地址(self) -> None:
        with self.assertRaises(ValidationError):
            文章创建(title="转载文章", source_url="javascript:alert(1)")
        with self.assertRaises(ValidationError):
            文章创建(title="转载文章", source_url="[原文](not-a-link)")


if __name__ == "__main__":
    unittest.main()
