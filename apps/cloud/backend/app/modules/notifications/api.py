"""推送渠道管理和脚本发送接口。"""

from __future__ import annotations

from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Header, HTTPException, Query, Request, Response, status
from fastapi.responses import StreamingResponse
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from pydantic import BaseModel, Field

from app.modules.friend_links.notifications import 读取友链渠道, 写入友链渠道
from app.modules.notifications.models import 推送渠道
from app.modules.notifications.history import 列出记录, 读取记录, 重发记录
from app.modules.notifications.phone import (
    初始心跳秒数, 心跳步长秒数, 手机通知流, 最长心跳秒数, 校验手机会话, 确认接收,
)
from app.shared.auth.device_deps import 获取当前设备会话

from app.modules.notifications.schemas import (
    发送模式,
    手机推送配置,
    手机推送更新,
    推送渠道创建,
    推送渠道信息,
    推送渠道更新,
    推送令牌创建,
    推送令牌创建响应,
    推送令牌信息,
    推送令牌更新,
    推送消息,
    推送发送响应,
    推送记录列表,
    推送记录详情,
)
from app.modules.notifications.service import (
    读取手机推送配置,
    保存手机推送配置,
    创建渠道,
    创建令牌,
    删除渠道,
    删除令牌,
    列出渠道,
    列出令牌,
    重置令牌,
    更新令牌,
    测试渠道,
    更新渠道,
    发送消息,
    验证令牌,
)
from app.modules.users.models import 用户
from app.shared.auth.deps import 要求当前用户
from app.shared.db.session import async_session_factory, get_db

router = APIRouter(prefix="/notifications", tags=["notifications"])


@router.get("/history", response_model=推送记录列表)
async def 获取推送记录(
    response: Response, page: int = Query(1, ge=1), size: int = Query(20, ge=1, le=100),
    keyword: str = Query("", max_length=200), _: 用户 = Depends(要求当前用户), db: AsyncSession = Depends(get_db),
):
    response.headers["Cache-Control"] = "no-store"
    return await 列出记录(db, page, size, keyword)


@router.get("/history/{record_id}", response_model=推送记录详情)
async def 获取推送详情(
    record_id: UUID, response: Response, _: 用户 = Depends(要求当前用户), db: AsyncSession = Depends(get_db),
):
    response.headers["Cache-Control"] = "no-store"
    return await 读取记录(db, record_id)


@router.post("/history/{record_id}/resend", response_model=推送发送响应)
async def 重发推送(record_id: UUID, _: 用户 = Depends(要求当前用户), db: AsyncSession = Depends(get_db)):
    return {"results": await 重发记录(db, record_id)}


@router.get("/phone/stream", response_class=StreamingResponse)
async def 订阅手机通知(
    request: Request,
    heartbeat_limit: Annotated[int, Header(
        alias="X-Phone-Heartbeat-Max", ge=初始心跳秒数, le=最长心跳秒数, multiple_of=心跳步长秒数,
        description="当前网络允许的最大空闲心跳间隔（秒）",
    )],
    last_event_id: Annotated[str | None, Header(pattern=r"^[0-9]{1,19}-[0-9]{1,19}$")] = None,
) -> StreamingResponse:
    async with async_session_factory.begin() as db:
        session = await 获取当前设备会话(request, db)
        校验手机会话(session)
    return StreamingResponse(
        手机通知流(session, last_event_id, request.headers.get("X-Phone-Claim") == "1", heartbeat_limit=heartbeat_limit),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-store, no-transform", "X-Accel-Buffering": "no"},
    )


@router.post("/phone/claim/{ticket}", status_code=status.HTTP_204_NO_CONTENT)
async def 确认手机推送(ticket: UUID, session=Depends(获取当前设备会话)):
    await 确认接收(session, ticket)


@router.get("/phone/devices", response_model=手机推送配置)
async def 获取手机推送设置(_: 用户 = Depends(要求当前用户), db: AsyncSession = Depends(get_db)):
    return await 读取手机推送配置(db)


@router.put("/phone/devices", status_code=status.HTTP_204_NO_CONTENT)
async def 更新手机推送设置(
    body: 手机推送更新, _: 用户 = Depends(要求当前用户), db: AsyncSession = Depends(get_db),
):
    await 保存手机推送配置(db, body)
    await db.commit()


class 友链推送渠道配置(BaseModel):
    """友链汇总使用的渠道。"""
    send_mode: 发送模式 = "parallel"
    channel_ids: list[UUID] = Field(default_factory=list, max_length=100)
    default_channel_ids: list[UUID] = Field(default_factory=list, max_length=100)


