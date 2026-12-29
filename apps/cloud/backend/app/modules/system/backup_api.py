"""仅允许已登录的拥有者配置、创建和下载备份。"""

import logging
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import FileResponse
from pydantic import BaseModel
from sqlalchemy.ext.asyncio import AsyncSession
from starlette.concurrency import run_in_threadpool

from app.modules.system import backup, backup_r2
from app.shared.auth.deps import 要求当前用户
from app.shared.db.session import get_db

logger = logging.getLogger("feathernest.backup")
router = APIRouter(prefix="/system/backups", tags=["system"], dependencies=[Depends(要求当前用户)])


class 发起备份请求(BaseModel):
    target: backup.备份目标


@router.get("/r2")
async def 获取备份配置(db: AsyncSession = Depends(get_db)) -> backup_r2.R2摘要 | None:
    config = await backup_r2.读取配置(db)
    if not config:
        return None
    return backup_r2.R2摘要(
        **config.model_dump(exclude={"secret_access_key"}), has_secret=bool(config.secret_access_key),
    )


@router.put("/r2", status_code=204)
async def 保存备份配置(body: backup_r2.R2配置, db: AsyncSession = Depends(get_db)):
    await backup_r2.保存配置(db, body)


@router.delete("/r2", status_code=204)
async def 清除备份配置(db: AsyncSession = Depends(get_db)):
    await backup_r2.清除配置(db)


@router.get("")
def 备份历史() -> list[backup.备份记录]:
    return backup.列出记录()


@router.post("", status_code=202)
async def 发起备份(body: 发起备份请求, db: AsyncSession = Depends(get_db)) -> backup.备份记录:
    config = await backup_r2.读取配置(db) if body.target == "r2" else None
    return await run_in_threadpool(backup.启动备份, body.target, config)


@router.get("/{job_id}/download", response_class=FileResponse)
def 下载备份(job_id: UUID) -> FileResponse:
    root = backup.备份目录()
    job = backup.读取记录(root, job_id)
    path = backup.归档路径(root, job_id)
    if job.target != "local" or job.status != "success" or path.is_symlink() or not path.is_file():
        raise HTTPException(404, "找不到可下载的本地备份")
    logger.info("下载本地备份，任务=%s", job_id)
    return FileResponse(path, filename=path.name, media_type="application/zip", headers={"Cache-Control": "no-store"})


@router.delete("/{job_id}", status_code=204)
def 删除备份记录(job_id: UUID):
    root = backup.备份目录()
    job = backup.读取记录(root, job_id)
    if job.target == "local":
        backup.归档路径(root, job_id).unlink(missing_ok=True)
    (root / f"{job_id}.json").unlink(missing_ok=True)
    logger.info("删除备份记录，任务=%s，目标=%s", job_id, job.target)
