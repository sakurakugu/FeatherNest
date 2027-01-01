"""V1 路由注册模块。"""

from __future__ import annotations

from fastapi import FastAPI

from app.api.health import router as health_router
from app.modules.auth.api import router as auth_router
from app.modules.auth.browser_api import router as auth_browser_router
from app.modules.auth.dev_api import router as auth_dev_router
from app.modules.ai_chat.api import router as ai_chat_router
from app.integrations.holiday.api import router as calendar_router
from app.integrations.rss.api import atom_router, router as rss_router
from app.modules.announcements.api import router as announcements_router
from app.modules.articles.api import router as articles_router
from app.modules.articles.ai_api import router as articles_ai_router
from app.modules.articles.taxonomy_api import router as cat_tag_router
from app.modules.bills.api import router as bills_router
from app.modules.comments.api import router as comments_router
from app.modules.materials.api import router as materials_router
from app.modules.auth.credentials_api import router as auth_credentials_router
from app.modules.auth.device_api import router as auth_device_router
from app.modules.auth.mcp_api import router as auth_mcp_router
from app.modules.auth.oidc_api import router as auth_oidc_router
from app.modules.auth.settings_api import router as auth_settings_router
from app.modules.auth.qr_api import router as auth_qr_router
from app.modules.auth.webdav_api import router as auth_webdav_router
from app.modules.feed.api import router as feed_router
from app.modules.file_transfer.api import router as file_transfer_router
from app.modules.files.api import router as files_router
from app.modules.files.git_api import router as git_router
from app.modules.files.protocols_api import router as file_protocols_router
from app.modules.friend_links.api import router as friend_links_router
from app.modules.media.api import router as media_router
from app.modules.moments.api import router as moments_router
from app.modules.music.api import router as music_router
from app.modules.notifications.api import router as notifications_router
from app.modules.scheduled_tasks.api import router as scheduled_tasks_router
from app.modules.site.api import router as site_router
from app.modules.stats.api import router as stats_router
from app.modules.sponsor.api import router as sponsor_router
from app.modules.system.banner_api import router as banner_router
from app.modules.system.backup_api import router as backup_router
from app.modules.system.api import router as admin_router
from app.modules.todos.api import router as todos_router
from app.modules.users.api import router as users_router
from app.modules.widget.api import router as widget_router

API_V1_PREFIX = "/api/v1"


def register_v1_routers(app: FastAPI, *, include_dev_auth: bool) -> None:
    """注册 V1 版本路由。"""
    routers = (
        health_router,
        auth_router,
        auth_browser_router,
        auth_credentials_router,
        auth_device_router,
        auth_mcp_router,
        auth_oidc_router,
        auth_qr_router,
        auth_settings_router,
        auth_webdav_router,
        ai_chat_router,
        calendar_router,
        users_router,
        articles_ai_router,
        articles_router,
        cat_tag_router,
        materials_router,
        todos_router,
        bills_router,
        comments_router,
        file_transfer_router,
        git_router,
        file_protocols_router,
        files_router,
        media_router,
        stats_router,
        admin_router,
        backup_router,
        widget_router,
        announcements_router,
        friend_links_router,
        site_router,
        feed_router,
        rss_router,
        atom_router,
        moments_router,
        music_router,
        notifications_router,
        scheduled_tasks_router,
        banner_router,
        sponsor_router,
    )
    for router in routers:
        app.include_router(router, prefix=API_V1_PREFIX)

    if include_dev_auth:
        app.include_router(auth_dev_router, prefix=API_V1_PREFIX)
