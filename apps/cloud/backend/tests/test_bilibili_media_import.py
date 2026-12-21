"""B站追番导入与合并规则测试。"""

from __future__ import annotations

from datetime import date
from types import SimpleNamespace
from typing import Any, cast
import unittest
from uuid import uuid4

import httpx
from pydantic import ValidationError

from app.integrations.media_sources.bilibili import (
    B站追番接口错误,
    获取B站追番列表,
    映射B站追番条目,
)
from app.modules.media.import_schemas import (
    B站追番同步请求,
    外部导入草稿,
)
from app.modules.media.import_service import (
    建立本地同名索引,
    合并外部候选到条目,
    查找同名作品,
)
from app.modules.media.models import 文娱条目


def 构造B站条目(**overrides: Any) -> dict[str, Any]:
    """构造接近 B站真实返回的追番条目。"""
    item: dict[str, Any] = {
        "season_id": 45969,
        "media_id": 21082961,
        "season_type": 4,
        "season_type_name": "国创",
        "title": "牧神记",
        "cover": "http://i0.hdslb.com/bfs/bangumi/image/cover.jpg",
        "summary": "主角秦牧的成长故事。",
        "evaluate": "这是截断版简介...",
        "styles": ["小说改", "热血", "玄幻", "战斗"],
        "publish": {"release_date": "2024-10-27"},
        "follow_status": 2,
        "rating": {"score": 9.6, "count": 28956},
        "progress": "",
    }
    item.update(overrides)
    return item


class B站追番映射测试(unittest.TestCase):
    """B站字段映射纯逻辑测试。"""

    def test_追番条目映射到统一草稿且不导入外部评分(self) -> None:
        mapped = 映射B站追番条目(构造B站条目())

        self.assertIsNotNone(mapped)
        assert mapped is not None
        draft = mapped.草稿
        self.assertEqual(draft.provider, "bilibili")
        self.assertEqual(draft.external_id, "45969")
        self.assertEqual(draft.title, "牧神记")
        self.assertEqual(draft.media_type, "anime")
        self.assertEqual(draft.suggested_status, "doing")
        self.assertEqual(draft.summary, "主角秦牧的成长故事。")
        self.assertEqual(draft.genres, ["小说改", "热血", "玄幻", "战斗"])
        self.assertEqual(draft.release_date, date(2024, 10, 27))
        self.assertEqual(
            draft.cover_url,
            "https://i0.hdslb.com/bfs/bangumi/image/cover.jpg",
        )
        self.assertEqual(
            draft.external_url,
            "https://www.bilibili.com/bangumi/play/ss45969",
        )
        self.assertNotIn("rating", draft.model_dump())
        self.assertEqual(mapped.原始数据["follow_status"], 2)

    def test_追番状态映射到内部状态(self) -> None:
        for follow_status, expected in ((1, "planned"), (2, "doing"), (3, "done"), (0, "planned")):
            with self.subTest(follow_status=follow_status):
                mapped = 映射B站追番条目(构造B站条目(follow_status=follow_status))
                self.assertIsNotNone(mapped)
                assert mapped is not None
                self.assertEqual(mapped.草稿.suggested_status, expected)

    def test_B站分类映射到文娱主分类(self) -> None:
        expected_types = {
            1: "anime",
            2: "movie",
            3: "tv",
            4: "anime",
            5: "tv",
            7: "music",
            999: "other",
        }
        for season_type, expected in expected_types.items():
            with self.subTest(season_type=season_type):
                mapped = 映射B站追番条目(构造B站条目(season_type=season_type))
                self.assertIsNotNone(mapped)
                assert mapped is not None
                self.assertEqual(mapped.草稿.media_type, expected)

    def test_简介缺失时回退到evaluate并跳过无效条目(self) -> None:
        mapped = 映射B站追番条目(构造B站条目(summary="", evaluate="回退简介"))
        self.assertIsNotNone(mapped)
        assert mapped is not None
        self.assertEqual(mapped.草稿.summary, "回退简介")
        self.assertIsNone(映射B站追番条目(构造B站条目(title="")))
        self.assertIsNone(映射B站追番条目(构造B站条目(season_id=None)))

    def test_UID与追番类型请求校验(self) -> None:
        with self.assertRaises(ValidationError):
            B站追番同步请求(uid="abc")
        with self.assertRaises(ValidationError):
            B站追番同步请求(uid="123", include_anime=False, include_drama=False)
        body = B站追番同步请求(uid=" 12345 ")
        self.assertEqual(body.uid, "12345")


