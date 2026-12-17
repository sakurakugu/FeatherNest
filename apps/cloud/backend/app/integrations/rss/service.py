"""RSS 与 Atom 订阅生成服务。"""

from __future__ import annotations

import re
from collections.abc import Iterator
from datetime import datetime, timezone
from email.utils import format_datetime
from xml.etree.ElementTree import Element, SubElement, tostring

from app.core.config import settings
from app.modules.articles.schemas import 文章列表项
from app.modules.feed.schemas import FeedItemRead

默认站点标题 = "Sakurakuguの小窝"
默认站点描述 = "动态流"
默认作者名 = "Sakurakugu"

# XML 1.0 不允许的控制字符，移除后再写入文本节点，避免整个订阅源无法解析。
_XML非法字符 = re.compile(r"[\x00-\x08\x0B\x0C\x0E-\x1F\x7F-\x9F\uFDD0-\uFDEF\uFFFE\uFFFF]")


def _清理XML文本(value: str) -> str:
    """移除 XML 不允许的控制字符。"""
    return _XML非法字符.sub("", value)


def _规范为UTC(dt: datetime) -> datetime:
    """将无时区时间按 UTC 处理，有时区时间转换到 UTC。"""
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def _格式化RFC822(dt: datetime) -> str:
    """将 datetime 格式化为 RSS 标准的 RFC 822 时间字符串。"""
    return format_datetime(_规范为UTC(dt))


def _格式化Atom时间(dt: datetime) -> str:
    """将 datetime 格式化为 Atom 使用的 RFC 3339 时间字符串。"""
    return _规范为UTC(dt).isoformat().replace("+00:00", "Z")


def _遍历公开文章(items: list[FeedItemRead]) -> Iterator[tuple[FeedItemRead, 文章列表项]]:
    """遍历订阅中的文章条目，过滤动态等其他类型。"""
    for raw in items:
        item = FeedItemRead.model_validate(raw) if isinstance(raw, dict) else raw
        if item.type != "article" or item.article is None:
            continue
        yield item, item.article


def _文章更新时间(item: FeedItemRead, article: 文章列表项) -> datetime:
    """读取文章内容最后修改时间，缺失时回退到发布时间。"""
    return (
        getattr(article, "last_edited_at", None)
        or getattr(article, "updated_at", None)
        or item.published_at
    )


def 构建RSS_XML(
    items: list[FeedItemRead],
    *,
    title: str = 默认站点标题,
    description: str = 默认站点描述,
) -> str:
    """根据 Feed 条目构建 RSS 2.0 XML。"""
    site_url = settings.SITE_URL.rstrip("/")
    now = _格式化RFC822(datetime.now(timezone.utc))

    rss = Element("rss", version="2.0")
    channel = SubElement(rss, "channel")
    for name, text in {
        "title": _清理XML文本(title),
        "link": site_url,
        "description": _清理XML文本(description),
        "lastBuildDate": now,
        "language": "zh-CN",
    }.items():
        SubElement(channel, name).text = text
    for item, article in _遍历公开文章(items):
        link = f"{site_url}/blog/{article.slug}"
        pub_date = _格式化RFC822(item.published_at)
        node = SubElement(channel, "item")
        for name, text in {
            "title": _清理XML文本(article.title),
            "link": link,
            "description": _清理XML文本(article.excerpt or ""),
            "pubDate": pub_date,
        }.items():
            SubElement(node, name).text = text
        SubElement(node, "guid", isPermaLink="true").text = link

    return tostring(rss, encoding="utf-8", xml_declaration=True).decode("utf-8")


def 构建Atom_XML(
    items: list[FeedItemRead],
    *,
    title: str = 默认站点标题,
    subtitle: str = 默认站点描述,
    author_name: str = 默认作者名,
) -> str:
    """根据 Feed 条目构建 Atom 1.0 XML。"""
    site_url = settings.SITE_URL.rstrip("/")
    atom_url = f"{site_url}/atom.xml"
    entries = list(_遍历公开文章(items))
    updated = max(
        (_规范为UTC(_文章更新时间(item, article)) for item, article in entries),
        default=datetime.now(timezone.utc),
    )

    feed = Element("feed", {"xmlns": "http://www.w3.org/2005/Atom"})
    SubElement(feed, "id").text = f"{site_url}/"
    for name, text in {"title": title, "subtitle": subtitle}.items():
        SubElement(feed, name, {"type": "text"}).text = _清理XML文本(text)
    SubElement(feed, "updated").text = _格式化Atom时间(updated)
    SubElement(feed, "link", {"rel": "alternate", "href": f"{site_url}/"})
    SubElement(feed, "link", {"rel": "self", "href": atom_url})
    author = SubElement(feed, "author")
    SubElement(author, "name").text = _清理XML文本(author_name)
    SubElement(feed, "generator").text = "FeatherNest"

    for item, article in entries:
        link = f"{site_url}/blog/{article.slug}"
        node = SubElement(feed, "entry")
        SubElement(node, "id").text = link
        SubElement(node, "title", {"type": "text"}).text = _清理XML文本(article.title)
        SubElement(node, "published").text = _格式化Atom时间(item.published_at)
        SubElement(node, "updated").text = _格式化Atom时间(_文章更新时间(item, article))
        SubElement(node, "link", {"rel": "alternate", "href": link})
        entry_author = SubElement(node, "author")
        SubElement(entry_author, "name").text = _清理XML文本(
            getattr(article.author, "username", "") or author_name,
        )
        SubElement(node, "summary", {"type": "text"}).text = _清理XML文本(article.excerpt or "")

    return tostring(feed, encoding="utf-8", xml_declaration=True).decode("utf-8")
