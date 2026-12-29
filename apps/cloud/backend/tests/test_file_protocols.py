"""在独立 PostgreSQL 模式中验证页面、WebDAV 与 S3 的互操作。"""

import asyncio
from contextlib import asynccontextmanager
import os
import socket
import subprocess
import tempfile

import uvicorn
from pathlib import Path
import unittest
from unittest.mock import patch
from urllib.parse import quote
from uuid import uuid4
import xml.etree.ElementTree as ET

import boto3
from botocore.config import Config
from botocore.auth import S3SigV4Auth
from botocore.awsrequest import AWSRequest
from botocore.credentials import Credentials
from fastapi import FastAPI
import httpx
from sqlalchemy import select
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine
from sqlalchemy.schema import CreateSchema, DropSchema
from starlette.responses import JSONResponse

from app.shared.db import model_registry  # noqa: F401
from app.shared.db.session import Base, get_db
from app.shared.auth.deps import 获取当前用户
from app.modules.auth.credentials_api import router as credentials_router
from app.modules.auth.device_api import router as device_router
from app.modules.auth.credential_models import MCP权限范围
from app.modules.auth.credential_service import 创建MCP令牌, 创建WebDAV凭证
from app.modules.auth.device_models import 设备会话类型, 设备会话范围
from app.modules.auth.device_service import 创建设备会话
from app.modules.auth.mcp_api import router as mcp_router
from app.modules.auth.webdav_api import router as webdav_router
from app.shared.auth.device_deps import 获取当前设备会话可选
from app.modules.files.api import router as files_router
from app.modules.files.errors import FileError
from app.modules.files.git_api import router as git_router, http_router
from app.modules.files.filesystem import 文件入口
from app.modules.files.locking import 全局锁管理器
from app.modules.files.models import (
    File,
    FileCredential,
    FileFolder,
    FileSpace,
    FileMultipartUpload,
    S3ObjectVersion,
    StorageCleanup,
)
from app.modules.files.protocols_api import router as protocols_router
from app.modules.files.s3_api import router as s3_router
from app.modules.files.s3_auth import 加密秘密密钥
from app.modules.users.models import 用户
from app.modules.webdav.api import router as dav_router
from app.modules.webdav.auth import WebDAV认证主体, 获取WebDAV用户
from app.shared.storage.client import ObjectStream


