"""验证静态生成遇到暂时断连时恢复，并保留永久失败信息。"""

import importlib.util
import asyncio
import json
import tempfile
import threading
import unittest
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from unittest.mock import AsyncMock, patch

from playwright.async_api import Error, TimeoutError, async_playwright

模块规格 = importlib.util.spec_from_file_location("静态生成", Path(__file__).resolve().parents[1] / "generate-static.py")
静态生成 = importlib.util.module_from_spec(模块规格)
模块规格.loader.exec_module(静态生成)


class 静态请求测试(unittest.IsolatedAsyncioTestCase):
    async def test_真实接口首次断开连接后恢复(self):
        class 测试接口(BaseHTTPRequestHandler):
            请求次数 = 0

            def do_GET(self):
                type(self).请求次数 += 1
                if self.请求次数 == 1:
                    self.close_connection = True
                    return
                内容 = b'{"ok":true}'
                self.send_response(200)
                self.send_header("Content-Type", "application/json")
                self.send_header("Content-Length", str(len(内容)))
                self.end_headers()
                self.wfile.write(内容)

            def log_message(self, *_args):
                pass

        服务器 = ThreadingHTTPServer(("127.0.0.1", 0), 测试接口)
        threading.Thread(target=服务器.serve_forever, daemon=True).start()
        try:
            async with async_playwright() as 引擎:
                客户端 = await 引擎.request.new_context()
                try:
                    响应 = await 静态生成.请求公开资源(客户端, f"http://127.0.0.1:{服务器.server_port}/articles/1")
                    self.assertEqual(await 响应.json(), {"ok": True})
                    self.assertEqual(测试接口.请求次数, 2)
                finally:
                    await 客户端.dispose()
        finally:
            await 静态生成.asyncio.to_thread(服务器.shutdown)
            服务器.server_close()

    async def test_断连后恢复(self):
        响应 = AsyncMock(status=200, ok=True)
        客户端 = AsyncMock()
        客户端.get.side_effect = [Error("socket hang up"), 响应]
        with patch.object(静态生成.asyncio, "sleep", new_callable=AsyncMock):
            self.assertIs(await 静态生成.请求公开资源(客户端, "https://example.test/articles/1"), 响应)
        self.assertEqual(客户端.get.await_count, 2)

    async def test_连续超时有限退出且隐藏签名(self):
        客户端 = AsyncMock()
        客户端.get.side_effect = TimeoutError("超时 https://example.test/files/1?signature=私密签名")
        with patch.object(静态生成.asyncio, "sleep", new_callable=AsyncMock):
            with self.assertRaisesRegex(RuntimeError, "尝试 3 次") as 捕获:
                await 静态生成.请求公开资源(客户端, "https://example.test/files/1?signature=私密签名")
        self.assertEqual(客户端.get.await_count, 3)
        self.assertNotIn("私密签名", str(捕获.exception))

    async def test_业务错误不重试(self):
        for 状态 in (401, 403, 404, 500):
            with self.subTest(状态=状态):
                客户端 = AsyncMock()
                客户端.get.return_value = AsyncMock(status=状态, ok=False)
                响应 = await 静态生成.请求公开资源(客户端, "https://example.test/articles/1")
                self.assertEqual(响应.status, 状态)
                客户端.get.assert_awaited_once()

    async def test_网关错误可恢复(self):
        客户端 = AsyncMock()
        临时响应 = AsyncMock(status=502, ok=False)
        正常响应 = AsyncMock(status=200, ok=True)
        客户端.get.side_effect = [临时响应, 正常响应]
        with patch.object(静态生成.asyncio, "sleep", new_callable=AsyncMock):
            self.assertIs(await 静态生成.请求公开资源(客户端, "https://example.test/feed"), 正常响应)
        临时响应.dispose.assert_awaited_once()

    async def test_非暂时异常立即失败(self):
        客户端 = AsyncMock()
        客户端.get.side_effect = Error("证书错误")
        with self.assertRaisesRegex(RuntimeError, "尝试 1 次"):
            await 静态生成.请求公开资源(客户端, "https://example.test/feed")
        客户端.get.assert_awaited_once()

    async def test_代理失败记录接口并中断请求(self):
        路由 = AsyncMock()
        失败请求 = []
        with patch.object(静态生成, "请求公开资源", side_effect=RuntimeError("SSG 请求失败：/articles/1")):
            await 静态生成.转发接口(路由, AsyncMock(), "https://example.test/articles/1", 失败请求)
        self.assertEqual(失败请求, ["SSG 请求失败：/articles/1"])
        路由.abort.assert_awaited_once()
        路由.fulfill.assert_not_awaited()

    async def test_匿名会话401允许通过(self):
        路由 = AsyncMock()
        失败请求 = []
        with patch.object(静态生成, "请求公开资源", return_value=AsyncMock(status=401, ok=False)):
            await 静态生成.转发接口(路由, AsyncMock(), "https://example.test/api/v1/users/me", 失败请求)
        self.assertEqual(失败请求, [])
        路由.fulfill.assert_awaited_once()


