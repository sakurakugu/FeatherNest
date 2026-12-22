"""作品推荐模块路由。"""

from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Depends, File, Header, Query, UploadFile, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.http_cache import UTC时间戳起点, 构建条件JSON响应
from app.core.config import settings

from app.modules.media.import_schemas import (
    B站追番同步请求,
    B站追番同步响应,
    外部导入提交请求,
    外部导入提交响应,
)
from app.modules.media.import_service import (
    同步B站追番 as 同步B站追番_service,
    提交外部导入 as 提交外部导入_service,
)
from app.modules.media.external import (
    从外部URL导入封面 as 从外部URL导入封面_service,
    从外部候选导入文娱 as 从外部候选导入文娱_service,
    创建外部封面引用 as 创建外部封面引用_service,
    上传本地封面 as 上传本地封面_service,
    搜索外部文娱 as 搜索外部文娱_service,
    获取外部文娱详情 as 获取外部文娱详情_service,
)
from app.modules.media.schemas import (
    外部封面导入请求,
    外部文娱候选,
    外部文娱导入请求,
    外部文娱搜索响应,
    文娱创作者建议,
    文娱列表响应,
    文娱排序字段,
    文娱条目创建,
    文娱条目信息,
    文娱条目更新,
    文娱筛选项,
    文娱资源信息,
)
from app.modules.media.source_schemas import (
    文娱数据源设置信息,
    文娱数据源设置更新,
    文娱数据源测试结果,
    文娱数据源测试请求,
)
from app.modules.media.source_service import (
    读取文娱数据源运行时配置,
    读取文娱数据源设置信息 as 读取文娱数据源设置信息_service,
    更新文娱数据源设置 as 更新文娱数据源设置_service,
    测试文娱数据源 as 测试文娱数据源_service,
)
from app.modules.media.service import (
    创建文娱 as 创建文娱_service,
    删除文娱 as 删除文娱_service,
    恢复文娱 as 恢复文娱_service,
    get_media_or_404,
    get_public_media_or_404,
    列出文娱创作者建议 as 列出文娱创作者建议_service,
    列出公开文娱 as 列出公开文娱_service,
    列出文娱 as 列出文娱_service,
    列出文娱标签 as 列出文娱标签_service,
    列出文娱类型 as 列出文娱类型_service,
    更新文娱 as 更新文娱_service,
    构建文娱读取,
)
from app.modules.users.models import 用户
from app.shared.auth.deps import 获取当前用户
from app.shared.db.session import get_db

router = APIRouter(prefix="/media", tags=["media"])


@router.get("/types", response_model=list[文娱筛选项])
async def 列出文娱类型(
    user: 用户 = Depends(获取当前用户),
    db: AsyncSession = Depends(get_db),
):
    """获取当前用户的文娱分类统计。"""
    return await 列出文娱类型_service(db, user)


@router.get("/genres", response_model=list[文娱筛选项])
async def 列出文娱子分类(
    media_type: str | None = Query(default=None),
    user: 用户 = Depends(获取当前用户),
    db: AsyncSession = Depends(get_db),
):
    """获取当前用户的文娱子分类统计。"""
    return await 列出文娱标签_service(db, user, field_name="genres", media_type=media_type)


@router.get("/tags", response_model=list[文娱筛选项])
async def 列出文娱标签(
    media_type: str | None = Query(default=None),
    user: 用户 = Depends(获取当前用户),
    db: AsyncSession = Depends(get_db),
):
    """获取当前用户的文娱标签统计。"""
    return await 列出文娱标签_service(db, user, field_name="tags", media_type=media_type)


@router.get("/personal-tags", response_model=list[文娱筛选项])
async def 列出文娱个人标签(
    media_type: str | None = Query(default=None),
    user: 用户 = Depends(获取当前用户),
    db: AsyncSession = Depends(get_db),
):
    """获取当前用户的文娱个人标签统计。"""
    return await 列出文娱标签_service(db, user, field_name="personal_tags", media_type=media_type)


@router.get("/creators", response_model=list[文娱创作者建议])
async def 列出文娱创作者建议(
    keyword: str | None = Query(default=None),
    limit: int = Query(default=10, ge=1, le=50),
    user: 用户 = Depends(获取当前用户),
    db: AsyncSession = Depends(get_db),
):
    """获取当前用户已有创作者建议。"""
    return await 列出文娱创作者建议_service(
        db,
        user,
        keyword=keyword,
        limit=limit,
    )


