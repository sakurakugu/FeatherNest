"""在匿名浏览器中生成博客静态页面，支持全量与增量更新，保留现有客户端交互。"""

from __future__ import annotations

import argparse
import asyncio
from datetime import datetime, timezone
import hashlib
import json
import os
import re
import tempfile
import threading
import time
from functools import partial
from html import unescape
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any
from urllib.parse import parse_qsl, quote, unquote, urlencode, urlsplit, urlunsplit
from xml.sax.saxutils import escape

from playwright.async_api import Error as PlaywrightError, TimeoutError as PlaywrightTimeoutError, async_playwright

博客目录 = Path(__file__).resolve().parents[1]
默认产物目录 = 博客目录 / "dist"
清单版本 = 2
静态栏目 = ["/", "/blog", "/archive", "/announcements", "/friends", "/about", "/guestbook", "/sponsor", "/media", "/gallery", "/rss"]
文章列表受影响栏目 = ["/", "/blog", "/archive", "/rss"]
动态列表受影响栏目 = ["/"]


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
        "published_at": 文章.get("published_at"),
        "updated_at": 文章.get("updated_at"),
        "category": {"name": 分类.get("name"), "slug": 分类.get("slug")} if isinstance(分类, dict) else None,
        "tags": 标签列表,
    }
    return hashlib.sha256(json.dumps(关键字段, ensure_ascii=False, sort_keys=True).encode("utf-8")).hexdigest()


def 计算动态指纹(条目: dict[str, Any]) -> str:
    """计算公开动态用于增量比对的内容指纹。"""
    关键字段 = {
        "source_id": str(条目.get("source_id") or ""),
        "title": 条目.get("title"),
        "summary": 条目.get("summary"),
        "published_at": 条目.get("published_at"),
        "updated_at": 条目.get("updated_at"),
    }
    return hashlib.sha256(json.dumps(关键字段, ensure_ascii=False, sort_keys=True).encode("utf-8")).hexdigest()


def 剥离签名参数(链接: str) -> str:
    """移除文件链接中会过期的签名参数，避免指纹因每次请求签名不同而误判变更。"""
    if not 链接 or "signature=" not in 链接:
        return 链接
    地址 = urlsplit(链接)
    参数 = [(键, 值) for 键, 值 in parse_qsl(地址.query) if 键 not in ("signature", "expires")]
    return urlunsplit((地址.scheme, 地址.netloc, 地址.path, urlencode(参数), 地址.fragment))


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
    return 数据


