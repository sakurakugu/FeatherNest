"""赞赏配置与打赏记录服务。"""

from __future__ import annotations

from uuid import UUID

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.sponsor.models import 打赏记录, 赞赏设置
from app.modules.sponsor.schemas import (
    赞赏公开响应,
    赞赏记录创建,
    赞赏记录响应,
    赞赏记录更新,
    赞赏设置响应,
    赞赏设置更新,
)

默认设置 = {
    "title": "",
    "description": "",
    "usage": "您的赞助将用于服务器维护、内容创作和功能开发，帮助我持续提供优质内容。",
    "show_sponsors_list": True,
    "show_button_in_post": True,
    "methods": [
        {
            "name": "支付宝",
            "icon": "fa6-brands:alipay",
            "qr_code": "/sponsor/alipay.png",
            "link": "",
            "description": "使用 支付宝 扫码赞助",
            "enabled": True,
        },
        {
            "name": "微信",
            "icon": "fa6-brands:weixin",
            "qr_code": "/sponsor/wechat.png",
            "link": "",
            "description": "使用 微信 扫码赞助",
            "enabled": True,
        },
        {
            "name": "ko-fi",
            "icon": "simple-icons:kofi",
            "qr_code": "",
            "link": "",
            "description": "Buy a Coffee for FeatherNest",
            "enabled": True,
        },
        {
            "name": "爱发电",
            "icon": "simple-icons:afdian",
            "qr_code": "",
            "link": "",
            "description": "通过 爱发电 进行赞助",
            "enabled": True,
        },
    ],
}


async def _读取设置记录(db: AsyncSession) -> 赞赏设置 | None:
    """读取单例设置记录。"""
    result = await db.execute(select(赞赏设置).where(赞赏设置.id == 1))
    return result.scalar_one_or_none()


def _默认设置响应() -> 赞赏设置响应:
    """构造默认设置响应。"""
    return 赞赏设置响应(**默认设置, updated_at=None)


async def 获取赞赏设置(db: AsyncSession) -> 赞赏设置响应:
    """获取赞赏设置，未初始化时返回默认值。"""
    record = await _读取设置记录(db)
    if record is None:
        return _默认设置响应()
    return 赞赏设置响应.model_validate(record)


async def 保存赞赏设置(db: AsyncSession, body: 赞赏设置更新) -> 赞赏设置响应:
    """保存赞赏设置。"""
    record = await _读取设置记录(db)
    if record is None:
        record = 赞赏设置(id=1, **默认设置)
        db.add(record)
    record.title = body.title.strip()
    record.description = body.description.strip()
    record.usage = body.usage.strip()
    record.show_sponsors_list = body.show_sponsors_list
    record.show_button_in_post = body.show_button_in_post
    record.methods = [item.model_dump() for item in body.methods]
    await db.commit()
    await db.refresh(record)
    return 赞赏设置响应.model_validate(record)


async def 列出打赏记录(db: AsyncSession) -> list[赞赏记录响应]:
    """按排序和创建时间读取打赏记录。"""
    result = await db.execute(
        select(打赏记录).order_by(打赏记录.sort_order.asc(), 打赏记录.created_at.desc())
    )
    return [赞赏记录响应.model_validate(item) for item in result.scalars().all()]


async def 获取赞赏公开数据(db: AsyncSession) -> 赞赏公开响应:
    """获取博客赞赏页需要的完整公开数据。"""
    settings = await 获取赞赏设置(db)
    sponsors = await 列出打赏记录(db)
    return 赞赏公开响应(
        **settings.model_dump(exclude={"updated_at"}),
        sponsors=sponsors,
    )


async def 创建打赏记录(db: AsyncSession, body: 赞赏记录创建) -> 赞赏记录响应:
    """创建一条打赏记录。"""
    record = 打赏记录(
        name=body.name.strip(),
        amount=(body.amount or "").strip() or None,
        sponsored_at=body.sponsored_at,
        sort_order=body.sort_order,
    )
    db.add(record)
    await db.commit()
    await db.refresh(record)
    return 赞赏记录响应.model_validate(record)


async def 更新打赏记录(db: AsyncSession, record_id: UUID, body: 赞赏记录更新) -> 赞赏记录响应:
    """更新一条打赏记录。"""
    record = await db.get(打赏记录, record_id)
    if record is None:
        raise HTTPException(status_code=404, detail="打赏记录不存在")
    data = body.model_dump(exclude_unset=True)
    if "name" in data and data["name"] is not None:
        record.name = data["name"].strip()
    if "amount" in data:
        record.amount = (data["amount"] or "").strip() or None
    if "sponsored_at" in data:
        record.sponsored_at = data["sponsored_at"]
    if "sort_order" in data and data["sort_order"] is not None:
        record.sort_order = data["sort_order"]
    await db.commit()
    await db.refresh(record)
    return 赞赏记录响应.model_validate(record)


async def 删除打赏记录(db: AsyncSession, record_id: UUID) -> None:
    """删除一条打赏记录。"""
    record = await db.get(打赏记录, record_id)
    if record is None:
        raise HTTPException(status_code=404, detail="打赏记录不存在")
    await db.delete(record)
    await db.commit()
