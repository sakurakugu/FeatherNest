"""仅拥有者可管理和执行自定义脚本。"""

from typing import Literal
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

router = APIRouter(
    prefix="/scheduled-tasks", tags=["scheduled-tasks"], dependencies=[Depends(要求当前用户)]
)


@router.get("/runtimes")
async def 获取运行时():
    return {runtime: 查找运行时(runtime) for runtime in ("python", "node", "shell")}


@router.get("", response_model=list[任务信息])
async def 列出任务(db: AsyncSession = Depends(get_db)):
    tasks = (
        (await db.execute(select(定时任务).order_by(定时任务.created_at.desc()))).scalars().all()
    )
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
    if (
        await db.execute(
            select(任务运行.id).where(
                任务运行.task_id == task_id, 任务运行.status.in_(service.活跃状态)
            )
        )
    ).first():
        raise HTTPException(409, "请先停止排队或执行中的任务")
    await db.delete(task)
    return Response(status_code=204)


@router.post("/{task_id}/run", response_model=运行摘要, status_code=202)
async def 手动执行(task_id: UUID, db: AsyncSession = Depends(get_db)):
    return await service.加入队列(db, await service.获取任务(db, task_id), "manual")


# 运行历史支持按任务、触发方式、状态、关键词筛选与排序。
@router.get("/runs/history")
async def 运行历史(
    task_id: UUID | None = None,
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=100),
    keyword: str | None = Query(None),
    trigger: Literal["manual", "schedule"] | None = Query(None),
    status: Literal[
        "queued",
        "running",
        "success",
        "failed",
        "cancelled",
        "timed_out",
        "interrupted",
    ]
    | None = Query(None),
    sort_by: Literal[
        "task_name",
        "trigger",
        "status",
        "started_at",
        "finished_at",
        "exit_code",
        "created_at",
    ] = Query("created_at"),
    sort_order: Literal["asc", "desc"] = Query("desc"),
    db: AsyncSession = Depends(get_db),
):
    base_conditions = []
    if task_id:
        base_conditions.append(任务运行.task_id == task_id)
    if keyword and keyword.strip():
        base_conditions.append(任务运行.task_name.ilike(f"%{keyword.strip()}%"))
    base_query = select(任务运行).where(*base_conditions)
    count_rows = (
        await db.execute(
            select(任务运行.trigger, func.count())
            .where(*base_conditions)
            .group_by(任务运行.trigger)
        )
    ).all()
    trigger_counts = {trigger: count for trigger, count in count_rows}
    query = base_query
    if trigger:
        query = query.where(任务运行.trigger == trigger)
    if status:
        query = query.where(任务运行.status == status)
    total = (await db.execute(select(func.count()).select_from(query.subquery()))).scalar_one()
    sort_columns = {
        "task_name": 任务运行.task_name,
        "trigger": 任务运行.trigger,
        "status": 任务运行.status,
        "started_at": func.coalesce(任务运行.started_at, 任务运行.created_at),
        "finished_at": 任务运行.finished_at,
        "exit_code": 任务运行.exit_code,
        "created_at": 任务运行.created_at,
    }
    sort_column = sort_columns[sort_by]
    order = (
        sort_column.asc().nulls_last() if sort_order == "asc" else sort_column.desc().nulls_last()
    )
    runs = (
        (
            await db.execute(
                query.order_by(order, 任务运行.created_at.desc())
                .offset((page - 1) * page_size)
                .limit(page_size)
            )
        )
        .scalars()
        .all()
    )
    return {
        "items": [运行摘要.model_validate(run) for run in runs],
        "total": total,
        "counts": {
            "all": sum(trigger_counts.values()),
            "manual": trigger_counts.get("manual", 0),
            "schedule": trigger_counts.get("schedule", 0),
        },
    }


@router.get("/runs/{run_id}", response_model=运行详情)
async def 运行日志(run_id: UUID, db: AsyncSession = Depends(get_db)):
    return await service.获取运行(db, run_id)


@router.post("/runs/{run_id}/cancel", response_model=运行摘要)
async def 取消运行(run_id: UUID, db: AsyncSession = Depends(get_db)):
    return await service.停止运行(db, run_id)