@router.get("", response_model=文娱列表响应)
async def 列出文娱(
    page: int = Query(1, ge=1),
    page_size: int = Query(12, ge=1, le=100),
    media_type: str | None = Query(default=None),
    status: str | None = Query(default=None),
    rating: int | None = Query(default=None, ge=1, le=15),
    keyword: str | None = Query(default=None),
    genre: str | None = Query(default=None),
    tag: str | None = Query(default=None),
    personal_tag: str | None = Query(default=None),
    is_deleted: bool = Query(False, description="是否显示回收站文娱条目"),
    sort_by: 文娱排序字段 | None = Query(
        default=None,
        description="排序字段，留空按更新时间倒序",
    ),
    sort_order: str = Query(default="desc", pattern="^(asc|desc)$"),
    user: 用户 = Depends(获取当前用户),
    db: AsyncSession = Depends(get_db),
):
    """获取当前用户的文娱列表。"""
    return await 列出文娱_service(
        db,
        user,
        page=page,
        page_size=page_size,
        media_type=media_type,
        status=status,
        rating=rating,
        keyword=keyword,
        genre=genre,
        tag=tag,
        personal_tag=personal_tag,
        is_deleted=is_deleted,
        sort_by=sort_by,
        sort_order=sort_order,
    )


@router.get("/external/search", response_model=外部文娱搜索响应)
async def 搜索外部文娱(
    keyword: str = Query(min_length=1),
    media_type: str | None = Query(default=None),
    provider: str | None = Query(default=None),
    user: 用户 = Depends(获取当前用户),
    db: AsyncSession = Depends(get_db),
):
    """搜索外部文娱候选。"""
    _ = user
    运行时配置 = await 读取文娱数据源运行时配置(db)
    return await 搜索外部文娱_service(
        keyword,
        media_type=media_type,
        provider=provider,
        配置=运行时配置,
    )


@router.get("/external/{provider}/{external_id}", response_model=外部文娱候选)
async def 获取外部文娱详情(
    provider: str,
    external_id: str,
    user: 用户 = Depends(获取当前用户),
    db: AsyncSession = Depends(get_db),
):
    """获取外部文娱详情。"""
    _ = user
    运行时配置 = await 读取文娱数据源运行时配置(db)
    return await 获取外部文娱详情_service(provider, external_id, 配置=运行时配置)


@router.get("/sources", response_model=文娱数据源设置信息)
async def 获取文娱数据源设置(
    user: 用户 = Depends(获取当前用户),
    db: AsyncSession = Depends(get_db),
):
    """获取文娱外部数据源配置。"""
    _ = user
    return await 读取文娱数据源设置信息_service(db)


@router.patch("/sources", response_model=文娱数据源设置信息)
async def 更新文娱数据源配置(
    body: 文娱数据源设置更新,
    user: 用户 = Depends(获取当前用户),
    db: AsyncSession = Depends(get_db),
):
    """更新文娱外部数据源配置。"""
    _ = user
    return await 更新文娱数据源设置_service(db, body)


@router.post("/sources/{provider}/test", response_model=文娱数据源测试结果)
async def 测试文娱数据源连接(
    provider: str,
    body: 文娱数据源测试请求 | None = None,
    user: 用户 = Depends(获取当前用户),
    db: AsyncSession = Depends(get_db),
):
    """测试文娱外部数据源连通性。"""
    _ = user
    return await 测试文娱数据源_service(db, provider, body or 文娱数据源测试请求())


@router.post("/import", response_model=文娱条目信息, status_code=status.HTTP_201_CREATED)
async def 从外部候选导入文娱(
    body: 外部文娱导入请求,
    user: 用户 = Depends(获取当前用户),
    db: AsyncSession = Depends(get_db),
):
    """从外部候选导入文娱条目。"""
    运行时配置 = await 读取文娱数据源运行时配置(db)
    return await 从外部候选导入文娱_service(db, user, body, 配置=运行时配置)


@router.post("/import/bilibili/sync", response_model=B站追番同步响应)
async def 同步B站追番(
    body: B站追番同步请求,
    user: 用户 = Depends(获取当前用户),
    db: AsyncSession = Depends(get_db),
):
    """同步 B站追番：已有绑定自动合并，其余条目返回预览。"""
    _ = user
    return await 同步B站追番_service(db, body)


@router.post("/import/commit", response_model=外部导入提交响应)
async def 提交外部导入(
    body: 外部导入提交请求,
    user: 用户 = Depends(获取当前用户),
    db: AsyncSession = Depends(get_db),
):
    """提交用户审阅后确认导入的外部作品。"""
    _ = user
    return await 提交外部导入_service(db, body.items)


