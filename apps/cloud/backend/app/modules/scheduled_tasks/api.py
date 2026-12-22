"""仅拥有者可管理和执行自定义脚本。"""

from typing import Literal
import asyncio
import re
import subprocess
import sys
from uuid import UUID
from pathlib import Path

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.shared.db.sorting import 中文自然排序
from app.modules.scheduled_tasks import service
from app.modules.scheduled_tasks.models import 定时任务, 任务运行
from app.modules.scheduled_tasks.runner import 查找运行时
from app.core.config import settings
from app.modules.notifications.service import _加密配置, _解密配置
from app.modules.scheduled_tasks.schemas import 任务配置, 任务信息, 运行摘要, 运行详情
from app.shared.auth.deps import 要求当前用户
from app.shared.db.session import get_db
from app.shared.kernel.logger import get_logger

logger = get_logger(__name__)

router = APIRouter(
    prefix="/scheduled-tasks", tags=["scheduled-tasks"], dependencies=[Depends(要求当前用户)]
)

任务目录 = Path(settings.SCHEDULED_TASKS_DIR).resolve()
文件根目录 = 任务目录 / "files"
依赖目录 = 任务目录 / "packages"
全局变量文件 = 任务目录 / "global-environment.enc"


def _安全路径(name: str) -> Path:
    if not name or "\\" in name or name.startswith("/") or any(part in {"", ".", ".."} for part in name.split("/")):
        raise HTTPException(400, "文件路径无效")
    path = (文件根目录 / name).resolve()
    if not path.is_relative_to(文件根目录.resolve()):
        raise HTTPException(400, "文件路径无效")
    return path


@router.get("/files")
async def 列出脚本文件():
    文件根目录.mkdir(parents=True, exist_ok=True)
    return [{"path": path.relative_to(文件根目录).as_posix(), "size": path.stat().st_size}
            for path in sorted(文件根目录.rglob("*")) if path.is_file()]


@router.get("/files/{file_path:path}")
async def 读取脚本文件(file_path: str):
    path = _安全路径(file_path)
    if not path.is_file():
        raise HTTPException(404, "脚本文件不存在")
    if path.stat().st_size > 1_000_000:
        raise HTTPException(413, "脚本文件超过 1 MB")
    return {"path": file_path, "content": path.read_text(encoding="utf-8")}


@router.put("/files/{file_path:path}")
async def 保存脚本文件(file_path: str, body: dict, db: AsyncSession = Depends(get_db)):
    content = body.get("content")
    if not isinstance(content, str) or len(content.encode("utf-8")) > 1_000_000:
        raise HTTPException(400, "文件内容无效或超过 1 MB")
    path = _安全路径(file_path)
    path_parts = file_path.split("/")
    task_script = len(path_parts) == 2 and path_parts[1] in {"main.py", "main.cjs", "main.sh"}
    if task_script and len(content.encode("utf-8")) > 200_000:
        raise HTTPException(413, "任务脚本超过 200 KB")
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(content, encoding="utf-8")
    if task_script:
        try:
            task_id = UUID(path_parts[0])
        except ValueError:
            task_id = None
        if task_id:
            task = await db.get(定时任务, task_id)
            if task:
                task.script = content
                await db.commit()
    return {"path": file_path, "size": path.stat().st_size}


@router.delete("/files/{file_path:path}", status_code=204)
async def 删除脚本文件(file_path: str):
    path = _安全路径(file_path)
    if not path.is_file():
        raise HTTPException(404, "脚本文件不存在")
    path.unlink()
    return Response(status_code=204)


