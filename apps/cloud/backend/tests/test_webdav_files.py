"""用独立的 PostgreSQL 模式验证 WebDAV 和文件管理共用的目录数据。"""

import os
import unittest
import xml.etree.ElementTree as ET
from types import SimpleNamespace
from unittest.mock import AsyncMock, patch
from uuid import uuid4

from sqlalchemy import event, select
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine
from sqlalchemy.schema import CreateSchema, DropSchema

from app.modules.articles.models import 分类, 文章
from app.modules.files.explorer import 读取资源分页, 搜索资源, 获取资源管理器数据
from app.modules.files.git_models import GitRepository
from app.modules.files.models import File, FileFolder, FilePurpose, FileSpace, S3ObjectVersion, StorageCleanup
from app.modules.media.models import 文娱条目, 文娱资源
from app.modules.moments.models import 动态, 动态图片
from app.modules.files import filesystem as service
from app.modules.webdav.api import 处理MOVE或COPY, 处理PROPFIND
from app.shared.db.session import Base


@unittest.skipUnless(os.getenv("FEATHERNEST_TEST_DATABASE_URL"), "需要 PostgreSQL 测试库")
class 文件目录测试(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        schema = "dav_test_" + uuid4().hex
        engine = create_async_engine(
            os.environ["FEATHERNEST_TEST_DATABASE_URL"],
            connect_args={"server_settings": {"search_path": f"{schema},public"}},
        )
        self.addAsyncCleanup(engine.dispose)
        self.engine = engine.execution_options(schema_translate_map={None: schema})
        models = [
            FileFolder, File, StorageCleanup, FileSpace, S3ObjectVersion, GitRepository,
            分类, 文章, 动态, 动态图片, 文娱条目, 文娱资源,
        ]
        async with self.engine.begin() as conn:
            await conn.execute(CreateSchema(schema))
            await conn.exec_driver_sql(
                "CREATE COLLATION file_name_zh (provider = icu, locale = 'zh-CN-u-kn-true-ks-level1', deterministic = false)"
            )
            await conn.run_sync(Base.metadata.create_all, tables=[model.__table__ for model in models])
        self.addAsyncCleanup(self.清理模式, schema)
        self.sessions = async_sessionmaker(self.engine, expire_on_commit=False)
        self.user = SimpleNamespace(id=uuid4())
        self.root = service.文件入口()
        self.folder = FileFolder(name="Docs")
        async with self.sessions() as db:
            db.add_all([
                self.文件("a.txt", self.folder),
                self.文件("b.txt", FileFolder(name="Sub", parent=self.folder)),
                self.文件("other.txt", FileFolder(name="Other")),
            ])
            await db.commit()

    async def 清理模式(self, schema):
        async with self.engine.begin() as conn:
            await conn.execute(DropSchema(schema, cascade=True))

    def 文件(self, name, folder=None):
        return File(folder=folder, original_name=name, storage_key=uuid4().hex, size=1, mime_type="text/plain")

    async def 请求(self, method, path, destination, **headers):
        request = SimpleNamespace(headers={"destination": "/dav/" + destination, **headers})
        async with self.sessions() as db:
            response = await 处理MOVE或COPY(
                request, db, self.user, tuple(path.split("/")), is_move=method == "MOVE", 根=self.root,
            )
            await db.commit()
            return response.status_code

    async def test_递归查询只加载入口内记录(self):
        for exposed in [True, False]:
            root = service.文件入口(folder=self.folder, exposed=exposed)
            loaded = []
            async with self.sessions() as db:
                event.listen(db.sync_session, "loaded_as_persistent", lambda _, obj: loaded.append(obj))
                resource = await service.解析资源(db, (), 根=root)
                entries = [item async for item in service.构建目录条目(db, segments=(), resource=resource, depth="infinity", 根=root)]
            prefix = ("Docs",) if exposed else ()
            expected = [(), ("Docs",)] if exposed else [()]
            expected.extend([(*prefix, "Sub"), (*prefix, "a.txt"), (*prefix, "Sub", "b.txt")])
            self.assertCountEqual([entry.segments for entry in entries], expected)
            self.assertEqual(len(loaded), 3)

    async def test_保护上级与子目录并允许大小写改名(self):
        for method in ["MOVE", "COPY"]:
            self.assertEqual(await self.请求(method, "Docs/Sub", "Docs"), 403)
            self.assertEqual(await self.请求(method, "Docs", "Docs/Sub/new"), 403)
            self.assertEqual(await self.请求(method, "Docs", "Other", overwrite="F"), 412)
        self.assertEqual(await self.请求("MOVE", "Docs", "docs"), 201)
        async with self.sessions() as db:
            self.assertEqual((await db.get(FileFolder, self.folder.id)).name, "docs")

    async def test_禁止覆盖时跨类型名称冲突会保留原资源(self):
        async with self.sessions() as db:
            db.add(self.文件("duplicate"))
            await db.commit()
        for method in ["MOVE", "COPY"]:
            self.assertEqual(await self.请求(method, "Docs", "duplicate", overwrite="F"), 412)
        async with self.sessions() as db:
            self.assertIsNone(await db.scalar(select(File).where(File.is_deleted)))

    async def test_浅复制跳过子树且递归复制保留层次(self):
        with patch.object(service, "_读取目录内容", new_callable=AsyncMock) as read:
            self.assertEqual(await self.请求("COPY", "Docs", "Empty", depth="0"), 201)
            read.assert_not_awaited()
        with patch.object(service, "复制对象") as copy:
            self.assertEqual(await self.请求("COPY", "Docs", "Other"), 204)
            self.assertEqual(copy.call_count, 2)
        async with self.sessions() as db:
            result = await service.解析资源(db, ("Other", "Sub", "b.txt"), 根=self.root)
            self.assertTrue(result.exists)
            old = await service.解析资源(db, ("Other", "other.txt"), 根=self.root)
            self.assertFalse(old.exists)

    async def test_复制失败恢复旧目录并清理新对象(self):
        with (
            patch.object(service, "复制对象", side_effect=[None, OSError]) as copy,
            patch.object(service, "尽力删除多个对象") as cleanup,
            self.assertRaises(OSError),
        ):
            await self.请求("COPY", "Docs", "Other")
        cleanup.assert_called_once_with([copy.call_args_list[0].kwargs["dest_key"]])
        async with self.sessions() as db:
            old = await service.解析资源(db, ("Other", "other.txt"), 根=self.root)
            self.assertTrue(old.exists)

    async def test_搜索按字面匹配且一次加载各类图片标题(self):
        image = dict(original_name="图.png", size=1, mime_type="image/png")
        async with self.sessions() as db:
            db.add_all([
                self.文件("100%.txt"), self.文件("file_1.txt"),
                File(purpose=FilePurpose.article_image, article=文章(title="进度100%", slug="percent"), storage_key="article", **image),
                动态图片(moment=动态(content="日常_记录"), storage_key="moment", **image),
                文娱资源(media_item=文娱条目(title="影片", media_type="movie", status="done"),
                     asset_type="cover", original_name="cover.png", storage_key="cover"),
            ])
            await db.commit()
        queries = []
        event.listen(self.engine.sync_engine, "before_cursor_execute", lambda *args: queries.append(args[2]))
        async with self.sessions() as db:
            listing = await 获取资源管理器数据(db, self.user, folder_id=None)
            self.assertEqual(len(listing.files), 5)
            self.assertEqual(len(queries), 6)
            for view in ["article-images", "moment-images", "media-assets"]:
                page = await 读取资源分页(db, self.user, folder_id=None, view=view, sort="size-desc", keyword="", offset=0, limit=1)
                self.assertEqual((page.file_count, len(page.files)), (1, 1))
            for keyword, names in [("%", {"100%.txt", "图.png"}), ("_", {"file_1.txt", "图.png"}), ("影片", {"cover.png"})]:
                result = await 搜索资源(db, self.user, keyword=keyword)
                self.assertEqual({file.original_name for file in result.files}, names)
                self.assertEqual(len(result.files), len(names))

    async def test_分页统一排序与筛选(self):
        async with self.sessions() as db:
            db.add_all([self.文件("文件10"), self.文件("文件2"), FileFolder(name="文件3")])
            await db.commit()
            for index, name in enumerate(["文件2", "文件3", "文件10"]):
                page = await 读取资源分页(db, self.user, folder_id=None, view="files", sort="name-asc", keyword="文件", offset=index, limit=1)
                self.assertEqual((page.folder_count, page.file_count), (1, 2))
                self.assertEqual(page.folders[0].name if page.folders else page.files[0].original_name, name)

    async def test_流式目录可逐块解析且保留大小写不同文件(self):
        async with self.sessions() as db:
            db.add_all([self.文件(f"文件&{index}") for index in range(520)])
            db.add_all([self.文件("docs"), self.文件("same"), self.文件("SAME")])
            await db.commit()
            request = SimpleNamespace(headers={"depth": "1"}, body=AsyncMock(return_value=b""))
            response = await 处理PROPFIND(request, db, (), 根=self.root)
            self.assertEqual(response.status_code, 207)
            parts = [part async for part in response.body_iterator]
            self.assertGreater(len(parts), 3)
            self.assertLess(max(map(len, parts)), 70000)
            root = ET.fromstring(b"".join(parts))
            self.assertEqual(len(root.findall("{DAV:}response")), 526)
            self.assertIn("文件&1", [node.text for node in root.iter("{DAV:}displayname")])