class 增量静态生成测试(unittest.TestCase):
    def test_计算增量计划_无历史清单时回退全量(self):
        计划 = 静态生成.计算增量计划(None, {"a": "fp1"}, {"m1": "mfp1"})
        self.assertTrue(计划["fallback_full"])
        self.assertIsNone(计划["render_routes"])

    def test_旧版清单合并订阅页后回退全量(self):
        with tempfile.TemporaryDirectory() as 临时目录:
            目录 = Path(临时目录)
            (目录 / "ssg-manifest.json").write_text(
                json.dumps({"version": 静态生成.清单版本 - 1, "article_fingerprints": {}, "moment_fingerprints": {}}),
                encoding="utf-8",
            )
            self.assertIsNone(静态生成.读取已有清单(目录))
            # 合并后的订阅页需要重渲染，旧清单必须回退全量才能刷新页面和 sitemap。
            self.assertIn("/rss", 静态生成.静态栏目)
            self.assertNotIn("/atom", 静态生成.静态栏目)
            for 栏目 in ("/dynamic", "/categories", "/tags", "/series", "/booknav", "/projects"):
                self.assertIn(栏目, 静态生成.静态栏目)

    def test_计算增量计划_无变更时返回空列表(self):
        旧清单 = {
            "version": 静态生成.清单版本,
            "article_fingerprints": {"a": "fp1", "b": "fp2"},
            "moment_fingerprints": {"m1": "mfp1"},
        }
        计划 = 静态生成.计算增量计划(旧清单, {"a": "fp1", "b": "fp2"}, {"m1": "mfp1"})
        self.assertFalse(计划["fallback_full"])
        self.assertEqual(计划["render_routes"], [])
        self.assertEqual(计划["remove_routes"], [])

    def test_计算增量计划_新增更新与撤下文章只渲染受影响路由(self):
        旧清单 = {
            "version": 静态生成.清单版本,
            "article_fingerprints": {"keep": "fp1", "updated": "old-fp", "removed": "fp3"},
            "moment_fingerprints": {"m1": "mfp1"},
        }
        计划 = 静态生成.计算增量计划(
            旧清单,
            {"keep": "fp1", "updated": "new-fp", "added": "fp4"},
            {"m1": "mfp1"},
        )
        self.assertFalse(计划["fallback_full"])
        self.assertEqual(
           计划["render_routes"],
            ["/", "/blog", "/archive", "/rss", "/categories", "/tags", "/series", "/blog/updated", "/blog/added"],
        )
        self.assertEqual(计划["remove_routes"], ["/blog/removed"])

    def test_计算增量计划_显式指定slug会强制纳入重渲染(self):
        旧清单 = {
            "version": 静态生成.清单版本,
            "article_fingerprints": {"a": "fp1"},
            "moment_fingerprints": {},
        }
        计划 = 静态生成.计算增量计划(旧清单, {"a": "fp1"}, {}, 指定文章slug列表=["a"])
        self.assertEqual(
            计划["render_routes"],
            ["/", "/blog", "/archive", "/rss", "/categories", "/tags", "/series", "/blog/a"],
        )

    def test_站点基础配置变化时回退全量(self):
        旧清单 = {
            "version": 静态生成.清单版本,
            "spa_hash": "spa-v1",
            "article_fingerprints": {"a": "fp1"},
            "moment_fingerprints": {},
            "site_fingerprint": "old-site",
            "bookmarks_fingerprint": "bm1",
            "projects_fingerprint": "pj1",
        }
        计划 = 静态生成.计算增量计划(
            旧清单,
            {"a": "fp1"},
            {},
            当前SPA指纹="spa-v1",
            当前站点指纹="new-site",
            当前书签指纹="bm1",
            当前项目指纹="pj1",
        )
        self.assertTrue(计划["fallback_full"])
        self.assertIsNone(计划["render_routes"])

    def test_仅书签或项目变化时只渲染对应页面(self):
        旧清单 = {
            "version": 静态生成.清单版本,
            "spa_hash": "spa-v1",
            "article_fingerprints": {"a": "fp1"},
            "moment_fingerprints": {},
            "site_fingerprint": "site1",
            "bookmarks_fingerprint": "bm1",
            "projects_fingerprint": "pj1",
        }
        计划 = 静态生成.计算增量计划(
            旧清单,
            {"a": "fp1"},
            {},
            当前SPA指纹="spa-v1",
            当前站点指纹="site1",
            当前书签指纹="bm2",
            当前项目指纹="pj2",
        )
        self.assertFalse(计划["fallback_full"])
        self.assertEqual(计划["render_routes"], ["/booknav", "/projects"])

    def test_删除静态路由文件与确保SPA模板(self):
        with tempfile.TemporaryDirectory() as 临时目录:
            目录 = Path(临时目录)
            (目录 / "index.html").write_text("<html>SPA</html>", encoding="utf-8")
            模板 = 静态生成.确保SPA模板(目录)
            self.assertEqual(模板, b"<html>SPA</html>")
            self.assertTrue((目录 / "_spa.html").exists())

            文章页 = 目录 / "blog" / "old-post" / "index.html"
            文章页.parent.mkdir(parents=True, exist_ok=True)
            文章页.write_text("<html>old</html>", encoding="utf-8")

            self.assertTrue(静态生成.删除静态路由文件("/blog/old-post", 目录))
            self.assertFalse(文章页.exists())
            self.assertFalse((目录 / "blog" / "old-post").exists())
            # 栏目页不允许被删除
            self.assertFalse(静态生成.删除静态路由文件("/about", 目录))

    def test_清理过期构建资源只保留当前镜像文件(self):
        with tempfile.TemporaryDirectory() as 临时目录:
            目录 = Path(临时目录)
            (目录 / "assets").mkdir()
            (目录 / "admin" / "assets").mkdir(parents=True)
            (目录 / "assets" / "new.js").write_text("new", encoding="utf-8")
            (目录 / "assets" / "old.js").write_text("old", encoding="utf-8")
            (目录 / "admin" / "index.html").write_text("admin", encoding="utf-8")
            (目录 / "admin" / "assets" / "old.js").write_text("old", encoding="utf-8")
            (目录 / "_image-assets").write_text("assets/new.js\nadmin/index.html\n", encoding="utf-8")
            self.assertEqual(静态生成.清理过期构建资源(目录), 2)
            self.assertTrue((目录 / "assets" / "new.js").exists())
            self.assertFalse((目录 / "assets" / "old.js").exists())
            self.assertTrue((目录 / "admin" / "index.html").exists())
            self.assertFalse((目录 / "admin" / "assets" / "old.js").exists())

    def test_计算文章指纹忽略过期签名参数(self):
        文章1 = {"slug": "s1", "title": "t", "cover_url": "https://api.example/files/1?signature=aaa&expires=1"}
        文章2 = {"slug": "s1", "title": "t", "cover_url": "https://api.example/files/1?signature=bbb&expires=2"}
        self.assertEqual(静态生成.计算文章指纹(文章1), 静态生成.计算文章指纹(文章2))

    def test_静态生成会丢弃页面访问与文章浏览上报(self):
        for 方法, 路径 in (
            ("POST", "/api/v1/stats/pageview"),
            ("POST", "/api/v1/articles/demo/view"),
            ("POST", "/api/v1/moments/m1/view"),
        ):
            with self.subTest(路径=路径):
                self.assertTrue(静态生成.是否静态生成统计上报(方法, 路径))
        for 方法, 路径 in (
            ("GET", "/api/v1/articles/demo"),
            ("POST", "/api/v1/articles/demo/like"),
            ("GET", "/api/v1/articles/demo/view"),
            ("GET", "/api/v1/moments/m1/view"),
        ):
            with self.subTest(路径=路径):
                self.assertFalse(静态生成.是否静态生成统计上报(方法, 路径))
    def test_写入与读取清单(self):
        with tempfile.TemporaryDirectory() as 临时目录:
            目录 = Path(临时目录)
            静态生成.写入站点元数据(
                目录,
                "https://www.sakurakugu.com",
                ["/", "/blog", "/blog/post-1"],
                {"post-1": "fp1"},
                {"m1": "mfp1"},
                spa指纹="spa-v1",
            )
            清单 = 静态生成.读取已有清单(目录)
            self.assertIsNotNone(清单)
            self.assertEqual(清单["articles"], 1)
            self.assertEqual(清单["article_fingerprints"], {"post-1": "fp1"})
            self.assertEqual(清单["spa_hash"], "spa-v1")
            self.assertIn("https://www.sakurakugu.com/blog/post-1", (目录 / "sitemap.xml").read_text(encoding="utf-8"))

    def test_前端模板变化时回退全量并列出已下架路由(self):
        旧清单 = {
            "version": 静态生成.清单版本,
            "spa_hash": "old-spa",
            "article_fingerprints": {"keep": "fp1", "removed": "fp2"},
            "moment_fingerprints": {"m1": "mfp1", "m2": "mfp2"},
        }
        计划 = 静态生成.计算增量计划(
            旧清单,
            {"keep": "fp1"},
            {"m1": "mfp1"},
            当前SPA指纹="new-spa",
        )
        self.assertTrue(计划["fallback_full"])
        self.assertIsNone(计划["render_routes"])
        self.assertEqual(计划["remove_routes"], ["/blog/removed", "/moments/m2"])
        self.assertEqual(计划["removed_articles"], ["removed"])
        self.assertEqual(计划["removed_moments"], ["m2"])

    def test_SPA指纹一致时继续增量更新(self):
        旧清单 = {
            "version": 静态生成.清单版本,
            "spa_hash": "same-spa",
            "article_fingerprints": {"keep": "fp1", "updated": "old"},
            "moment_fingerprints": {},
        }
        计划 = 静态生成.计算增量计划(
            旧清单,
            {"keep": "fp1", "updated": "new"},
            {},
            当前SPA指纹="same-spa",
        )
        self.assertFalse(计划["fallback_full"])
        self.assertEqual(计划["render_routes"][-1], "/blog/updated")
        self.assertEqual(计划["remove_routes"], [])


