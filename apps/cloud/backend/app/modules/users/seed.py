"""启动阶段的用户初始化。"""

from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import 哈希密码
from app.modules.users.defaults import 默认关于我, 默认密码, 默认用户名
from app.modules.users.models import 用户


async def 首次创建用户(db: AsyncSession) -> None:
    """数据库为空时创建唯一 owner，已有任意用户都不再新增账号。"""
    result = await db.execute(select(用户).limit(1))
    if result.scalar_one_or_none():
        return

    owner = 用户(
        username=默认用户名,
        password_hash=哈希密码(默认密码),
        about=默认关于我,
    )
    db.add(owner)
    await db.commit()
    print(f"[seed] 已创建默认用户：{默认用户名}，请登录后立即修改密码")
