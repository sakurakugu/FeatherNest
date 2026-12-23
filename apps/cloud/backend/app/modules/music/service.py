"""音乐播放器配置读写与在线歌单代理。"""

from __future__ import annotations

import asyncio
import base64
from dataclasses import dataclass, replace
import hashlib
import logging
import time
from urllib.parse import parse_qs, quote, urljoin, urlsplit

from cryptography.fernet import Fernet, InvalidToken
from fastapi import HTTPException, status
import httpx
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.modules.music.models import (
    默认备用在线接口,
    音乐播放器设置,
)
from app.modules.music.schemas import (
    公开音乐曲目,
    公开音乐配置信息,
    在线歌单配置信息,
    在线歌单配置更新,
    本地音乐曲目,
    音乐歌单预览请求,
    音乐歌单预览响应,
    音乐设置信息,
    音乐设置更新,
)

logger = logging.getLogger(__name__)

在线歌单超时 = httpx.Timeout(15.0, connect=6.0)
歌词请求超时 = httpx.Timeout(10.0, connect=5.0)
默认请求UA = "FeatherNest/1.0"
# 临时签名直链会过期，歌单缓存时间不宜超过该上限。
播放直链缓存上限秒数 = 1200
# 解析播放直链时的最大重定向跳数。
最大重定向跳数 = 5


class 在线歌单异常(Exception):
    """在线歌单接口请求或解析失败，消息可直接展示给用户。"""


@dataclass(frozen=True)
class 内部音乐曲目:
    """带原始歌词地址的在线曲目。"""

    id: str
    name: str
    artist: str
    url: str
    cover: str
    lrc_raw: str


@dataclass(frozen=True)
class 在线歌单运行时配置:
    """解析后的在线歌单请求参数。"""

    api: str
    server: str
    type: str
    id: str
    auth: str
    fallback_apis: tuple[str, ...]
    cache_ttl_seconds: int

    def 缓存键(self) -> tuple:
        return (
            self.api,
            self.server,
            self.type,
            self.id,
            self.auth,
            self.fallback_apis,
        )


# 进程内缓存，按配置指纹区分；修改配置会主动清除。
_歌单缓存: dict[tuple, tuple[float, list[内部音乐曲目]]] = {}
_歌词缓存: dict[tuple, tuple[float, str]] = {}


def _加密器() -> Fernet:
    """使用认证主密钥派生的 Fernet 加密器。"""
    digest = hashlib.sha256(settings.AUTH_SECRET_KEY.encode("utf-8")).digest()
    return Fernet(base64.urlsafe_b64encode(digest))


def _加密文本(value: str) -> str:
    """加密可选认证令牌。"""
    return _加密器().encrypt(value.encode("utf-8")).decode("ascii")


def _尝试解密(ciphertext: str | None) -> str:
    """解密认证令牌；主密钥变化时降级为空并记录错误。"""
    if not ciphertext:
        return ""
    try:
        return _加密器().decrypt(ciphertext.encode("ascii")).decode("utf-8")
    except (InvalidToken, ValueError):
        logger.error("音乐在线歌单认证令牌解密失败，请在后台重新保存")
        return ""


def _清除在线缓存() -> None:
    """配置变更后清除在线歌单与歌词缓存。"""
    _歌单缓存.clear()
    _歌词缓存.clear()


async def _读取记录(db: AsyncSession) -> 音乐播放器设置:
    """读取单行配置，不存在时创建默认记录。"""
    record = await db.get(音乐播放器设置, 1)
    if record is not None:
        return record

    record = 音乐播放器设置(id=1)
    db.add(record)
    try:
        await db.commit()
    except IntegrityError:
        # 多 worker 首次同时读取时由主键兜底，回滚后重读已有记录。
        await db.rollback()
        record = await db.get(音乐播放器设置, 1)
        if record is None:
            raise
    else:
        await db.refresh(record)
    return record


def _规范化本地曲目列表(items: list[本地音乐曲目] | list[dict]) -> list[dict]:
    """清洗本地歌单，去首尾空白并保证必填项非空。"""
    result: list[dict] = []
    for item in items:
        data = item.model_dump() if isinstance(item, 本地音乐曲目) else item
        name = str(data.get("name") or "").strip()
        url = str(data.get("url") or "").strip()
        if not name or not url:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="本地歌曲的名称和播放地址不能为空",
            )
        result.append({
            "name": name,
            "artist": str(data.get("artist") or "").strip(),
            "url": url,
            "cover": str(data.get("cover") or "").strip(),
            "lrc": str(data.get("lrc") or "").strip(),
        })
    return result