class Markdown导出测试(unittest.IsolatedAsyncioTestCase):
    def test_Markdown路径保留中文与原有后缀并拒绝目录穿越(self):
        with tempfile.TemporaryDirectory() as 临时目录:
            目录 = Path(临时目录)
            self.assertEqual(
                静态生成.文章Markdown路径("中文 空格.v1", 目录),
                目录.resolve() / "blog" / "中文 空格.v1.md",
            )
            for slug in ("", "../escape", "a/../../escape", "/absolute", "a/./b", "a//b", "a\\b"):
                with self.subTest(slug=slug), self.assertRaises(ValueError):
                    静态生成.文章Markdown路径(slug, 目录)

    def test_补全相对链接并保留代码和Markdown格式(self):
        正文 = (
            "[文章](../about) ![图片](/files/pic.png?signature=secret&expires=1&width=300)\n"
            '[括号](images/a(b(c)).png "说明") [锚点](#标题) [邮箱](mailto:a@example.test)\n'
            '[引用][image]\n\n[image]: </images/a b.png> "图片"\n\n'
            '<img src="/files/pic.png?signature=secret&amp;expires=1&amp;width=300">\n\n'
            "`[示例](/example)` 与 `` [示例](/example) ` ``\n\n"
            "```markdown\n[示例](/example)\n```\n\n"
            "> ~~~markdown\n> [示例](/example)\n> ~~~\n\n"
            "    [缩进代码](/example)\n"
        )
        结果 = 静态生成.补全Markdown链接(正文, "https://example.test/blog/post")
        self.assertIn("[文章](https://example.test/about)", 结果)
        self.assertIn("![图片](https://example.test/files/pic.png?width=300)", 结果)
        self.assertIn('[括号](https://example.test/blog/images/a%28b%28c%29%29.png "说明")', 结果)
        self.assertIn("[锚点](https://example.test/blog/post#%E6%A0%87%E9%A2%98)", 结果)
        self.assertIn("[邮箱](mailto:a@example.test)", 结果)
        self.assertIn('[image]: <https://example.test/images/a%20b.png> "图片"', 结果)
        self.assertIn('<img src="https://example.test/files/pic.png?width=300">', 结果)
        for 代码 in (
            "`[示例](/example)`",
            "`` [示例](/example) ` ``",
            "```markdown\n[示例](/example)\n```",
            "> ~~~markdown\n> [示例](/example)\n> ~~~",
            "    [缩进代码](/example)\n",
        ):
            self.assertIn(代码, 结果)
        self.assertNotIn("secret", 结果)

    def test_正文包含原文作者及发布时间(self):
        文章 = {
            "slug": "中文",
            "title": "测试文章",
            "content": "## 正文\n\n内容",
            "author": {"username": "测试作者"},
            "published_at": "2026-12-18T00:00:00Z",
            "article_created_at": "2024-01-02T00:00:00Z",
        }
        结果 = 静态生成.构建文章Markdown(文章, "https://example.test")
        self.assertTrue(结果.startswith("# 测试文章\n"))
        self.assertIn("作者为 FeatherNest。", 结果)
        self.assertNotIn("测试作者", 结果)
        self.assertIn("https://example.test/blog/%E4%B8%AD%E6%96%87", 结果)
        self.assertIn("2026-12-18T00:00:00Z", 结果)
        self.assertIn("文章创建时间为 2024-01-02T00:00:00Z。", 结果)
        self.assertTrue(结果.endswith("## 正文\n\n内容\n"))
        文章["author_name"] = "自定义署名"
        self.assertIn("作者为 自定义署名。", 静态生成.构建文章Markdown(文章, "https://example.test"))

    def test_LLMs索引包含站点入口与文章元信息(self):
        文章 = {
            "slug": "post a",
            "title": "文章 [一]",
            "excerpt": "摘要\n第二行",
            "published_at": "2026-06-07T10:53:25.439284Z",
            "last_edited_at": "2026-12-17T23:47:48.848387Z",
            "category": {"name": "技术", "slug": "tech"},
            "tags": [
                {"name": "Markdown", "slug": "markdown"},
                {"name": "笔记", "slug": "notes"},
            ],
        }
        索引 = 静态生成.构建LLMs索引([文章], "https://example.test")
        self.assertIn("# FeatherNest", 索引)
        self.assertIn("内容语言：简体中文。站点作者：FeatherNest。", 索引)
        self.assertIn("内容最近更新：2026-12-17T23:47:48.848387Z。", 索引)
        for 入口 in (
            "/blog",
            "/archive",
            "/projects",
            "/series",
            "/tags",
            "/categories",
            "/announcements",
            "/dynamic",
            "/about",
            "/rss.xml",
            "/atom.xml",
            "/sitemap.xml",
        ):
            self.assertIn(f"](https://example.test{入口})", 索引)
        self.assertIn("- [订阅（RSS）](https://example.test/rss.xml)", 索引)
        self.assertIn("- [订阅（Atom）](https://example.test/atom.xml)", 索引)
        self.assertNotIn("[RSS]", 索引)
        self.assertIn(
            "- [文章 \\[一\\]](https://example.test/blog/post%20a.md) — "
            "摘要 第二行（发布于 2026-06-07 · 分类：技术 · 标签：Markdown、笔记）",
            索引,
        )

    def test_仅正文发布时间变化也会触发增量更新(self):
        旧文章 = {"slug": "post", "title": "文章", "last_edited_at": "2026-12-17T00:00:00Z"}
        新文章 = {**旧文章, "last_edited_at": "2026-12-18T00:00:00Z"}
        self.assertNotEqual(静态生成.计算文章指纹(旧文章), 静态生成.计算文章指纹(新文章))

    def test_仅文章创建时间变化也会触发增量更新(self):
        旧文章 = {"slug": "post", "title": "文章", "article_created_at": "2024-01-01T00:00:00Z"}
        新文章 = {**旧文章, "article_created_at": "2024-01-02T00:00:00Z"}
        self.assertNotEqual(静态生成.计算文章指纹(旧文章), 静态生成.计算文章指纹(新文章))

    async def test_同步支持更新撤下缺失补建及无变更跳过(self):
        with tempfile.TemporaryDirectory() as 临时目录:
            目录 = Path(临时目录)
            文章 = {
                "slug": "post",
                "title": "文章 [一]",
                "status": "public",
                "content": "公开版本",
                "excerpt": "摘要\n第二行",
                "last_edited_at": "2026-12-18T00:00:00Z",
            }
            客户端 = AsyncMock()
            客户端.get.return_value = AsyncMock(status=200, ok=True)
            客户端.get.return_value.json.return_value = 文章
            参数 = (客户端, 目录, "https://example.test", "http://api.test/api/v1")
            结果 = await 静态生成.同步文章Markdown(*参数, {"post": 文章}, ["post"])
            正文路径 = 静态生成.文章Markdown路径("post", 目录)
            索引路径 = 目录 / "llms.txt"
            self.assertEqual(
                结果, {"markdown_generated": 1, "markdown_removed": 0, "llms_updated": True}
            )
            self.assertIn("公开版本", 正文路径.read_text(encoding="utf-8"))
            self.assertIn(
                r"[文章 \[一\]](https://example.test/blog/post.md) — 摘要 第二行",
                索引路径.read_text(encoding="utf-8"),
            )
            客户端.get.assert_awaited_once_with(
                "http://api.test/api/v1/articles/post", timeout=15000
            )

            客户端.reset_mock()
            修改前时间 = 正文路径.stat().st_mtime_ns
            结果 = await 静态生成.同步文章Markdown(*参数, {"post": 文章}, [])
            self.assertFalse(any(结果.values()))
            self.assertEqual(正文路径.stat().st_mtime_ns, 修改前时间)
            客户端.get.assert_not_awaited()

            文章["content"] = "更新后的公开版本"
            await 静态生成.同步文章Markdown(*参数, {"post": 文章}, ["post"])
            self.assertIn("更新后的公开版本", 正文路径.read_text(encoding="utf-8"))
            正文路径.unlink()
            结果 = await 静态生成.同步文章Markdown(*参数, {"post": 文章}, [])
            self.assertEqual(结果["markdown_generated"], 1)
            索引路径.unlink()
            结果 = await 静态生成.同步文章Markdown(*参数, {"post": 文章}, [])
            self.assertTrue(结果["llms_updated"])

            结果 = await 静态生成.同步文章Markdown(*参数, {}, [])
            self.assertEqual(结果["markdown_removed"], 1)
            self.assertFalse(正文路径.exists())
            self.assertNotIn("post.md", 索引路径.read_text(encoding="utf-8"))

    async def test_读取失败保留重试机会并清理已失去权限的正文(self):
        for 状态 in (404, 403, 500):
            with self.subTest(状态=状态), tempfile.TemporaryDirectory() as 临时目录:
                目录 = Path(临时目录)
                正文路径 = 静态生成.文章Markdown路径("post", 目录)
                正文路径.parent.mkdir()
                正文路径.write_text("旧正文", encoding="utf-8")
                客户端 = AsyncMock()
                客户端.get.return_value = AsyncMock(status=状态, ok=False)
                with self.assertRaisesRegex(RuntimeError, f"HTTP {状态}"):
                    await 静态生成.同步文章Markdown(
                        客户端,
                        目录,
                        "https://example.test",
                        "http://api.test",
                        {"post": {"slug": "post"}},
                        ["post"],
                    )
                self.assertEqual(正文路径.exists(), 状态 == 500)
                self.assertFalse((目录 / "llms.txt").exists())

    async def test_并发发布版本变化时中断生成(self):
        with tempfile.TemporaryDirectory() as 临时目录:
            客户端 = AsyncMock()
            客户端.get.return_value = AsyncMock(status=200, ok=True)
            客户端.get.return_value.json.return_value = {
                "slug": "post",
                "status": "public",
                "last_edited_at": "new",
            }
            with self.assertRaisesRegex(RuntimeError, "发布版本发生变化"):
                await 静态生成.同步文章Markdown(
                    客户端,
                    Path(临时目录),
                    "https://example.test",
                    "http://api.test",
                    {"post": {"last_edited_at": "old"}},
                    ["post"],
                )


