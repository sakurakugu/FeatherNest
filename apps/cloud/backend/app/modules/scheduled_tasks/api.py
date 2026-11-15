"""仅拥有者可管理和执行自定义脚本。"""

from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.scheduled_tasks import service
from app.modules.scheduled_tasks.models import 定时任务, 任务运行
from app.modules.scheduled_tasks.runner import 查找运行时
from app.modules.scheduled_tasks.schemas import 任务配置, 任务信息, 运行摘要, 运行详情
from app.shared.auth.deps import 要求当前用户
from app.shared.db.session import get_db

router = APIRouter(prefix="/scheduled-tasks", tags=["scheduled-tasks"], dependencies=[Depends(要求当前用户)])


@router.get("/runtimes")
async def 获取运行时():
    return {runtime: 查找运行时(runtime) for runtime in ("python", "node", "shell")}


@router.get("", response_model=list[任务信息])
async def 列出任务(db: AsyncSession = Depends(get_db)):
    tasks = (await db.execute(select(定时任务).order_by(定时任务.created_at.desc()))).scalars().all()
    return [service.任务响应(task) for task in tasks]


@router.post("", response_model=任务信息, status_code=201)
async def 创建任务(body: 任务配置, db: AsyncSession = Depends(get_db)):
    return service.任务响应(await service.保存任务(db, body))


@router.put("/{task_id}", response_model=任务信息)
async def 更新任务(task_id: UUID, body: 任务配置, db: AsyncSession = Depends(get_db)):
    return service.任务响应(await service.保存任务(db, body, task_id))


@router.delete("/{task_id}", status_code=204)
async def 删除任务(task_id: UUID, db: AsyncSession = Depends(get_db)):
    task = await service.获取任务(db, task_id)
    if (await db.execute(select(任务运行.id).where(任务运行.task_id == task_id, 任务运行.status.in_(service.活跃状态)))).first():
        raise HTTPException(409, "请先停止排队或执行中的任务")
    await db.delete(task)
    return Response(status_code=204)


@router.post("/{task_id}/run", response_model=运行摘要, status_code=202)
async def 手动执行(task_id: UUID, db: AsyncSession = Depends(get_db)):
    return await service.加入队列(db, await service.获取任务(db, task_id), "manual")


@router.get("/runs/history")
async def 运行历史(task_id: UUID | None = None, page: int = Query(1, ge=1),
                 page_size: int = Query(20, ge=1, le=100), db: AsyncSession = Depends(get_db)):
    query = select(任务运行)
    if task_id:
        query = query.where(任务运行.task_id == task_id)
    total = (await db.execute(select(func.count()).select_from(query.subquery()))).scalar_one()
    runs = (await db.execute(query.order_by(任务运行.created_at.desc()).offset((page - 1) * page_size).limit(page_size))).scalars().all()
    return {"items": [运行摘要.model_validate(run) for run in runs], "total": total}


@router.get("/runs/{run_id}", response_model=运行详情)
async def 运行日志(run_id: UUID, db: AsyncSession = Depends(get_db)):
    return await service.获取运行(db, run_id)


@router.post("/runs/{run_id}/cancel", response_model=运行摘要)
async def 取消运行(run_id: UUID, db: AsyncSession = Depends(get_db)):
    return await service.停止运行(db, run_id)