def _校验在线参数(
    *,
    api: str,
    id: str,
    fallback_apis: list[str] | tuple[str, ...],
) -> tuple[str, str, list[str]]:
    """校验并规范化在线歌单接口与编号。"""
    规范化api = api.strip()
    规范化id = id.strip()
    if not 规范化api:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="在线歌单接口地址不能为空")
    if not 规范化api.startswith(("http://", "https://")):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="在线歌单接口地址需以 http:// 或 https:// 开头",
        )
    if not 规范化id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="在线歌单 ID 或搜索关键词不能为空",
        )
    规范化备用: list[str] = []
    for value in fallback_apis:
        item = str(value).strip()
        if not item:
            continue
        if not item.startswith(("http://", "https://")):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="备用接口地址需以 http:// 或 https:// 开头",
            )
        if item not in 规范化备用:
            规范化备用.append(item)
    if len(规范化备用) > 10:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="备用接口最多 10 个")
    return 规范化api, 规范化id, 规范化备用


def 解析在线配置(record: 音乐播放器设置) -> 在线歌单运行时配置:
    """将数据库记录转换为在线歌单请求配置。"""
    return 在线歌单运行时配置(
        api=(record.meting_api or "").strip(),
        server=(record.meting_server or "netease").strip(),
        type=(record.meting_type or "playlist").strip(),
        id=(record.meting_id or "").strip(),
        auth=_尝试解密(record.meting_auth_ciphertext),
        fallback_apis=tuple(
            str(item).strip()
            for item in (record.meting_fallback_apis if isinstance(record.meting_fallback_apis, list) else 默认备用在线接口)
            if str(item).strip()
        ),
        cache_ttl_seconds=max(0, int(record.meting_cache_ttl_seconds or 0)),
    )


def 构建音乐设置信息(record: 音乐播放器设置) -> 音乐设置信息:
    """构造后台展示用配置。"""
    return 音乐设置信息(
        mode="local" if record.mode == "local" else "meting",
        volume=float(record.volume),
        play_mode=record.play_mode if record.play_mode in ("list", "one", "random") else "list",
        show_lyrics=bool(record.show_lyrics),
        meting=在线歌单配置信息(
            api=(record.meting_api or "").strip(),
            server=record.meting_server if record.meting_server in ("netease", "tencent", "kugou", "xiami", "baidu") else "netease",
            type=record.meting_type if record.meting_type in ("song", "playlist", "album", "search", "artist") else "playlist",
            id=(record.meting_id or "").strip(),
            auth_configured=bool(record.meting_auth_ciphertext),
            fallback_apis=[
                str(item).strip()
                for item in (record.meting_fallback_apis or [])
                if str(item).strip()
            ],
            cache_ttl_seconds=int(record.meting_cache_ttl_seconds or 0),
        ),
        local_playlist=[
            本地音乐曲目(
                name=str(item.get("name") or ""),
                artist=str(item.get("artist") or ""),
                url=str(item.get("url") or ""),
                cover=str(item.get("cover") or ""),
                lrc=str(item.get("lrc") or ""),
            )
            for item in (record.local_playlist if isinstance(record.local_playlist, list) else [])
            if isinstance(item, dict)
        ],
        updated_at=record.updated_at,
    )


async def 读取音乐设置信息(db: AsyncSession) -> 音乐设置信息:
    """读取后台展示用音乐配置。"""
    return 构建音乐设置信息(await _读取记录(db))


