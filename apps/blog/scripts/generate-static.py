"""在匿名浏览器中生成博客静态页面，支持全量与增量更新，保留现有客户端交互。"""

from __future__ import annotations

import argparse
import asyncio
from datetime import datetime, timezone
import hashlib
import json
import os
import re
import shutil
import tempfile
import threading
import time
from functools import partial
from html import unescape
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any
from urllib.parse import parse_qsl, quote, unquote, urlencode, urljoin, urlsplit, urlunsplit
from xml.sax.saxutils import escape

from markdown_it import MarkdownIt
from markdown_it.helpers import parseLinkDestination
from playwright.async_api import Error as PlaywrightError, TimeoutError as PlaywrightTimeoutError, async_playwright

博客目录 = Path(__file__).resolve().parents[1]
默认产物目录 = 博客目录 / "dist"
# v10：清单记录站点运营内容指纹（站点基础 / 书签 / 项目），后台修改后自动刷新对应静态页。
清单版本 = 10
静态栏目 = ["/", "/blog", "/archive", "/announcements", "/friends", "/about", "/guestbook", "/sponsor", "/media", "/gallery", "/rss", "/dynamic", "/categories", "/tags", "/series", "/booknav", "/projects"]
文章列表受影响栏目 = ["/", "/blog", "/archive", "/rss", "/categories", "/tags", "/series"]
动态列表受影响栏目 = ["/", "/dynamic"]
# 以下默认值仅用于直接调用内部函数时的兜底；实际生成时以公开接口 /site/public 返回为准。
默认站点标题 = "FeatherNest"
默认站点描述 = ""
默认站点作者名 = "FeatherNest"
站点标题 = 默认站点标题
站点描述 = 默认站点描述
站点作者名 = 默认站点作者名
OG图宽度 = 1200
OG图高度 = 630
OG默认图文件名 = "og-default.png"
OG生成脚本 = 博客目录 / "scripts" / "generate-og-image.mjs"


def 应用站点资料(站点资料: dict[str, Any]) -> None:
    """把公开接口返回的站点资料应用到模块级变量，供各页面元数据构造函数使用。"""
    global 站点标题, 站点描述, 站点作者名
    站点标题 = str(站点资料.get("title") or 默认站点标题)
    站点描述 = str(站点资料.get("description") or 默认站点描述)
    站点作者名 = str(站点资料.get("author") or 默认站点作者名)


def _计算内容指纹(数据: Any) -> str:
    """对任意 JSON 可序列化内容计算稳定指纹。"""
    return hashlib.sha256(json.dumps(数据, ensure_ascii=False, sort_keys=True).encode("utf-8")).hexdigest()


def 计算站点基础指纹(站点资料: dict[str, Any]) -> str:
    """影响所有页面元数据的站点配置指纹。"""
    return _计算内容指纹(
        {
            键: 站点资料.get(键)
            for 键 in ("title", "description", "author", "footer", "profile", "banner", "license")
        }
    )


def 计算书签指纹(站点资料: dict[str, Any]) -> str:
    """书签导航页数据指纹。"""
    return _计算内容指纹(站点资料.get("bookmarks"))


def 计算项目指纹(站点资料: dict[str, Any]) -> str:
    """项目展示页数据指纹。"""
    return _计算内容指纹(站点资料.get("projects"))


def 原子写入字节(目标: Path, 数据: bytes) -> None:
    """在同一目录下通过临时文件原子替换目标文件，避免读取到半截产物。"""
    目标.parent.mkdir(parents=True, exist_ok=True)
    fd, 临时路径 = tempfile.mkstemp(prefix=f".{目标.name}.", suffix=".tmp", dir=str(目标.parent))
    try:
        with os.fdopen(fd, "wb") as 文件:
            文件.write(数据)
        # mkstemp 默认 0600，静态文件需要允许容器内的 nginx 工作进程读取。
        os.chmod(临时路径, 0o644)
        os.replace(临时路径, 目标)
    except Exception:
        try:
            os.unlink(临时路径)
        except OSError:
            pass
        raise


def 原子写入文本(目标: Path, 内容: str) -> None:
    """以 UTF-8 编码原子写入文本文件。"""
    原子写入字节(目标, 内容.encode("utf-8"))


def 是否静态生成统计上报(方法: str, 路径: str) -> bool:
    """判断静态生成期间应直接丢弃的页面访问或文章、动态浏览上报。"""
    if 路径 == "/api/v1/stats/pageview":
        return True
    return (
        方法 == "POST"
        and (路径.startswith("/api/v1/articles/") or 路径.startswith("/api/v1/moments/"))
        and 路径.endswith("/view")
    )


def 计算文章指纹(文章: dict[str, Any]) -> str:
    """计算公开文章用于增量比对的内容指纹。"""
    分类 = 文章.get("category") or {}
    标签列表 = [
        {"name": 标签.get("name"), "slug": 标签.get("slug")}
        for 标签 in (文章.get("tags") or [])
        if isinstance(标签, dict)
    ]
    关键字段 = {
        "slug": 文章.get("slug"),
        "title": 文章.get("title"),
        "excerpt": 文章.get("excerpt"),
        "cover_url": 剥离签名参数(文章.get("cover_url") or ""),
        "word_count": 文章.get("word_count"),
        "pinned": bool(文章.get("pinned")),
        "series": 文章.get("series"),
        "series_order": 文章.get("series_order"),
        "author_name": 文章.get("author_name"),
        "source_url": 文章.get("source_url"),
        "published_at": 文章.get("published_at"),
        "article_created_at": 文章.get("article_created_at"),
        "last_edited_at": 文章.get("last_edited_at"),
        "updated_at": 文章.get("updated_at"),
        "category": {"name": 分类.get("name"), "slug": 分类.get("slug")} if isinstance(分类, dict) else None,
        "tags": 标签列表,
    }
    return hashlib.sha256(json.dumps(关键字段, ensure_ascii=False, sort_keys=True).encode("utf-8")).hexdigest()


def 计算动态指纹(条目: dict[str, Any]) -> str:
    """计算公开动态用于增量比对的内容指纹。"""
    动态 = 条目.get("moment") or {}
    关键字段 = {
        "source_id": str(条目.get("source_id") or ""),
        "content": 动态.get("content"),
        "location": 动态.get("location"),
        "pinned": bool(动态.get("pinned")),
        "visibility": 动态.get("visibility"),
        "images": [
            (图片.get("id"), 图片.get("original_name"))
            for 图片 in (动态.get("images") or [])
            if isinstance(图片, dict)
        ],
        "published_at": 条目.get("published_at"),
        "last_edited_at": 动态.get("last_edited_at"),
    }
    return hashlib.sha256(json.dumps(关键字段, ensure_ascii=False, sort_keys=True).encode("utf-8")).hexdigest()


def 剥离签名参数(链接: str) -> str:
    """移除文件链接中会过期的签名参数，避免指纹因每次请求签名不同而误判变更。"""
    if not 链接 or "signature=" not in 链接:
        return 链接
    地址 = urlsplit(链接)
    参数 = [(键, 值) for 键, 值 in parse_qsl(地址.query) if 键 not in ("signature", "expires")]
    return urlunsplit((地址.scheme, 地址.netloc, 地址.path, urlencode(参数), 地址.fragment))