@router.post("/dependencies/python")
async def 安装Python依赖(body: dict):
    packages = body.get("packages")
    if not isinstance(packages, list) or not 1 <= len(packages) <= 50 or any(
        not isinstance(item, str) or not re.fullmatch(r"[A-Za-z0-9_.-]+(?:==[A-Za-z0-9_.+!-]+)?", item)
        for item in packages
    ):
        raise HTTPException(400, "依赖仅支持包名或固定版本号，最多 50 项")
    target = 依赖目录 / "python"
    target.mkdir(parents=True, exist_ok=True)
    command = [sys.executable, "-m", "pip", "install", "--disable-pip-version-check", "--target", str(target), *packages]
    try:
        result = await asyncio.to_thread(subprocess.run, command, capture_output=True, text=True, timeout=600)
    except subprocess.TimeoutExpired:
        raise HTTPException(408, "Python 依赖安装超时") from None
    logger.info("定时任务 Python 依赖安装完成：包数=%s，退出码=%s", len(packages), result.returncode)
    if result.returncode:
        raise HTTPException(400, "依赖安装失败：" + result.stderr[-2000:])
    return {"installed": packages}


@router.post("/dependencies/node")
async def 安装Node依赖(body: dict):
    packages = body.get("packages")
    package_pattern = re.compile(r"(?:@[A-Za-z0-9_.-]+/)?[A-Za-z0-9_.-]+(?:@[A-Za-z0-9_.+-]+)?")
    if not isinstance(packages, list) or not 1 <= len(packages) <= 50 or any(
        not isinstance(item, str) or not package_pattern.fullmatch(item) for item in packages
    ):
        raise HTTPException(400, "依赖仅支持包名或固定版本号，最多 50 项")
    target = 依赖目录 / "node"
    target.mkdir(parents=True, exist_ok=True)
    command = ["npm", "install", "--prefix", str(target), "--no-audit", "--no-fund", *packages]
    try:
        result = await asyncio.to_thread(subprocess.run, command, capture_output=True, text=True, timeout=600)
    except subprocess.TimeoutExpired:
        raise HTTPException(408, "Node.js 依赖安装超时") from None
    logger.info("定时任务 Node.js 依赖安装完成：包数=%s，退出码=%s", len(packages), result.returncode)
    if result.returncode:
        raise HTTPException(400, "依赖安装失败：" + result.stderr[-2000:])
    return {"installed": packages}


@router.get("/environment/global")
async def 获取全局变量():
    if not 全局变量文件.is_file():
        return {"keys": []}
    return {"keys": sorted(_解密配置(全局变量文件.read_text(encoding="ascii")))}


@router.put("/environment/global")
async def 保存全局变量(body: dict):
    environment = body.get("environment")
    if not isinstance(environment, dict) or len(environment) > 100 or sum(
        len(key.encode("utf-8")) + len(value.encode("utf-8"))
        for key, value in environment.items()
        if isinstance(key, str) and isinstance(value, str)
    ) > 65536 or any(
        not isinstance(key, str) or not re.fullmatch(r"[A-Za-z_][A-Za-z0-9_]*", key)
        or not isinstance(value, str) or "\0" in value
        for key, value in environment.items()
    ):
        raise HTTPException(400, "全局环境变量必须是有效的字符串键值对象，最多 100 项")
    全局变量文件.parent.mkdir(parents=True, exist_ok=True)
    全局变量文件.write_text(_加密配置(environment), encoding="ascii")
    logger.info("定时任务全局环境变量已更新：变量数=%s", len(environment))
    return {"keys": sorted(environment)}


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
        "task_name": 中文自然排序(任务运行.task_name),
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
                query.order_by(order, 任务运行.created_at.desc(), 任务运行.id.asc())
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
    run = await service.获取运行(db, run_id)
    log_path = 任务目录 / "runs" / str(run_id) / "output.log"
    output = log_path.read_text(encoding="utf-8") if log_path.is_file() else ""
    return {**运行摘要.model_validate(run).model_dump(), "output": output}


@router.post("/runs/{run_id}/cancel", response_model=运行摘要)
async def 取消运行(run_id: UUID, db: AsyncSession = Depends(get_db)):
    return await service.停止运行(db, run_id)
