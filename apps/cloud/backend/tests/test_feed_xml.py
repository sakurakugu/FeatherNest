"""RSS 与 Atom 订阅 XML 生成测试。"""

from __future__ import annotations

import unittest
from datetime import datetime, timedelta, timezone
from types import SimpleNamespace
from unittest.mock import patch
from xml.etree import ElementTree as ET

from app.core.config import settings
from app.integrations.rss.service import 构建Atom_XML, 构建RSS_XML

ATOM_NS = {"a": "http://www.w3.org/2005/Atom"}


def _文章条目(
    *,
    slug: str = "hello",
    title: str = "标题",
    excerpt: str | None = "摘要",
    username: str = "alice",
    published_at: datetime | None = None,
    edited_at: datetime | None = None,
    author_name: str | None = None,
    source_url: str | None = None,
):
    """构造供订阅生成逻辑使用的文章 Feed 条目。"""
    发布时间 = published_at or datetime(2026, 1, 2, 3, 4, 5, tzinfo=timezone.utc)
    return SimpleNamespace(
        type="article",
        published_at=发布时间,
        article=SimpleNamespace(
            slug=slug,
            title=title,
            excerpt=excerpt,
            author=SimpleNamespace(username=username),
            author_name=author_name,
            source_url=source_url,
            published_at=发布时间,
            last_edited_at=edited_at or 发布时间,
            updated_at=edited_at or 发布时间,
        ),
    )


