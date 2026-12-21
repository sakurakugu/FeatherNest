"""B站账号追番列表导入数据源。"""

from __future__ import annotations

import asyncio
import logging
import math
from collections.abc import Awaitable, Iterable
from dataclasses import dataclass
from typing import Any, TypeVar

import httpx
from pydantic import ValidationError

from app.integrations.media_sources.base import 规范化文本, 解析日期
from app.modules.media.import_schemas import 外部导入草稿
from app.modules.media.schemas import 文娱主分类, 文娱状态

logger = logging.getLogger(__name__)

_结果类型 = TypeVar("_结果类型")

B站追番列表接口 = "https://api.bilibili.com/x/space/bangumi/follow/list"
B站追番类型 = 1
B站追剧类型 = 2
B站每页条数 = 30
B站列表并发数 = 4
B站同步最大条目数 = 5000

# B站 season_type：1=番剧，2=电影，3=纪录片，4=国创，5=电视剧，7=演唱会。
B站分类映射: dict[int, 文娱主分类] = {
    1: "anime",
    2: "movie",
    3: "tv",
    4: "anime",
    5: "tv",
    7: "music",
}

# B站 follow_status：1=想看，2=在看，3=看过。
B站追番状态映射: dict[int, 文娱状态] = {
    1: "planned",
    2: "doing",
    3: "done",
}


class B站追番接口错误(RuntimeError):
    """B站接口返回错误或响应结构异常。"""


@dataclass(frozen=True, slots=True)
class B站追番条目:
    """映射后的导入草稿及对应接口原始条目。"""

    草稿: 外部导入草稿
    原始数据: dict[str, Any]


def _读取整数(value: object) -> int | None:
    """尽力读取整数字段。"""
    try:
        return int(value)  # type: ignore[arg-type]
    except (TypeError, ValueError):
        return None


def _规范化图片链接(value: object) -> str | None:
    """把 B站返回的封面地址转换为 HTTPS。"""
    text = 规范化文本(value)
    if not text:
        return None
    if text.startswith("//"):
        return f"https:{text}"
    if text.startswith("http://"):
        return f"https://{text.removeprefix('http://')}"
    return text


def 映射B站追番条目(item: dict[str, Any]) -> B站追番条目 | None:
    """将 B站追番条目转换为统一的导入草稿；字段不完整时跳过。"""
    season_id = _读取整数(item.get("season_id"))
    title = 规范化文本(item.get("title"))
    if season_id is None or season_id <= 0 or title is None:
        return None

    season_type = _读取整数(item.get("season_type"))
    follow_status = _读取整数(item.get("follow_status"))
    publish = item.get("publish")
    release_date = 解析日期(publish.get("release_date")) if isinstance(publish, dict) else None

    styles = item.get("styles")
    genres: list[str] = []
    if isinstance(styles, list):
        for style in styles:
            normalized = 规范化文本(style)
            if normalized and normalized not in genres:
                genres.append(normalized)

    summary = 规范化文本(item.get("summary")) or 规范化文本(item.get("evaluate"))
    try:
        draft = 外部导入草稿(
            provider="bilibili",
            external_id=str(season_id),
            title=title,
            media_type=B站分类映射.get(season_type or 0, "other"),
            suggested_status=B站追番状态映射.get(follow_status or 0, "planned"),
            summary=summary,
            genres=genres,
            release_date=release_date,
            cover_url=_规范化图片链接(item.get("cover")),
            external_url=f"https://www.bilibili.com/bangumi/play/ss{season_id}",
        )
    except ValidationError:
        logger.warning("B站追番条目字段异常，已跳过 season_id=%s", season_id, exc_info=True)
        return None
    return B站追番条目(草稿=draft, 原始数据=item)


async def _等待并发任务(任务: Iterable[Awaitable[_结果类型]]) -> list[_结果类型]:
    """等待并发任务；任一任务失败时取消其余任务并抛出原始异常。"""
    pending = [asyncio.ensure_future(任务项) for 任务项 in 任务]
    try:
        return await asyncio.gather(*pending)
    except BaseException:
        for 任务项 in pending:
            if not 任务项.done():
                任务项.cancel()
        await asyncio.gather(*pending, return_exceptions=True)
        raise


async def _读取B站追番页(
    client: httpx.AsyncClient,
    *,
    uid: str,
    kind: int,
    page: int,
) -> tuple[list[dict[str, Any]], int]:
    """读取B站追番列表的指定页。"""
    response = await client.get(
        B站追番列表接口,
        params={"type": kind, "vmid": uid, "pn": page, "ps": B站每页条数},
    )
    response.raise_for_status()
    try:
        payload = response.json()
    except ValueError as exc:
        raise B站追番接口错误("B站返回了无法解析的数据") from exc
    if not isinstance(payload, dict):
        raise B站追番接口错误("B站返回结构异常")
    code = payload.get("code")
    if code != 0:
        message = 规范化文本(payload.get("message")) or "未知错误"
        raise B站追番接口错误(f"B站接口返回错误（code={code}）：{message}")

    data = payload.get("data")
    if not isinstance(data, dict):
        raise B站追番接口错误("B站追番数据缺失")
    raw_items = data.get("list")
    if raw_items is None:
        raw_items = []
    if not isinstance(raw_items, list):
        raise B站追番接口错误("B站追番列表格式异常")
    items = [item for item in raw_items if isinstance(item, dict)]
    total = _读取整数(data.get("total"))
    if total is None or total < 0:
        raise B站追番接口错误("B站追番总数格式异常")
    return items, max(total, len(items))


async def 获取B站追番列表(
    client: httpx.AsyncClient,
    uid: str,
    *,
    include_anime: bool = True,
    include_drama: bool = True,
    并发数: int = B站列表并发数,
) -> list[B站追番条目]:
    """读取指定 B站 UID 的追番与追剧列表并标准化。"""
    kinds: list[int] = []
    if include_anime:
        kinds.append(B站追番类型)
    if include_drama:
        kinds.append(B站追剧类型)
    if not kinds:
        return []

    semaphore = asyncio.Semaphore(max(1, 并发数))

    async def 请求页(kind: int, page: int) -> tuple[list[dict[str, Any]], int]:
        async with semaphore:
            return await _读取B站追番页(client, uid=uid, kind=kind, page=page)

    async def 获取一类(kind: int) -> list[dict[str, Any]]:
        first_items, total = await 请求页(kind, 1)
        if total > B站同步最大条目数:
            raise B站追番接口错误(f"追番数量 {total} 超过单次同步上限 {B站同步最大条目数}")
        page_count = math.ceil(total / B站每页条数) if total > 0 else 1
        if page_count <= 1:
            return first_items
        batches = await _等待并发任务(
            请求页(kind, page) for page in range(2, page_count + 1)
        )
        result = list(first_items)
        for batch, _ in batches:
            result.extend(batch)
        if len(result) > B站同步最大条目数:
            raise B站追番接口错误(f"追番数量超过单次同步上限 {B站同步最大条目数}")
        return result

    batches = await _等待并发任务(获取一类(kind) for kind in kinds)
    unique: dict[str, B站追番条目] = {}
    for raw_items in batches:
        for raw_item in raw_items:
            mapped = 映射B站追番条目(raw_item)
            if mapped is not None:
                unique.setdefault(mapped.草稿.external_id, mapped)
    logger.info(
        "B站追番列表读取完成 uid=%s 类型=%s 条数=%s",
        uid,
        kinds,
        len(unique),
    )
    return list(unique.values())