async def 更新音乐设置(db: AsyncSession, body: 音乐设置更新) -> 音乐设置信息:
    """更新音乐播放器配置，并清除在线歌单缓存。"""
    record = await _读取记录(db)

    if body.mode is not None:
        record.mode = body.mode
    if body.volume is not None:
        record.volume = float(body.volume)
    if body.play_mode is not None:
        record.play_mode = body.play_mode
    if body.show_lyrics is not None:
        record.show_lyrics = bool(body.show_lyrics)

    if body.meting is not None:
        更新项: 在线歌单配置更新 = body.meting
        api = 更新项.api if 更新项.api is not None else (record.meting_api or "")
        id_value = 更新项.id if 更新项.id is not None else (record.meting_id or "")
        fallback_value = (
            更新项.fallback_apis
            if 更新项.fallback_apis is not None
            else (record.meting_fallback_apis if isinstance(record.meting_fallback_apis, list) else [])
        )
        规范化api, 规范化id, 规范化备用 = _校验在线参数(
            api=api,
            id=id_value,
            fallback_apis=fallback_value,
        )
        record.meting_api = 规范化api
        record.meting_id = 规范化id
        record.meting_fallback_apis = 规范化备用
        if 更新项.server is not None:
            record.meting_server = 更新项.server
        if 更新项.type is not None:
            record.meting_type = 更新项.type
        if 更新项.cache_ttl_seconds is not None:
            record.meting_cache_ttl_seconds = int(更新项.cache_ttl_seconds)
        if 更新项.auth is not None:
            令牌 = 更新项.auth.strip()
            record.meting_auth_ciphertext = _加密文本(令牌) if 令牌 else None

    if body.local_playlist is not None:
        record.local_playlist = _规范化本地曲目列表(body.local_playlist)

    await db.commit()
    await db.refresh(record)
    _清除在线缓存()
    logger.info(
        "音乐播放器配置已更新：模式=%s，在线平台=%s，在线类型=%s，歌单编号=%s，本地曲目数=%s",
        record.mode,
        record.meting_server,
        record.meting_type,
        record.meting_id,
        len(record.local_playlist or []),
    )
    return 构建音乐设置信息(record)


def _是否歌词链接(value: str) -> bool:
    """判断歌词字段是外部链接还是直接内嵌的 LRC 文本。"""
    return value.startswith(("http://", "https://", "//"))


def _构建接口地址(template: str, 配置: 在线歌单运行时配置) -> str:
    """按 Meting 模板拼装实际请求地址。"""
    地址 = (
        template.strip()
        .replace(":server", 配置.server)
        .replace(":type", 配置.type)
        .replace(":id", quote(配置.id, safe=""))
        .replace(":r", f"{time.time():.6f}")
    )
    if 配置.auth:
        地址 += ("&" if "?" in 地址 else "?") + "auth=" + quote(配置.auth, safe="")
    return 地址


def _解析在线响应(data: object) -> list[内部音乐曲目]:
    """解析 Meting 接口返回的歌曲数组。"""
    载荷 = data
    if isinstance(data, dict):
        for key in ("data", "songs", "list", "result"):
            candidate = data.get(key)
            if isinstance(candidate, list):
                载荷 = candidate
                break
    if not isinstance(载荷, list):
        raise 在线歌单异常("接口返回内容不是歌曲列表")

    曲目列表: list[内部音乐曲目] = []
    for index, raw in enumerate(载荷):
        if not isinstance(raw, dict):
            continue
        url = str(raw.get("url") or "").strip()
        if not url:
            continue
        name = str(raw.get("title") or raw.get("name") or "未知歌曲").strip() or "未知歌曲"
        artist = str(raw.get("author") or raw.get("artist") or "未知歌手").strip() or "未知歌手"
        cover = str(raw.get("pic") or raw.get("cover") or "").strip()
        lrc = str(raw.get("lrc") or "").strip()
        track_id = hashlib.sha1(f"{index}|{name}|{artist}|{url}".encode("utf-8")).hexdigest()[:16]
        曲目列表.append(
            内部音乐曲目(
                id=track_id,
                name=name,
                artist=artist,
                url=url,
                cover=cover,
                lrc_raw=lrc,
            )
        )
    if not 曲目列表:
        raise 在线歌单异常("接口未返回可播放的歌曲")
    return 曲目列表


async def _请求在线接口(地址: str, *, 超时: httpx.Timeout) -> list[内部音乐曲目]:
    """请求单个 Meting 接口并解析歌曲列表。"""
    try:
        async with httpx.AsyncClient(
            timeout=超时,
            follow_redirects=True,
            headers={
                "User-Agent": 默认请求UA,
                "Accept": "application/json, text/plain, */*",
            },
        ) as client:
            response = await client.get(地址)
    except httpx.HTTPError as exc:
        raise 在线歌单异常(f"请求失败：{type(exc).__name__}") from exc

    if not response.is_success:
        raise 在线歌单异常(f"接口返回 HTTP {response.status_code}")

    try:
        data = response.json()
    except ValueError as exc:
        raise 在线歌单异常("接口返回内容不是有效 JSON") from exc

    return _解析在线响应(data)


