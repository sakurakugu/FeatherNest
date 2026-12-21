"""外部来源批量导入服务。"""

from __future__ import annotations

import logging
from collections.abc import Iterable
from typing import Any
from uuid import UUID

from fastapi import HTTPException
import httpx
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.integrations.media_sources.bilibili import (
    B站追番接口错误,
    获取B站追番列表,
)
from app.modules.media.external import _创建外部HTTP客户端
from app.modules.media.import_schemas import (
    B站追番同步请求,
    B站追番同步响应,
    外部导入候选项,
    外部导入同名作品,
    外部导入提交响应,
    外部导入提交项,
    外部导入自动合并项,
    外部导入草稿,
)
from app.modules.media.models import 文娱外部来源, 文娱条目, 文娱资源
from app.modules.media.service import 文娱条目查询
from app.modules.media.source_service import 读取文娱数据源运行时配置
from app.shared.db.timestamps import utcnow

logger = logging.getLogger(__name__)

B站导入来源 = "bilibili"


def 规范化标题(value: str | None) -> str:
    """生成用于同名候选匹配的标题键。"""
    return " ".join((value or "").casefold().split())


def 建立本地同名索引(
    items: Iterable[文娱条目],
    *,
    排除作品ID: set[UUID] | None = None,
) -> dict[str, list[外部导入同名作品]]:
    """为尚未绑定该来源的作品建立标题索引。"""
    excluded = 排除作品ID or set()
    index: dict[str, list[外部导入同名作品]] = {}
    for item in items:
        if item.id in excluded:
            continue
        match = 外部导入同名作品(
            media_id=item.id,
            title=item.title,
            media_type=item.media_type,  # type: ignore[arg-type]
            status=item.status,  # type: ignore[arg-type]
        )
        for raw_title in (item.title, item.original_title):
            key = 规范化标题(raw_title)
            if not key:
                continue
            matches = index.setdefault(key, [])
            if all(existing.media_id != item.id for existing in matches):
                matches.append(match)
    return index


def 查找同名作品(
    index: dict[str, list[外部导入同名作品]],
    candidate: 外部导入草稿,
) -> list[外部导入同名作品]:
    """返回候选作品在本地索引中的同名条目。"""
    matches: list[外部导入同名作品] = []
    seen: set[UUID] = set()
    for title in (candidate.title, candidate.original_title):
        for match in index.get(规范化标题(title), []):
            if match.media_id not in seen:
                seen.add(match.media_id)
                matches.append(match)
    return matches


def 合并外部候选到条目(item: 文娱条目, candidate: 外部导入草稿) -> list[str]:
    """只补全本地作品的空字段，绝不覆盖用户的评分、状态和标签。"""
    changed_fields: list[str] = []
    for field_name in ("original_title", "creator", "summary"):
        incoming = getattr(candidate, field_name)
        if not incoming or not str(incoming).strip():
            continue
        current = getattr(item, field_name)
        if isinstance(current, str) and current.strip():
            continue
        normalized = str(incoming).strip()
        if current != normalized:
            setattr(item, field_name, normalized)
            changed_fields.append(field_name)

    if candidate.release_date is not None and item.release_date is None:
        item.release_date = candidate.release_date
        changed_fields.append("release_date")

    for field_name in ("genres", "tags"):
        incoming_values = [value.strip() for value in getattr(candidate, field_name) if value.strip()]
        incoming_values = list(dict.fromkeys(incoming_values))
        current_values = getattr(item, field_name) or []
        if incoming_values and not current_values:
            setattr(item, field_name, incoming_values)
            changed_fields.append(field_name)
    return changed_fields


def _更新来源记录(
    source: 文娱外部来源,
    candidate: 外部导入草稿,
    raw_data: dict[str, Any],
) -> None:
    """刷新外部来源链接、原始数据与抓取时间。"""
    if candidate.external_url:
        source.external_url = candidate.external_url
    source.raw_data = raw_data
    source.fetched_at = utcnow()


