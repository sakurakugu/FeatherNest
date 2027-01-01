"""从实际运行后端的网络环境验证外部依赖。"""

import asyncio
import os
import sys

import asyncpg

from redis.asyncio import Redis
from sqlalchemy import text
from sqlalchemy.engine import make_url
from sqlalchemy.ext.asyncio import create_async_engine

from app.core.config import settings
from app.shared.storage.client import 确保存储桶存在


async def 初始化项目库(管理用户: str, 管理密码: str) -> None:
    """只在显式传入一次性管理员凭据时建库，不修改已有角色的密码或权限。"""
    目标 = make_url(settings.DATABASE_URL)
    用户, 库 = 目标.username, 目标.database
    if not 用户 or not 库 or 用户 == 管理用户 or not 目标.password or max(len(值.encode()) for 值 in (用户, 库)) > 63:
        raise ValueError("请指定独立的项目账号、密码和数据库")
    连接 = await asyncpg.connect(host=目标.host, port=目标.port or 5432, database="postgres",
                               user=管理用户, password=管理密码, ssl=目标.query.get("ssl"), timeout=8)
    try:
        if await 连接.fetchval("SELECT 1 FROM pg_database WHERE datname=$1", 库):
            return
        if not await 连接.fetchval("SELECT 1 FROM pg_roles WHERE rolname=$1", 用户):
            语句 = await 连接.fetchval("SELECT format('CREATE ROLE %I LOGIN PASSWORD %L', $1::text, $2::text)", 用户, 目标.password)
            await 连接.execute(语句)
        语句 = await 连接.fetchval("SELECT format('CREATE DATABASE %I OWNER %I', $1::text, $2::text)", 库, 用户)
        await 连接.execute(语句)
        print("已创建 PostgreSQL 项目专属数据库")
    finally:
        await 连接.close()


async def 检查(服务: str) -> None:
    if 服务 == "postgres":
        if os.environ.get("FN_INIT_PG_USER") and os.environ.get("FN_INIT_PG_PASSWORD"):
            await 初始化项目库(os.environ["FN_INIT_PG_USER"], os.environ["FN_INIT_PG_PASSWORD"])
        引擎 = create_async_engine(settings.DATABASE_URL, connect_args={"timeout": 8})
        try:
            async with 引擎.connect() as 连接:
                if not await 连接.scalar(text("SELECT has_schema_privilege(current_schema(), 'CREATE')")):
                    raise PermissionError("项目用户需要在目标模式建表的权限")
                if await 连接.scalar(text("""
                    SELECT to_regclass('alembic_version') IS NULL AND EXISTS (
                        SELECT FROM pg_tables WHERE schemaname = current_schema()
                    )
                """)):
                    raise RuntimeError("目标库已有其他表且没有项目迁移记录，请提供专用空库")
        finally:
            await 引擎.dispose()
    elif 服务 == "redis":
        async with Redis.from_url(settings.REDIS_URL, socket_connect_timeout=5, socket_timeout=5) as 客户端:
            await 客户端.ping()
    elif 服务 == "minio":
        确保存储桶存在()


if __name__ == "__main__":
    for 名称 in sys.argv[1:]:
        try:
            asyncio.run(检查(名称))
        except Exception as exc:
            说明 = str(exc) if type(exc) in (RuntimeError, PermissionError) else type(exc).__name__
            sys.exit(f"外部 {名称} 检查失败（{说明}），请检查地址、网络、凭据和项目权限")
        print(f"外部 {名称} 检查通过")