def _提取代理曲目编号(url: str) -> tuple[str, str] | None:
    """识别 Meting 取地址代理链接，返回 (平台, 曲目编号)；直链返回 None。"""
    try:
        解析 = urlsplit(url)
    except ValueError:
        return None
    查询 = parse_qs(解析.query)
    类型 = (查询.get("type") or [""])[0].strip().lower()
    编号 = (查询.get("id") or [""])[0].strip()
    if 类型 != "url" or not 编号:
        return None
    平台 = (查询.get("server") or [""])[0].strip()
    return 平台, 编号


def _构建解析直链地址(template: str, *, 平台: str, 曲目编号: str) -> str | None:
    """按备用接口模板拼装单曲取地址链接，模板缺占位符时返回 None。"""
    if ":type" not in template or ":id" not in template:
        return None
    return (
        template.strip()
        .replace(":server", 平台)
        .replace(":type", "url")
        .replace(":id", quote(曲目编号, safe=""))
        .replace(":r", f"{time.time():.6f}")
    )


async def _跟随播放重定向(client: httpx.AsyncClient, 地址: str) -> str:
    """跟随取地址接口的重定向，并确认最终地址可直接返回音频。"""
    当前地址 = 地址
    for _ in range(最大重定向跳数):
        try:
            async with client.stream("GET", 当前地址, headers={"Range": "bytes=0-0"}) as response:
                if response.is_redirect:
                    location = response.headers.get("location")
                    if not location:
                        raise 在线歌单异常("播放地址重定向缺少目标")
                    当前地址 = urljoin(当前地址, location)
                    continue
                if not response.is_success:
                    raise 在线歌单异常(f"播放地址返回 HTTP {response.status_code}")
                if _提取代理曲目编号(str(response.url)) is not None:
                    # 响应本身仍是取地址代理，继续向下一层解析。
                    当前地址 = str(response.url)
                    continue
                return str(response.url)
        except httpx.HTTPError as exc:
            raise 在线歌单异常(f"播放地址请求失败：{type(exc).__name__}") from exc
    raise 在线歌单异常("播放地址重定向次数过多")


async def _解析单曲播放地址(
    client: httpx.AsyncClient,
    track: 内部音乐曲目,
    配置: 在线歌单运行时配置,
) -> str:
    """将代理播放链接解析为真实直链，失败时依次尝试备用接口。"""
    识别结果 = _提取代理曲目编号(track.url)
    if 识别结果 is None:
        return track.url
    平台, 曲目编号 = 识别结果
    平台 = 平台 or 配置.server

    候选地址: list[str] = [track.url]
    主模板地址 = _构建解析直链地址(配置.api, 平台=平台, 曲目编号=曲目编号)
    if 主模板地址:
        if 配置.auth:
            主模板地址 += ("&" if "?" in 主模板地址 else "?") + "auth=" + quote(配置.auth, safe="")
        if 主模板地址 not in 候选地址:
            候选地址.append(主模板地址)
    for template in 配置.fallback_apis:
        # 备用接口只带模板参数，不发送认证令牌，避免泄露到第三方主机。
        备用地址 = _构建解析直链地址(template, 平台=平台, 曲目编号=曲目编号)
        if 备用地址 and 备用地址 not in 候选地址:
            候选地址.append(备用地址)

    错误列表: list[str] = []
    for 尝试地址 in 候选地址:
        try:
            return await _跟随播放重定向(client, 尝试地址)
        except 在线歌单异常 as exc:
            错误列表.append(str(exc))
            logger.warning(
                "播放直链解析失败：主机=%s，曲目=%s，错误=%s",
                _提取主机(尝试地址),
                track.name,
                exc,
            )
            continue
    raise 在线歌单异常("；".join(dict.fromkeys(错误列表)) or "播放地址解析失败")


async def _解析歌单播放地址(
    曲目列表: list[内部音乐曲目],
    配置: 在线歌单运行时配置,
) -> list[内部音乐曲目]:
    """并发解析歌单中所有代理播放链接，丢弃无法解析的曲目。"""
    if not any(_提取代理曲目编号(track.url) for track in 曲目列表):
        return 曲目列表

    信号量 = asyncio.Semaphore(6)

    async with httpx.AsyncClient(
        timeout=在线歌单超时,
        follow_redirects=False,
        headers={"User-Agent": 默认请求UA},
    ) as client:

        async def 处理单曲(track: 内部音乐曲目) -> 内部音乐曲目 | None:
            if _提取代理曲目编号(track.url) is None:
                return track
            async with 信号量:
                try:
                    直链 = await _解析单曲播放地址(client, track, 配置)
                except 在线歌单异常 as exc:
                    logger.warning("曲目无法解析播放地址，已跳过：曲目=%s，错误=%s", track.name, exc)
                    return None
                return replace(track, url=直链)

        解析结果 = await asyncio.gather(*(处理单曲(track) for track in 曲目列表))

    有效曲目 = [track for track in 解析结果 if track is not None]
    if not 有效曲目:
        raise 在线歌单异常("在线歌单中的歌曲无法解析出可播放地址")
    return 有效曲目