def 文章Markdown路径(slug: str, 产物目录: Path) -> Path:
    """返回公开文章 Markdown 路径，拒绝目录穿越及跨平台路径分隔符。"""
    相对路径 = Path(slug)
    if (
        not slug.strip()
        or "\\" in slug
        or 相对路径.is_absolute()
        or any(部分 in (".", "..", "") for 部分 in slug.split("/"))
    ):
        raise ValueError(f"不支持的 Markdown 文章标识：{slug!r}")
    根目录 = (产物目录 / "blog").resolve()
    目标 = (根目录 / 相对路径).with_name(相对路径.name + ".md").resolve()
    目标.relative_to(根目录)
    return 目标


def 补全Markdown链接(正文: str, 原文地址: str) -> str:
    """保留 Markdown 排版和代码，只规范正文链接、引用定义及 HTML 资源地址。"""

    def 规范链接(链接: str) -> str:
        地址 = urlsplit(链接)
        if 地址.scheme and 地址.scheme not in ("http", "https"):
            return 链接
        if 地址.path.startswith("/files/"):
            链接 = 剥离签名参数(链接)
        return quote(urljoin(原文地址, 链接), safe="/:?#[]@!$&'*+,;=%~")

    # 使用与前端同系列的 Markdown 解析器识别代码块，覆盖列表及引用内的围栏代码。
    行偏移 = [0]
    for 行 in 正文.splitlines(keepends=True):
        行偏移.append(行偏移[-1] + len(行))
    代码范围 = [
        (行偏移[条目.map[0]], 行偏移[条目.map[1]])
        for 条目 in MarkdownIt().parse(正文)
        if 条目.type in ("fence", "code_block") and 条目.map
    ]
    标记正则 = re.compile(
        r"(?P<code>(?<!`)(`+)(?!`)[\s\S]*?(?<!`)\2(?!`))"
        r"|(?P<link>\]\([ \t\n]*)"
        r"|(?P<reference>^[ ]{0,3}\[[^\]\n]+\]:[ \t]*(?:\n[ \t]*)?)"
        r"|(?P<html><[A-Za-z/][^>]*>)",
        re.MULTILINE,
    )

    def 规范HTML属性(属性: re.Match) -> str:
        链接 = 规范链接(unescape(属性[3]))
        链接 = escape(链接, {'"': "&quot;", "'": "&#39;"})
        return f"{属性[1]}{属性[2]}{链接}{属性[2]}"

    def 处理片段(片段: str) -> str:
        修改: list[tuple[int, int, str]] = []
        已处理到 = 0
        for 匹配 in 标记正则.finditer(片段):
            if 匹配.start() < 已处理到 or 匹配.group("code"):
                continue
            if 匹配.group("html"):
                标签 = 匹配.group()
                if re.fullmatch(r"<https?://[^<>\s]+>", 标签):
                    新标签 = "<" + 规范链接(标签[1:-1]) + ">"
                else:
                    新标签 = re.sub(
                        r"(\b(?:href|src|poster)\s*=\s*)([\"'])(.*?)\2",
                        规范HTML属性,
                        标签,
                        flags=re.IGNORECASE,
                    )
                修改.append((匹配.start(), 匹配.end(), 新标签))
                continue
            目标 = parseLinkDestination(片段, 匹配.end(), len(片段))
            if not 目标.ok:
                continue
            新链接 = 规范链接(目标.str)
            if 片段[匹配.end() :].startswith("<"):
                新链接 = "<" + 新链接 + ">"
            修改.append((匹配.end(), 目标.pos, 新链接))
            已处理到 = 目标.pos
        for 起点, 终点, 新内容 in reversed(修改):
            片段 = 片段[:起点] + 新内容 + 片段[终点:]
        return 片段

    片段列表 = []
    起点 = 0
    for 代码起点, 代码终点 in 代码范围:
        片段列表.extend((处理片段(正文[起点:代码起点]), 正文[代码起点:代码终点]))
        起点 = 代码终点
    片段列表.append(处理片段(正文[起点:]))
    return "".join(片段列表)


def _解析署名展示文本(原值: Any) -> tuple[str, str]:
    """解析署名或来源字段中的 Markdown 行内链接，返回展示文本与地址。"""
    文本 = str(原值 or "").strip()
    if not 文本:
        return "", ""
    匹配 = re.match(r"^\[([^\]\n]+)\]\(([^\n]+)\)$", 文本)
    if 匹配:
        展示文本 = 匹配.group(1).strip()
        地址 = 匹配.group(2).strip()
        if 地址.startswith("<") and 地址.endswith(">"):
            地址 = 地址[1:-1]
        if 地址.startswith("@"):
            地址 = f"https://www.bing.com/search?q={quote(f'@{地址[1:].strip()}', safe='')}"
        return 展示文本 or 文本, 地址
    return 文本, 文本 if re.match(r"^https?://", 文本, re.IGNORECASE) else ""


def 构建文章Markdown(文章: dict[str, Any], 站点地址: str) -> str:
    """从匿名可读的发布快照生成带来源信息的 Markdown。"""
    原文地址 = f"{站点地址}/blog/{quote(文章['slug'], safe='')}"
    标题 = " ".join(str(文章["title"]).split())
    作者 = _解析署名展示文本(文章.get("author_name"))[0] or 站点作者名
    信息 = [f"# {标题}", "", f"作者为 {作者}。", "", f"[原文地址]({原文地址})"]
    来源文本, 来源地址 = _解析署名展示文本(文章.get("source_url"))
    if 来源文本:
        来源 = f"[{来源文本}]({来源地址})" if 来源地址 else 来源文本
        信息.extend(("", f"来源链接为 {来源}。"))
    for 标签, 字段 in (
        ("发布时间", "published_at"),
        ("文章创建时间", "article_created_at"),
        ("更新时间", "last_edited_at"),
    ):
        if 文章.get(字段):
            信息.extend(("", f"{标签}为 {文章[字段]}。"))
    信息.extend(("", "---", "", 补全Markdown链接(文章["content"], 原文地址)))
    return "\n".join(信息).rstrip() + "\n"


def 清理过期Markdown(产物目录: Path, 有效slugs: set[str]) -> int:
    """清理撤下、删除或改变可见性的文章，兼顾全量生成及上次中途失败的残留。"""
    有效路径 = {文章Markdown路径(slug, 产物目录) for slug in 有效slugs}
    已删除 = 0
    for 路径 in (产物目录 / "blog").rglob("*.md"):
        if 路径.is_file() and 路径.resolve() not in 有效路径:
            路径.unlink()
            已删除 += 1
            print(f"[SSG] 已移除过期 Markdown：{路径.relative_to(产物目录)}", flush=True)
    return 已删除


def _索引文本(值: Any) -> str:
    """压缩空白，保证索引中的文本与元信息保持单行。"""
    return " ".join(str(值).split())


def _索引日期(值: Any) -> str:
    """截取 ISO 时间中的日期部分，无法识别时返回空字符串。"""
    if not 值:
        return ""
    文本 = str(值).strip()
    return 文本[:10] if re.match(r"^\d{4}-\d{2}-\d{2}", 文本) else ""


