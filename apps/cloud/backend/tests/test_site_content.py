"""站点运营内容服务与校验测试。"""

from __future__ import annotations

from datetime import datetime, timezone
import unittest
from unittest.mock import AsyncMock

from pydantic import ValidationError

from app.modules.site.defaults import 默认站点内容数据, 默认站点描述, 默认站点标题
from app.modules.site.models import 站点内容
from app.modules.site.schemas import 公开站点内容, 站点运营内容
from app.modules.system.models import DEFAULT_SITE_AUTHOR
from app.modules.site.service import (
    默认站点内容,
    读取公开站点内容,
    读取站点内容含更新时间,
    更新站点内容,
)
from app.shared.kernel.config import settings


class 站点内容测试(unittest.IsolatedAsyncioTestCase):
    """站点运营内容的读取、保存与校验。"""

    async def test_未配置时使用默认内容(self) -> None:
        db = AsyncMock()
        db.get.return_value = None

        content, _ = await 读取站点内容含更新时间(db)

        self.assertEqual(content.title, 默认站点标题)
        self.assertEqual(content.title, "FeatherNest")
        self.assertEqual(content.description, 默认站点描述)
        self.assertEqual(content.description, "")
        self.assertEqual(content.footer.icp, "")
        self.assertEqual(content.footer.beian_list, [])
        self.assertEqual(content.profile.avatar, "")
        self.assertEqual(content.profile.email, "")
        self.assertEqual(content.profile.links, [])
        self.assertEqual(content.bookmarks.groups, [])
        self.assertEqual(content.projects.items, [])
        self.assertEqual(content.license.name, "CC BY-NC-SA 4.0")

    async def test_读取已保存内容(self) -> None:
        db = AsyncMock()
        row = 站点内容(
            id=1,
            content=默认站点内容数据(),
            updated_at=datetime(2026, 1, 2, tzinfo=timezone.utc),
        )
        db.get.return_value = row

        content, updated_at = await 读取站点内容含更新时间(db)

        self.assertEqual(content.title, 默认站点标题)
        self.assertEqual(updated_at.year, 2026)

    async def test_更新站点内容写入单行并提交(self) -> None:
        db = AsyncMock()
        db.get.return_value = None
        body = 默认站点内容()
        body.title = "新的站点标题"

        await 更新站点内容(db, body)

        db.add.assert_called_once()
        db.commit.assert_awaited_once()
        row = db.add.call_args.args[0]
        self.assertEqual(row.id, 1)
        self.assertEqual(row.content["title"], "新的站点标题")

    async def test_更新已有站点内容(self) -> None:
        db = AsyncMock()
        row = 站点内容(
            id=1,
            content=默认站点内容数据(),
            updated_at=datetime(2026, 1, 1, tzinfo=timezone.utc),
        )
        db.get.return_value = row
        body = 默认站点内容()
        body.description = "新的描述"

        await 更新站点内容(db, body)

        db.add.assert_not_called()
        self.assertEqual(row.content["description"], "新的描述")
        db.commit.assert_awaited_once()

    async def test_公开内容附带作者与站点地址(self) -> None:
        db = AsyncMock()
        # 第一次读取站点内容、第二次读取站点作者名，均未配置。
        db.get.side_effect = [None, None]

        payload, _ = await 读取公开站点内容(db)

        self.assertEqual(payload.title, 默认站点标题)
        self.assertEqual(payload.author, DEFAULT_SITE_AUTHOR)
        self.assertEqual(payload.author, "FeatherNest")
        self.assertEqual(payload.site_url, settings.SITE_URL.rstrip("/"))

    def test_校验分组与项目标识唯一(self) -> None:
        data = 默认站点内容数据()
        group = {"id": "dup-group", "name": "重复分组"}
        data["bookmarks"]["groups"] = [dict(group), dict(group)]
        with self.assertRaises(ValidationError):
            站点运营内容.model_validate(data)

        data = 默认站点内容数据()
        project = {"id": "dup-project", "title": "重复项目"}
        data["projects"]["items"] = [dict(project), dict(project)]
        with self.assertRaises(ValidationError):
            站点运营内容.model_validate(data)

    def test_校验首次运行时间与空标题(self) -> None:
        data = 默认站点内容数据()
        data["footer"]["started_at"] = "不是时间"
        with self.assertRaises(ValidationError):
            站点运营内容.model_validate(data)

        data = 默认站点内容数据()
        data["title"] = ""
        with self.assertRaises(ValidationError):
            站点运营内容.model_validate(data)

    def test_公开内容包含横幅与页脚字段(self) -> None:
        content = 默认站点内容()
        payload = 公开站点内容(
            **content.model_dump(), author="作者", site_url="https://example.test"
        )

        dumped = payload.model_dump()

        self.assertEqual(dumped["banner"]["title"], "Hello, 你们好呀!")
        self.assertEqual(dumped["footer"]["started_at"], "")
        self.assertEqual(dumped["projects"]["items"], [])
