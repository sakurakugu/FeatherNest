"""备份任务在独立线程执行，状态和本地归档在同一持久目录内原子发布。"""

import errno
import hashlib
import logging
import threading
from datetime import datetime
from pathlib import Path
from typing import Literal
from uuid import UUID

from fastapi import HTTPException
from filelock import FileLock, Timeout
from pydantic import BaseModel, ConfigDict

from app.core.config import settings
from app.modules.system import backup_r2
from app.modules.system.backup_archive import 打包数据
from app.shared.db.timestamps import utcnow
from app.utils.uuid import generate_uuid7

logger = logging.getLogger("feathernest.backup")
备份目标 = Literal["local", "r2"]


class 备份记录(BaseModel):
    model_config = ConfigDict(json_schema_serialization_defaults_required=True)

    id: UUID
    target: 备份目标
    started_at: datetime
    finished_at: datetime | None = None
    status: Literal["running", "success", "failed"] = "running"
    message: str = "正在准备备份"
    object_count: int = 0
    size: int = 0
    sha256: str = ""
    location: str


def 备份目录() -> Path:
    root = Path(settings.BACKUP_DIR).resolve()
    root.mkdir(parents=True, exist_ok=True, mode=0o700)
    return root


def 归档路径(root: Path, job_id: UUID) -> Path:
    return root / f"feathernest-{job_id}.zip"


def _写入状态(root: Path, job: 备份记录) -> None:
    temp = root / "running.tmp"
    temp.write_text(job.model_dump_json(), encoding="utf-8")
    # Windows 不允许替换已被轮询进程打开的文件。读写状态只短暂持锁，不等待整次备份。
    with FileLock(root / "status.lock"):
        temp.replace(root / "running.json")
        if job.status != "running":
            (root / "running.json").replace(root / f"{job.id}.json")


def _清理临时文件(root: Path) -> None:
    for suffix in ("part", "dump", "jsonl"):
        (root / f"backup.{suffix}").unlink(missing_ok=True)


def _处理上次中断(root: Path) -> None:
    """仅在持有目录锁时调用，避免将其他进程的任务误判为中断。"""
    _清理临时文件(root)
    active = root / "running.json"
    if not active.exists():
        return
    job = 备份记录.model_validate_json(active.read_bytes())
    if job.status == "running":
        logger.warning("检测到备份中断，任务=%s", job.id)
        path = 归档路径(root, job.id)
        if job.target == "local" and path.is_file() and not path.is_symlink():
            # 只有写完并计算摘要的归档才会原子改名，可能尚未来得及发布最终状态。
            with path.open("rb") as handle:
                job.sha256 = hashlib.file_digest(handle, "sha256").hexdigest()
            job.size = path.stat().st_size
            job.status = "success"
            job.message = "备份完成"
        else:
            job.status = "failed"
            job.message = "服务中断，请检查目标位置后重新备份"
        job.finished_at = utcnow()
    _写入状态(root, job)


def 读取记录(root: Path, job_id: UUID) -> 备份记录:
    try:
        return 备份记录.model_validate_json((root / f"{job_id}.json").read_bytes())
    except FileNotFoundError:
        raise HTTPException(404, "备份记录不存在") from None


def 列出记录() -> list[备份记录]:
    root = 备份目录()
    jobs = []
    if (root / "running.json").exists():
        try:
            with FileLock(root / "backup.lock", timeout=0):
                _处理上次中断(root)
        except Timeout:
            try:
                with FileLock(root / "status.lock"):
                    jobs.append(备份记录.model_validate_json((root / "running.json").read_bytes()))
            except FileNotFoundError:
                pass
    for path in sorted(root.glob("*-*-*-*-*.json"), reverse=True):
        try:
            job = 备份记录.model_validate_json(path.read_bytes())
        except (FileNotFoundError, ValueError):
            logger.warning("跳过已删除或无效的备份记录，文件=%s", path.name)
            continue
        if not jobs or jobs[0].id != job.id:
            jobs.append(job)
    return jobs


def _执行备份(root: Path, lock: FileLock, job: 备份记录, config: backup_r2.R2配置 | None) -> None:
    path = root / "backup.part"

    def progress(message: str, count: int = 0) -> None:
        job.message = message
        job.object_count = count
        _写入状态(root, job)

    client = None
    try:
        logger.info("开始备份，任务=%s，目标=%s", job.id, job.target)
        if config:
            progress("正在连接 R2")
            client = backup_r2.创建客户端(config)
            client.head_bucket(Bucket=config.bucket)
        count = 打包数据(path, job.started_at.isoformat(), progress)
        progress("正在计算校验值", count)
        with path.open("rb") as handle:
            job.sha256 = hashlib.file_digest(handle, "sha256").hexdigest()
        job.size = path.stat().st_size
        if config:
            progress("正在上传至 R2", count)
            key = job.location.removeprefix(f"{config.bucket}/")
            backup_r2.上传备份(client, config.bucket, key, path, job.sha256)
        else:
            path.replace(归档路径(root, job.id))
        job.status = "success"
        job.message = "备份完成"
        logger.info("备份完成，任务=%s，对象数=%s，字节数=%s", job.id, count, job.size)
    except Exception as exc:
        logger.error("备份失败，任务=%s，阶段=%s，异常=%s", job.id, job.message, type(exc).__name__)
        job.status = "failed"
        if isinstance(exc, OSError) and exc.errno == errno.ENOSPC:
            job.message = "服务器磁盘空间不足，请清理后重试"
        elif "R2" in job.message:
            job.message = "R2 操作失败，请检查网络、存储桶、密钥和对象读写权限"
        elif "PostgreSQL" in job.message:
            job.message = "数据库导出失败，请检查 pg_dump 版本和数据库连接"
        else:
            job.message = f"{job.message.removeprefix('正在')}失败，请检查服务日志后重试"
    finally:
        try:
            if client:
                client.close()
            _清理临时文件(root)
            job.finished_at = utcnow()
            _写入状态(root, job)
        finally:
            lock.release()


def 启动备份(target: 备份目标, config: backup_r2.R2配置 | None) -> 备份记录:
    if target == "r2":
        if not config or not config.secret_access_key:
            raise HTTPException(400, "请先配置 R2 备份密钥")
        config.检查目标()
    else:
        config = None
    root = 备份目录()
    lock = FileLock(root / "backup.lock", timeout=0, thread_local=False)
    try:
        lock.acquire()
    except Timeout:
        raise HTTPException(409, "已有备份正在运行") from None
    try:
        _处理上次中断(root)
        job_id = generate_uuid7()
        name = 归档路径(root, job_id).name
        location = "/".join(filter(None, [config.bucket, config.prefix, name])) if config else name
        job = 备份记录(id=job_id, target=target, started_at=utcnow(), location=location)
        _写入状态(root, job)
        threading.Thread(
            target=_执行备份, args=(root, lock, job.model_copy(), config), name="数据备份", daemon=True,
        ).start()
        return job
    except Exception:
        lock.release()
        raise
