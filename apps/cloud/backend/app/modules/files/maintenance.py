"""上传对象预登记、废弃分片和失败清理任务。"""

from datetime import timedelta

from sqlalchemy import any_, delete, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession
from starlette.concurrency import run_in_threadpool

from app.modules.files.git_models import GitChange
from app.modules.files.locking import 锁定文件事务
from app.modules.files.models import File, FileMultipartUpload, StorageCleanup, S3ObjectVersion, FileCredential
from app.shared.db.timestamps import utcnow
from app.shared.kernel.logger import get_logger
from app.shared.storage.client import 删除对象

logger = get_logger(__name__)


async def 预登记上传对象(db, storage_key: str) -> None:
    """独立提交清理标记，进程中断后也能找回未发布的对象。"""
    async with AsyncSession(bind=db.bind, expire_on_commit=False) as reservation:
        reservation.add(StorageCleanup(storage_key=storage_key))
        await reservation.commit()


async def 标记对象已发布(db, storage_key: str) -> None:
    """与文件发布处于同一事务，避免清理已引用内容。"""
    await db.execute(delete(StorageCleanup).where(StorageCleanup.storage_key == storage_key))


async def 安排对象清理(db, keys) -> None:
    """幂等登记需要重试的对象清理。"""
    values = [
        {"storage_key": key, "created_at": utcnow() - timedelta(days=8)} for key in set(keys) if key
    ]
    if values:
        await db.execute(insert(StorageCleanup).values(values).on_conflict_do_nothing())


async def 清理存储任务(db) -> None:
    """回收七天未完成的分片上传，重试清理超过一天的孤立对象。"""
    await 锁定文件事务(db)
    now = utcnow()
    expired = list(await db.scalars(select(FileCredential).where(FileCredential.expires_at < now - timedelta(days=7))))
    for credential in expired:
        await db.delete(credential)
    uploads = list(await db.scalars(select(FileMultipartUpload)))
    protected = set()
    for upload in uploads:
        keys = [part["storage_key"] for part in upload.parts.values()]
        if upload.created_at < now - timedelta(days=7):
            await 安排对象清理(db, keys)
            await db.delete(upload)
        else:
            protected.update(keys)
    await db.flush()
    pending = list(
        await db.scalars(
            select(StorageCleanup)
            .where(StorageCleanup.created_at < now - timedelta(days=1))
            .limit(500)
        )
    )
    for task in pending:
        if task.storage_key in protected:
            continue
        if await db.scalar(select(GitChange.id).where(task.storage_key == any_(GitChange.pins)).limit(1)):
            continue
        referenced = await db.scalar(
            select(File.id).where(File.storage_key == task.storage_key).limit(1)
        )
        version_reference = await db.scalar(select(S3ObjectVersion.id).where(S3ObjectVersion.storage_key == task.storage_key).limit(1))
        if referenced is not None or version_reference is not None:
            await db.delete(task)
            continue
        try:
            await run_in_threadpool(删除对象, task.storage_key)
            await db.delete(task)
        except Exception:
            logger.warning("存储对象清理失败，将再次重试：key=%s", task.storage_key, exc_info=True)
    await db.commit()
