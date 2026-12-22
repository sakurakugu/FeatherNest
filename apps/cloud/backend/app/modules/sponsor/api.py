"""赞赏模块路由。"""

from __future__ import annotations

from uuid import UUID

from fastapi import APIRouter, Depends, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.sponsor import service
from app.modules.sponsor.schemas import (
    赞赏公开响应,
    赞赏记录创建,
    赞赏记录响应,
    赞赏记录更新,
    赞赏设置响应,
    赞赏设置更新,
)
from app.modules.users.models import 用户
from app.shared.auth.deps import 获取当前用户
from app.shared.db.session import get_db

router = APIRouter(prefix="/sponsor", tags=["sponsor"])


@router.get("", response_model=赞赏公开响应)
async def 获取赞赏公开数据(db: AsyncSession = Depends(get_db)):
    """获取博客赞赏页公开配置与打赏列表。"""
    return await service.获取赞赏公开数据(db)


@router.put("/settings", response_model=赞赏设置响应)
async def 更新赞赏设置(
    body: 赞赏设置更新,
    _user: 用户 = Depends(获取当前用户),
    db: AsyncSession = Depends(get_db),
):
    """后台更新赞赏说明、开关与赞赏方式。"""
    return await service.保存赞赏设置(db, body)


@router.get("/records", response_model=list[赞赏记录响应])
async def 获取打赏记录(
    _user: 用户 = Depends(获取当前用户),
    db: AsyncSession = Depends(get_db),
):
    """后台读取全部打赏记录。"""
    return await service.列出打赏记录(db)


@router.post("/records", response_model=赞赏记录响应, status_code=status.HTTP_201_CREATED)
async def 创建打赏记录(
    body: 赞赏记录创建,
    _user: 用户 = Depends(获取当前用户),
    db: AsyncSession = Depends(get_db),
):
    """后台创建打赏记录。"""
    return await service.创建打赏记录(db, body)


@router.patch("/records/{record_id}", response_model=赞赏记录响应)
async def 更新打赏记录(
    record_id: UUID,
    body: 赞赏记录更新,
    _user: 用户 = Depends(获取当前用户),
    db: AsyncSession = Depends(get_db),
):
    """后台更新打赏记录。"""
    return await service.更新打赏记录(db, record_id, body)


@router.delete("/records/{record_id}", status_code=status.HTTP_204_NO_CONTENT)
async def 删除打赏记录(
    record_id: UUID,
    _user: 用户 = Depends(获取当前用户),
    db: AsyncSession = Depends(get_db),
):
    """后台删除打赏记录。"""
    await service.删除打赏记录(db, record_id)