async def _拉取在线歌单(配置: 在线歌单运行时配置) -> list[内部音乐曲目]:
    """按主接口与备用接口顺序获取在线歌单，并在有效期内使用缓存。"""
    缓存键 = 配置.缓存键()
    有效缓存秒数 = min(配置.cache_ttl_seconds, 播放直链缓存上限秒数)
    if 有效缓存秒数 > 0:
        缓存项 = _歌单缓存.get(缓存键)
        if 缓存项 is not None and 缓存项[0] > time.monotonic():
            return 缓存项[1]

    接口列表 = [配置.api, *配置.fallback_apis]
    错误列表: list[str] = []
    for template in 接口列表:
        if not template.strip():
            continue
        地址 = _构建接口地址(template, 配置)
        try:
            曲目列表 = await _请求在线接口(地址, 超时=在线歌单超时)
            曲目列表 = await _解析歌单播放地址(曲目列表, 配置)
        except 在线歌单异常 as exc:
            错误列表.append(str(exc))
            logger.warning(
                "在线歌单接口失败：主机=%s，错误=%s",
                _提取主机(template),
                exc,
            )
            continue

        if 有效缓存秒数 > 0:
            _歌单缓存[缓存键] = (time.monotonic() + 有效缓存秒数, 曲目列表)
            _清理过期缓存(_歌单缓存)
        logger.info(
            "在线歌单获取成功：平台=%s，类型=%s，编号=%s，曲目数=%s，主机=%s",
            配置.server,
            配置.type,
            配置.id,
            len(曲目列表),
            _提取主机(template),
        )
        return 曲目列表

    错误消息 = "；".join(dict.fromkeys(错误列表)) or "未配置可用的在线歌单接口"
    raise 在线歌单异常(错误消息)


def _提取主机(地址: str) -> str:
    """仅提取主机名，避免把查询参数或认证令牌写入日志。"""
    try:
        return httpx.URL(地址).host or "未知主机"
    except Exception:
        return "未知主机"


def _清理过期缓存(缓存: dict) -> None:
    """缓存条目过多时移除过期项，避免长期运行无限增长。"""
    if len(缓存) <= 16:
        return
    now = time.monotonic()
    for key in [key for key, value in 缓存.items() if value[0] <= now]:
        缓存.pop(key, None)


def _在线曲目转公开(track: 内部音乐曲目) -> 公开音乐曲目:
    """将外部歌词地址替换为后端代理路径，歌词文本原样返回。"""
    lrc = f"/music/public/lyric/{track.id}" if _是否歌词链接(track.lrc_raw) else track.lrc_raw
    return 公开音乐曲目(
        id=track.id,
        name=track.name,
        artist=track.artist,
        url=track.url,
        cover=track.cover,
        lrc=lrc,
    )


def _本地曲目转公开(items: object) -> list[公开音乐曲目]:
    """将数据库中的本地歌单转换为公开曲目。"""
    曲目列表: list[公开音乐曲目] = []
    if not isinstance(items, list):
        return 曲目列表
    for index, item in enumerate(items):
        if not isinstance(item, dict):
            continue
        name = str(item.get("name") or "").strip()
        url = str(item.get("url") or "").strip()
        if not name or not url:
            continue
        artist = str(item.get("artist") or "").strip()
        track_id = hashlib.sha1(f"local|{index}|{name}|{url}".encode("utf-8")).hexdigest()[:16]
        曲目列表.append(
            公开音乐曲目(
                id=f"local-{track_id}",
                name=name,
                artist=artist or "未知歌手",
                url=url,
                cover=str(item.get("cover") or "").strip(),
                lrc=str(item.get("lrc") or "").strip(),
            )
        )
    return 曲目列表