def 计算增量计划(
    旧清单: dict[str, Any] | None,
    当前文章指纹: dict[str, str],
    当前动态指纹: dict[str, str],
    *,
    指定文章slug列表: list[str] | None = None,
) -> dict[str, Any]:
    """对比上次清单与当前公开内容，计算需要渲染和删除的路由。"""
    if 旧清单 is None:
        return {
            "fallback_full": True,
            "render_routes": None,
            "remove_routes": [],
            "changed_articles": list(当前文章指纹.keys()),
            "removed_articles": [],
            "changed_moments": list(当前动态指纹.keys()),
            "removed_moments": [],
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
        "routes": 全部路由,
        "articles": len(文章指纹),
        "article_fingerprints": 文章指纹,
        "moment_fingerprints": 动态指纹,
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

    spa模板 = 确保SPA模板(目标目录)
    全部路由映射: dict[str, dict[str, Any] | None] = {路由: None for 路由 in 静态栏目}
    当前文章指纹: dict[str, str] = {}
    当前动态指纹: dict[str, str] = {}

    async with async_playwright() as p:
        api客户端 = await p.request.new_context()
        try:
            async def 读取接口(路径: str):
                响应 = await 请求公开资源(api客户端, 接口基址 + 路径)
                if not 响应.ok:
                    raise RuntimeError(f"SSG 接口失败：{路径}，HTTP {响应.status}")
                return await 响应.json()

            页码 = 1
            while True:
                文章分页 = await 读取接口(f"/articles?page={页码}&page_size=50")
                for 文章 in 文章分页["items"]:
                    if 文章["status"] == "public":
                        slug = 文章["slug"]
                        全部路由映射[f'/blog/{quote(slug, safe="")}'] = 文章
                        当前文章指纹[slug] = 计算文章指纹(文章)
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
        if 模式 == "incremental":
            旧清单 = 读取已有清单(目标目录)
            计划 = 计算增量计划(
                旧清单,
                当前文章指纹,
                当前动态指纹,
                指定文章slug列表=指定文章slug列表,
            )
            if 计划["fallback_full"]:
                实际模式 = "full"
                待渲染路由列表 = list(全部路由映射.keys())
                print("[SSG] 未找到兼容的历史清单，自动回退为全量生成", flush=True)
            else:
                待渲染路由列表 = 计划["render_routes"]
                待删除路由 = 计划["remove_routes"]
        else:
            待渲染路由列表 = list(全部路由映射.keys())

        已删除路由: list[str] = []
        for 路由 in 待删除路由:
            if 删除静态路由文件(路由, 目标目录):
                已删除路由.append(路由)
                print(f"[SSG] 已移除下架静态页 {路由}", flush=True)

        if 实际模式 == "incremental" and not 待渲染路由列表 and not 待删除路由:
            耗时毫秒 = round((time.monotonic() - 开始时刻) * 1000)
            print(f"[SSG] 增量检查完成：无公开内容变更，跳过浏览器渲染（耗时 {耗时毫秒} ms）", flush=True)
            return {
                "mode": 模式,
                "actual_mode": 实际模式,
                "changed": False,
                "rendered_routes": [],
                "removed_routes": [],
                "total_routes": len(全部路由映射),
                "duration_ms": 耗时毫秒,
            }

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

                async def 代理请求(route):
                    请求 = route.request
                    地址 = urlsplit(请求.url)
                    if 地址.path == "/api/v1/stats/pageview":
                        await route.fulfill(status=204)
                    elif 地址.path.startswith("/api/v1/"):
                        if 请求.method != "GET":
                            失败请求.append(f"静态生成期间出现写请求：{请求.method} {地址.path}")
                            await route.abort()
                            return
                        await 转发接口(
                            route,
                            上下文.request,
                            接口基址 + 地址.path.removeprefix("/api/v1") + (f"?{地址.query}" if 地址.query else ""),
                            失败请求,
                        )
                    elif 请求.resource_type in ("image", "media", "font") or 地址.netloc != urlsplit(本地地址).netloc:
                        # HTML 保留资源 URL；构建无需下载图片、评论脚本和第三方数据。
                        await route.abort()
                    else:
                        await route.continue_()

                await 上下文.route("**/*", 代理请求)
                页面 = await 上下文.new_page()
                页面.on("pageerror", lambda 错误: 页面错误.append(str(错误)))
                try:
                    for 路由 in 待渲染路由列表:
                        文章 = 全部路由映射.get(路由)
                        失败请求.clear()
                        页面错误.clear()
                        try:
                            await 页面.goto(本地地址 + 路由, wait_until="networkidle", timeout=60000)
                            if 失败请求:
                                raise RuntimeError("接口请求失败")
                            await 页面.locator(".blog-home").wait_for()
                            if 文章:
                                await 页面.locator(".article-markdown-preview").wait_for()
                                await 页面.locator(".post-container").wait_for()
                            await 页面.evaluate("() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))")
                        except (PlaywrightError, RuntimeError):
                            if 失败请求 or 页面错误:
                                raise RuntimeError(f"SSG 页面失败：{路由}\n" + "\n".join(失败请求 + 页面错误)) from None
                            raise
                        if 失败请求 or 页面错误:
                            raise RuntimeError(f"SSG 页面失败：{路由}\n" + "\n".join(失败请求 + 页面错误))
                        标题 = f'{文章["title"]} · Sakurakuguの小窝' if 文章 else "Sakurakuguの小窝"
                        描述 = (文章.get("excerpt") or 文章["title"]) if 文章 else "Sakurakugu 的文章、生活记录与作品分享"
                        await 页面.evaluate("""({ title, description, canonical }) => {
                            document.title = title
                            for (const [tag, attribute, key, content] of [
                                ['meta', 'name', 'description', description],
                                ['meta', 'property', 'og:title', title],
                                ['meta', 'property', 'og:description', description],
                                ['meta', 'property', 'og:url', canonical],
                                ['link', 'rel', 'canonical', canonical],
                            ]) {
                                let node = document.head.querySelector(`${tag}[${attribute}="${key}"]`)
                                if (!node) { node = document.createElement(tag); document.head.append(node) }
                                node.setAttribute(attribute, key)
                                node.setAttribute(tag === 'link' ? 'href' : 'content', content)
                            }
                        }""", {"title": 标题, "description": 描述, "canonical": 站点地址 + ("/blog" if 路由 == "/" else 路由)})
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

    写入站点元数据(目标目录, 站点地址, list(全部路由映射.keys()), 当前文章指纹, 当前动态指纹)
    耗时毫秒 = round((time.monotonic() - 开始时刻) * 1000)
    print(
        f"[SSG] 完成（模式={实际模式}）：渲染 {len(已渲染路由)} 页，移除 {len(已删除路由)} 页，总路由 {len(全部路由映射)}，耗时 {耗时毫秒} ms，接口：{接口基址}",
        flush=True,
    )
    return {
        "mode": 模式,
        "actual_mode": 实际模式,
        "changed": bool(已渲染路由 or 已删除路由),
        "rendered_routes": 已渲染路由,
        "removed_routes": 已删除路由,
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
