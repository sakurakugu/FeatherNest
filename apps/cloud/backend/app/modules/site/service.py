"""站点运营内容读取与更新服务。"""

from __future__ import annotations

from datetime import datetime, timezone
import logging

from pydantic import ValidationError
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.site.models import 站点内容, 站点内容单行ID
from app.modules.site.schemas import 公开站点内容, 站点运营内容
from app.modules.site.defaults import 默认站点内容数据
from app.modules.system.service import 读取站点作者名
from app.shared.kernel.config import settings

logger = logging.getLogger(__name__)

站点内容默认更新时间 = datetime(1970, 1, 1, tzinfo=timezone.utc)


def 默认站点内容() -> 站点运营内容:
    """构造默认站点内容（仅在数据库无配置或数据损坏时作为兜底）。"""
    return 站点运营内容.model_validate(默认站点内容数据())


async def 读取站点内容含更新时间(db: AsyncSession) -> tuple[站点运营内容, datetime]:
    """读取站点运营内容及最近更新时间。"""
    row = await db.get(站点内容, 站点内容单行ID)
    if row is None:
        return 默认站点内容(), 站点内容默认更新时间
    try:
        return 站点运营内容.model_validate(row.content), row.updated_at
    except ValidationError:
        logger.exception("站点运营内容格式无效，回退默认值")
        return 默认站点内容(), row.updated_at


async def 读取站点内容(db: AsyncSession) -> 站点运营内容:
    """读取站点运营内容。"""
    content, _ = await 读取站点内容含更新时间(db)
    return content


async def 读取公开站点内容(db: AsyncSession) -> tuple[公开站点内容, datetime]:
    """读取公开站点内容（附带站点作者名和站点地址）。"""
    content, last_modified = await 读取站点内容含更新时间(db)
    author = await 读取站点作者名(db)
    return (
        公开站点内容(
            **content.model_dump(),
            author=author,
            site_url=settings.SITE_URL.rstrip("/"),
        ),
        last_modified,
    )


async def 更新站点内容(db: AsyncSession, body: 站点运营内容) -> 站点内容:
    """整份保存站点运营内容并提交事务，返回更新后的存储行。"""
    row = await db.get(站点内容, 站点内容单行ID)
    content = body.model_dump(mode="json")
    if row is None:
        row = 站点内容(id=站点内容单行ID, content=content)
        db.add(row)
    else:
        row.content = content
    await db.commit()
    await db.refresh(row)
    return row