class 订阅XML生成测试(unittest.TestCase):
    def test_Atom包含标准结构和文章字段(self):
        edited_at = datetime(2026, 1, 3, 12, 0, tzinfo=timezone(timedelta(hours=8)))
        items = [
            _文章条目(
                title="标题 & <xml>\x00",
                excerpt="摘要 <b>内容</b>",
                edited_at=edited_at,
            ),
        ]
        with patch.object(settings, "SITE_URL", "https://example.test/"):
            xml = 构建Atom_XML(items, title="测试站点", subtitle="测试订阅")

        feed = ET.fromstring(xml)
        self.assertEqual(feed.tag, "{http://www.w3.org/2005/Atom}feed")
        self.assertEqual(feed.findtext("a:id", namespaces=ATOM_NS), "https://example.test/")
        self.assertEqual(feed.findtext("a:title", namespaces=ATOM_NS), "测试站点")
        self.assertEqual(feed.findtext("a:subtitle", namespaces=ATOM_NS), "测试订阅")
        self.assertEqual(feed.findtext("a:updated", namespaces=ATOM_NS), "2026-01-03T04:00:00Z")
        feed_links = {node.get("rel"): node.get("href") for node in feed.findall("a:link", ATOM_NS)}
        self.assertEqual(
            feed_links,
            {"alternate": "https://example.test/", "self": "https://example.test/atom.xml"},
        )

        entries = feed.findall("a:entry", ATOM_NS)
        self.assertEqual(len(entries), 1)
        entry = entries[0]
        self.assertEqual(
            entry.findtext("a:id", namespaces=ATOM_NS), "https://example.test/blog/hello"
        )
        self.assertEqual(entry.findtext("a:title", namespaces=ATOM_NS), "标题 & <xml>")
        entry_links = entry.findall("a:link", ATOM_NS)
        self.assertEqual(
            [(node.get("rel"), node.get("href")) for node in entry_links],
            [("alternate", "https://example.test/blog/hello")],
        )
        self.assertEqual(entry.findtext("a:published", namespaces=ATOM_NS), "2026-01-02T03:04:05Z")
        self.assertEqual(entry.findtext("a:updated", namespaces=ATOM_NS), "2026-01-03T04:00:00Z")
        # 普通文章不再使用登录用户名，回退为站点作者名（此处为传入的 author_name）。
        self.assertEqual(entry.findtext("a:author/a:name", namespaces=ATOM_NS), "FeatherNest")
        self.assertEqual(entry.findtext("a:summary", namespaces=ATOM_NS), "摘要 <b>内容</b>")
        self.assertIsNone(entry.find("a:content", ATOM_NS))

    def test_Atom过滤非文章条目并取最新更新时间(self):
        newer = datetime(2026, 2, 1, tzinfo=timezone.utc)
        older = datetime(2026, 1, 1, tzinfo=timezone.utc)
        items = [
            _文章条目(slug="older", edited_at=older),
            SimpleNamespace(type="moment", published_at=newer, article=None),
            _文章条目(slug="newer", edited_at=newer),
        ]
        with patch.object(settings, "SITE_URL", "https://example.test"):
            feed = ET.fromstring(构建Atom_XML(items))

        entries = feed.findall("a:entry", ATOM_NS)
        self.assertEqual(
            [entry.findtext("a:id", namespaces=ATOM_NS) for entry in entries],
            ["https://example.test/blog/older", "https://example.test/blog/newer"],
        )
        self.assertEqual(feed.findtext("a:updated", namespaces=ATOM_NS), "2026-02-01T00:00:00Z")

    def test_Atom无文章时仍生成合法订阅源(self):
        with patch.object(settings, "SITE_URL", "https://example.test"):
            feed = ET.fromstring(构建Atom_XML([]))

        self.assertEqual(feed.findall("a:entry", ATOM_NS), [])
        self.assertTrue(feed.findtext("a:updated", namespaces=ATOM_NS).endswith("Z"))

    def test_Atom会优先使用文章自定义作者名(self):
        items = [_文章条目(author_name="[转载作者](https://example.com/about)")]
        with patch.object(settings, "SITE_URL", "https://example.test"):
            feed = ET.fromstring(构建Atom_XML(items))

        self.assertEqual(
            feed.findtext("a:entry/a:author/a:name", namespaces=ATOM_NS),
            "转载作者",
        )

    def test_Atom普通文章作者使用站点作者名而不是登录用户名(self):
        items = [_文章条目(username="admin")]
        with patch.object(settings, "SITE_URL", "https://example.test"):
            feed = ET.fromstring(构建Atom_XML(items, author_name="小羽"))

        self.assertEqual(feed.findtext("a:author/a:name", namespaces=ATOM_NS), "小羽")
        self.assertEqual(
            feed.findtext("a:entry/a:author/a:name", namespaces=ATOM_NS),
            "小羽",
        )

    def test_RSS仍只输出文章且正常转义(self):
        items = [
            _文章条目(title="标题 & <x>", excerpt="摘要"),
            SimpleNamespace(type="moment", published_at=datetime.now(timezone.utc), article=None),
        ]
        with patch.object(settings, "SITE_URL", "https://example.test"):
            rss = ET.fromstring(构建RSS_XML(items))

        channel = rss.find("channel")
        self.assertEqual(channel.findtext("title"), "FeatherNest")
        rss_items = channel.findall("item")
        self.assertEqual(len(rss_items), 1)
        self.assertEqual(rss_items[0].findtext("title"), "标题 & <x>")
        self.assertEqual(rss_items[0].findtext("link"), "https://example.test/blog/hello")

    def test_Atom转载文章包含来源链接与转载分类(self):
        items = [
            _文章条目(
                excerpt="简介",
                source_url="[原文标题](https://example.com/post)",
            )
        ]
        with patch.object(settings, "SITE_URL", "https://example.test"):
            feed = ET.fromstring(构建Atom_XML(items))

        entry = feed.find("a:entry", ATOM_NS)
        assert entry is not None
        via = [node for node in entry.findall("a:link", ATOM_NS) if node.get("rel") == "via"]
        self.assertEqual(len(via), 1)
        self.assertEqual(via[0].get("href"), "https://example.com/post")
        self.assertEqual(via[0].get("title"), "原文标题")
        category = entry.find("a:category", ATOM_NS)
        assert category is not None
        self.assertEqual(category.get("term"), "转载")
        self.assertEqual(entry.findtext("a:summary", namespaces=ATOM_NS), "转载于：原文标题\n简介")

    def test_RSS转载文章包含来源与转载分类(self):
        items = [_文章条目(source_url="[原文标题](https://example.com/post)")]
        with patch.object(settings, "SITE_URL", "https://example.test"):
            rss = ET.fromstring(构建RSS_XML(items))

        node = rss.find("channel/item")
        assert node is not None
        source = node.find("source")
        assert source is not None
        self.assertEqual(source.text, "原文标题")
        self.assertEqual(source.get("url"), "https://example.com/post")
        self.assertEqual(node.findtext("category"), "转载")
        self.assertTrue(node.findtext("description", "").startswith("转载于：原文标题"))


if __name__ == "__main__":
    unittest.main()