async def 获取公开音乐配置(db: AsyncSession) -> 公开音乐配置信息:
    """构造博客前台使用的音乐配置；在线歌单失败时返回空歌单与错误提示。"""
    record = await _读取记录(db)
    mode = "local" if record.mode == "local" else "meting"
    播放模式 = record.play_mode if record.play_mode in ("list", "one", "random") else "list"

    if mode == "local":
        return 公开音乐配置信息(
            mode="local",
            volume=float(record.volume),
            play_mode=播放模式,
            show_lyrics=bool(record.show_lyrics),
            playlist=_本地曲目转公开(record.local_playlist),
        )

    配置 = 解析在线配置(record)
    try:
        内部歌单 = await _拉取在线歌单(配置)
        错误 = None
        曲目列表 = [_在线曲目转公开(track) for track in 内部歌单]
    except 在线歌单异常 as exc:
        错误 = str(exc)
        曲目列表 = []
        logger.warning("获取公开音乐配置失败：%s", 错误)

    return 公开音乐配置信息(
        mode="meting",
        volume=float(record.volume),
        play_mode=播放模式,
        show_lyrics=bool(record.show_lyrics),
        playlist=曲目列表,
        error=错误,
    )


async def 获取公开歌词(db: AsyncSession, track_id: str) -> str | None:
    """按在线歌单曲目编号获取歌词文本，避免浏览器跨域请求歌词接口。"""
    record = await _读取记录(db)
    if record.mode == "local":
        return None

    配置 = 解析在线配置(record)
    缓存键 = (配置.缓存键(), track_id)
    if 配置.cache_ttl_seconds > 0:
        缓存项 = _歌词缓存.get(缓存键)
        if 缓存项 is not None and 缓存项[0] > time.monotonic():
            return 缓存项[1]

    try:
        内部歌单 = await _拉取在线歌单(配置)
    except 在线歌单异常 as exc:
        logger.warning("获取歌词失败（歌单不可用）：%s", exc)
        return None

    track = next((item for item in 内部歌单 if item.id == track_id), None)
    if track is None:
        return None
    if not track.lrc_raw:
        return ""
    if not _是否歌词链接(track.lrc_raw):
        return track.lrc_raw

    地址 = track.lrc_raw
    if 地址.startswith("//"):
        地址 = "https:" + 地址
    try:
        async with httpx.AsyncClient(
            timeout=歌词请求超时,
            follow_redirects=True,
            headers={"User-Agent": 默认请求UA},
        ) as client:
            response = await client.get(地址)
    except httpx.HTTPError as exc:
        logger.warning("在线歌词请求失败：主机=%s，错误=%s", _提取主机(地址), type(exc).__name__)
        return ""

    if not response.is_success:
        logger.warning("在线歌词接口返回异常：主机=%s，状态码=%s", _提取主机(地址), response.status_code)
        return ""

    歌词文本 = response.text
    if 配置.cache_ttl_seconds > 0:
        _歌词缓存[缓存键] = (time.monotonic() + min(配置.cache_ttl_seconds, 3600), 歌词文本)
        _清理过期缓存(_歌词缓存)
    return 歌词文本


async def 预览在线歌单(db: AsyncSession, body: 音乐歌单预览请求) -> 音乐歌单预览响应:
    """使用已保存配置叠加表单参数测试在线歌单，不写入缓存与数据库。"""
    record = await _读取记录(db)
    已存配置 = 解析在线配置(record)
    规范化api, 规范化id, 规范化备用 = _校验在线参数(
        api=body.api if body.api is not None else 已存配置.api,
        id=body.id if body.id is not None else 已存配置.id,
        fallback_apis=(
            body.fallback_apis
            if body.fallback_apis is not None
            else list(已存配置.fallback_apis)
        ),
    )
    临时配置 = 在线歌单运行时配置(
        api=规范化api,
        server=body.server if body.server is not None else 已存配置.server,
        type=body.type if body.type is not None else 已存配置.type,
        id=规范化id,
        auth=(已存配置.auth if body.auth is None else body.auth.strip()),
        fallback_apis=tuple(规范化备用),
        cache_ttl_seconds=0,
    )
    try:
        曲目列表 = await _拉取在线歌单(临时配置)
    except 在线歌单异常 as exc:
        return 音乐歌单预览响应(ok=False, message=str(exc))

    return 音乐歌单预览响应(
        ok=True,
        message=f"在线歌单可用，共获取到 {len(曲目列表)} 首歌曲",
        count=len(曲目列表),
        tracks=[
            公开音乐曲目(
                id=track.id,
                name=track.name,
                artist=track.artist,
                url=track.url,
                cover=track.cover,
                lrc=track.lrc_raw,
            )
            for track in 曲目列表
        ],
    )
