"""后台备份的归档、凭据和故障处理测试。"""

import hashlib
import json
import time
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock, patch
from uuid import uuid4
from zipfile import ZipFile

from fastapi import HTTPException
from filelock import FileLock
from pydantic import SecretStr, ValidationError

from app.core.config import settings
from app.modules.system import backup, backup_api, backup_archive, backup_r2
from app.shared.db.timestamps import utcnow


class 备份测试(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        folder = TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.root = Path(folder.name)
        self.enterContext(patch.object(settings, "BACKUP_DIR", folder.name))
        self.enterContext(patch.object(settings, "SCHEDULED_TASKS_DIR", str(self.root / "tasks")))
        self.config = backup_r2.R2配置(
            account_id="a" * 32, bucket="private-backups", access_key_id="testID",
            secret_access_key=SecretStr("secret-for-testing"),
        )

    def 等待完成(self):
        for _ in range(200):
            jobs = backup.列出记录()
            if jobs and jobs[0].status != "running":
                with FileLock(self.root / "backup.lock", timeout=2):
                    return jobs[0]
            time.sleep(0.01)
        self.fail("未能在限定时间内完成备份")

    def test_完整归档与本地下载(self):
        files = self.root / "tasks" / "files"
        files.mkdir(parents=True)
        (files / "脚本.py").write_text("print(1)")
        client = MagicMock()
        client.list_objects.return_value = [SimpleNamespace(object_name="a/../图", size=3, etag="xyz")]
        response = client.get_object.return_value
        response.stream.return_value = [b"ab", b"c"]
        response.headers = {"Content-Type": "image/png", "X-Amz-Meta-Id": "value", "Other": "ignore"}
        with (
            patch.object(backup_archive, "导出数据库", lambda path: path.write_bytes(b"PGDMP")),
            patch.object(backup_archive, "创建存储客户端", return_value=client),
        ):
            job = backup.启动备份("local", None)
            result = self.等待完成()
        self.assertEqual(result.status, "success")
        path = Path(backup_api.下载备份(job.id).path)
        self.assertEqual(hashlib.sha256(path.read_bytes()).hexdigest(), result.sha256)
        with ZipFile(path) as archive:
            item = json.loads(archive.read("objects.jsonl"))
            self.assertEqual(item["key"], "a/../图")
            self.assertNotIn(item["key"], archive.namelist())
            self.assertEqual(archive.read(item["path"]), b"abc")
            self.assertNotIn("Other", item["headers"])
            self.assertEqual(archive.read("scheduled-tasks/files/脚本.py"), b"print(1)")
            self.assertEqual(json.loads(archive.read("manifest.json"))["object_count"], 1)
        response.release_conn.assert_called_once()
        backup_api.删除备份记录(job.id)
        self.assertFalse(path.exists())
        with self.assertRaises(HTTPException):
            backup_api.下载备份(job.id)

    def test_中断清理与互斥(self):
        job = backup.备份记录(id=uuid4(), target="local", started_at=utcnow(), location="test.zip")
        backup._写入状态(self.root, job)
        temp = self.root / "backup.part"
        temp.write_bytes(b"abc")
        with FileLock(self.root / "backup.lock"):
            with self.assertRaises(HTTPException) as error:
                backup.启动备份("local", None)
            self.assertEqual(error.exception.status_code, 409)
            self.assertEqual(backup.列出记录()[0].status, "running")
        self.assertEqual(backup.列出记录()[0].status, "failed")
        self.assertFalse(temp.exists())

    def test_对象读取不完整时不发布归档(self):
        client = MagicMock()
        client.list_objects.return_value = [SimpleNamespace(object_name="a", size=100, etag="xyz")]
        client.get_object.return_value.stream.return_value = [b"a"]
        with (
            patch.object(backup_archive, "导出数据库", lambda path: path.write_bytes(b"PGDMP")),
            patch.object(backup_archive, "创建存储客户端", return_value=client),
        ):
            backup.启动备份("local", None)
            result = self.等待完成()
        self.assertEqual(result.status, "failed")
        self.assertFalse(list(self.root.glob("*.zip")))
        self.assertFalse((self.root / "backup.part").exists())

    def test_R2上传后校验与本地清理(self):
        client = MagicMock()
        client.head_object.return_value = {"ContentLength": 4, "Metadata": {"sha256": "wrong"}}

        def 打包(path, *_):
            path.write_bytes(b"test")
            return 0

        with (
            patch.object(backup, "打包数据", 打包),
            patch.object(backup_r2, "创建客户端", return_value=client),
        ):
            job = backup.启动备份("r2", self.config)
            self.assertEqual(self.等待完成().status, "failed")
        client.upload_file.assert_called_once()
        self.assertNotIn("secret-for-testing", (self.root / f"{job.id}.json").read_text("utf-8"))
        self.assertFalse((self.root / "backup.part").exists())
        with self.assertRaises(HTTPException):
            backup_api.下载备份(job.id)

    def test_限制上传目标(self):
        with self.assertRaises(HTTPException):
            backup.启动备份("r2", None)
        with self.assertRaises(ValidationError):
            backup_r2.R2配置.model_validate({**self.config.model_dump(), "account_id": "localhost"})
        with (
            patch.object(settings, "STORAGE_BUCKET", self.config.bucket),
            patch.object(settings, "STORAGE_ENDPOINT", self.config.endpoint),
            self.assertRaises(HTTPException),
        ):
            backup.启动备份("r2", self.config)

    async def test_R2密钥加密保存且不回显(self):
        db = AsyncMock()
        with patch.object(backup_r2, "_set_str_setting", new_callable=AsyncMock) as write:
            await backup_r2.保存配置(db, self.config)
        data = {call.args[1]: call.args[2] for call in write.await_args_list}
        self.assertNotIn("secret-for-testing", str(data))
        db.scalars.return_value = [SimpleNamespace(key=k, str_value=v) for k, v in data.items()]
        self.assertEqual((await backup_r2.读取配置(db)).secret_access_key, self.config.secret_access_key)
        public = await backup_api.获取备份配置(db)
        self.assertTrue(public.has_secret)
        self.assertNotIn("secret_access_key", public.model_dump())
        self.config.secret_access_key = SecretStr("")
        self.config.access_key_id = "changed"
        with self.assertRaises(HTTPException):
            await backup_r2.保存配置(db, self.config)
