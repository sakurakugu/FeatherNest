"""在隔离的 PostgreSQL 模式中验证各模块名称排序与分页。"""

import os
import unittest
from datetime import datetime, timezone
from functools import partial
from uuid import uuid4

from sqlalchemy import literal, select
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine
from sqlalchemy.schema import CreateSchema, DropSchema

from app.modules.ai_chat.models import AI调用日志
from app.modules.ai_chat.service import 列出AI调用日志
from app.modules.announcements.models import Announcement
from app.modules.announcements.service import 列出公告
from app.modules.articles.models import 分类, 标签, 文章
from app.modules.articles.publication import 列出博客管理
from app.modules.articles.queries import 列出我的文章
from app.modules.bills.models import BillAccount, BillCategory, BillRecord
from app.modules.bills.queries import list_bill_records
from app.modules.comments.models import 评论
from app.modules.comments.service import 列出管理评论
from app.modules.friend_links.models import 友链
from app.modules.friend_links.service import 列出友链
from app.modules.materials.models import 资料, 资料标签
from app.modules.materials.service import 列出资料
from app.modules.media.models import 文娱条目
from app.modules.media.service import 列出文娱
from app.modules.scheduled_tasks.api import 运行历史
from app.modules.scheduled_tasks.models import 任务运行
from app.modules.todos.models import Todo
from app.modules.todos.service import list_todos
from app.modules.users.models import 用户
from app.shared.db import model_registry  # noqa: F401
from app.shared.db.session import Base
from app.shared.db.sorting import 中文自然排序


