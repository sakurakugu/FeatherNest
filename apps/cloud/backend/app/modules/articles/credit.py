"""文章作者名与转载来源字段的 Markdown 风格链接解析。"""

from __future__ import annotations

from dataclasses import dataclass
import re
from urllib.parse import quote, urlsplit


@dataclass(frozen=True)
class 文章署名链接:
    """解析后的展示文本与链接地址。"""

    text: str
    href: str | None


_署名链接语法 = re.compile(r"^\[([^\]\n]+)\]\(([^\n]+)\)$")


def 规范化文章署名链接地址(原地址: str) -> str | None:
    """规范化署名链接地址：http(s)、@用户名（网页搜索）或站内相对路径。"""
    地址 = 原地址.strip()
    if not 地址:
        return None
    if 地址.startswith("<") and 地址.endswith(">"):
        return 规范化文章署名链接地址(地址[1:-1])
    if 地址.startswith("@"):
        用户名 = 地址[1:].strip()
        if not 用户名 or re.search(r"[\s/?#]", 用户名):
            return None
        return f"https://www.bing.com/search?q={quote(f'@{用户名}', safe='')}"
    if 地址.startswith("/") and not 地址.startswith("//"):
        return 地址
    解析 = urlsplit(地址)
    if 解析.scheme.lower() in {"http", "https"} and 解析.netloc:
        return 地址
    return None


def 解析文章署名链接(原值: str | None) -> 文章署名链接:
    """解析 `[展示文字](https://...)`、`[展示文字](@用户名)` 或普通文本。"""
    文本 = (原值 or "").strip()
    if not 文本:
        return 文章署名链接(text="", href=None)
    匹配 = _署名链接语法.match(文本)
    if 匹配:
        展示文字 = 匹配.group(1).strip()
        链接 = 规范化文章署名链接地址(匹配.group(2).strip())
        return 文章署名链接(text=展示文字 or 文本, href=链接)
    return 文章署名链接(text=文本, href=规范化文章署名链接地址(文本))
