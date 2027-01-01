"""流式生成可用 pg_restore 和 S3 客户端恢复的 ZIP64 备份。"""

import hashlib
import json
import logging
import os
import subprocess
from collections.abc import Callable
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile

from sqlalchemy.engine import make_url

from app.core.config import settings
from app.shared.storage.client import 创建存储客户端

logger = logging.getLogger("feathernest.backup")


def 导出数据库(path: Path) -> None:
    url = make_url(settings.DATABASE_URL)
    host, port = url.host, url.port or 5432
    command = ["pg_dump"]
    if settings.POSTGRES_MODE == "standalone" and settings.APP_ENV == "development" and host in {"127.0.0.1", "localhost"} and port == 15432:
        # 宿主机开发环境复用本项目数据库容器，生产镜像自带同版本的 pg_dump。
        command = ["docker", "exec", "-e", "PGPASSWORD", "feathernest-postgres-1", "pg_dump"]
        host, port = "127.0.0.1", 5432
    环境 = {**os.environ, "PGPASSWORD": url.password or ""}
    if isinstance(url.query.get("ssl"), str):
        环境["PGSSLMODE"] = str(url.query["ssl"])
    command.extend([
        "--format=custom", "--no-password", "--lock-wait-timeout=60s",
        "--host", host or "localhost", "--port", str(port),
        "--username", url.username or "", "--dbname", url.database or "",
    ])
    with path.open("wb") as output:
        result = subprocess.run(
            command, stdout=output, stderr=subprocess.PIPE, timeout=7200,
            env=环境,
        )
    with path.open("rb") as handle:
        if result.returncode or handle.read(5) != b"PGDMP":
            logger.error("pg_dump 导出失败，退出码=%s", result.returncode)
            raise RuntimeError("数据库导出失败")


def 写入存储桶(archive: ZipFile, index: Path, progress: Callable[[int], None]) -> int:
    client = 创建存储客户端()
    bucket = settings.STORAGE_BUCKET
    count = 0
    with index.open("w", encoding="utf-8") as output:
        for item in client.list_objects(bucket, recursive=True):
            # 对象键可能含有相对路径或文件系统保留字符，只在清单里记录原键。
            name = f"objects/{count:09d}"
            response = client.get_object(bucket, item.object_name, request_headers={"If-Match": f'"{item.etag}"'})
            size = 0
            digest = hashlib.sha256()
            try:
                with archive.open(name, "w", force_zip64=True) as target:
                    for chunk in response.stream(1024 * 1024, decode_content=False):
                        target.write(chunk)
                        size += len(chunk)
                        digest.update(chunk)
                if size != item.size:
                    raise ValueError("对象大小与列表不符")
                metadata = {
                    k: v for k, v in response.headers.items()
                    if k.lower().startswith("x-amz-meta-") or k.lower() in {
                        "content-type", "content-encoding", "content-disposition", "content-language", "cache-control",
                    }
                }
            finally:
                response.close()
                response.release_conn()
            output.write(json.dumps({
                "key": item.object_name, "path": name, "size": size,
                "sha256": digest.hexdigest(), "headers": metadata,
            }, ensure_ascii=False) + "\n")
            count += 1
            if count % 100 == 0:
                progress(count)
    archive.write(index, "objects.jsonl", compress_type=ZIP_DEFLATED)
    return count


def 写入脚本文件(archive: ZipFile) -> int:
    root = Path(settings.SCHEDULED_TASKS_DIR).resolve()
    count = 0
    files = root / "files"
    paths = [root / "global-environment.enc"]
    if files.is_dir() and not files.is_symlink():
        paths.extend(files.rglob("*"))
    for path in paths:
        if path.is_file() and not path.is_symlink() and path.resolve().is_relative_to(root):
            archive.write(path, "scheduled-tasks/" + path.relative_to(root).as_posix())
            count += 1
    return count


def 打包数据(path: Path, started_at: str, progress: Callable[[str, int], None]) -> int:
    dump = path.with_suffix(".dump")
    index = path.with_suffix(".jsonl")
    progress("正在导出 PostgreSQL", 0)
    for file in (path, dump, index):
        file.touch(mode=0o600, exist_ok=False)
    导出数据库(dump)
    with ZipFile(path, "w", allowZip64=True) as archive:
        archive.write(dump, "postgres.dump")
        dump.unlink()
        progress("正在备份对象存储", 0)
        count = 写入存储桶(archive, index, lambda n: progress("正在备份对象存储", n))
        progress("正在备份定时任务文件", count)
        scripts = 写入脚本文件(archive)
        archive.writestr("manifest.json", json.dumps({
            "version": 1, "started_at": started_at, "database": "postgres.dump",
            "bucket": settings.STORAGE_BUCKET, "object_count": count,
            "object_index": "objects.jsonl", "scheduled_file_count": scripts,
        }, ensure_ascii=False, indent=2))
    return count
