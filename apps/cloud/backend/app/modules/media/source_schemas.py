"""文娱外部数据源配置 Schema。"""

from __future__ import annotations

from datetime import datetime

from pydantic import BaseModel, Field


class 文娱数据源设置信息(BaseModel):
    """后台展示用配置，凭据只返回是否已配置。"""

    tmdb_enabled: bool = False
    tmdb_configured: bool = False
    tmdb_token_updated_at: datetime | None = None
    rawg_enabled: bool = False
    rawg_configured: bool = False
    rawg_api_key_updated_at: datetime | None = None
    igdb_enabled: bool = False
    igdb_client_id: str = ""
    igdb_configured: bool = False
    igdb_access_token_updated_at: datetime | None = None
    proxy_url: str = ""
    request_timeout_seconds: float = 8.0
    image_max_bytes: int = 8 * 1024 * 1024
    cache_ttl_seconds: int = 3600
    updated_at: datetime | None = None


class 文娱数据源设置更新(BaseModel):
    """更新配置；凭据字段为 None 表示保持不变，空字符串表示清除。"""

    tmdb_enabled: bool | None = None
    tmdb_token: str | None = Field(default=None, max_length=4096)
    rawg_enabled: bool | None = None
    rawg_api_key: str | None = Field(default=None, max_length=4096)
    igdb_enabled: bool | None = None
    igdb_client_id: str | None = Field(default=None, max_length=255)
    igdb_access_token: str | None = Field(default=None, max_length=4096)
    proxy_url: str | None = Field(default=None, max_length=500)
    request_timeout_seconds: float | None = Field(default=None, ge=1, le=120)
    image_max_bytes: int | None = Field(default=None, ge=1024 * 1024, le=64 * 1024 * 1024)
    cache_ttl_seconds: int | None = Field(default=None, ge=0, le=86400)


class 文娱数据源测试请求(BaseModel):
    """测试连接时可携带尚未保存的凭据和网络参数。"""

    tmdb_token: str | None = Field(default=None, max_length=4096)
    rawg_api_key: str | None = Field(default=None, max_length=4096)
    igdb_client_id: str | None = Field(default=None, max_length=255)
    igdb_access_token: str | None = Field(default=None, max_length=4096)
    proxy_url: str | None = Field(default=None, max_length=500)
    request_timeout_seconds: float | None = Field(default=None, ge=1, le=120)


class 文娱数据源测试结果(BaseModel):
    """单个外部数据源的连通性测试结果。"""

    provider: str
    ok: bool
    message: str
    latency_ms: int