def 构建LLMs索引(文章列表: list[dict[str, Any]], 站点地址: str) -> str:
    """生成面向 AI 阅读工具的站点说明与公开文章入口。"""
    # 接口时间统一为 UTC ISO 字符串，直接按字典序取最大值即为最近更新时间。
    更新时间 = ""
    for 文章 in 文章列表:
        for 值 in (文章.get("last_edited_at"), 文章.get("updated_at"), 文章.get("published_at")):
            文本 = str(值 or "").strip()
            if 文本 > 更新时间:
                更新时间 = 文本
    行 = [
        f"# {站点标题}",
        "",
        f"> {站点描述}。",
        "",
        "文章以中文为主，每篇文章提供 Markdown 正文，包含原文链接和发布时间。",
        "引用时请使用正文中的原文地址。索引与正文随内容变更自动更新。",
        "",
        f"内容语言：简体中文。站点作者：{站点作者名}。"
        + (f"内容最近更新：{更新时间}。" if 更新时间 else ""),
        "",
        "## 站点入口",
        "",
        f"- [博客]({站点地址}/blog) — 浏览所有文章。",
        f"- [归档]({站点地址}/archive) — 按时间查找文章。",
        f"- [项目]({站点地址}/projects) — 查看项目与作品。",
        f"- [系列]({站点地址}/series) — 按系列浏览文章。",
        f"- [标签]({站点地址}/tags) — 按标签查找文章。",
        f"- [分类]({站点地址}/categories) — 按分类查找文章。",
        f"- [公告]({站点地址}/announcements) — 查看站点公告。",
        f"- [动态]({站点地址}/dynamic) — 查看动态。",
        f"- [关于]({站点地址}/about) — 了解作者与站点。",
        f"- [站点地图]({站点地址}/sitemap.xml) — 查看完整页面地址列表。",
        f"- [订阅（RSS）]({站点地址}/rss.xml) — 通过 RSS 订阅文章更新。",
        f"- [订阅（Atom）]({站点地址}/atom.xml) — 通过 Atom 订阅文章更新。",
        "",
        "## 文章",
        "",
    ]
    for 文章 in 文章列表:
        标题 = re.sub(r"([\\`*{}\[\]<>_])", r"\\\1", _索引文本(文章["title"]))
        摘要 = _索引文本(文章.get("excerpt") or "")
        链接 = f"{站点地址}/blog/{quote(文章['slug'], safe='')}.md"
        元信息: list[str] = []
        发布日期 = _索引日期(文章.get("published_at"))
        if 发布日期:
            元信息.append(f"发布于 {发布日期}")
        else:
            更新日期 = _索引日期(文章.get("last_edited_at") or 文章.get("updated_at"))
            if 更新日期:
                元信息.append(f"更新于 {更新日期}")
        分类 = 文章.get("category")
        if isinstance(分类, dict) and 分类.get("name"):
            元信息.append(f"分类：{_索引文本(分类['name'])}")
        标签名 = [
            _索引文本(标签.get("name"))
            for 标签 in (文章.get("tags") or [])
            if isinstance(标签, dict) and 标签.get("name")
        ]
        if 标签名:
            元信息.append("标签：" + "、".join(标签名))
        描述 = 摘要
        附加 = " · ".join(元信息)
        if 附加:
            描述 = f"{描述}（{附加}）" if 描述 else 附加
        行.append(f"- [{标题}]({链接})" + (f" — {描述}" if 描述 else ""))
    return "\n".join(行).rstrip() + "\n"


async def 同步文章Markdown(
    客户端,
    产物目录: Path,
    站点地址: str,
    接口基址: str,
    文章映射: dict[str, dict[str, Any]],
    待生成slugs: list[str],
) -> dict[str, Any]:
    """增量导出公开正文，恢复缺失文件，并在完成后更新 llms.txt。"""
    已删除 = 清理过期Markdown(产物目录, set(文章映射))
    待生成 = set(待生成slugs)
    已生成 = 0
    for slug, 列表项 in 文章映射.items():
        目标 = 文章Markdown路径(slug, 产物目录)
        if slug not in 待生成 and 目标.exists():
            continue
        响应 = await 请求公开资源(客户端, f"{接口基址}/articles/{quote(slug, safe='')}")
        if 响应.status in (401, 403, 404):
            目标.unlink(missing_ok=True)
        if not 响应.ok:
            raise RuntimeError(f"Markdown 正文读取失败：{slug}，HTTP {响应.status}")
        文章 = await 响应.json()
        if 文章.get("status") != "public" or 文章.get("slug") != slug:
            目标.unlink(missing_ok=True)
            raise RuntimeError(f"Markdown 生成期间文章公开状态发生变化：{slug}")
        if 文章.get("last_edited_at") != 列表项.get("last_edited_at"):
            raise RuntimeError(f"Markdown 生成期间文章发布版本发生变化，请重试：{slug}")
        原子写入文本(目标, 构建文章Markdown(文章, 站点地址))
        已生成 += 1
        print(f"[SSG] 已生成 Markdown：/blog/{quote(slug, safe='')}.md", flush=True)

    索引路径 = 产物目录 / "llms.txt"
    索引内容 = 构建LLMs索引(list(文章映射.values()), 站点地址)
    索引已更新 = not 索引路径.exists() or 索引路径.read_text(encoding="utf-8") != 索引内容
    if 索引已更新:
        原子写入文本(索引路径, 索引内容)
        print(f"[SSG] 已更新 llms.txt，公开文章 {len(文章映射)} 篇", flush=True)
    return {"markdown_generated": 已生成, "markdown_removed": 已删除, "llms_updated": 索引已更新}


def OG图目录(产物目录: Path) -> Path:
    return Path(产物目录).resolve() / "og"


def OG图路径(slug: str, 产物目录: Path) -> Path:
    """返回文章 OG 图片的静态输出路径，拒绝会越出 og 目录的 slug。"""
    根目录 = OG图目录(产物目录)
    相对路径 = Path(str(slug))
    if not str(slug).strip() or 相对路径.is_absolute() or ".." in 相对路径.parts:
        raise ValueError(f"不支持的 OG 图 slug：{slug!r}")
    目标 = (根目录 / 相对路径).with_name(相对路径.name + ".png").resolve()
    try:
        目标.relative_to(根目录)
    except ValueError:
        raise ValueError(f"不支持的 OG 图 slug：{slug!r}") from None
    return 目标


def 删除文章OG图(slug: str, 产物目录: Path) -> bool:
    """删除撤下文章的 OG 图片，并顺手清理留下的空目录。"""
    try:
        目标 = OG图路径(slug, 产物目录)
    except ValueError:
        return False
    if not 目标.exists():
        return False
    目标.unlink()
    根目录 = OG图目录(产物目录)
    当前目录 = 目标.parent
    while 当前目录 != 根目录 and 当前目录 != 当前目录.parent:
        try:
            当前目录.rmdir()
        except OSError:
            break
        当前目录 = 当前目录.parent
    return True


