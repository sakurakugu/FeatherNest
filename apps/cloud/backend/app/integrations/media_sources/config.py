"""文娱外部数据源的运行时配置。"""

from __future__ import annotations

from dataclasses import dataclass


@dataclass(frozen=True, slots=True)
class 文娱数据源运行时配置:
    """从数据库读取并解密后的外部数据源配置快照。"""

    tmdb_enabled: bool = False
    tmdb_token: str = ""
    rawg_enabled: bool = False
    rawg_api_key: str = ""
    igdb_enabled: bool = False
    igdb_client_id: str = ""
    igdb_access_token: str = ""
    proxy_url: str = ""
    request_timeout_seconds: float = 8.0
    image_max_bytes: int = 8 * 1024 * 1024
    cache_ttl_seconds: int = 3600
    version: str = ""