@unittest.skipUnless(os.getenv("FEATHERNEST_TEST_DATABASE_URL"), "需要 PostgreSQL 测试库")
class 中文自然排序测试(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.schema = "sort_test_" + uuid4().hex
        engine = create_async_engine(
            os.environ["FEATHERNEST_TEST_DATABASE_URL"],
            connect_args={"server_settings": {"search_path": f"{self.schema},public"}},
        )
        self.addAsyncCleanup(engine.dispose)
        self.engine = engine.execution_options(schema_translate_map={None: self.schema})
        async with self.engine.begin() as conn:
            await conn.execute(CreateSchema(self.schema))
            await conn.exec_driver_sql(
                "CREATE COLLATION file_name_zh (provider = icu, locale = 'zh-CN-u-kn-true-ks-level1', deterministic = false)"
            )
            await conn.run_sync(Base.metadata.create_all)
        self.addAsyncCleanup(self.清理模式)
        self.sessions = async_sessionmaker(self.engine, expire_on_commit=False)
        self.user = 用户(username="排序测试", password_hash="测试占位")
        self.expected = ["阿篇2", "阿篇10", "中篇10"]
        async with self.sessions() as db:
            db.add(self.user)
            for index, name in enumerate(reversed(self.expected)):
                db.add_all(
                    [
                        文章(
                            title=name,
                            slug=f"article-{index}",
                            category=分类(name=name, slug=f"category-{index}"),
                            tags=[标签(name=name, slug=f"tag-{index}")],
                        ),
                        资料(title=name, material_tags=[资料标签(name=name)]),
                        文娱条目(
                            title=name,
                            creator=name,
                            media_type="book",
                            status="done",
                            genres=[name],
                            tags=[name],
                            personal_tags=[name],
                        ),
                        Announcement(title=name, content="测试"),
                        友链(
                            name=name,
                            url=f"https://example.com/{index}",
                            category=name,
                            contact_name=name,
                        ),
                        评论(
                            nickname=name,
                            target_title=name,
                            target_path=f"/test/{index}",
                            content="测试",
                        ),
                        任务运行(task_name=name, trigger="manual", status="success", snapshot={}),
                        Todo(title=name),
                        AI调用日志(
                            model=name, api_format="responses", source="test", status="success"
                        ),
                    ]
                )
            await db.commit()

    async def 清理模式(self):
        async with self.engine.begin() as conn:
            await conn.execute(DropSchema(self.schema, cascade=True))

    async def 验证分页(self, fetch, field, sort_by):
        for direction in ["asc", "desc"]:
            names = []
            ids = []
            for page in range(1, 4):
                result = await fetch(page=page, page_size=1, sort_by=sort_by, sort_order=direction)
                data = result if isinstance(result, dict) else result.model_dump()
                self.assertEqual(data["total"], 3)
                item = data["items"][0]
                item = item if isinstance(item, dict) else item.model_dump()
                names.append(item[field])
                ids.append(item["id"])
            self.assertEqual(names, self.expected if direction == "asc" else self.expected[::-1])
            self.assertEqual(len(set(ids)), 3)

    async def test_各模块手动标题与名称排序在分页前生效(self):
        async with self.sessions() as db:
            cases = [
                (partial(列出我的文章, db, user=self.user), "title", "title"),
                (partial(列出我的文章, db, user=self.user), "title", "category"),
                (partial(列出我的文章, db, user=self.user), "title", "tags"),
                (partial(列出博客管理, db, self.user, search=None, state="all"), "title", "title"),
                (
                    partial(
                        列出资料,
                        db,
                        self.user,
                        status=None,
                        material_type=None,
                        tag=None,
                        keyword=None,
                        is_deleted=False,
                    ),
                    "title",
                    "title",
                ),
                (
                    partial(
                        列出资料,
                        db,
                        self.user,
                        status=None,
                        material_type=None,
                        tag=None,
                        keyword=None,
                        is_deleted=False,
                    ),
                    "title",
                    "tag",
                ),
                (partial(列出公告, db), "title", "title"),
                (partial(列出友链, db, status=None), "name", "name"),
                (partial(列出友链, db, status=None), "name", "category"),
                (partial(列出友链, db, status=None), "name", "contact_name"),
                (
                    partial(
                        列出管理评论,
                        db,
                        status=None,
                        is_deleted=False,
                        path=None,
                        search=None,
                        visitor_id=None,
                    ),
                    "nickname",
                    "nickname",
                ),
                (
                    partial(
                        列出管理评论,
                        db,
                        status=None,
                        is_deleted=False,
                        path=None,
                        search=None,
                        visitor_id=None,
                    ),
                    "nickname",
                    "target_title",
                ),
                (
                    partial(运行历史, db=db, task_id=None, keyword=None, trigger=None, status=None),
                    "task_name",
                    "task_name",
                ),
                (partial(列出AI调用日志, db), "model", "model"),
            ]
            for fetch, field, sort_by in cases:
                with self.subTest(module=fetch.func.__module__, sort_by=sort_by):
                    await self.验证分页(fetch, field, sort_by)

    async def test_文娱标题创作者与标签数组采用自然排序(self):
        async with self.sessions() as db:
            fetch = partial(
                列出文娱,
                db,
                self.user,
                media_type=None,
                status=None,
                rating=None,
                keyword=None,
                genre=None,
                tag=None,
                personal_tag=None,
            )
            for sort_by in ["title", "creator", "genres", "tags", "personal_tags"]:
                with self.subTest(sort_by=sort_by):
                    await self.验证分页(fetch, "title", sort_by)

    async def test_待办标题排序支持升降序(self):
        async with self.sessions() as db:
            for reverse in [False, True]:
                items = await list_todos(
                    db,
                    self.user,
                    status=None,
                    tag=None,
                    is_deleted=False,
                    is_pinned=None,
                    sort_by="title",
                    sort_desc=reverse,
                )
                self.assertEqual(
                    [item.title for item in items],
                    self.expected[::-1] if reverse else self.expected,
                )

    async def test_账单账户分类与商户名称采用自然排序(self):
        async with self.sessions() as db:
            for name in reversed(self.expected):
                db.add(
                    BillRecord(
                        account=BillAccount(name=name, type="cash"),
                        category=BillCategory(name=name, type="expense"),
                        merchant=name,
                        type="expense",
                        amount_cent=100,
                        occurred_at=datetime(2026, 1, 15, tzinfo=timezone.utc),
                    )
                )
            await db.commit()
            fetch = partial(
                list_bill_records,
                db,
                self.user,
                month="2026-01",
                record_type=None,
                account_id=None,
                category_id=None,
                keyword=None,
            )
            for sort_by in ["account", "category", "merchant"]:
                with self.subTest(sort_by=sort_by):
                    await self.验证分页(fetch, "merchant", sort_by)

    async def test_同名文章分页使用主键稳定排序(self):
        async with self.sessions() as db:
            same = [文章(title="同名2", slug=f"same-{i}") for i in range(3)]
            db.add_all(same)
            await db.commit()
            for direction in ["asc", "desc"]:
                ids = []
                for page in range(1, 4):
                    result = await 列出我的文章(
                        db,
                        user=self.user,
                        page=page,
                        page_size=1,
                        search="同名",
                        sort_by="title",
                        sort_order=direction,
                    )
                    ids.append(result.items[0].id)
                self.assertEqual(ids, sorted(item.id for item in same))

    async def test_大小写重音全角与前导零与前端一致(self):
        async with self.sessions() as db:
            for left, right in [("A2", "a2"), ("é2", "e2"), ("Ａ2", "A2"), ("第02篇", "第2篇")]:
                with self.subTest(left=left, right=right):
                    self.assertTrue(await db.scalar(select(中文自然排序(literal(left)) == right)))