def 清理过期OG图(产物目录: Path, 有效slugs: set[str]) -> list[Path]:
    """全量生成后移除已不在公开文章列表里的旧 OG 图。"""
    根目录 = OG图目录(产物目录)
    if not 根目录.exists():
        return []
    有效路径 = {OG图路径(slug, 产物目录) for slug in 有效slugs}
    已移除: list[Path] = []
    for 图片路径 in sorted(根目录.rglob("*.png")):
        if 图片路径.resolve() in 有效路径:
            continue
        try:
            图片路径.unlink()
        except OSError:
            continue
        已移除.append(图片路径)
    for 子目录 in sorted((路径 for 路径 in 根目录.rglob("*") if 路径.is_dir()), key=lambda p: len(p.parts), reverse=True):
        try:
            子目录.rmdir()
        except OSError:
            pass
    return 已移除


def 清理过期构建资源(产物目录: Path) -> int:
    """全量刷新完成后删除旧前端构建遗留的哈希资源。"""
    清单路径 = 产物目录 / "_image-assets"
    if not 清单路径.exists():
        return 0
    try:
        有效路径 = {
            行.strip()
            for 行 in 清单路径.read_text(encoding="utf-8").splitlines()
            if 行.strip()
        }
    except OSError:
        return 0
    if not 有效路径:
        return 0
    已移除 = 0
    for 目录名 in ("assets", "admin"):
        根目录 = 产物目录 / 目录名
        if not 根目录.exists():
            continue
        for 路径 in sorted(根目录.rglob("*")):
            if not 路径.is_file():
                continue
            相对路径 = 路径.relative_to(产物目录).as_posix()
            if 相对路径 in 有效路径:
                continue
            try:
                路径.unlink()
                已移除 += 1
            except OSError:
                continue
    return 已移除


def 组装页面元数据(路由: str, 文章: dict[str, Any] | None, 站点地址: str) -> tuple[str, list[list[str]]]:
    """生成页面标题，以及 description、Open Graph 和 Twitter 卡片元数据。"""
    if 文章 is not None:
        文章标题 = str(文章.get("title") or "")
        标题 = f"{文章标题} · {站点标题}" if 文章标题 else 站点标题
        描述 = 文章.get("excerpt") or 文章标题 or 站点描述
        分享图地址 = f"{站点地址}/og/{quote(str(文章.get('slug') or ''), safe='')}.png"
        分享图替代文本 = 文章标题 or 站点标题
        分享类型 = "article"
    else:
        标题 = 站点标题
        描述 = 站点描述
        分享图地址 = f"{站点地址}/{OG默认图文件名}"
        分享图替代文本 = 站点标题
        分享类型 = "website"
    canonical = 站点地址 + ("/blog" if 路由 == "/" else 路由)
    元数据 = [
        ["meta", "name", "description", 描述],
        ["meta", "name", "author", 站点作者名],
        ["meta", "property", "og:title", 标题],
        ["meta", "property", "og:description", 描述],
        ["meta", "property", "og:url", canonical],
        ["meta", "property", "og:type", 分享类型],
        ["meta", "property", "og:site_name", 站点标题],
        ["meta", "property", "og:locale", "zh_CN"],
        ["meta", "property", "og:image", 分享图地址],
        ["meta", "property", "og:image:width", str(OG图宽度)],
        ["meta", "property", "og:image:height", str(OG图高度)],
        ["meta", "property", "og:image:type", "image/png"],
        ["meta", "property", "og:image:alt", 分享图替代文本],
        ["meta", "name", "twitter:card", "summary_large_image"],
        ["meta", "name", "twitter:title", 标题],
        ["meta", "name", "twitter:description", 描述],
        ["meta", "name", "twitter:image", 分享图地址],
        ["meta", "name", "twitter:image:alt", 分享图替代文本],
    ]
    if 文章 is not None:
        发布时间 = 文章.get("published_at")
        最后编辑时间 = 文章.get("last_edited_at") or 文章.get("updated_at")
        分类 = 文章.get("category")
        分类名 = 分类.get("name") if isinstance(分类, dict) else ""
        if 发布时间:
            元数据.append(["meta", "property", "article:published_time", str(发布时间)])
        if 最后编辑时间:
            元数据.append(["meta", "property", "article:modified_time", str(最后编辑时间)])
        if 分类名:
            元数据.append(["meta", "property", "article:section", str(分类名)])
        元数据.append(["link", "rel", "alternate", f"{站点地址}/blog/{quote(文章['slug'], safe='')}.md"])
    元数据.append(["link", "rel", "canonical", canonical])
    return 标题, 元数据


def 构建OG图任务(
    待生成slugs: list[str],
    当前文章映射: dict[str, dict[str, Any]],
    产物目录: Path,
    站点地址: str,
) -> dict[str, Any]:
    """把本次需要生成的文章与站点信息整理成 OG 渲染脚本的输入。"""
    产物根目录 = Path(产物目录).resolve()
    文章任务 = []
    for slug in dict.fromkeys(待生成slugs):
        文章 = 当前文章映射.get(slug)
        if not 文章:
            continue
        分类 = 文章.get("category")
        分类名 = 分类.get("name") if isinstance(分类, dict) else ""
        文章任务.append(
            {
                "slug": slug,
                "title": 文章.get("title") or slug,
                "excerpt": 文章.get("excerpt") or "",
                "category": 分类名 or "",
                "publishedAt": 文章.get("published_at") or "",
                "output": str(OG图路径(slug, 产物根目录)),
            }
        )
    return {
        "site": {
            "title": 站点标题,
            "description": 站点描述,
            "author": 站点作者名,
            "host": urlsplit(站点地址).netloc,
            "output": str(产物根目录 / OG默认图文件名),
        },
        "articles": 文章任务,
    }


async def 生成OG图(任务: dict[str, Any]) -> int:
    """调用 Takumi 渲染脚本，成功后会原子写入全部目标图片。"""
    节点程序 = os.environ.get("OG_NODE_BINARY") or shutil.which("node")
    if not 节点程序:
        raise RuntimeError("未找到 Node.js，无法生成 OG 图")
    进程 = await asyncio.create_subprocess_exec(
        节点程序,
        str(OG生成脚本),
        stdin=asyncio.subprocess.PIPE,
        stdout=asyncio.subprocess.PIPE,
        stderr=asyncio.subprocess.PIPE,
    )
    try:
        标准输出, 标准错误 = await 进程.communicate(json.dumps(任务, ensure_ascii=False).encode("utf-8"))
    except asyncio.CancelledError:
        进程.kill()
        await 进程.wait()
        raise
    if 进程.returncode != 0:
        详情 = 标准错误.decode("utf-8", errors="replace").strip() or 标准输出.decode("utf-8", errors="replace").strip()
        raise RuntimeError(f"OG 图生成失败：{详情[-2000:] or '未知错误'}")
    try:
        结果 = json.loads(标准输出 or b"{}")
        生成数 = 结果.get("generated")
    except (json.JSONDecodeError, AttributeError) as 错误:
        raise RuntimeError("OG 图生成脚本返回了无法解析的输出") from 错误
    if not isinstance(生成数, int):
        raise RuntimeError("OG 图生成脚本返回缺少 generated 计数")
    return 生成数


