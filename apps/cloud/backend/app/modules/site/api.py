"""站点运营内容接口：前台公开读取与后台管理保存。"""

from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Depends, Header
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.http_cache import 构建条件JSON响应
from app.modules.site.schemas import 公开站点内容, 站点运营内容
from app.modules.site.service import 读取公开站点内容, 读取站点内容含更新时间, 更新站点内容
from app.modules.system.ssg import 通知SSG内容变更
from app.modules.users.models import 用户
from app.shared.auth.deps import 要求当前用户
from app.shared.db.session import get_db

router = APIRouter(prefix="/site", tags=["site"])


@router.get("/public", response_model=公开站点内容)
async def 获取公开站点内容(
    if_none_match: Annotated[str | None, Header()] = None,
    if_modified_since: Annotated[str | None, Header()] = None,
    db: AsyncSession = Depends(get_db),
):
    """获取公开站点内容，供博客、SSG、RSS 与移动端统一读取。"""
    payload, last_modified = await 读取公开站点内容(db)
    return 构建条件JSON响应(
        payload,
        last_modified=last_modified,
        if_none_match=if_none_match,
        if_modified_since=if_modified_since,
        # 站点内容可被后台即时修改，不使用 max-age 直接命中旧响应；
        # 保留 ETag/Last-Modified，内容未变时仍可 304 减少传输。
        cache_scope="no-cache",
        max_age=0,
    )


@router.get("/content", response_model=站点运营内容)
async def 获取站点运营内容(
    current_user: 用户 = Depends(要求当前用户),
    db: AsyncSession = Depends(get_db),
):
    """获取完整站点运营内容（后台）。"""
    content, _ = await 读取站点内容含更新时间(db)
    return content


@router.put("/content", response_model=站点运营内容)
async def 保存站点运营内容(
    body: 站点运营内容,
    current_user: 用户 = Depends(要求当前用户),
    db: AsyncSession = Depends(get_db),
):
    """整份保存站点运营内容（后台），提交后触发 SSG 增量更新。"""
    await 更新站点内容(db, body)
    await 通知SSG内容变更(reason="站点运营内容更新")
    return body
