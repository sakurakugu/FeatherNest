"""评论服务纯逻辑测试。

覆盖评论挂载规则、反垃圾校验、状态可见性、头像生成与系统设置默认值，
均不依赖数据库与 Redis。
"""

from __future__ import annotations

import hashlib
import unittest
from datetime import datetime, timezone
from uuid import uuid4

from fastapi import HTTPException
from pydantic import ValidationError

from app.modules.comments.models import 评论状态
from app.modules.comments.service import (
    允许的评论状态,
    规范化评论正文,
    解析审核设置,
    解析评论状态,
    计算内容哈希,
    计算回复挂载,
    计算评论额度窗口,
    评论对访客可见,
    评论额度已用完,
    读取游客评论是否需审核,
    生成评论头像,
    统计内容链接数量,
    校验评论内容,
    校验评论昵称,
)
from app.modules.system.models import (
    SYSTEM_SETTING_COMMENTS_REQUIRE_APPROVAL,
    SYSTEM_SETTING_SITE_AUTHOR,
    系统设置,
)
from app.modules.system.schemas import 公开系统设置信息, 系统设置信息, 系统设置更新
from app.modules.system.service import 读取站点作者名


class 评论挂载规则测试(unittest.TestCase):
    """两级嵌套回复的挂载规则。"""

    def test_回复一级评论时挂到该评论下(self) -> None:
        一级评论ID = uuid4()

        挂载父ID, 回复目标ID = 计算回复挂载(
            被回复评论ID=一级评论ID,
            被回复评论父ID=None,
        )

        self.assertEqual(挂载父ID, 一级评论ID)
        self.assertEqual(回复目标ID, 一级评论ID)

    def test_回复的回复归到同一一级评论下(self) -> None:
        一级评论ID = uuid4()
        回复ID = uuid4()

        挂载父ID, 回复目标ID = 计算回复挂载(
            被回复评论ID=回复ID,
            被回复评论父ID=一级评论ID,
        )

        self.assertEqual(挂载父ID, 一级评论ID)
        self.assertEqual(回复目标ID, 回复ID)


class 评论头像测试(unittest.TestCase):
    """Gravatar 头像生成。"""

    def test_无邮箱时不生成头像(self) -> None:
        self.assertIsNone(生成评论头像(None))
        self.assertIsNone(生成评论头像(""))
        self.assertIsNone(生成评论头像("   "))

    def test_邮箱生成_gravatar_地址(self) -> None:
        邮箱哈希 = hashlib.md5(b"test@example.com").hexdigest()

        self.assertEqual(
            生成评论头像(" Test@Example.COM "),
            f"https://www.gravatar.com/avatar/{邮箱哈希}?d=identicon&s=80",
        )


class 评论反垃圾测试(unittest.TestCase):
    """评论内容、昵称与链接数量校验。"""

    def test_统计内容链接数量(self) -> None:
        self.assertEqual(统计内容链接数量("普通内容"), 0)
        self.assertEqual(统计内容链接数量("http://a.com 和 https://b.com"), 2)
        self.assertEqual(统计内容链接数量("HTTPS://A.COM"), 1)

    def test_内容为空被拒绝(self) -> None:
        for value in ("", "   ", "\n\t"):
            with self.subTest(value=value):
                with self.assertRaises(HTTPException) as 上下文:
                    规范化评论正文(value)
                self.assertEqual(上下文.exception.status_code, 422)

    def test_内容超长被拒绝(self) -> None:
        with self.assertRaises(HTTPException) as 上下文:
            规范化评论正文("字" * 2001)
        self.assertEqual(上下文.exception.status_code, 422)

    def test_内容链接超过三个被拒绝(self) -> None:
        with self.assertRaises(HTTPException) as 上下文:
            校验评论内容("http://a.com http://b.com http://c.com http://d.com")
        self.assertEqual(上下文.exception.status_code, 422)

    def test_内容链接不超过三个可用(self) -> None:
        内容 = "http://a.com http://b.com http://c.com"
        self.assertEqual(校验评论内容(f"  {内容}  "), 内容)

    def test_昵称校验(self) -> None:
        self.assertEqual(校验评论昵称(" 小明 "), "小明")

        for value in (None, "", "   ", "字" * 31, "http://x.com", "HTTPS://x.com", "www.x.com"):
            with self.subTest(value=value):
                with self.assertRaises(HTTPException) as 上下文:
                    校验评论昵称(value)
                self.assertEqual(上下文.exception.status_code, 422)

    def test_内容哈希稳定且可用于去重(self) -> None:
        self.assertEqual(计算内容哈希("你好"), hashlib.sha256("你好".encode()).hexdigest())
        self.assertEqual(计算内容哈希("你好"), 计算内容哈希("你好"))
        self.assertNotEqual(计算内容哈希("你好"), 计算内容哈希("你好！"))