def _导入数据快照(candidate: 外部导入提交项) -> dict[str, Any]:
    """保存归一化后的来源数据，不把待合并目标写进原始数据。"""
    return candidate.model_dump(mode="json", exclude={"target_media_id"})


async def _补全外部封面(
    db: AsyncSession,
    item: 文娱条目,
    candidate: 外部导入草稿,
) -> bool:
    """为没有封面的本地作品添加 B站外链封面，不下载图片。"""
    if not candidate.cover_url:
        return False
    if item.primary_cover_asset_id is not None:
        return False
    if any(asset.asset_type == "cover" for asset in (item.assets or [])):
        return False
    asset = 文娱资源(
        media_item_id=item.id,
        asset_type="cover",
        external_url=candidate.cover_url,
        thumbnail_url=candidate.cover_url,
        source_provider=candidate.provider,
        source_asset_id=candidate.external_id,
        original_name=f"{candidate.title}.jpg",
        is_primary=True,
        imported_at=utcnow(),
    )
    item.assets.append(asset)
    db.add(asset)
    await db.flush()
    item.primary_cover_asset_id = asset.id
    item.primary_cover_asset = asset
    return True


async def _读取来源映射(
    db: AsyncSession,
    keys: Iterable[tuple[str, str]],
) -> dict[tuple[str, str], list[文娱外部来源]]:
    """按 provider 与 external_id 批量读取本地来源记录。"""
    grouped: dict[str, set[str]] = {}
    for provider, external_id in keys:
        grouped.setdefault(provider, set()).add(external_id)

    result: dict[tuple[str, str], list[文娱外部来源]] = {}
    for provider, external_ids in grouped.items():
        if not external_ids:
            continue
        rows = (
            await db.execute(
                select(文娱外部来源).where(
                    文娱外部来源.provider == provider,
                    文娱外部来源.external_id.in_(sorted(external_ids)),
                )
            )
        ).scalars().all()
        for row in rows:
            result.setdefault((row.provider, row.external_id), []).append(row)
    return result


async def _加载关联条目(db: AsyncSession, item_ids: set[UUID]) -> dict[UUID, 文娱条目]:
    """批量加载来源记录和目标作品，并预加载封面、来源关系。"""
    if not item_ids:
        return {}
    rows = (
        await db.execute(文娱条目查询().where(文娱条目.id.in_(sorted(item_ids, key=str))))
    ).scalars().all()
    return {item.id: item for item in rows}


def _整理已有来源(
    source_map: dict[tuple[str, str], list[文娱外部来源]],
    item_map: dict[UUID, 文娱条目],
) -> tuple[dict[tuple[str, str], tuple[文娱外部来源, 文娱条目]], set[tuple[str, str]]]:
    """区分仍有效的来源绑定与只存在于回收站的绑定。"""
    active_sources: dict[tuple[str, str], tuple[文娱外部来源, 文娱条目]] = {}
    deleted_keys: set[tuple[str, str]] = set()
    for key, rows in source_map.items():
        ordered = sorted(rows, key=lambda row: (row.created_at, str(row.id)))
        for source in ordered:
            item = item_map.get(source.media_item_id)
            if item is None:
                continue
            if item.is_deleted:
                deleted_keys.add(key)
            elif key not in active_sources:
                active_sources[key] = (source, item)
    return active_sources, deleted_keys


