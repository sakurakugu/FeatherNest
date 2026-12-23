"""音乐播放器配置与公开歌单路由。"""

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Response, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.music.schemas import (
    公开音乐配置信息,
    音乐歌单预览请求,
    音乐歌单预览响应,
    音乐设置信息,
    音乐设置更新,
)
from app.modules.music.service import (
    更新音乐设置 as 更新音乐设置_service,
    获取公开歌词 as 获取公开歌词_service,
    获取公开音乐配置 as 获取公开音乐配置_service,
    读取音乐设置信息 as 读取音乐设置信息_service,
    预览在线歌单 as 预览在线歌单_service,
)
from app.modules.users.models import 用户
from app.shared.auth.deps import 要求当前用户
from app.shared.db.session import get_db

router = APIRouter(prefix="/music", tags=["music"])


@router.get("/public/config", response_model=公开音乐配置信息)
async def 获取公开音乐配置(
    response: Response,
    db: AsyncSession = Depends(get_db),
):
    """获取博客前台使用的音乐配置与播放歌单。"""
    payload = await 获取公开音乐配置_service(db)
    # 后台修改后应立即生效，禁止浏览器直接复用旧响应。
    response.headers["Cache-Control"] = "no-cache"
    return payload


@router.get("/public/lyric/{track_id}")
async def 获取公开歌词(
    track_id: str,
    db: AsyncSession = Depends(get_db),
):
    """获取在线歌单曲目的歌词文本。"""
    歌词文本 = await 获取公开歌词_service(db, track_id)
    if 歌词文本 is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="歌词不存在")
    return Response(
        content=歌词文本,
        media_type="text/plain; charset=utf-8",
        headers={"Cache-Control": "public, max-age=3600"},
    )


@router.get("/settings", response_model=音乐设置信息)
async def 读取音乐设置(
    _current_user: 用户 = Depends(要求当前用户),
    db: AsyncSession = Depends(get_db),
):
    """读取后台音乐播放器配置。"""
    return await 读取音乐设置信息_service(db)


@router.patch("/settings", response_model=音乐设置信息)
async def 更新音乐设置(
    body: 音乐设置更新,
    _current_user: 用户 = Depends(要求当前用户),
    db: AsyncSession = Depends(get_db),
):
    """更新后台音乐播放器配置。"""
    return await 更新音乐设置_service(db, body)


@router.post("/preview", response_model=音乐歌单预览响应)
async def 预览在线歌单(
    body: 音乐歌单预览请求,
    _current_user: 用户 = Depends(要求当前用户),
    db: AsyncSession = Depends(get_db),
):
    """测试在线歌单参数是否可用。"""
    return await 预览在线歌单_service(db, body)