class 评论额度测试(unittest.TestCase):
    """提交额度的固定窗口计算与判定。"""

    def test_额度未用完(self) -> None:
        self.assertFalse(评论额度已用完(分钟计数=2, 小时计数=19))

    def test_分钟额度用完(self) -> None:
        self.assertTrue(评论额度已用完(分钟计数=3, 小时计数=3))

    def test_小时额度用完(self) -> None:
        self.assertTrue(评论额度已用完(分钟计数=0, 小时计数=20))

    def test_同一窗口内键稳定且剩余时间正确(self) -> None:
        时间 = datetime(2026, 11, 29, 12, 0, 30, tzinfo=timezone.utc)
        窗口 = 计算评论额度窗口("1.2.3.4", 时间)

        self.assertEqual(窗口.分钟剩余, 30)
        self.assertEqual(窗口.小时剩余, 3570)
        self.assertEqual(窗口.分钟键, 计算评论额度窗口("1.2.3.4", 时间.replace(second=45)).分钟键)
        self.assertNotEqual(
            窗口.分钟键,
            计算评论额度窗口("1.2.3.4", 时间.replace(minute=1)).分钟键,
        )
        self.assertEqual(
            窗口.小时键,
            计算评论额度窗口("1.2.3.4", 时间.replace(minute=59)).小时键,
        )
        self.assertNotEqual(窗口.分钟键, 计算评论额度窗口("5.6.7.8", 时间).分钟键)


class 评论状态判断测试(unittest.TestCase):
    """评论状态解析与访客可见性。"""

    def test_访客只能看到已通过评论(self) -> None:
        self.assertTrue(
            评论对访客可见(状态=评论状态.approved, 是否站长=False, 包含待审核=False)
        )
        self.assertFalse(
            评论对访客可见(状态=评论状态.pending, 是否站长=False, 包含待审核=False)
        )
        self.assertFalse(
            评论对访客可见(状态=评论状态.pending, 是否站长=False, 包含待审核=True)
        )
        self.assertFalse(
            评论对访客可见(状态=评论状态.rejected, 是否站长=True, 包含待审核=True)
        )

    def test_站长可选包含待审核评论(self) -> None:
        self.assertTrue(
            评论对访客可见(状态=评论状态.pending, 是否站长=True, 包含待审核=True)
        )
        self.assertFalse(
            评论对访客可见(状态=评论状态.pending, 是否站长=True, 包含待审核=False)
        )

    def test_允许的状态集合(self) -> None:
        self.assertEqual(
            允许的评论状态(是否站长=False, 包含待审核=True),
            (评论状态.approved,),
        )
        self.assertEqual(
            允许的评论状态(是否站长=True, 包含待审核=False),
            (评论状态.approved,),
        )
        self.assertEqual(
            允许的评论状态(是否站长=True, 包含待审核=True),
            (评论状态.approved, 评论状态.pending),
        )

    def test_解析评论状态(self) -> None:
        self.assertIs(解析评论状态("approved"), 评论状态.approved)
        with self.assertRaises(HTTPException) as 上下文:
            解析评论状态("unknown")
        self.assertEqual(上下文.exception.status_code, 400)


class 评论审核设置测试(unittest.IsolatedAsyncioTestCase):
    """游客评论审核开关的读取与默认值。"""

    class 假数据库:
        """仅提供读取系统设置所需 get 方法的数据库桩。"""

        def __init__(self, 返回值: 系统设置 | None) -> None:
            self._返回值 = 返回值

        async def get(self, model: object, key: str) -> 系统设置 | None:
            return self._返回值

    def test_无记录时默认需要审核(self) -> None:
        self.assertTrue(解析审核设置(None))
        self.assertTrue(解析审核设置(系统设置(key=SYSTEM_SETTING_COMMENTS_REQUIRE_APPROVAL)))

    def test_已配置时按配置值(self) -> None:
        self.assertFalse(
            解析审核设置(系统设置(key=SYSTEM_SETTING_COMMENTS_REQUIRE_APPROVAL, bool_value=False))
        )
        self.assertTrue(
            解析审核设置(系统设置(key=SYSTEM_SETTING_COMMENTS_REQUIRE_APPROVAL, bool_value=True))
        )

    async def test_读取审核设置默认开启(self) -> None:
        self.assertTrue(await 读取游客评论是否需审核(self.假数据库(None)))  # type: ignore[arg-type]

    async def test_读取审核设置按配置关闭(self) -> None:
        设置 = 系统设置(key=SYSTEM_SETTING_COMMENTS_REQUIRE_APPROVAL, bool_value=False)
        self.assertFalse(await 读取游客评论是否需审核(self.假数据库(设置)))  # type: ignore[arg-type]

    def test_系统设置_schema_默认值(self) -> None:
        self.assertTrue(系统设置信息().comments_require_approval)
        self.assertIsNone(系统设置更新().comments_require_approval)
        # 公开设置接口不能暴露审核开关。
        self.assertNotIn("comments_require_approval", 公开系统设置信息.model_fields)

    def test_站点作者名设置默认值与校验(self) -> None:
        self.assertEqual(系统设置信息().site_author, "Sakurakugu")
        self.assertEqual(公开系统设置信息().site_author, "Sakurakugu")
        self.assertEqual(系统设置更新(site_author="  小羽  ").site_author, "小羽")
        self.assertIsNone(系统设置更新().site_author)
        with self.assertRaises(ValidationError):
            系统设置更新(site_author="   ")

    async def test_读取站点作者名默认值与配置值(self) -> None:
        self.assertEqual(await 读取站点作者名(self.假数据库(None)), "Sakurakugu")  # type: ignore[arg-type]
        配置 = 系统设置(key=SYSTEM_SETTING_SITE_AUTHOR, str_value="  小羽  ")
        self.assertEqual(await 读取站点作者名(self.假数据库(配置)), "小羽")  # type: ignore[arg-type]


if __name__ == "__main__":
    unittest.main()
