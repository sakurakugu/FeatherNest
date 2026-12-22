"""WebDAV 协议工具测试。"""

from __future__ import annotations

import base64
import unittest
import xml.etree.ElementTree as ET
from datetime import datetime, timezone
from types import SimpleNamespace

from app.modules.auth.device_models import 设备会话范围, 设备会话类型
from app.modules.auth.device_service import 构建设备会话过期天数
from app.modules.webdav.auth import 解析Basic认证
from app.modules.webdav.service import WebDAV根
from app.modules.webdav.protocol import (
    WebDAV锁管理器,
    WebDAV路径错误,
    IfMatch通过,
    IfNoneMatch通过,
    字节范围错误,
    构建Href,
    构建资源响应,
    构建路径片段,
    文件记录ETag,
    解析字节范围,
    解析目标路径,
    解析锁请求体,
)


def build_request(headers: dict[str, str] | None = None) -> SimpleNamespace:
    """构造带 headers 的最小请求对象。"""
    return SimpleNamespace(headers=headers or {})


class WebDAV协议工具测试(unittest.TestCase):
    """WebDAV 纯逻辑单元测试。"""

    def test_Basic认证解析用户名与含冒号密码(self) -> None:
        encoded = base64.b64encode(b"owner:pass:word").decode("utf-8")
        self.assertEqual(解析Basic认证(f"Basic {encoded}"), ("owner", "pass:word"))
        self.assertIsNone(解析Basic认证("Bearer token"))
        self.assertIsNone(解析Basic认证("Basic !!!"))

    def test_路径片段会规范化并拒绝危险片段(self) -> None:
        self.assertEqual(构建路径片段("资料库/子目录/文件.txt"), ("资料库", "子目录", "文件.txt"))
        self.assertEqual(构建路径片段("/"), ())
        self.assertEqual(构建路径片段("a//b"), ("a", "b"))
        with self.assertRaises(WebDAV路径错误):
            构建路径片段("../secret")
        with self.assertRaises(WebDAV路径错误):
            构建路径片段("a\\b")

    def test_子域前缀决定_href_与目标路径解析(self) -> None:
        request = build_request({"x-forwarded-prefix": "/"})
        self.assertEqual(构建Href(request, (), is_collection=True), "/")
        self.assertEqual(
            构建Href(request, ("资料库", "a b.txt"), is_collection=False),
            "/%E8%B5%84%E6%96%99%E5%BA%93/a%20b.txt",
        )
        self.assertEqual(
            解析目标路径(request, "https://dav.sakurakugu.com/%E8%B5%84%E6%96%99%E5%BA%93/a"),
            ("资料库", "a"),
        )

        default_request = build_request()
        self.assertEqual(构建Href(default_request, (), is_collection=True), "/dav/")
        self.assertEqual(
            解析目标路径(default_request, "https://www.sakurakugu.com/dav/a/b"),
            ("a", "b"),
        )
        with self.assertRaises(WebDAV路径错误):
            解析目标路径(default_request, "https://www.sakurakugu.com/other/a")

    def test_字节范围解析支持闭区间与后缀(self) -> None:
        range_value = 解析字节范围("bytes=0-9", 100)
        assert range_value is not None
        self.assertEqual((range_value.start, range_value.end, range_value.length), (0, 9, 10))
        suffix_value = 解析字节范围("bytes=-10", 100)
        assert suffix_value is not None
        self.assertEqual((suffix_value.start, suffix_value.end), (90, 99))
        with self.assertRaises(字节范围错误):
            解析字节范围("bytes=200-300", 100)
        with self.assertRaises(字节范围错误):
            解析字节范围("bytes=0-1,2-3", 100)

    def test_ETag条件头比较忽略弱标签(self) -> None:
        record = SimpleNamespace(
            storage_key="owner/files/a.txt",
            size=12,
            mime_type="text/plain",
            updated_at=datetime(2026, 12, 24, 8, 0, tzinfo=timezone.utc),
            created_at=datetime(2026, 12, 24, 7, 0, tzinfo=timezone.utc),
        )
        etag = 文件记录ETag(record)
        self.assertTrue(IfMatch通过(etag, etag))
        self.assertTrue(IfMatch通过(f"W/{etag}", etag))
        self.assertFalse(IfMatch通过('"other"', etag))
        self.assertFalse(IfNoneMatch通过(etag, etag))
        self.assertTrue(IfNoneMatch通过('"other"', etag))
        self.assertTrue(IfNoneMatch通过("*", None))

    def test_WebDAV应用密码有效期单独设置(self) -> None:
        self.assertEqual(
            构建设备会话过期天数(设备会话类型.webdav, 设备会话范围.full_client),
            3650,
        )

    def test_入口文件夹两种路径方式的范围判定(self) -> None:
        folder = SimpleNamespace(id="folder-id", name="备份与同步")

        # 不暴露入口文件夹：入口文件夹本身就是根目录，FlClash 拼出的 /FlClash 在范围内。
        hidden = WebDAV根(folder=folder, exposed=False)
        self.assertTrue(hidden.在入口范围内(()))
        self.assertTrue(hidden.在入口范围内(("FlClash",)))
        self.assertTrue(hidden.是根路径(()))
        self.assertFalse(hidden.是根路径(("FlClash",)))

        # 暴露入口文件夹：根目录下第一层必须是入口文件夹名称本身。
        exposed = WebDAV根(folder=folder, exposed=True)
        self.assertTrue(exposed.在入口范围内(()))
        self.assertTrue(exposed.在入口范围内(("备份与同步", "FlClash")))
        self.assertFalse(exposed.在入口范围内(("FlClash",)))
        self.assertTrue(exposed.是根路径(()))
        self.assertTrue(exposed.是根路径(("备份与同步",)))
        self.assertFalse(exposed.是根路径(("备份与同步", "FlClash")))

        # 主账号不绑入口文件夹时，根目录为全部文件。
        global_root = WebDAV根()
        self.assertTrue(global_root.在入口范围内(("任意目录",)))
        self.assertTrue(global_root.是根路径(()))
        self.assertFalse(global_root.是根路径(("FlClash",)))

    def test_锁管理器处理冲突覆盖与刷新(self) -> None:
        manager = WebDAV锁管理器()
        lock = manager.创建锁(
            path=("资料库",),
            depth=None,
            scope="exclusive",
            owner="tester",
            timeout_seconds=60,
        )
        self.assertIsNotNone(manager.查找冲突(("资料库", "a.txt"), 0, "exclusive"))
        self.assertTrue(manager.覆盖路径的锁(("资料库", "a.txt")))
        self.assertFalse(manager.校验写权限(("资料库", "a.txt"), set()))
        self.assertTrue(manager.校验写权限(("资料库", "a.txt"), {lock.token}))
        refreshed = manager.刷新锁(lock.token, 120)
        assert refreshed is not None
        self.assertEqual(refreshed.timeout_seconds, 120)
        self.assertTrue(manager.释放锁(lock.token))
        self.assertTrue(manager.校验写权限(("资料库", "a.txt"), set()))

    def test_共享锁可以共存但穷举锁互斥(self) -> None:
        manager = WebDAV锁管理器()
        first = manager.创建锁(
            path=("a.txt",),
            depth=0,
            scope="shared",
            owner=None,
            timeout_seconds=60,
        )
        self.assertIsNone(manager.查找冲突(("a.txt",), 0, "shared"))
        self.assertIsNotNone(manager.查找冲突(("a.txt",), 0, "exclusive"))
        self.assertEqual(first.path, ("a.txt",))

    def test_锁请求体解析范围与所有者(self) -> None:
        body = b"""<D:lockinfo xmlns:D="DAV:">
        <D:lockscope><D:exclusive/></D:lockscope>
        <D:locktype><D:write/></D:locktype>
        <D:owner>tester</D:owner>
        </D:lockinfo>"""
        scope, owner, error = 解析锁请求体(body)
        self.assertEqual((scope, owner, error), ("exclusive", "tester", None))
        invalid_scope, _, invalid_error = 解析锁请求体(b"<D:lockinfo xmlns:D='DAV:' />")
        self.assertEqual(invalid_scope, "")
        self.assertIsNotNone(invalid_error)

    def test_资源响应包含集合标识与文件属性(self) -> None:
        folder_xml = 构建资源响应(
            "/dav/资料库/",
            displayname="资料库",
            is_collection=True,
        )
        self.assertTrue(any(element.tag.endswith("}collection") for element in folder_xml.iter()))
        file_xml = 构建资源响应(
            "/dav/a.txt",
            displayname="a.txt",
            is_collection=False,
            size=12,
            mime_type="text/plain",
            etag='"etag"',
        )
        text = ET.tostring(file_xml, encoding="unicode")
        self.assertIn("getcontentlength", text)
        self.assertIn('<D:getetag>"etag"</D:getetag>', text)
        self.assertIn("12", text)


if __name__ == "__main__":
    unittest.main()
