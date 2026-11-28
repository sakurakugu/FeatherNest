"""用户公共校验与数据处理。"""

from __future__ import annotations

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.users.models import 用户


def 规范化用户名输入(value: str) -> str:
    """规范化用户名输入。"""
    normalized = value.strip()
    if not normalized:
        raise HTTPException(status_code=400, detail="用户名不能为空")
    return normalized


async def 获取唯一用户(db: AsyncSession) -> 用户:
    """读取站点唯一账号。"""
    result = await db.execute(select(用户).limit(1))
    user = result.scalar_one_or_none()
    if user is None:
        raise HTTPException(status_code=404, detail="账号不存在")
    return user
