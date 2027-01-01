"""RSS 与 Atom 订阅接口。"""

from __future__ import annotations

from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession
from starlette.responses import Response

from app.integrations.rss.service import 构建Atom_XML, 构建RSS_XML
from app.modules.feed.schemas import FeedItemRead
from app.modules.feed.service import 列出Feed条目
from app.modules.site.service import 读取站点内容
from app.modules.system.service import 读取站点作者名
from app.shared.db.session import get_db

router = APIRouter(prefix="/rss.xml", tags=["rss"])
atom_router = APIRouter(prefix="/atom.xml", tags=["atom"])


async def 读取最新订阅条目(db: AsyncSession) -> list[FeedItemRead]:
    """读取匿名可见的首页 Feed 第一页，供 RSS 与 Atom 订阅共用。"""
    paginated = await 列出Feed条目(
        db,
        page=1,
        page_size=20,
        current_user=None,
        category=None,
        tag=None,
        search=None,
    )
    return paginated.items


@router.get("", response_class=Response)
async def rss_feed(db: AsyncSession = Depends(get_db)) -> Response:
    """获取 RSS 2.0 订阅（仅公开文章）。"""
    items = await 读取最新订阅条目(db)
    站点内容 = await 读取站点内容(db)
    xml = 构建RSS_XML(items, title=站点内容.title, description=站点内容.description)
    return Response(content=xml, media_type="application/rss+xml; charset=utf-8")


@atom_router.get("", response_class=Response)
async def atom_feed(db: AsyncSession = Depends(get_db)) -> Response:
    """获取 Atom 1.0 订阅（仅公开文章）。"""
    items = await 读取最新订阅条目(db)
    站点内容 = await 读取站点内容(db)
    xml = 构建Atom_XML(
        items,
        title=站点内容.title,
        subtitle=站点内容.description,
        author_name=await 读取站点作者名(db),
    )
    return Response(content=xml, media_type="application/atom+xml; charset=utf-8")