@router.get("/friend-link-channels", response_model=友链推送渠道配置)
async def 获取友链推送渠道(_: 用户 = Depends(要求当前用户), db: AsyncSession = Depends(get_db)):
    return await 读取友链渠道(db)


@router.put("/friend-link-channels", response_model=友链推送渠道配置)
async def 保存友链推送渠道(body: 友链推送渠道配置, _: 用户 = Depends(要求当前用户), db: AsyncSession = Depends(get_db)):
    ids = list(dict.fromkeys(body.channel_ids))
    default_ids = list(dict.fromkeys(body.default_channel_ids))
    if not set(default_ids).issubset(ids):
        raise HTTPException(status_code=400, detail="默认渠道必须属于允许渠道")
    channels = (await db.execute(select(推送渠道).where(推送渠道.id.in_(ids)))).scalars().all()
    if len(channels) != len(ids):
        raise HTTPException(status_code=400, detail="推送渠道不存在")
    await 写入友链渠道(db, ids, default_ids, body.send_mode)
    return {"channel_ids": ids, "default_channel_ids": default_ids, "send_mode": body.send_mode}


@router.get("/channels", response_model=list[推送渠道信息])
async def 获取推送渠道(_: 用户 = Depends(要求当前用户), db: AsyncSession = Depends(get_db)):
    return await 列出渠道(db)


@router.post("/channels", response_model=推送渠道信息, status_code=status.HTTP_201_CREATED)
async def 新建推送渠道(body: 推送渠道创建, _: 用户 = Depends(要求当前用户), db: AsyncSession = Depends(get_db)):
    return await 创建渠道(db, body)


@router.patch("/channels/{channel_id}", response_model=推送渠道信息)
async def 编辑推送渠道(channel_id: UUID, body: 推送渠道更新, _: 用户 = Depends(要求当前用户), db: AsyncSession = Depends(get_db)):
    return await 更新渠道(db, channel_id, body)


@router.delete("/channels/{channel_id}", status_code=status.HTTP_204_NO_CONTENT)
async def 移除推送渠道(channel_id: UUID, _: 用户 = Depends(要求当前用户), db: AsyncSession = Depends(get_db)):
    await 删除渠道(db, channel_id)


@router.post("/channels/{channel_id}/test")
async def 发送推送测试(channel_id: UUID, _: 用户 = Depends(要求当前用户), db: AsyncSession = Depends(get_db)):
    return await 测试渠道(db, channel_id)


@router.get("/tokens", response_model=list[推送令牌信息])
async def 获取推送令牌(_: 用户 = Depends(要求当前用户), db: AsyncSession = Depends(get_db)):
    return await 列出令牌(db)


@router.post("/tokens", response_model=推送令牌创建响应, status_code=status.HTTP_201_CREATED)
async def 新建推送令牌(body: 推送令牌创建, _: 用户 = Depends(要求当前用户), db: AsyncSession = Depends(get_db)):
    return await 创建令牌(db, body)


@router.patch("/tokens/{token_id}", status_code=status.HTTP_204_NO_CONTENT)
async def 编辑推送令牌(token_id: UUID, body: 推送令牌更新, _: 用户 = Depends(要求当前用户), db: AsyncSession = Depends(get_db)):
    await 更新令牌(db, token_id, body)


@router.post("/tokens/{token_id}/reset", response_model=推送令牌创建响应)
async def 重置推送令牌(token_id: UUID, _: 用户 = Depends(要求当前用户), db: AsyncSession = Depends(get_db)):
    return await 重置令牌(db, token_id)


@router.delete("/tokens/{token_id}", status_code=status.HTTP_204_NO_CONTENT)
async def 移除推送令牌(token_id: UUID, _: 用户 = Depends(要求当前用户), db: AsyncSession = Depends(get_db)):
    await 删除令牌(db, token_id)


@router.post("/send", response_model=推送发送响应)
async def 发送推送消息(
    body: 推送消息,
    authorization: Annotated[str | None, Header()] = None,
    db: AsyncSession = Depends(get_db),
):
    if authorization is None or not authorization.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="需要推送令牌")
    token_value = authorization.removeprefix("Bearer ").strip()
    if not token_value:
        raise HTTPException(status_code=401, detail="需要推送令牌")
    token = await 验证令牌(db, token_value)
    return {"results": await 发送消息(db, token, body)}