async def 请求公开资源(客户端, 地址):
    # 单次请求与退避合计最多约 48 秒，留在页面导航的 60 秒期限内。
    路径 = urlsplit(地址).path
    for 次数 in range(1, 4):
        try:
            响应 = await 客户端.get(地址, timeout=15000)
        except PlaywrightError as 错误:
            可重试 = isinstance(错误, PlaywrightTimeoutError) or any(
                标记 in str(错误).lower()
                for 标记 in ("socket hang up", "econnreset", "econnrefused", "etimedout", "eai_again", "connection closed")
            )
            if not 可重试 or 次数 == 3:
                # Playwright 原始异常可能包含带签名的完整 URL，不写入构建日志。
                raise RuntimeError(f"SSG 请求失败：{路径}，尝试 {次数} 次，{type(错误).__name__}") from None
            原因 = "请求超时" if isinstance(错误, PlaywrightTimeoutError) else "连接中断"
        else:
            if 响应.status not in (502, 503, 504) or 次数 == 3:
                return 响应
            原因 = f"HTTP {响应.status}"
            await 响应.dispose()
        print(f"[SSG] 请求重试：{路径}，第 {次数}/3 次失败（{原因}），{次数} 秒后重试", flush=True)
        await asyncio.sleep(次数)


async def 转发接口(route, 客户端, 地址, 失败请求):
    路径 = urlsplit(地址).path
    try:
        响应 = await 请求公开资源(客户端, 地址)
        if not 响应.ok and not (路径.endswith("/users/me") and 响应.status == 401):
            失败请求.append(f"{路径}：HTTP {响应.status}")
        await route.fulfill(response=响应)
    except (PlaywrightError, RuntimeError) as 错误:
        信息 = str(错误) if isinstance(错误, RuntimeError) else f"{路径}：浏览器代理失败（{type(错误).__name__}）"
        失败请求.append(信息)
        print(f"[SSG] {信息}", flush=True)
        try:
            await route.abort()
        except PlaywrightError:
            # 页面已关闭或请求已结束时，无需再次中断。
            pass


class 构建服务器(SimpleHTTPRequestHandler):
    模板: bytes

    def do_GET(self):
        # 始终从原始 SPA 模板渲染，避免后续页面读取已经生成的首页。
        路径 = urlsplit(self.path).path
        if 路径 == "/" or 路径.startswith(("/blog", "/moments")) or not Path(路径).suffix:
            self.send_response(200)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.end_headers()
            self.wfile.write(self.模板)
        else:
            super().do_GET()

    def log_message(self, *_args):
        pass


def 页面输出路径(路由: str, 产物目录: Path | None = None) -> Path:
    根目录 = (产物目录 or 默认产物目录).resolve()
    目标 = (根目录 / unquote(路由).lstrip("/") / "index.html").resolve()
    目标.relative_to(根目录)
    return 目标


def 删除静态路由文件(路由: str, 产物目录: Path) -> bool:
    """删除已撤下文章或动态对应的静态 HTML，并清理空目录。"""
    if not (路由.startswith("/blog/") or 路由.startswith("/moments/")):
        return False
    根目录 = 产物目录.resolve()
    目标 = 页面输出路径(路由, 根目录)
    if not 目标.exists():
        return False
    目标.unlink()
    当前目录 = 目标.parent
    while 当前目录 != 根目录:
        try:
            当前目录.rmdir()
        except OSError:
            break
        当前目录 = 当前目录.parent
    return True


