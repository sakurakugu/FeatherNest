"""音乐播放器配置与公开歌单 Schema。"""

from __future__ import annotations

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field

音乐模式 = Literal["meting", "local"]
音乐播放模式 = Literal["list", "one", "random"]
在线音乐平台 = Literal["netease", "tencent", "kugou", "xiami", "baidu"]
在线音乐类型 = Literal["song", "playlist", "album", "search", "artist"]


class 本地音乐曲目(BaseModel):
    """本地歌单中的一首歌曲。"""

    name: str = Field(min_length=1, max_length=200)
    artist: str = Field(default="", max_length=200)
    url: str = Field(min_length=1, max_length=2000)
    cover: str = Field(default="", max_length=2000)
    lrc: str = Field(default="", max_length=20000)


class 公开音乐曲目(BaseModel):
    """公开配置中的播放曲目。"""

    id: str
    name: str
    artist: str
    url: str
    cover: str = ""
    lrc: str = ""


class 在线歌单配置信息(BaseModel):
    """后台展示用在线歌单配置，认证令牌只返回是否已配置。"""

    api: str
    server: 在线音乐平台
    type: 在线音乐类型
    id: str
    auth_configured: bool = False
    fallback_apis: list[str] = []
    cache_ttl_seconds: int = 600


class 音乐设置信息(BaseModel):
    """后台读取的音乐播放器完整配置。"""

    mode: 音乐模式
    volume: float
    play_mode: 音乐播放模式
    show_lyrics: bool
    meting: 在线歌单配置信息
    local_playlist: list[本地音乐曲目] = []
    updated_at: datetime | None = None


class 在线歌单配置更新(BaseModel):
    """在线歌单配置更新；auth 为 None 保持原值，空字符串表示清除。"""

    api: str | None = Field(default=None, max_length=1000)
    server: 在线音乐平台 | None = None
    type: 在线音乐类型 | None = None
    id: str | None = Field(default=None, max_length=200)
    auth: str | None = Field(default=None, max_length=1000)
    fallback_apis: list[str] | None = Field(default=None, max_length=10)
    cache_ttl_seconds: int | None = Field(default=None, ge=0, le=86400)


class 音乐设置更新(BaseModel):
    """音乐播放器配置更新请求；未传字段保持不变。"""

    mode: 音乐模式 | None = None
    volume: float | None = Field(default=None, ge=0, le=1)
    play_mode: 音乐播放模式 | None = None
    show_lyrics: bool | None = None
    meting: 在线歌单配置更新 | None = None
    local_playlist: list[本地音乐曲目] | None = Field(default=None, max_length=500)


class 公开音乐配置信息(BaseModel):
    """博客前台使用的音乐配置与待播放歌单。"""

    mode: 音乐模式
    volume: float
    play_mode: 音乐播放模式
    show_lyrics: bool
    playlist: list[公开音乐曲目] = []
    error: str | None = None


class 音乐歌单预览请求(BaseModel):
    """测试在线歌单时可携带尚未保存的在线参数。"""

    api: str | None = Field(default=None, max_length=1000)
    server: 在线音乐平台 | None = None
    type: 在线音乐类型 | None = None
    id: str | None = Field(default=None, max_length=200)
    auth: str | None = Field(default=None, max_length=1000)
    fallback_apis: list[str] | None = Field(default=None, max_length=10)


class 音乐歌单预览响应(BaseModel):
    """在线歌单测试结果。"""

    ok: bool
    message: str
    count: int = 0
    tracks: list[公开音乐曲目] = []