async def 同步B站追番(
    db: AsyncSession,
    body: B站追番同步请求,
) -> B站追番同步响应:
    """读取 B站追番；相同来源自动合并，其余条目返回审阅预览。"""
    配置 = await 读取文娱数据源运行时配置(db)
    timeout = httpx.Timeout(配置.request_timeout_seconds)
    try:
        async with _创建外部HTTP客户端(timeout, 配置) as client:
            records = await 获取B站追番列表(
                client,
                body.uid,
                include_anime=body.include_anime,
                include_drama=body.include_drama,
            )
    except B站追番接口错误 as exc:
        logger.warning("读取B站追番接口失败 uid=%s", body.uid, exc_info=True)
        raise HTTPException(status_code=502, detail=f"读取 B站追番失败：{exc}") from exc
    except httpx.HTTPError as exc:
        logger.warning("请求B站追番接口失败 uid=%s", body.uid, exc_info=True)
        raise HTTPException(
            status_code=502,
            detail="读取 B站追番失败，请检查网络或代理配置后重试",
        ) from exc

    total = len(records)
    if not records:
        return B站追番同步响应(provider=B站导入来源, total=0)

    keys = [(record.草稿.provider, record.草稿.external_id) for record in records]
    source_map = await _读取来源映射(db, keys)
    related_ids = {source.media_item_id for rows in source_map.values() for source in rows}
    item_map = await _加载关联条目(db, related_ids)
    active_sources, deleted_keys = _整理已有来源(source_map, item_map)

    merged: list[外部导入自动合并项] = []
    merged_keys: set[tuple[str, str]] = set()
    for record in records:
        candidate = record.草稿
        key = (candidate.provider, candidate.external_id)
        active = active_sources.get(key)
        if active is None:
            continue
        source, item = active
        changed_fields = 合并外部候选到条目(item, candidate)
        _更新来源记录(source, candidate, record.原始数据)
        if await _补全外部封面(db, item, candidate):
            changed_fields.append("cover")
        merged.append(
            外部导入自动合并项(
                media_id=item.id,
                title=item.title,
                updated_fields=changed_fields,
            )
        )
        merged_keys.add(key)

    active_items = (
        await db.execute(select(文娱条目).where(文娱条目.is_deleted.is_(False)))
    ).scalars().all()
    linked_item_ids = set((
        await db.execute(
            select(文娱外部来源.media_item_id).where(文娱外部来源.provider == B站导入来源)
        )
    ).scalars().all())
    title_index = 建立本地同名索引(active_items, 排除作品ID=linked_item_ids)

    review_items: list[外部导入候选项] = []
    skipped_deleted_count = 0
    for record in records:
        candidate = record.草稿
        key = (candidate.provider, candidate.external_id)
        if key in merged_keys:
            continue
        if key in deleted_keys:
            skipped_deleted_count += 1
            continue
        review_items.append(
            外部导入候选项(
                **candidate.model_dump(),
                existing_matches=查找同名作品(title_index, candidate),
            )
        )

    if merged:
        try:
            await db.commit()
        except Exception:
            await db.rollback()
            logger.exception("自动合并 B站追番失败 uid=%s", body.uid)
            raise HTTPException(status_code=500, detail="自动合并已有作品失败，请稍后重试")

    logger.info(
        "B站追番同步预览完成 uid=%s total=%s merged=%s review=%s skipped_deleted=%s",
        body.uid,
        total,
        len(merged),
        len(review_items),
        skipped_deleted_count,
    )
    return B站追番同步响应(
        provider=B站导入来源,
        total=total,
        merged=merged,
        review_items=review_items,
        skipped_deleted_count=skipped_deleted_count,
    )