def 读取已有清单(产物目录: Path) -> dict[str, Any] | None:
    """读取上次生成的 ssg-manifest.json；版本不兼容或损坏时返回 None。"""
    清单路径 = 产物目录 / "ssg-manifest.json"
    if not 清单路径.exists():
        return None
    try:
        数据 = json.loads(清单路径.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return None
    if not isinstance(数据, dict) or 数据.get("version") != 清单版本:
        return None
    if not isinstance(数据.get("article_fingerprints"), dict) or not isinstance(数据.get("moment_fingerprints"), dict):
        return None
    if not isinstance(数据.get("spa_hash"), str) or not 数据.get("spa_hash"):
        return None
    return 数据


def 计算移除路由(
    旧清单: dict[str, Any] | None,
    当前文章指纹: dict[str, str],
    当前动态指纹: dict[str, str],
) -> tuple[list[str], list[str]]:
    """返回已下架公开内容和对应的待删除静态路由。"""
    if 旧清单 is None:
        return [], []
    旧文章指纹: dict[str, str] = 旧清单.get("article_fingerprints") or {}
    旧动态指纹: dict[str, str] = 旧清单.get("moment_fingerprints") or {}
    移除文章 = [slug for slug in 旧文章指纹 if slug not in 当前文章指纹]
    移除动态 = [动态id for 动态id in 旧动态指纹 if 动态id not in 当前动态指纹]
    待删除路由 = [f'/blog/{quote(slug, safe="")}' for slug in 移除文章] + [
        f"/moments/{动态id}" for 动态id in 移除动态
    ]
    return 移除文章, 待删除路由


def 计算增量计划(
    旧清单: dict[str, Any] | None,
    当前文章指纹: dict[str, str],
    当前动态指纹: dict[str, str],
    *,
    指定文章slug列表: list[str] | None = None,
    当前SPA指纹: str | None = None,
    当前站点指纹: str | None = None,
    当前书签指纹: str | None = None,
    当前项目指纹: str | None = None,
) -> dict[str, Any]:
    """对比上次清单与当前公开内容，计算需要渲染和删除的路由。"""
    站点配置变化 = (
        旧清单 is not None
        and 当前站点指纹 is not None
        and 旧清单.get("site_fingerprint") != 当前站点指纹
    )
    if (
        旧清单 is None
        or (当前SPA指纹 and 旧清单.get("spa_hash") != 当前SPA指纹)
        or 站点配置变化
    ):
        移除文章, 待删除路由 = 计算移除路由(旧清单, 当前文章指纹, 当前动态指纹)
        旧动态指纹 = (旧清单 or {}).get("moment_fingerprints") or {}
        return {
            "fallback_full": True,
            "render_routes": None,
            "remove_routes": 待删除路由,
            "changed_articles": list(当前文章指纹.keys()),
            "removed_articles": 移除文章,
            "changed_moments": list(当前动态指纹.keys()),
            "removed_moments": [动态id for 动态id in 旧动态指纹 if 动态id not in 当前动态指纹],
        }

    旧文章指纹: dict[str, str] = 旧清单.get("article_fingerprints") or {}
    旧动态指纹: dict[str, str] = 旧清单.get("moment_fingerprints") or {}

    指定集合 = {s.strip() for s in (指定文章slug列表 or []) if s and s.strip()}
    变更文章 = [
        slug
        for slug, 指纹 in 当前文章指纹.items()
        if 旧文章指纹.get(slug) != 指纹 or slug in 指定集合
    ]
    移除文章 = [slug for slug in 旧文章指纹 if slug not in 当前文章指纹]

    变更动态 = [
        动态id
        for 动态id, 指纹 in 当前动态指纹.items()
        if 旧动态指纹.get(动态id) != 指纹
    ]
    移除动态 = [动态id for 动态id in 旧动态指纹 if 动态id not in 当前动态指纹]

    待渲染路由: list[str] = []
    已加入: set[str] = set()

    def 添加路由(路由: str) -> None:
        if 路由 not in 已加入:
            已加入.add(路由)
            待渲染路由.append(路由)

    if 变更文章 or 移除文章:
        for 栏目 in 文章列表受影响栏目:
            添加路由(栏目)
        for slug in 变更文章:
            添加路由(f'/blog/{quote(slug, safe="")}')

    if 变更动态 or 移除动态:
        for 栏目 in 动态列表受影响栏目:
            添加路由(栏目)
        for 动态id in 变更动态:
            添加路由(f"/moments/{动态id}")

    # 站点基础配置变化会回退为全量；书签与项目只影响各自页面。
    if 当前书签指纹 is not None and 旧清单.get("bookmarks_fingerprint") != 当前书签指纹:
        添加路由("/booknav")
    if 当前项目指纹 is not None and 旧清单.get("projects_fingerprint") != 当前项目指纹:
        添加路由("/projects")

    待删除路由 = [f'/blog/{quote(slug, safe="")}' for slug in 移除文章] + [
        f"/moments/{动态id}" for 动态id in 移除动态
    ]

    return {
        "fallback_full": False,
        "render_routes": 待渲染路由,
        "remove_routes": 待删除路由,
        "changed_articles": 变更文章,
        "removed_articles": 移除文章,
        "changed_moments": 变更动态,
        "removed_moments": 移除动态,
    }


def 确保SPA模板(产物目录: Path) -> bytes:
    """保留并返回干净的原始 SPA HTML 模板，避免重复渲染时读取已静态化的首页。"""
    模板路径 = 产物目录 / "_spa.html"
    if 模板路径.exists():
        return 模板路径.read_bytes()
    入口路径 = 产物目录 / "index.html"
    if not 入口路径.exists():
        raise FileNotFoundError(f"未找到前端入口文件：{入口路径}")
    模板字节 = 入口路径.read_bytes()
    原子写入字节(模板路径, 模板字节)
    return 模板字节


def 写入站点元数据(
    产物目录: Path,
    站点地址: str,
    全部路由: list[str],
    文章指纹: dict[str, str],
    动态指纹: dict[str, str],
    *,
    spa指纹: str = "",
    站点指纹: str | None = None,
    书签指纹: str | None = None,
    项目指纹: str | None = None,
) -> None:
    """原子更新 sitemap.xml、robots.txt 与 ssg-manifest.json。"""
    地图条目 = [f"  <url><loc>{escape(站点地址 + 路由)}</loc></url>" for 路由 in 全部路由 if 路由 != "/"]
    原子写入文本(
        产物目录 / "sitemap.xml",
        '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
        + "\n".join(地图条目)
        + "\n</urlset>\n",
    )
    原子写入文本(
        产物目录 / "robots.txt",
        f"User-agent: *\nAllow: /\nDisallow: /admin\nSitemap: {站点地址}/sitemap.xml\n",
    )
    清单数据 = {
        "version": 清单版本,
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "spa_hash": spa指纹,
        "routes": 全部路由,
        "articles": len(文章指纹),
        "article_fingerprints": 文章指纹,
        "moment_fingerprints": 动态指纹,
        "site_fingerprint": 站点指纹,
        "bookmarks_fingerprint": 书签指纹,
        "projects_fingerprint": 项目指纹,
    }
    原子写入文本(
        产物目录 / "ssg-manifest.json",
        json.dumps(清单数据, ensure_ascii=False, indent=2),
    )


async def 生成(
    *,
    模式: str = "full",
    产物目录: Path | None = None,
    指定文章slug列表: list[str] | None = None,
    接口基址: str | None = None,
    站点地址: str | None = None,
) -> dict[str, Any]:
    """执行全量或增量静态页面生成，并返回结构化统计结果。"""
    开始时刻 = time.monotonic()
    目标目录 = Path(产物目录 or os.environ.get("SSG_DIST_DIR") or 默认产物目录).resolve()
    接口基址 = (接口基址 or os.environ.get("SSG_API_BASE_URL", "http://localhost:8000/api/v1")).rstrip("/")
    站点地址 = (站点地址 or os.environ.get("SITE_URL", "https://www.sakurakugu.com")).rstrip("/")
    if 模式 not in ("full", "incremental"):
        raise ValueError(f"不支持的生成模式：{模式}")
    for 名称, 地址 in [("SSG_API_BASE_URL", 接口基址), ("SITE_URL", 站点地址)]:
        if urlsplit(地址).scheme not in ("http", "https") or not urlsplit(地址).netloc:
            raise ValueError(f"{名称} 必须为完整的 HTTP 地址")

    OG图目录(目标目录).mkdir(parents=True, exist_ok=True)
    spa模板 = 确保SPA模板(目标目录)
    spa指纹 = hashlib.sha256(spa模板).hexdigest()
    旧清单 = 读取已有清单(目标目录)
    全部路由映射: dict[str, dict[str, Any] | None] = {路由: None for 路由 in 静态栏目}
    当前文章指纹: dict[str, str] = {}
    当前动态指纹: dict[str, str] = {}
    当前文章映射: dict[str, dict[str, Any]] = {}

    async with async_playwright() as p:
        api客户端 = await p.request.new_context()
        try:
            async def 读取接口(路径: str):
                响应 = await 请求公开资源(api客户端, 接口基址 + 路径)
                if not 响应.ok:
                    raise RuntimeError(f"SSG 接口失败：{路径}，HTTP {响应.status}")
                return await 响应.json()

            站点资料 = await 读取接口("/site/public")
            应用站点资料(站点资料)
            当前站点指纹 = 计算站点基础指纹(站点资料)
            当前书签指纹 = 计算书签指纹(站点资料)
            当前项目指纹 = 计算项目指纹(站点资料)

            页码 = 1
            while True:
                文章分页 = await 读取接口(f"/articles?page={页码}&page_size=50")
                for 文章 in 文章分页["items"]:
                    if 文章["status"] == "public":
                        slug = 文章["slug"]
                        全部路由映射[f'/blog/{quote(slug, safe="")}'] = 文章
                        当前文章指纹[slug] = 计算文章指纹(文章)
                        当前文章映射[slug] = 文章
                if 页码 >= 文章分页["pages"] or not 文章分页["items"]:
                    break
                页码 += 1

            页码 = 1
            while True:
                动态分页 = await 读取接口(f"/feed?page={页码}&page_size=50")
                for 条目 in 动态分页["items"]:
                    if 条目["type"] == "moment":
                        动态id = str(条目["source_id"])
                        全部路由映射[f"/moments/{动态id}"] = None
                        当前动态指纹[动态id] = 计算动态指纹(条目)
                if 页码 >= 动态分页["pages"] or not 动态分页["items"]:
                    break
                页码 += 1
        finally:
            await api客户端.dispose()

        实际模式 = 模式
        待删除路由: list[str] = []
        变更文章slugs: list[str] = []
        移除文章slugs: list[str] = []
        if 模式 == "incremental":
            计划 = 计算增量计划(
                旧清单,
                当前文章指纹,
                当前动态指纹,
                指定文章slug列表=指定文章slug列表,
                当前SPA指纹=spa指纹,
                当前站点指纹=当前站点指纹,
                当前书签指纹=当前书签指纹,
                当前项目指纹=当前项目指纹,
            )
            if 计划["fallback_full"]:
                实际模式 = "full"
                待渲染路由列表 = list(全部路由映射.keys())
                待删除路由 = 计划["remove_routes"]
                移除文章slugs = list(计划["removed_articles"])
                if 旧清单 is None:
                    print("[SSG] 未找到兼容的历史清单，自动回退为全量生成", flush=True)
                else:
                    print("[SSG] 前端构建已更新，自动回退为全量生成", flush=True)
            else:
                待渲染路由列表 = 计划["render_routes"]
                待删除路由 = 计划["remove_routes"]
                变更文章slugs = list(计划["changed_articles"])
                移除文章slugs = list(计划["removed_articles"])
        else:
            待渲染路由列表 = list(全部路由映射.keys())
            移除文章slugs, 待删除路由 = 计算移除路由(旧清单, 当前文章指纹, 当前动态指纹)

        Markdown客户端 = await p.request.new_context()
        try:
            Markdown结果 = await 同步文章Markdown(
                Markdown客户端, 目标目录, 站点地址, 接口基址, 当前文章映射,
                list(当前文章映射) if 实际模式 == "full" else 变更文章slugs,
            )
        finally:
            await Markdown客户端.dispose()

        if 实际模式 == "full":
            待生成OG文章slugs = list(当前文章指纹.keys())
        else:
            待生成OG文章slugs = list(变更文章slugs)
            已排入OG生成 = set(待生成OG文章slugs)
            for slug in 当前文章指纹:
                if slug not in 已排入OG生成 and not OG图路径(slug, 目标目录).exists():
                    待生成OG文章slugs.append(slug)

        已删除路由: list[str] = []
        已删除OG图数量 = 0
        for 路由 in 待删除路由:
            if 删除静态路由文件(路由, 目标目录):
                已删除路由.append(路由)
                print(f"[SSG] 已移除下架静态页 {路由}", flush=True)

        for slug in 移除文章slugs:
            if 删除文章OG图(slug, 目标目录):
                已删除OG图数量 += 1
                print(f"[SSG] 已移除下架 OG 图：{slug}", flush=True)

        默认OG图缺失 = not (目标目录 / OG默认图文件名).exists()
        需要生成OG图 = 实际模式 == "full" or bool(待生成OG文章slugs) or 默认OG图缺失
        if 实际模式 == "incremental" and not 待渲染路由列表 and not 待删除路由 and not 需要生成OG图 and not any(Markdown结果.values()):
            耗时毫秒 = round((time.monotonic() - 开始时刻) * 1000)
            print(f"[SSG] 增量检查完成：无公开内容变更，跳过浏览器渲染（耗时 {耗时毫秒} ms）", flush=True)
            return {
                "mode": 模式,
                "actual_mode": 实际模式,
                "changed": False,
                "rendered_routes": [],
                "removed_routes": [],
                "og_images_generated": 0,
                "og_images_removed": 0,
                **Markdown结果,
                "total_routes": len(全部路由映射),
                "duration_ms": 耗时毫秒,
            }

        已生成OG图数量 = 0
        if 需要生成OG图:
            OG任务 = 构建OG图任务(待生成OG文章slugs, 当前文章映射, 目标目录, 站点地址)
            已生成OG图数量 = await 生成OG图(OG任务)
            print(f"[SSG] 已生成 OG 图 {已生成OG图数量} 张（含站点默认图）", flush=True)
            if 实际模式 == "full":
                已清理OG图 = 清理过期OG图(目标目录, set(当前文章指纹.keys()))
                if 已清理OG图:
                    已删除OG图数量 += len(已清理OG图)
                    print(f"[SSG] 已清理过期 OG 图 {len(已清理OG图)} 张", flush=True)

        已渲染路由: list[str] = []
        if 待渲染路由列表:
            构建服务器.模板 = spa模板
            服务器 = ThreadingHTTPServer(("127.0.0.1", 0), partial(构建服务器, directory=str(目标目录)))
            threading.Thread(target=服务器.serve_forever, daemon=True).start()
            本地地址 = f"http://127.0.0.1:{服务器.server_port}"
            try:
                浏览器 = await p.chromium.launch(headless=True)
                上下文 = await 浏览器.new_context(viewport={"width": 1440, "height": 1000}, service_workers="block")
                文件映射: dict[str, str] = {}
                失败请求: list[str] = []
                页面错误: list[str] = []
                进行中接口: set[Any] = set()

                async def 代理请求(route):
                    请求 = route.request
                    地址 = urlsplit(请求.url)
                    if 是否静态生成统计上报(请求.method, 地址.path):
                        # 浏览上报只属于真实访客，静态生成期间直接丢弃，避免污染浏览量。
                        await route.fulfill(status=204)
                    elif 地址.path.startswith("/api/v1/"):
                        if 请求.method != "GET":
                            失败请求.append(f"静态生成期间出现写请求：{请求.method} {地址.path}")
                            await route.abort()
                            return
                        进行中接口.add(请求)
                        try:
                            await 转发接口(
                                route,
                                上下文.request,
                                接口基址 + 地址.path.removeprefix("/api/v1") + (f"?{地址.query}" if 地址.query else ""),
                                失败请求,
                            )
                        finally:
                            进行中接口.discard(请求)
                    elif 请求.resource_type in ("image", "media", "font") or 地址.netloc != urlsplit(本地地址).netloc:
                        # HTML 保留资源 URL；构建无需下载图片、评论脚本和第三方数据。
                        await route.abort()
                    else:
                        await route.continue_()

                await 上下文.route("**/*", 代理请求)
                页面 = await 上下文.new_page()
                页面.on("pageerror", lambda 错误: 页面错误.append(str(错误)))
                活跃请求: set[Any] = set()

                def 需要等待请求(请求) -> bool:
                    if 是否静态生成统计上报(请求.method, urlsplit(请求.url).path):
                        return False
                    if urlsplit(请求.url).path.startswith("/api/v1/"):
                        return True
                    if 请求.resource_type in ("image", "media", "font"):
                        return False
                    return urlsplit(请求.url).netloc == urlsplit(本地地址).netloc

                页面.on("request", lambda 请求: 活跃请求.add(请求) if 需要等待请求(请求) else None)
                页面.on("requestfinished", lambda 请求: 活跃请求.discard(请求))
                页面.on("requestfailed", lambda 请求: 活跃请求.discard(请求))
                try:
                    for 路由 in 待渲染路由列表:
                        文章 = 全部路由映射.get(路由)
                        失败请求.clear()
                        页面错误.clear()
                        try:
                            try:
                                await 页面.goto(本地地址 + 路由, wait_until="networkidle", timeout=20000)
                            except PlaywrightTimeoutError:
                                # 媒体、图标等被中止的请求以及部分外部资源可能长期占用连接，
                                # 导致页面正文已就绪仍等不到 networkidle；此处改用页面节点与接口状态判断。
                                if 页面.url != 本地地址 + 路由 or 失败请求:
                                    raise
                                await 页面.wait_for_load_state("domcontentloaded", timeout=5000)
                                print(f"[SSG] 网络空闲等待超时，按页面就绪状态继续：{路由}", flush=True)
                            await 页面.locator(".blog-home").wait_for(timeout=30000)
                            if 文章:
                                await 页面.locator(".article-markdown-preview").wait_for(timeout=30000)
                                await 页面.locator(".post-container").wait_for(timeout=30000)
                            截止时刻 = time.monotonic() + 60
                            静默开始 = time.monotonic()
                            while True:
                                if 活跃请求 or 进行中接口:
                                    静默开始 = time.monotonic()
                                elif time.monotonic() - 静默开始 >= 0.6:
                                    break
                                if time.monotonic() >= 截止时刻:
                                    raise RuntimeError(f"页面请求等待超时：{路由}")
                                await asyncio.sleep(0.1)
                            if 失败请求:
                                raise RuntimeError("接口请求失败")
                            await 页面.evaluate("() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))")
                        except (PlaywrightError, RuntimeError):
                            if 失败请求 or 页面错误:
                                raise RuntimeError(f"SSG 页面失败：{路由}\n" + "\n".join(失败请求 + 页面错误)) from None
                            raise
                        if 失败请求 or 页面错误:
                            raise RuntimeError(f"SSG 页面失败：{路由}\n" + "\n".join(失败请求 + 页面错误))
                        标题, 元数据 = 组装页面元数据(路由, 文章, 站点地址)
                        await 页面.evaluate("""({ title, entries }) => {
                            document.title = title
                            for (const [tag, attribute, key, content] of entries) {
                                const typeSelector = tag === 'link' && key === 'alternate' ? '[type="text/markdown"]' : ''
                                let node = document.head.querySelector(`${tag}[${attribute}="${key}"]${typeSelector}`)
                                if (!node) { node = document.createElement(tag); document.head.append(node) }
                                node.setAttribute(attribute, key)
                                node.setAttribute(tag === 'link' ? 'href' : 'content', content)
                                if (tag === 'link' && key === 'alternate') {
                                    node.setAttribute('type', 'text/markdown')
                                    node.setAttribute('title', 'Markdown 正文')
                                }
                            }
                        }""", {"title": 标题, "entries": 元数据})
                        # 只保留应用根节点，移除挂到 body 的浮层与弹层（浮动分页、Popper 容器等）；
                        # 这些节点会被写入静态 HTML，在客户端挂载后与实时渲染的同名浮层叠加。
                        await 页面.evaluate("""() => {
                            for (const node of [...document.body.children]) {
                                if (node.id === 'app' || node.tagName === 'SCRIPT') continue
                                node.remove()
                            }
                        }""")
                        目标 = 页面输出路径(路由, 目标目录)
                        内容 = (await 页面.content()).replace(本地地址, 站点地址)
                        # 公开文件继续由后端检查可见性，静态 HTML 不保留会过期的签名。
                        for 匹配 in set(re.findall(r'(?:https?://[^\s"<>]+)?/files/[^\s"<>]+', 内容)):
                            地址 = urlsplit(unescape(匹配))
                            参数 = parse_qsl(地址.query)
                            if not any(键 == "signature" for 键, _ in 参数):
                                continue
                            查询 = urlencode([(键, 值) for 键, 值 in 参数 if 键 not in ("signature", "expires")])
                            稳定地址 = urlunsplit((地址.scheme, 地址.netloc, 地址.path, 查询, 地址.fragment))
                            if 稳定地址 not in 文件映射:
                                源地址 = urlunsplit((urlsplit(接口基址).scheme, urlsplit(接口基址).netloc, 地址.path, 地址.query, ""))
                                验证地址 = urlunsplit((urlsplit(接口基址).scheme, urlsplit(接口基址).netloc, 地址.path, 查询, ""))
                                响应 = await 请求公开资源(上下文.request, 验证地址)
                                文件映射[稳定地址] = 稳定地址
                                if not 响应.ok:
                                    # 老数据可能只支持签名访问；把已在公开页面展示的资源一并静态化。
                                    源响应 = await 请求公开资源(上下文.request, 源地址)
                                    if 源响应.ok:
                                        文件名 = hashlib.sha256((地址.path + "?" + 查询).encode()).hexdigest() + Path(地址.path).suffix
                                        文件路径 = 目标目录 / "ssg-assets" / 文件名
                                        原子写入字节(文件路径, await 源响应.body())
                                        文件映射[稳定地址] = "/ssg-assets/" + 文件名
                                    elif 源响应.status == 404:
                                        print(f"[SSG] 源站文件已不存在：{地址.path}", flush=True)
                                    else:
                                        raise RuntimeError(f"SSG 公开资源读取失败：{地址.path}，HTTP {源响应.status}")
                            内容 = 内容.replace(匹配, escape(文件映射[稳定地址], {'"': '&quot;'}))
                        原子写入文本(目标, 内容)
                        已渲染路由.append(路由)
                        print(f"[SSG] 已生成 {路由}", flush=True)
                finally:
                    await 浏览器.close()
            finally:
                服务器.shutdown()
                服务器.server_close()

    if 实际模式 == "full":
        已清理资源 = 清理过期构建资源(目标目录)
        if 已清理资源:
            print(f"[SSG] 已清理过期前端构建资源 {已清理资源} 个", flush=True)
    写入站点元数据(
        目标目录,
        站点地址,
        list(全部路由映射.keys()),
        当前文章指纹,
        当前动态指纹,
        spa指纹=spa指纹,
        站点指纹=当前站点指纹,
        书签指纹=当前书签指纹,
        项目指纹=当前项目指纹,
    )
    耗时毫秒 = round((time.monotonic() - 开始时刻) * 1000)
    print(
        f"[SSG] 完成（模式={实际模式}）：渲染 {len(已渲染路由)} 页，移除 {len(已删除路由)} 页，生成 OG 图 {已生成OG图数量} 张，生成 Markdown {Markdown结果['markdown_generated']} 篇，移除 Markdown {Markdown结果['markdown_removed']} 篇，总路由 {len(全部路由映射)}，耗时 {耗时毫秒} ms，接口：{接口基址}",
        flush=True,
    )
    return {
        "mode": 模式,
        "actual_mode": 实际模式,
        "changed": bool(已渲染路由 or 已删除路由 or 已生成OG图数量 or 已删除OG图数量 or any(Markdown结果.values())),
        "rendered_routes": 已渲染路由,
        "removed_routes": 已删除路由,
        "og_images_generated": 已生成OG图数量,
        "og_images_removed": 已删除OG图数量,
        **Markdown结果,
        "total_routes": len(全部路由映射),
        "duration_ms": 耗时毫秒,
    }


def 解析命令行参数() -> argparse.Namespace:
    解析器 = argparse.ArgumentParser(description="生成博客静态页面（支持全量与增量模式）")
    解析器.add_argument("--mode", choices=["full", "incremental"], default="full", help="生成模式：full（全量）或 incremental（增量）")
    解析器.add_argument("--dist-dir", default=None, help="静态产物目录，默认 apps/blog/dist 或 SSG_DIST_DIR")
    解析器.add_argument("--slugs", default="", help="增量模式下额外强制重渲染的文章 slug，逗号分隔")
    return 解析器.parse_args()


if __name__ == "__main__":
    参数 = 解析命令行参数()
    slug列表 = [s.strip() for s in 参数.slugs.split(",") if s.strip()] if 参数.slugs else None
    asyncio.run(生成(模式=参数.mode, 产物目录=Path(参数.dist_dir) if 参数.dist_dir else None, 指定文章slug列表=slug列表))