class OG图测试(unittest.TestCase):
    def test_OG图路径拒绝目录穿越(self):
        with tempfile.TemporaryDirectory() as 临时目录:
            目录 = Path(临时目录)
            self.assertEqual(静态生成.OG图路径("hello", 目录), 目录.resolve() / "og" / "hello.png")
            for 无效slug in ("", "../escape", "/absolute", "a/../../escape"):
                with self.subTest(slug=无效slug), self.assertRaises(ValueError):
                    静态生成.OG图路径(无效slug, 目录)

    def test_删除文章OG图同时清理空目录(self):
        with tempfile.TemporaryDirectory() as 临时目录:
            目录 = Path(临时目录)
            图片 = 静态生成.OG图路径("nested/post", 目录)
            图片.parent.mkdir(parents=True)
            图片.write_bytes(b"png")
            self.assertTrue(静态生成.删除文章OG图("nested/post", 目录))
            self.assertFalse(图片.exists())
            self.assertFalse(图片.parent.exists())
            self.assertTrue((目录 / "og").exists())
            self.assertFalse(静态生成.删除文章OG图("nested/post", 目录))

    def test_清理过期OG图只保留有效文章(self):
        with tempfile.TemporaryDirectory() as 临时目录:
            目录 = Path(临时目录)
            有效 = 静态生成.OG图路径("keep", 目录)
            有效.parent.mkdir(parents=True)
            有效.write_bytes(b"keep")
            过期 = 目录 / "og" / "stale.png"
            过期.write_bytes(b"stale")
            嵌套过期 = 目录 / "og" / "old" / "nested.png"
            嵌套过期.parent.mkdir()
            嵌套过期.write_bytes(b"stale")

            已清理 = 静态生成.清理过期OG图(目录, {"keep"})

            self.assertEqual(len(已清理), 2)
            self.assertTrue(有效.exists())
            self.assertFalse(过期.exists())
            self.assertFalse(嵌套过期.exists())
            self.assertFalse(嵌套过期.parent.exists())

    def test_组装页面元数据包含文章OG图与Twitter卡片(self):
        文章 = {
            "slug": "中文 空格",
            "title": "夜间写作的灯光与节奏",
            "excerpt": "关于专注、灯光和写作环境的小记。",
            "published_at": "2026-11-10T05:54:03.355917Z",
            "last_edited_at": "2026-11-11T01:00:00Z",
            "category": {"name": "随笔"},
        }
        标题, 条目 = 静态生成.组装页面元数据("/blog/中文 空格", 文章, "https://example.test")
        索引 = {(标签, 属性, 键): 值 for 标签, 属性, 键, 值 in 条目}

        self.assertEqual(标题, "夜间写作的灯光与节奏 · FeatherNest")
        self.assertEqual(索引[("meta", "property", "og:type")], "article")
        self.assertEqual(索引[("meta", "property", "og:image:width")], "1200")
        self.assertEqual(索引[("meta", "property", "og:image:height")], "630")
        self.assertEqual(
            索引[("meta", "property", "og:image")],
            "https://example.test/og/%E4%B8%AD%E6%96%87%20%E7%A9%BA%E6%A0%BC.png",
        )
        self.assertEqual(索引[("meta", "name", "twitter:card")], "summary_large_image")
        self.assertEqual(索引[("meta", "name", "twitter:image")], 索引[("meta", "property", "og:image")])
        self.assertEqual(索引[("meta", "property", "article:published_time")], 文章["published_at"])
        self.assertEqual(索引[("link", "rel", "canonical")], "https://example.test/blog/中文 空格")

    def test_组装页面元数据_非文章页使用站点默认图(self):
        标题, 条目 = 静态生成.组装页面元数据("/", None, "https://example.test")
        索引 = {(标签, 属性, 键): 值 for 标签, 属性, 键, 值 in 条目}

        self.assertEqual(标题, "FeatherNest")
        self.assertEqual(索引[("meta", "property", "og:type")], "website")
        self.assertEqual(索引[("meta", "property", "og:image")], "https://example.test/og-default.png")
        self.assertEqual(索引[("meta", "property", "og:url")], "https://example.test/blog")
        self.assertNotIn(("meta", "property", "article:published_time"), 索引)

    def test_构建OG图任务整理文章字段并去重(self):
        with tempfile.TemporaryDirectory() as 临时目录:
            目录 = Path(临时目录)
            映射 = {
                "post-1": {
                    "slug": "post-1",
                    "title": "标题",
                    "excerpt": "摘要",
                    "category": {"name": "分类"},
                    "published_at": "2026-11-10T05:54:03Z",
                }
            }
            任务 = 静态生成.构建OG图任务(["post-1", "post-1", "missing"], 映射, 目录, "https://www.example.test")

            self.assertEqual(len(任务["articles"]), 1)
            self.assertEqual(任务["articles"][0]["category"], "分类")
            self.assertEqual(任务["articles"][0]["output"], str(静态生成.OG图路径("post-1", 目录)))
            self.assertEqual(任务["site"]["host"], "www.example.test")
            self.assertEqual(任务["site"]["author"], "FeatherNest")
            self.assertEqual(任务["site"]["output"], str(目录.resolve() / "og-default.png"))

    def test_Takumi真实生成分享图(self):
        with tempfile.TemporaryDirectory() as 临时目录:
            目录 = Path(临时目录)
            映射 = {
                "og-test": {
                    "slug": "og-test",
                    "title": "夜间写作的灯光与节奏",
                    "excerpt": "关于专注、灯光和写作环境的小记。",
                    "category": {"name": "随笔"},
                    "published_at": "2026-11-10T05:54:03.355917Z",
                }
            }
            任务 = 静态生成.构建OG图任务(["og-test"], 映射, 目录, "https://www.example.test")
            self.assertEqual(asyncio.run(静态生成.生成OG图(任务)), 2)

            文章图 = 静态生成.OG图路径("og-test", 目录).read_bytes()
            站点图 = (目录 / "og-default.png").read_bytes()
            for 图片 in (文章图, 站点图):
                self.assertEqual(图片[:8], b"\x89PNG\r\n\x1a\n")
                self.assertEqual(int.from_bytes(图片[16:20], "big"), 1200)
                self.assertEqual(int.from_bytes(图片[20:24], "big"), 630)


if __name__ == "__main__":
    unittest.main()
