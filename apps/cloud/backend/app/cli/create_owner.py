"""创建首个 owner 用户的显式命令。"""

from __future__ import annotations

import asyncio

from sqlalchemy import select

from app.core.security import 哈希密码
from app.modules.users.defaults import 默认关于我, 默认密码, 默认用户名
from app.modules.users.models import 用户
from app.shared.db.session import async_session_factory, engine


async def 创建首个Owner() -> bool:
    """仅在 user 表为空时创建 owner，返回是否实际创建。"""
    async with async_session_factory() as db:
        result = await db.execute(select(用户).limit(1))
        if result.scalar_one_or_none() is not None:
            return False

        owner = 用户(
            username=默认用户名,
            password_hash=哈希密码(默认密码),
            about=默认关于我,
        )
        db.add(owner)
        await db.commit()
        return True


async def 主程序() -> int:
    """执行 owner 初始化并释放数据库引擎。"""
    try:
        created = await 创建首个Owner()
        if created:
            print(f"已创建默认用户：{默认用户名}，请登录后立即修改密码")
            return 0
        print("创建取消：数据库中已经存在用户，未修改任何数据。")
        return 1
    finally:
        await engine.dispose()


if __name__ == "__main__":
    raise SystemExit(asyncio.run(主程序()))