@router.get("/public", response_model=文娱列表响应)
async def 列出公开文娱(
    page: int = Query(1, ge=1),
    page_size: int = Query(12, ge=1, le=100),
    media_type: str | None = Query(default=None),
    status: str | None = Query(default=None),
    rating: int | None = Query(default=None, ge=1, le=15),
    keyword: str | None = Query(default=None),
    genre: str | None = Query(default=None),
    tag: str | None = Query(default=None),
    personal_tag: str | None = Query(default=None),
    if_none_match: Annotated[str | None, Header()] = None,
    if_modified_since: Annotated[str | None, Header()] = None,
    db: AsyncSession = Depends(get_db),
):
    """获取公开文娱列表；生产环境支持 ETag / Last-Modified 条件缓存。"""
    payload = await 列出公开文娱_service(
        db,
        page=page,
        page_size=page_size,
        media_type=media_type,
        status=status,
        rating=rating,
        keyword=keyword,
        genre=genre,
        tag=tag,
        personal_tag=personal_tag,
    )
    if settings.APP_ENV != "production":
        return payload
    return 构建条件JSON响应(
        payload,
        last_modified=payload.all_data_updated_at or UTC时间戳起点,
        if_none_match=if_none_match,
        if_modified_since=if_modified_since,
        cache_scope="public",
        max_age=60,
    )


@router.get("/public/{media_id}", response_model=文娱条目信息)
async def 获取公开文娱详情(
    media_id: str,
    db: AsyncSession = Depends(get_db),
):
    """获取公开文娱详情。"""
    return 构建文娱读取(await get_public_media_or_404(db, media_id), 使用公开文件URL=True)


@router.get("/{media_id}", response_model=文娱条目信息)
async def 获取文娱详情(
    media_id: str,
    user: 用户 = Depends(获取当前用户),
    db: AsyncSession = Depends(get_db),
):
    """获取单条文娱详情。"""
    return 构建文娱读取(await get_media_or_404(db, user, media_id))


@router.post("", response_model=文娱条目信息, status_code=status.HTTP_201_CREATED)
async def 创建文娱(
    body: 文娱条目创建,
    user: 用户 = Depends(获取当前用户),
    db: AsyncSession = Depends(get_db),
):
    """创建文娱条目。"""
    return await 创建文娱_service(db, user, body)


@router.patch("/{media_id}", response_model=文娱条目信息)
async def 更新文娱(
    media_id: str,
    body: 文娱条目更新,
    user: 用户 = Depends(获取当前用户),
    db: AsyncSession = Depends(get_db),
):
    """更新文娱条目。"""
    return await 更新文娱_service(db, user, media_id, body)


@router.post(
    "/{media_id}/assets/import-cover",
    response_model=文娱资源信息,
    status_code=status.HTTP_201_CREATED,
)
async def 从外部URL导入封面(
    media_id: str,
    body: 外部封面导入请求,
    localize: bool = Query(default=True),
    user: 用户 = Depends(获取当前用户),
    db: AsyncSession = Depends(get_db),
):
    """从外部 URL 导入封面。"""
    if localize:
        运行时配置 = await 读取文娱数据源运行时配置(db)
        return await 从外部URL导入封面_service(db, user, media_id, body, 配置=运行时配置)
    return await 创建外部封面引用_service(db, user, media_id, body)


@router.post(
    "/{media_id}/assets/upload-cover",
    response_model=文娱资源信息,
    status_code=status.HTTP_201_CREATED,
)
async def 上传本地封面(
    media_id: str,
    file: UploadFile = File(...),
    set_primary: bool = Query(default=True),
    user: 用户 = Depends(获取当前用户),
    db: AsyncSession = Depends(get_db),
):
    """上传本地封面图片。"""
    return await 上传本地封面_service(db, user, media_id, file, set_primary=set_primary)


@router.delete("/{media_id}", status_code=status.HTTP_204_NO_CONTENT)
async def 删除文娱(
    media_id: str,
    permanent: bool = Query(False, description="是否永久删除"),
    user: 用户 = Depends(获取当前用户),
    db: AsyncSession = Depends(get_db),
):
    """删除文娱条目。"""
    await 删除文娱_service(db, user, media_id, permanent=permanent)


@router.post("/{media_id}/restore", response_model=文娱条目信息)
async def 恢复文娱(
    media_id: str,
    user: 用户 = Depends(获取当前用户),
    db: AsyncSession = Depends(get_db),
):
    """从回收站恢复文娱条目。"""
    return await 恢复文娱_service(db, user, media_id)