@unittest.skipUnless(os.getenv("FEATHERNEST_TEST_DATABASE_URL"), "需要 PostgreSQL 测试库")
class 文件协议测试(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.schema = "protocol_test_" + uuid4().hex
        engine = create_async_engine(
            os.environ["FEATHERNEST_TEST_DATABASE_URL"],
            connect_args={
                "server_settings": {"search_path": self.schema + ",public"},
            },
        )
        self.engine = engine.execution_options(schema_translate_map={None: self.schema})
        self.addAsyncCleanup(engine.dispose)
        async with self.engine.begin() as connection:
            await connection.execute(CreateSchema(self.schema))
            await connection.run_sync(Base.metadata.create_all)
        self.addAsyncCleanup(self.清理数据库)
        self.sessions = async_sessionmaker(self.engine, expire_on_commit=False)
        self.user = 用户(username="tester", password_hash="unused")
        self.folder = FileFolder(name="共享文件")
        self.secret = "test-secret-access-key"
        async with self.sessions() as db:
            db.add_all([self.user, self.folder])
            await db.flush()
            self.space = FileSpace(name="test-bucket", root_folder_id=self.folder.id)
            db.add(self.space)
            await db.flush()
            self.credential = FileCredential(
                space_id=self.space.id,
                name="测试密钥",
                access_key_id="FNTEST",
                encrypted_secret=加密秘密密钥(self.secret),
                read_only=False,
            )
            db.add(self.credential)
            await db.commit()
        self.objects = {}

        def upload(*, storage_key, file_path, content_type):
            self.objects[storage_key] = Path(file_path).read_bytes()

        def stream(storage_key, *, offset=0, length=0, **kwargs):
            content = self.objects[storage_key]
            content = content[offset : offset + length] if length else content[offset:]
            return ObjectStream(
                chunks=[content],
                content_type="application/octet-stream",
                content_length=len(content),
            )

        targets = {
            "app.modules.files.git_store.获取对象字节": lambda key: (self.objects[key], ""),
            "app.modules.files.filesystem.上传文件路径": upload,
            "app.modules.files.s3_multipart.上传文件路径": upload,
            "app.modules.files.s3_objects.上传文件路径": upload,
            "app.modules.files.responses.打开对象流": stream,
            "app.modules.files.s3_api.打开对象流": stream,
            "app.modules.files.s3_multipart.打开对象流": stream,
        }
        for target, replacement in targets.items():
            mock = patch(target, replacement)
            mock.start()
            self.addCleanup(mock.stop)
        self.app = app = FastAPI()
        app.include_router(git_router, prefix="/api/v1")
        app.include_router(http_router)
        app.include_router(s3_router)
        app.include_router(protocols_router, prefix="/api/v1")
        app.include_router(files_router, prefix="/api/v1")
        app.include_router(dav_router)

        async def session():
            async with self.sessions() as db:
                try:
                    yield db
                    await db.commit()
                except Exception:
                    await db.rollback()
                    raise

        app.dependency_overrides[get_db] = session
        app.dependency_overrides[获取当前用户] = lambda: self.user
        app.dependency_overrides[获取WebDAV用户] = lambda: WebDAV认证主体(
            user=self.user, 根=文件入口(folder=self.folder, exposed=False)
        )

        async def file_error(request, exc):
            return JSONResponse({"detail": str(exc)}, status_code=exc.status_code)

        app.add_exception_handler(FileError, file_error)
        self.client = httpx.AsyncClient(transport=httpx.ASGITransport(app), base_url="http://test")
        self.addAsyncCleanup(self.client.aclose)
        全局锁管理器._locks.clear()
        self.addCleanup(全局锁管理器._locks.clear)

    async def 清理数据库(self):
        async with self.engine.begin() as connection:
            await connection.execute(DropSchema(self.schema, cascade=True))

    async def s3(
        self, method, key="", *, content=b"", headers=None, query="", bucket="test-bucket"
    ):
        path = "/s3/" + bucket + ("/" + quote(key, safe="/") if key else "") + query
        signed = AWSRequest(
            method=method, url="http://test" + path, data=content, headers=headers or {}
        )
        S3SigV4Auth(Credentials("FNTEST", self.secret), "s3", "us-east-1").add_auth(signed)
        return await self.client.request(
            method, path, content=content, headers=dict(signed.headers)
        )

    def 值(self, response, name):
        root = ET.fromstring(response.content)
        return next(
            (node.text or "" for node in root.iter() if node.tag.rsplit("}", 1)[-1] == name), ""
        )

    async def test_S3上传在页面与WebDAV可见(self):
        response = await self.s3(
            "PUT", "目录/中文.txt", content=b"hello", headers={"x-amz-meta-source": "s3"}
        )
        self.assertEqual(response.status_code, 200, response.text)
        response = await self.client.get("/dav/目录/中文.txt")
        self.assertEqual(response.content, b"hello")
        async with self.sessions() as db:
            folder = await db.scalar(select(FileFolder).where(FileFolder.name == "目录"))
        page = await self.client.get("/api/v1/files/explorer", params={"folder_id": str(folder.id)})
        self.assertEqual(page.json()["files"][0]["original_name"], "中文.txt")
        response = await self.s3("HEAD", "目录/中文.txt")
        self.assertEqual(response.headers["x-amz-meta-source"], "s3")

    async def test_页面上传经S3和WebDAV原样读取(self):
        response = await self.client.post(
            "/api/v1/files",
            data={"folder_id": str(self.folder.id)},
            files={"file": ("a.txt", b"page upload", "text/plain")},
        )
        self.assertEqual(response.status_code, 201, response.text)
        self.assertEqual((await self.s3("GET", "a.txt")).content, b"page upload")
        self.assertEqual((await self.client.get("/dav/a.txt")).content, b"page upload")

    async def test_列表前缀分隔符分页及大小写(self):
        for key in ["a.txt", "A.txt", "目录/b.txt", "目录/c.txt"]:
            response = await self.s3("PUT", key, content=b"x")
            self.assertEqual(response.status_code, 200, response.text)
        response = await self.s3("GET", query="?list-type=2&max-keys=1")
        self.assertEqual(self.值(response, "Key"), "A.txt")
        token = self.值(response, "NextContinuationToken")
        response = await self.s3(
            "GET", query="?list-type=2&max-keys=1&continuation-token=" + quote(token)
        )
        self.assertEqual(self.值(response, "Key"), "a.txt")
        response = await self.s3("GET", query="?list-type=2&delimiter=%2F")
        self.assertEqual(self.值(response, "Prefix"), "")
        self.assertIn("目录/", response.text)

    async def test_列表按公共前缀跳页并保留字面量前缀(self):
        prefix = "笔记%_/"
        keys = ["A", "a/", "a/1", "a/2", "a0", "b/1", "末尾"]
        async with self.sessions() as db:
            db.add_all([
                S3ObjectVersion(space_id=self.space.id, object_key=key, etag="123")
                for key in [*(prefix + k for k in keys), "笔记01/误匹配"]
            ])
            db.add_all([
                S3ObjectVersion(space_id=self.space.id, object_key=prefix + "旧", is_current=False),
                S3ObjectVersion(space_id=self.space.id, object_key=prefix + "删", delete_marker=True),
            ])
            await db.commit()

        query = "?prefix=" + quote(prefix, safe="") + "&delimiter=%2F&max-keys=2"
        for v2 in (False, True):
            base = query + ("&list-type=2" if v2 else "")
            cursor = ""
            result = []
            for expected_count in (2, 2, 1):
                response = await self.s3("GET", query=base + cursor)
                self.assertEqual(response.status_code, 200, response.text)
                if v2:
                    self.assertEqual(self.值(response, "KeyCount"), str(expected_count))
                for node in ET.fromstring(response.content):
                    if node.tag.endswith("}Contents"):
                        result.append(node.findtext("{*}Key"))
                    elif node.tag.endswith("}CommonPrefixes"):
                        result.append(node.findtext("{*}Prefix"))
                token = self.值(response, "NextContinuationToken" if v2 else "NextMarker")
                self.assertEqual(bool(token), expected_count == 2)
                cursor = ("&continuation-token=" if v2 else "&marker=") + quote(token, safe="")
            self.assertEqual(result, [prefix + k for k in ("A", "a/", "a0", "b/", "末尾")])

        response = await self.s3("GET", query=query + "&list-type=2&start-after=" + quote(prefix + "a/1", safe=""))
        self.assertEqual(self.值(response, "Key"), prefix + "a0")
        self.assertEqual(ET.fromstring(response.content).findtext("{*}CommonPrefixes/{*}Prefix"), prefix + "b/")
        response = await self.s3("GET", query="?list-type=2&max-keys=0")
        self.assertEqual(self.值(response, "KeyCount"), "0")
        self.assertEqual(self.值(response, "IsTruncated"), "false")

    async def test_列表跳过未变目录并跟踪跨协议变更(self):
        from app.modules.files import s3_objects

        async def 列表():
            response = await self.s3("GET", query="?list-type=2&max-keys=10")
            self.assertEqual(response.status_code, 200, response.text)
            return [node.text for node in ET.fromstring(response.content).findall("{*}Contents/{*}Key")]

        with patch.object(s3_objects, "构建目录条目", wraps=s3_objects.构建目录条目) as scan:
            self.assertEqual(await 列表(), [])
            self.assertEqual((await self.s3("PUT", "a", content=b"a")).status_code, 200)
            self.assertEqual(await 列表(), ["a"])
            self.assertEqual(scan.call_count, 1)
            self.assertEqual((await self.client.put("/dav/b", content=b"b")).status_code, 201)
            self.assertEqual(await 列表(), ["a", "b"])
            self.assertEqual(await 列表(), ["a", "b"])
            self.assertEqual(scan.call_count, 2)
            moved = await self.client.request("MOVE", "/dav/b", headers={"Destination": "/dav/c"})
            self.assertEqual(moved.status_code, 201, moved.text)
            self.assertEqual(await 列表(), ["a", "c"])
            self.assertEqual((await self.client.delete("/dav/c")).status_code, 204)
            self.assertEqual(await 列表(), ["a"])

    async def test_同目录多个桶分别刷新且回滚后仍可重试(self):
        from app.modules.files.s3_auth import S3Principal
        from app.modules.files.s3_objects import 同步目录索引

        async with self.sessions() as db:
            other = FileSpace(name="other-bucket", root_folder_id=self.folder.id)
            db.add(other)
            await db.flush()
            other_id = other.id
            await 同步目录索引(db, S3Principal(None, other, self.folder))
            await db.commit()

        self.assertEqual((await self.s3("PUT", "同步.md", content=b"test")).status_code, 200)
        for _ in range(2):
            async with self.sessions() as db:
                other = await db.get(FileSpace, other_id)
                self.assertTrue(other.index_dirty)
                await 同步目录索引(db, S3Principal(None, other, self.folder))
                key = await db.scalar(select(S3ObjectVersion.object_key).where(S3ObjectVersion.space_id == other_id))
                self.assertEqual(key, "同步.md")
                await db.rollback()

    async def test_范围条件复制删除和恢复(self):
        response = await self.s3("PUT", "a.txt", content=b"abcdef")
        etag = response.headers["etag"]
        response = await self.s3("GET", "a.txt", headers={"range": "bytes=1-3"})
        self.assertEqual((response.status_code, response.content), (206, b"bcd"))
        self.assertEqual(
            (await self.s3("GET", "a.txt", headers={"if-none-match": etag})).status_code, 304
        )
        self.assertEqual(
            (
                await self.s3("PUT", "a.txt", content=b"new", headers={"if-none-match": "*"})
            ).status_code,
            412,
        )
        response = await self.s3(
            "PUT", "copy.txt", headers={"x-amz-copy-source": "/test-bucket/a.txt"}
        )
        self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual((await self.s3("GET", "copy.txt")).content, b"abcdef")
        self.assertEqual((await self.s3("DELETE", "copy.txt")).status_code, 204)
        self.assertEqual((await self.s3("GET", "copy.txt")).status_code, 404)
        async with self.sessions() as db:
            record = await db.scalar(select(File).where(File.name == "copy.txt"))
            file_id = record.id
            self.assertTrue(record.is_deleted)
        self.assertEqual(
            (await self.client.post(f"/api/v1/files/{file_id}/restore")).status_code, 204
        )
        self.assertEqual((await self.s3("GET", "copy.txt")).content, b"abcdef")

    async def test_只读权限入口隔离吊销和版本配置(self):
        response = await self.s3("GET", bucket="other-bucket")
        self.assertEqual(response.status_code, 403)
        self.assertEqual((await self.s3("GET", query="?versioning")).status_code, 200)
        async with self.sessions() as db:
            credential = await db.get(FileCredential, self.credential.id)
            credential.read_only = True
            await db.commit()
        self.assertEqual((await self.s3("PUT", "a.txt", content=b"x")).status_code, 403)
        response = await self.client.delete(
            f"/api/v1/files/protocols/credentials/{self.credential.id}"
        )
        self.assertEqual(response.status_code, 204)
        self.assertEqual((await self.s3("GET")).status_code, 403)

    async def test_分片上传完成中止和校验(self):
        response = await self.s3("POST", "large.bin", query="?uploads")
        self.assertEqual(response.status_code, 200, response.text)
        upload_id = self.值(response, "UploadId")
        response = await self.s3(
            "PUT", "large.bin", query=f"?uploadId={upload_id}&partNumber=1", content=b"part data"
        )
        self.assertEqual(response.status_code, 200, response.text)
        etag = response.headers["etag"]
        response = await self.s3("GET", "large.bin", query=f"?uploadId={upload_id}")
        self.assertEqual(self.值(response, "PartNumber"), "1")
        body = f"<CompleteMultipartUpload><Part><PartNumber>1</PartNumber><ETag>{etag}</ETag></Part></CompleteMultipartUpload>".encode()
        response = await self.s3("POST", "large.bin", query=f"?uploadId={upload_id}", content=body)
        self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual((await self.s3("GET", "large.bin")).content, b"part data")
        self.assertTrue(self.值(response, "ETag").endswith("-1" + chr(34)))
        response = await self.s3("POST", "aborted.bin", query="?uploads")
        upload_id = self.值(response, "UploadId")
        self.assertEqual(
            (await self.s3("DELETE", "aborted.bin", query=f"?uploadId={upload_id}")).status_code,
            204,
        )
        self.assertEqual(
            (await self.s3("GET", "aborted.bin", query=f"?uploadId={upload_id}")).status_code, 404
        )

    async def test_WebDAV写锁约束S3及页面写入(self):
        await self.s3("PUT", "locked.txt", content=b"old")
        lock = b'<D:lockinfo xmlns:D="DAV:"><D:lockscope><D:exclusive/></D:lockscope><D:locktype><D:write/></D:locktype></D:lockinfo>'
        response = await self.client.request("LOCK", "/dav/locked.txt", content=lock)
        self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual((await self.s3("PUT", "locked.txt", content=b"new")).status_code, 423)
        async with self.sessions() as db:
            record = await db.scalar(select(File).where(File.name == "locked.txt"))
            file_id = record.id
        response = await self.client.patch(
            f"/api/v1/files/{file_id}/rename", json={"original_name": "renamed.txt"}
        )
        self.assertEqual(response.status_code, 423, response.text)

    async def test_校验和错误及跨类型同名对象(self):
        response = await self.s3("PUT", "a.txt", content=b"x", headers={"Content-MD5": "invalid"})
        self.assertEqual(self.值(response, "Code"), "BadDigest")
        self.assertEqual((await self.s3("PUT", "a/")).status_code, 200)
        response = await self.s3("PUT", "a", content=b"x")
        self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual((await self.s3("GET", "a")).content, b"x")
        self.assertEqual((await self.s3("GET", "a/")).content, b"")

    async def test_预签名URL上传和下载(self):
        client = boto3.client(
            "s3",
            endpoint_url="http://test/s3",
            aws_access_key_id="FNTEST",
            aws_secret_access_key=self.secret,
            region_name="us-east-1",
            config=Config(signature_version="s3v4", s3={"addressing_style": "path"}),
        )
        params = {"Bucket": "test-bucket", "Key": "空 格/中文+%.txt"}
        url = client.generate_presigned_url("put_object", Params=params, ExpiresIn=60)
        response = await self.client.put(url, content=b"presigned")
        self.assertEqual(response.status_code, 200, response.text)
        url = client.generate_presigned_url("get_object", Params=params, ExpiresIn=60)
        response = await self.client.get(url)
        self.assertEqual(response.content, b"presigned", response.text)

    async def test_批量删除中间失败仍处理后续对象(self):
        for key in ["first.txt", "locked.txt", "last.txt"]:
            self.assertEqual((await self.s3("PUT", key, content=b"x")).status_code, 200)
        lock = b'<D:lockinfo xmlns:D="DAV:"><D:lockscope><D:exclusive/></D:lockscope><D:locktype><D:write/></D:locktype></D:lockinfo>'
        self.assertEqual(
            (await self.client.request("LOCK", "/dav/locked.txt", content=lock)).status_code, 200
        )
        body = b"<Delete><Object><Key>first.txt</Key></Object><Object><Key>locked.txt</Key></Object><Object><Key>last.txt</Key></Object></Delete>"
        response = await self.s3("POST", query="?delete", content=body)
        self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual(self.值(response, "Code"), "AccessDenied")
        for key, status in [("first.txt", 404), ("locked.txt", 200), ("last.txt", 404)]:
            self.assertEqual((await self.s3("GET", key)).status_code, status)

    async def test_真正多分片及失败后重试完成(self):
        response = await self.s3("POST", "multi.bin", query="?uploads")
        upload_id = self.值(response, "UploadId")
        parts = [b"a" * (5 * 1024 * 1024), b"tail"]
        etags = []
        for number, content in enumerate(parts, 1):
            response = await self.s3(
                "PUT",
                "multi.bin",
                query=f"?uploadId={upload_id}&partNumber={number}",
                content=content,
            )
            self.assertEqual(response.status_code, 200, response.text)
            etags.append(response.headers["etag"])
        body = (
            "<CompleteMultipartUpload>"
            + "".join(
                f"<Part><PartNumber>{number}</PartNumber><ETag>{etag}</ETag></Part>"
                for number, etag in enumerate(etags, 1)
            )
            + "</CompleteMultipartUpload>"
        )
        response = await self.s3(
            "POST",
            "multi.bin",
            query=f"?uploadId={upload_id}",
            content=body.replace(etags[0], '"bad"').encode(),
        )
        self.assertEqual(self.值(response, "Code"), "InvalidPart")
        response = await self.s3(
            "POST", "multi.bin", query=f"?uploadId={upload_id}", content=body.encode()
        )
        self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual((await self.s3("GET", "multi.bin")).content, b"".join(parts))
        self.assertEqual(
            (await self.s3("GET", "multi.bin", query=f"?uploadId={upload_id}")).status_code, 404
        )

    async def test_条件写入并发只允许一次创建(self):
        responses = await asyncio.gather(
            *[
                self.s3("PUT", "once.txt", content=content, headers={"if-none-match": "*"})
                for content in [b"first", b"second"]
            ]
        )
        self.assertEqual(sorted(response.status_code for response in responses), [200, 412])

    async def test_目录子树恢复遇到同名文件返回冲突(self):
        await self.s3("PUT", "dir/a.txt", content=b"old")
        async with self.sessions() as db:
            folder = await db.scalar(select(FileFolder).where(FileFolder.name == "dir"))
            folder_id = folder.id
        self.assertEqual(
            (await self.client.delete(f"/api/v1/files/folders/{folder_id}")).status_code, 204
        )
        await self.s3("PUT", "dir", content=b"new")
        response = await self.client.post(f"/api/v1/files/folders/{folder_id}/restore")
        self.assertEqual(response.status_code, 409, response.text)

    async def test_清理任务保护引用并重试失败对象(self):
        from datetime import timedelta
        from app.modules.files.maintenance import 清理存储任务
        from app.shared.db.timestamps import utcnow

        await self.s3("PUT", "keep.txt", content=b"keep")
        async with self.sessions() as db:
            record = await db.scalar(select(File).where(File.name == "keep.txt"))
            referenced = record.storage_key
            old = utcnow() - timedelta(days=2)
            db.add_all(
                [
                    StorageCleanup(storage_key=key, created_at=old)
                    for key in [referenced, "active-part", "orphan", "retry"]
                ]
            )
            db.add_all(
                [
                    FileMultipartUpload(
                        credential_id=self.credential.id,
                        space_id=self.space.id,
                        object_key="active.bin",
                        mime_type="application/octet-stream",
                        parts={"1": {"storage_key": "active-part"}},
                    ),
                    FileMultipartUpload(
                        credential_id=self.credential.id,
                        space_id=self.space.id,
                        object_key="expired.bin",
                        mime_type="application/octet-stream",
                        parts={"1": {"storage_key": "expired-part"}},
                        created_at=utcnow() - timedelta(days=8),
                    ),
                ]
            )
            await db.commit()

        deleted = []

        def remove(key):
            if key == "retry":
                raise OSError("模拟内容存储暂时不可用")
            deleted.append(key)

        with patch("app.modules.files.maintenance.删除对象", side_effect=remove):
            async with self.sessions() as db:
                await 清理存储任务(db)
        self.assertCountEqual(deleted, ["orphan", "expired-part"])
        async with self.sessions() as db:
            pending = set(await db.scalars(select(StorageCleanup.storage_key)))
            self.assertEqual(pending, {"active-part", "retry"})
            self.assertEqual(
                list(await db.scalars(select(FileMultipartUpload.object_key))), ["active.bin"]
            )
        with patch("app.modules.files.maintenance.删除对象") as remove:
            async with self.sessions() as db:
                await 清理存储任务(db)
            remove.assert_called_once_with("retry")

    async def test_版本历史删除标记和恢复(self):
        async with self.sessions() as db:
            space = await db.get(FileSpace, self.space.id)
            space.configuration = {**space.configuration, "versioning": "Enabled"}
            await db.commit()

        first = await self.s3("PUT", "history.txt", content=b"one")
        second = await self.s3("PUT", "history.txt", content=b"two")
        self.assertEqual(first.status_code, 200, first.text)
        self.assertEqual(second.status_code, 200, second.text)
        async with self.sessions() as db:
            stored_space = await db.get(FileSpace, self.space.id)
            versions = list(await db.scalars(select(S3ObjectVersion).where(S3ObjectVersion.object_key == "history.txt").order_by(S3ObjectVersion.created_at)))
            self.assertEqual(stored_space.configuration.get("versioning"), "Enabled")
            self.assertEqual(len(versions), 2, versions)
        first_version = first.headers["x-amz-version-id"]
        second_version = second.headers["x-amz-version-id"]
        self.assertNotEqual(first_version, second_version)
        self.assertEqual((await self.s3("GET", "history.txt")).content, b"two")
        self.assertEqual(
            (await self.s3("GET", "history.txt", query=f"?versionId={first_version}")).content,
            b"one",
        )
        deleted = await self.s3("DELETE", "history.txt")
        self.assertEqual(deleted.status_code, 204)
        self.assertEqual((await self.s3("GET", "history.txt")).status_code, 404)
        self.assertEqual(
            (await self.s3("DELETE", "history.txt", query=f"?versionId={second_version}")).status_code,
            204,
        )
        marker_version = deleted.headers["x-amz-version-id"]
        self.assertEqual(
            (await self.s3("DELETE", "history.txt", query=f"?versionId={marker_version}")).status_code,
            204,
        )
        self.assertEqual((await self.s3("GET", "history.txt")).content, b"one")

    async def test_存在版本时禁止移除存储桶映射(self):
        response = await self.s3("PUT", "protected.txt", content=b"keep")
        self.assertEqual(response.status_code, 200)
        response = await self.client.delete(f"/api/v1/files/protocols/spaces/{self.space.id}")
        self.assertEqual(response.status_code, 409, response.text)

    async def test_浏览器预签名表单上传(self):
        client = boto3.client(
            "s3",
            endpoint_url="http://test/s3",
            aws_access_key_id="FNTEST",
            aws_secret_access_key=self.secret,
            region_name="us-east-1",
            config=Config(signature_version="s3v4", s3={"addressing_style": "path"}),
        )
        form = client.generate_presigned_post("test-bucket", "form/upload.txt", ExpiresIn=60)
        response = await self.client.post(
            form["url"], data=form["fields"], files={"file": ("upload.txt", b"form-body", "text/plain")},
        )
        self.assertIn(response.status_code, {200, 201, 204}, response.text)
        self.assertEqual((await self.s3("GET", "form/upload.txt")).content, b"form-body")

    async def 开启仓库(self, name="notes"):
        base = "/api/v1/files/protocols/git"
        result = await self.client.post(base, json={"name": name, "root_folder_id": str(self.folder.id)})
        self.assertEqual(result.status_code, 201, result.text)
        self.repo = base + "/" + result.json()
        token = await self.client.post(self.repo + "/tokens", json={"label": "Obsidian"})
        self.assertEqual(token.status_code, 201)
        self.auth = ("Obsidian", token.text)

    @patch("app.modules.auth.device_service.新手机默认接收", return_value=True)
    async def test_凭证汇总与登录隔离(self, _默认接收):
        for router in (credentials_router, device_router, mcp_router, webdav_router):
            self.app.include_router(router, prefix="/api/v1")
        async with self.sessions() as db:
            sessions = {}
            for kind in ("desktop", "phone"):
                result = await 创建设备会话(
                    db,
                    device_name=kind,
                    device_type=设备会话类型(kind),
                    scope=设备会话范围.full_client,
                )
                sessions[kind] = result.session
            await 创建WebDAV凭证(
                db,
                username="webdav",
                root_folder_id=self.folder.id,
                expose_root_folder=True,
            )
            await 创建MCP令牌(
                db,
                name="mcp",
                scope=MCP权限范围.readonly,
                mcp_modules=["files"],
            )
            await db.commit()
        self.app.dependency_overrides[获取当前设备会话可选] = lambda: sessions["phone"]
        await self.开启仓库()
        login = "/api/v1/auth/device/sessions"
        credentials = "/api/v1/auth/credentials"
        info = "/git/notes.git/info/refs?service=git-upload-pack"
        self.assertEqual((await self.client.get(info, auth=self.auth)).status_code, 200)
        self.assertEqual((await self.s3("PUT", "demo.txt", content=b"demo")).status_code, 200)
        response = await self.client.get(credentials)
        self.assertEqual(response.status_code, 200, response.text)
        items = {item["protocol"]: item for item in response.json()}
        self.assertEqual(set(items), {"s3", "git", "webdav", "mcp"})
        for key in ("digest", "encrypted_secret", "token_hash", "access_key_id", self.auth[1]):
            self.assertNotIn(key, response.text)
        for kind in ("s3", "git", "webdav"):
            self.assertIn(self.folder.name, items[kind]["target"])
        for kind in ("s3", "git"):
            self.assertTrue(items[kind]["last_used_at"])
            self.assertTrue(items[kind]["last_ip"])
            self.assertTrue(items[kind]["last_user_agent"])
            self.assertIsNone(items[kind]["expires_at"])
        self.assertEqual(items["mcp"]["target"], "文件")
        self.assertTrue(items["mcp"]["read_only"])
        self.assertIsNone(items["mcp"]["last_used_at"])
        self.assertEqual((await self.client.delete(login + "/" + items["mcp"]["id"])).status_code, 404)
        self.assertEqual((await self.client.delete(login)).status_code, 204)
        logins = {row["device_type"]: row for row in (await self.client.get(login)).json()}
        self.assertEqual(set(logins), {"desktop", "phone"})
        self.assertTrue(logins["phone"]["is_current"])
        self.assertIsNone(logins["phone"]["revoked_at"])
        self.assertTrue(logins["desktop"]["revoked_at"])
        self.assertFalse(any(row["revoked_at"] for row in (await self.client.get(credentials)).json()))
        for kind, base in (
            ("git", self.repo + "/tokens/"),
            ("s3", "/api/v1/files/protocols/credentials/"),
            ("mcp", "/api/v1/auth/mcp/token/"),
            ("webdav", "/api/v1/auth/webdav/credentials/"),
        ):
            self.assertEqual((await self.client.delete(base + items[kind]["id"])).status_code, 204)
        history = (await self.client.get(credentials)).json()
        self.assertEqual(len(history), 4)
        self.assertTrue(all(row["revoked_at"] for row in history))
        self.assertEqual((await self.client.get(info, auth=self.auth)).status_code, 401)
        self.assertEqual((await self.s3("GET", "demo.txt")).status_code, 403)

    async def test_MCP令牌支持多个且可分别吊销(self):
        self.app.include_router(mcp_router, prefix="/api/v1")
        base = "/api/v1/auth/mcp/token"
        first = await self.client.post(base, json={"name": "电脑端", "scope": "mcp_readonly"})
        second = await self.client.post(base, json={"name": "手机端", "scope": "mcp_full"})
        self.assertEqual(first.status_code, 201, first.text)
        self.assertEqual(second.status_code, 201, second.text)
        first_data = first.json()
        second_data = second.json()
        self.assertNotEqual(first_data["token"], second_data["token"])
        listed = (await self.client.get(base)).json()
        self.assertEqual({item["name"] for item in listed}, {"电脑端", "手机端"})
        revoked = await self.client.delete(base + "/" + first_data["credential"]["id"])
        self.assertEqual(revoked.status_code, 204)
        remaining = (await self.client.get(base)).json()
        self.assertEqual([item["name"] for item in remaining], ["手机端"])

    async def test_Git令牌名称即用户名(self):
        await self.开启仓库()
        info = "/git/notes.git/info/refs?service=git-upload-pack"
        tokens = self.repo + "/tokens"
        for label in (" ", "电脑:1", "a\nb", "a" * 101):
            self.assertEqual((await self.client.post(tokens, json={"label": label})).status_code, 422)
        duplicate = await self.client.post(tokens, json={"label": " obsidian "})
        self.assertEqual(duplicate.status_code, 409)
        other = await self.client.post(tokens, json={"label": "  手机A  "})
        self.assertEqual(other.status_code, 201)
        repo = (await self.client.get("/api/v1/files/protocols/git")).json()[0]
        self.assertEqual([t["label"] for t in repo["tokens"]], ["Obsidian", "手机A"])
        for username, token in (("OBSIDIAN", self.auth[1]), ("手机a", other.text)):
            result = await self.client.get(info, auth=(username, token))
            self.assertEqual(result.status_code, 200)
        for username, token in (("git", self.auth[1]), ("手机A", self.auth[1]), ("Obsidian", other.text)):
            result = await self.client.get(info, auth=(username, token))
            self.assertEqual(result.status_code, 401)
            self.assertIn('charset="UTF-8"', result.headers["www-authenticate"])
        await self.client.delete(tokens + "/" + repo["tokens"][1]["id"])
        self.assertEqual((await self.client.get(info, auth=("手机A", other.text))).status_code, 401)
        self.assertEqual((await self.client.post(tokens, json={"label": "手机a"})).status_code, 201)

    async def test_Git仓库名保留大小写且忽略大小写判重(self):
        await self.开启仓库("MyNotes_1-A")
        base = "/api/v1/files/protocols/git"
        repo = (await self.client.get(base)).json()[0]
        self.assertEqual(repo["name"], "MyNotes_1-A")
        self.assertEqual(repo["url"], "/git/MyNotes_1-A.git")
        async with self.sessions() as db:
            other = FileFolder(name="另一目录")
            db.add(other)
            await db.commit()
        for name, status in [("mynotes_1-a", 409), ("-Notes", 422), ("A" * 64, 422)]:
            result = await self.client.post(base, json={"name": name, "root_folder_id": str(other.id)})
            self.assertEqual(result.status_code, status, result.text)

    async def test_Git重新启用汇总批量变更(self):
        for name in ("a.md", "b.md", "c.md"):
            await self.s3("PUT", name, content=b"old")
        await self.开启仓库()
        await self.client.put(self.repo + "/enabled?enabled=false")
        await self.s3("PUT", "a.md", content=b"new")
        await self.s3("DELETE", "b.md")
        await self.client.request("MOVE", "/dav/c.md", headers={"Destination": "http://test/dav/d.md"})
        await self.s3("PUT", "e.md", content=b"added")
        await self.client.put(self.repo + "/enabled?enabled=true")
        history = (await self.client.get(self.repo + "/history")).json()
        self.assertEqual(
            [item["message"] for item in history],
            ["同步: 新增 1 个文件，修改 1 个文件，删除 1 个文件，更名 1 个文件", "备份: 3 个文件"],
        )

    async def test_Git连续覆盖和历史回滚(self):
        await self.s3("PUT", "笔记.md", content=b"first")
        await self.开启仓库()
        await self.client.put("/dav/笔记.md", content=b"second")
        await self.s3("PUT", "笔记.md", content=b"third")
        history = (await self.client.get(self.repo + "/history")).json()
        self.assertEqual(len(history), 3, history)
        self.assertEqual(
            [item["message"] for item in history],
            ["修改: 笔记.md", "修改: 笔记.md", "备份: 1 个文件"],
        )
        req = {"head": history[0]["oid"], "commit": history[1]["oid"]}
        restore = await self.client.post(self.repo + "/restore", json=req)
        self.assertEqual(restore.status_code, 204, restore.text)
        self.assertEqual((await self.s3("GET", "笔记.md")).content, b"second")
        self.assertEqual((await self.client.post(self.repo + "/restore", json=req)).status_code, 409)
        restored = (await self.client.get(self.repo + "/history")).json()
        self.assertEqual(len(restored), 4)
        self.assertEqual(restored[0]["message"], f"恢复: 整个目录（{req['commit'][:12]}）")
        info = "/git/notes.git/info/refs?service=git-receive-pack"
        self.assertEqual((await self.client.get(info)).status_code, 401)
        ro = await self.client.post(self.repo + "/tokens", json={"label": "只读", "read_only": True})
        self.assertEqual((await self.client.get(info, auth=("只读", ro.text))).status_code, 403)
        self.assertEqual((await self.client.get(info, auth=self.auth)).status_code, 200)
        await self.client.put(self.repo + "/enabled?enabled=false")
        self.assertEqual((await self.client.get(info, auth=self.auth)).status_code, 401)
        self.assertEqual((await self.client.get("/dav/笔记.md")).content, b"second")

    async def test_Git文件差异和单独恢复(self):
        await self.开启仓库()
        await self.s3("PUT", "test.md", content=b"old\n")
        await self.s3("PUT", "test.md", content=b"new\n")
        await self.s3("PUT", "keep.md", content=b"keep")
        history = (await self.client.get(self.repo + "/history")).json()
        changes = await self.client.post(self.repo + "/changes", json={"commit": history[1]["oid"]})
        self.assertEqual(changes.json()[0]["status"], "修改")
        query = {"commit": history[1]["oid"], "file": "test.md"}
        diff = await self.client.post(self.repo + "/changes", json=query)
        self.assertIn("-old\n+new", diff.json())
        restore = await self.client.post(self.repo + "/restore", json={
            "commit": history[2]["oid"], "head": history[0]["oid"], "file": "test.md"
        })
        self.assertEqual(restore.status_code, 204, restore.text)
        self.assertEqual((await self.client.get("/dav/test.md")).content, b"old\n")
        self.assertEqual((await self.s3("GET", "keep.md")).content, b"keep")
        restored = (await self.client.get(self.repo + "/history")).json()
        self.assertEqual(restored[0]["message"], f"恢复: test.md（{history[2]['oid'][:12]}）")

    async def test_MultiBackup推送格式和过期提交(self):
        """按插件的无边带 report-status 格式验证首次备份及竞态拒绝。"""
        await self.开启仓库()
        with tempfile.TemporaryDirectory() as tmp:
            def command(*args, data=b""):
                return subprocess.run(
                    ["git", "-c", "user.name=Test", "-c", "user.email=test@localhost", *args],
                    cwd=tmp, input=data, check=True, capture_output=True, timeout=15
                ).stdout
            command("init", "--bare", "--initial-branch=main")
            blob = command("hash-object", "-w", "--stdin", data=b"from plugin").strip()
            tree = command("mktree", data=b"100644 blob " + blob + b"\tplugin.md\n").strip()
            oid = command("commit-tree", tree.decode(), "-m", "Obsidian").strip()
            pack = command("pack-objects", "--stdout", "--revs", data=oid + b"\n")
        line = b"0"*40 + b" " + oid + b" refs/heads/main\0report-status agent=git/isomorphic-git@1.0\n"
        payload = f"{len(line)+4:04x}".encode() + line + b"0000" + pack
        async def push():
            return await self.client.post("/git/notes.git/git-receive-pack", content=payload, auth=self.auth,
                                          headers={"Content-Type": "application/x-git-receive-pack-request"})
        result = await push()
        self.assertIn(b"ok refs/heads/main\n", result.content)
        self.assertEqual((await self.s3("GET", "plugin.md")).content, b"from plugin")
        await self.client.put("/dav/plugin.md", content=b"newer")
        self.assertIn(b"ng refs/heads/main ", (await push()).content)
        self.assertEqual((await self.s3("GET", "plugin.md")).content, b"newer")

    async def test_Git网页改名和保护目录(self):
        await self.开启仓库()
        page = await self.client.post(
            "/api/v1/files", data={"folder_id": str(self.folder.id)},
            files={"file": ("a.md", b"page", "text/markdown")},
        )
        self.assertEqual(page.status_code, 201, page.text)
        moved = await self.client.request("MOVE", "/dav/a.md", headers={"Destination": "http://test/dav/b.md"})
        self.assertEqual(moved.status_code, 201, moved.text)
        self.assertEqual((await self.s3("GET", "b.md")).content, b"page")
        self.assertEqual((await self.s3("PUT", ".git/config", content=b"bad")).status_code, 409)
        self.assertEqual((await self.s3("GET", ".git/config")).status_code, 404)
        await self.s3("DELETE", "b.md")
        history = (await self.client.get(self.repo + "/history")).json()
        self.assertEqual(
            [item["message"] for item in history],
            ["删除: b.md", "更名: a.md → b.md", "新增: a.md"],
        )
        listing = (await self.client.get("/api/v1/files/protocols/git")).json()
        self.assertEqual(listing[0]["pending"], 0)
        self.assertNotIn(self.auth[1], str(listing))
        token_id = listing[0]["tokens"][0]["id"]
        self.assertEqual((await self.client.delete(self.repo + "/tokens/" + token_id)).status_code, 204)
        result = await self.client.get("/git/notes.git/info/refs?service=git-upload-pack", auth=self.auth)
        self.assertEqual(result.status_code, 401)

    @asynccontextmanager
    async def Git客户端(self):
        """本地回环地址启动独立服务，用真实客户端验证 Git 网络协议。"""
        await self.开启仓库("Notes")
        with socket.socket() as sock, tempfile.TemporaryDirectory() as tmp:
            sock.bind(("127.0.0.1", 0))
            port = sock.getsockname()[1]
            server = uvicorn.Server(uvicorn.Config(self.app, log_level="error", lifespan="off", loop="asyncio"))
            task = asyncio.create_task(server.serve(sockets=[sock]))
            try:
                while not server.started and not task.done():
                    await asyncio.sleep(0.01)
                work = Path(tmp)
                url = f"http://{quote(self.auth[0])}:{self.auth[1]}@127.0.0.1:{port}/git/notes.git"

                async def run(*args, fail=False):
                    result = await asyncio.to_thread(
                        subprocess.run, ["git", "-c", "credential.helper=", "-c", "user.name=Test",
                                         "-c", "user.email=test@localhost", "-c", "commit.gpgsign=false",
                                         "-c", "core.autocrlf=false", *args],
                        cwd=tmp, capture_output=True, timeout=30,
                        env={**os.environ, "GIT_TERMINAL_PROMPT": "0", "NO_PROXY": "127.0.0.1"},
                    )
                    self.assertEqual(result.returncode != 0, fail, result.stderr.decode(errors="replace"))
                    return result.stdout.strip()

                await run("init", "-b", "main")
                await run("remote", "add", "origin", url)
                yield work, run, url
            finally:
                server.should_exit = True
                await task

    async def test_Git标准客户端(self):
        async with self.Git客户端() as (work, run, url):
            (work / "notes.md").write_bytes(b"one")
            await run("add", ".")
            await run("commit", "-m", "initial")
            await run("push", "origin", "main")
            self.assertEqual((await self.s3("GET", "notes.md")).content, b"one")
            self.assertEqual((await self.client.get("/dav/notes.md")).content, b"one")
            await self.client.put("/dav/notes.md", content=b"two")
            await run("push", "--force", "origin", "main", fail=True)
            await run("pull", "--ff-only", "origin", "main")
            self.assertEqual(await run("log", "-2", "--format=%s"), "修改: notes.md\ninitial".encode())
            self.assertEqual((work / "notes.md").read_bytes(), b"two")
            (work / "notes.md").unlink()
            (work / "目录").mkdir()
            (work / "目录" / "笔记.md").write_bytes(b"three")
            await run("add", "-A")
            await run("commit", "-m", "move")
            await run("push", "origin", "HEAD:refs/heads/draft")
            self.assertEqual((await self.s3("GET", "notes.md")).content, b"two")
            lock = b'<D:lockinfo xmlns:D="DAV:"><D:lockscope><D:exclusive/></D:lockscope><D:locktype><D:write/></D:locktype></D:lockinfo>'
            locked = await self.client.request("LOCK", "/dav/notes.md", content=lock)
            self.assertEqual(locked.status_code, 200, locked.text)
            await run("push", "origin", "main", fail=True)
            self.assertEqual((await self.s3("GET", "notes.md")).content, b"two")
            self.assertEqual(len((await self.client.get(self.repo + "/history")).json()), 2)
            await self.client.request("UNLOCK", "/dav/notes.md", headers={"Lock-Token": locked.headers["Lock-Token"]})
            await run("push", "origin", "main")
            self.assertEqual((await self.s3("GET", "目录/笔记.md")).content, b"three")
            self.assertEqual((await self.client.get("/dav/notes.md")).status_code, 404)
            await run("clone", "--depth=1", url, "shallow")
            self.assertEqual((work / "shallow/目录/笔记.md").read_bytes(), b"three")
            bundle = await self.client.get(self.repo + "/bundle")
            (work / "all.bundle").write_bytes(bundle.content)
            await run("bundle", "verify", "all.bundle")
            await run("clone", "all.bundle", "restored")
            self.assertEqual(await run("-C", "restored", "rev-list", "--count", "main"), b"3")

    async def test_Git可执行位同步与恢复(self):
        async with self.Git客户端() as (work, run, _):
            (work / "run.sh").write_bytes(b"echo start\n")
            await run("add", "--chmod=+x", "run.sh")
            await run("commit", "-m", "添加脚本")
            await run("push", "origin", "main")

            async def 检查文件(可执行):
                async with self.sessions() as db:
                    file = (await db.scalars(select(File).where(File.name == "run.sh"))).one()
                    self.assertEqual(file.is_executable, 可执行)
                    return file.storage_key

            key = await 检查文件(True)
            await run("update-index", "--chmod=-x", "run.sh")
            await run("commit", "-m", "取消可执行位")
            await run("push", "origin", "main")
            self.assertEqual(await 检查文件(False), key)
            history = (await self.client.get(self.repo + "/history")).json()
            self.assertEqual(len(history), 2)
            query = {"commit": history[0]["oid"], "file": "run.sh"}
            diff = (await self.client.post(self.repo + "/changes", json=query)).json()
            self.assertIn("old mode 100755\nnew mode 100644", diff)

            async def 恢复(commit, **options):
                head = (await self.client.get(self.repo + "/history")).json()[0]["oid"]
                result = await self.client.post(
                    self.repo + "/restore", json={"head": head, "commit": commit, **options}
                )
                self.assertEqual(result.status_code, 204, result.text)

            await 恢复(history[1]["oid"], file="run.sh")
            self.assertEqual(await 检查文件(True), key)
            await 恢复(history[0]["oid"])
            self.assertEqual(await 检查文件(False), key)
            await 恢复(history[1]["oid"])
            self.assertEqual(await 检查文件(True), key)

            await self.client.put("/dav/run.sh", content=b"echo changed\n")
            moved = await self.client.request(
                "MOVE", "/dav/run.sh", headers={"Destination": "http://test/dav/start.sh"}
            )
            self.assertEqual(moved.status_code, 201, moved.text)
            await run("fetch", "origin", "main")
            for ref, name in (("FETCH_HEAD", "start.sh"), ("FETCH_HEAD~1", "run.sh")):
                mode = (await run("ls-tree", ref, name)).split()[0]
                self.assertEqual(mode, b"100755")