async def 提交外部导入(
    db: AsyncSession,
    items: list[外部导入提交项],
) -> 外部导入提交响应:
    """把用户确认的外部作品创建为本地条目，或合并到指定的本地同名作品。"""
    if not items:
        raise HTTPException(status_code=400, detail="请先选择要导入的作品")

    unique: dict[tuple[str, str], 外部导入提交项] = {}
    for item in items:
        unique.setdefault((item.provider, item.external_id), item)
    if not unique:
        raise HTTPException(status_code=400, detail="请先选择要导入的作品")

    source_map = await _读取来源映射(db, unique.keys())
    related_ids = {source.media_item_id for rows in source_map.values() for source in rows}
    target_ids = {item.target_media_id for item in unique.values() if item.target_media_id is not None}
    item_map = await _加载关联条目(db, related_ids | target_ids)
    active_sources, deleted_keys = _整理已有来源(source_map, item_map)

    missing_targets = [
        str(item.target_media_id)
        for item in unique.values()
        if item.target_media_id is not None
        and (item.target_media_id not in item_map or item_map[item.target_media_id].is_deleted)
    ]
    if missing_targets:
        raise HTTPException(status_code=404, detail="要合并的本地作品不存在或已删除")

    # 目标校验必须在写入前完成：同一作品只能被本次导入中的一个外部条目合并。
    claimed_targets: dict[UUID, tuple[str, str]] = {}
    for key, candidate in unique.items():
        if key in active_sources or candidate.target_media_id is None:
            continue
        target = item_map[candidate.target_media_id]
        if any(source.provider == candidate.provider for source in (target.external_sources or [])):
            raise HTTPException(
                status_code=409,
                detail=f"本地作品「{target.title}」已绑定其他 {candidate.provider} 来源，不能重复合并",
            )
        if target.id in claimed_targets:
            raise HTTPException(
                status_code=409,
                detail=f"本地作品「{target.title}」被多个外部条目指定合并，请调整选择",
            )
        claimed_targets[target.id] = key

    created_count = 0
    skipped_deleted_count = 0
    merged: list[外部导入自动合并项] = []
    try:
        for candidate in unique.values():
            key = (candidate.provider, candidate.external_id)
            active = active_sources.get(key)
            source: 文娱外部来源 | None = None
            target: 文娱条目 | None = None
            if active is not None:
                source, target = active
            elif candidate.target_media_id is not None:
                target = item_map[candidate.target_media_id]
            elif key in deleted_keys:
                skipped_deleted_count += 1
                continue

            snapshot = _导入数据快照(candidate)
            if target is None:
                new_item = 文娱条目(
                    title=candidate.title,
                    original_title=candidate.original_title,
                    media_type=candidate.media_type,
                    status=candidate.suggested_status,
                    rating=None,
                    creator=candidate.creator,
                    summary=candidate.summary,
                    description=None,
                    genres=list(candidate.genres),
                    tags=list(candidate.tags),
                    personal_tags=[],
                    release_date=candidate.release_date,
                    is_visible=True,
                    # 显式初始化集合，避免 flush 后访问 assets 触发异步惰性加载。
                    assets=[],
                )
                db.add(new_item)
                await db.flush()
                source = 文娱外部来源(
                    media_item_id=new_item.id,
                    provider=candidate.provider,
                    external_id=candidate.external_id,
                    external_url=candidate.external_url,
                    raw_data=snapshot,
                    fetched_at=utcnow(),
                )
                db.add(source)
                await _补全外部封面(db, new_item, candidate)
                created_count += 1
                continue

            changed_fields = 合并外部候选到条目(target, candidate)
            if await _补全外部封面(db, target, candidate):
                changed_fields.append("cover")
            if source is not None:
                _更新来源记录(source, candidate, snapshot)
            else:
                source = 文娱外部来源(
                    media_item_id=target.id,
                    provider=candidate.provider,
                    external_id=candidate.external_id,
                    external_url=candidate.external_url,
                    raw_data=snapshot,
                    fetched_at=utcnow(),
                )
                db.add(source)
                target.external_sources.append(source)
            merged.append(
                外部导入自动合并项(
                    media_id=target.id,
                    title=target.title,
                    updated_fields=changed_fields,
                )
            )

        await db.commit()
    except HTTPException:
        await db.rollback()
        raise
    except Exception as exc:
        await db.rollback()
        logger.exception("提交外部导入失败 count=%s", len(unique))
        raise HTTPException(status_code=500, detail="保存外部导入结果失败，请稍后重试") from exc

    logger.info(
        "外部导入提交完成 created=%s merged=%s skipped_deleted=%s",
        created_count,
        len(merged),
        skipped_deleted_count,
    )
    return 外部导入提交响应(
        created_count=created_count,
        merged_count=len(merged),
        skipped_deleted_count=skipped_deleted_count,
        merged=merged,
    )

