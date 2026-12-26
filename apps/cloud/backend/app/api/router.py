"""应用级路由注册模块。"""

from __future__ import annotations

from fastapi import FastAPI

from app.api.health import router as health_router
from app.api.public_files import router as public_files_router
from app.api.v1.router import register_v1_routers
from app.modules.notifications.ntfy_api import ntfy_router
from app.modules.webdav.api import router as webdav_router
from app.modules.files.git_api import http_router as git_router
from app.modules.files.s3_api import router as s3_router

API_PREFIX = "/api"


def 注册API路由(app: FastAPI, *, include_dev_auth: bool) -> None:
    """注册应用的全部 API 路由。"""
    app.include_router(health_router, prefix=API_PREFIX)
    app.include_router(public_files_router)
    app.include_router(webdav_router)
    app.include_router(s3_router)
    app.include_router(git_router)
    register_v1_routers(app, include_dev_auth=include_dev_auth)
    # ntfy 兼容路由：支持 /api/v1/notifications/ntfy 与 /ntfy
    app.include_router(ntfy_router, prefix="/api/v1/notifications/ntfy")