class B站追番分页测试(unittest.IsolatedAsyncioTestCase):
    """B站分页读取与错误处理测试。"""

    async def test_追番追剧分页聚合与参数正确(self) -> None:
        requests: list[dict[str, str]] = []
        总数 = {1: 65, 2: 2}

        def handler(request: httpx.Request) -> httpx.Response:
            params = dict(request.url.params)
            requests.append(params)
            kind = int(params["type"])
            page = int(params["pn"])
            total = 总数[kind]
            start = (page - 1) * 30
            count = min(30, max(total - start, 0))
            items = [
                构造B站条目(
                    season_id=kind * 100000 + start + index,
                    title=f"条目-{kind}-{start + index}",
                )
                for index in range(count)
            ]
            return httpx.Response(200, json={"code": 0, "data": {"total": total, "list": items}})

        transport = httpx.MockTransport(handler)
        async with httpx.AsyncClient(transport=transport) as client:
            records = await 获取B站追番列表(client, "12345", 并发数=2)

        self.assertEqual(len(records), 67)
        self.assertEqual(len({record.草稿.external_id for record in records}), 67)
        self.assertEqual(sorted(request["ps"] for request in requests), ["30"] * 4)
        self.assertTrue(all(request["vmid"] == "12345" for request in requests))
        self.assertEqual(
            sorted((request["type"], request["pn"]) for request in requests),
            [("1", "1"), ("1", "2"), ("1", "3"), ("2", "1")],
        )

    async def test_只选追番时不请求追剧(self) -> None:
        seen_types: set[str] = set()

        def handler(request: httpx.Request) -> httpx.Response:
            seen_types.add(request.url.params["type"])
            return httpx.Response(
                200,
                json={
                    "code": 0,
                    "data": {"total": 1, "list": [构造B站条目(season_id=101)]},
                },
            )

        async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
            records = await 获取B站追番列表(client, "12345", include_drama=False)

        self.assertEqual(seen_types, {"1"})
        self.assertEqual(len(records), 1)

    async def test_后续页返回错误码会抛出接口错误(self) -> None:
        def handler(request: httpx.Request) -> httpx.Response:
            if request.url.params["pn"] == "2":
                return httpx.Response(200, json={"code": -352, "message": "风控校验失败"})
            return httpx.Response(
                200,
                json={
                    "code": 0,
                    "data": {"total": 31, "list": [构造B站条目(season_id=101)]},
                },
            )

        async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
            with self.assertRaises(B站追番接口错误) as raised:
                await 获取B站追番列表(client, "12345", include_drama=False)

        self.assertIn("风控校验失败", str(raised.exception))


class 自动合并规则测试(unittest.TestCase):
    """自动合并与同名候选规则测试。"""

    def test_自动合并只补空字段并保留用户评分和状态(self) -> None:
        item = SimpleNamespace(
            title="我命名的标题",
            original_title=None,
            creator="",
            summary="我的个人评价",
            release_date=None,
            genres=[],
            tags=["已有标签"],
            status="done",
            rating=14,
            personal_tags=["神作"],
            is_visible=False,
        )
        candidate = 外部导入草稿(
            provider="bilibili",
            external_id="45969",
            title="B站标题",
            original_title="原名",
            creator="制作组",
            media_type="anime",
            suggested_status="doing",
            summary="B站简介",
            genres=["热血", "奇幻"],
            tags=["B站标签"],
            release_date=date(2024, 10, 27),
        )

        changed = 合并外部候选到条目(cast(文娱条目, item), candidate)

        self.assertEqual(changed, ["original_title", "creator", "release_date", "genres"])
        self.assertEqual(item.original_title, "原名")
        self.assertEqual(item.creator, "制作组")
        self.assertEqual(item.summary, "我的个人评价")
        self.assertEqual(item.tags, ["已有标签"])
        self.assertEqual(item.release_date, date(2024, 10, 27))
        self.assertEqual(item.genres, ["热血", "奇幻"])
        self.assertEqual(item.title, "我命名的标题")
        self.assertEqual(item.status, "done")
        self.assertEqual(item.rating, 14)
        self.assertEqual(item.personal_tags, ["神作"])
        self.assertFalse(item.is_visible)

    def test_同名索引规范化空白与大小写并排除已绑定作品(self) -> None:
        first_id, second_id = uuid4(), uuid4()
        first = SimpleNamespace(
            id=first_id,
            title="  My   Hero ",
            original_title="我的英雄",
            media_type="anime",
            status="doing",
        )
        second = SimpleNamespace(
            id=second_id,
            title="Another",
            original_title=None,
            media_type="anime",
            status="planned",
        )
        index = 建立本地同名索引(
            [cast(文娱条目, first), cast(文娱条目, second)],
            排除作品ID={second_id},
        )
        candidate = 外部导入草稿(
            provider="bilibili",
            external_id="1",
            title="my hero",
            media_type="anime",
        )

        matches = 查找同名作品(index, candidate)

        self.assertEqual([match.media_id for match in matches], [first_id])
        self.assertEqual(matches[0].title, "  My   Hero ")
        self.assertEqual(查找同名作品(index, candidate.model_copy(update={"title": "another"})), [])


if __name__ == "__main__":
    unittest.main()

