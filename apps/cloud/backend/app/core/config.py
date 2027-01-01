"""从环境变量加载的应用配置。

此模块定义了应用的配置类，从 .env 文件加载环境变量。
配置文件仅放置部署级、长期不变的内容（数据库连接、Redis、认证密钥与 Cookie、
对象存储、服务地址等）；可在后台修改的配置保存在数据库，不在此处定义。
"""

from __future__ import annotations

import json
from typing import List
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from pydantic_settings import BaseSettings, SettingsConfigDict

开发环境默认跨源来源 = [
    "http://localhost",
    "https://localhost",
    "capacitor://localhost",
    "http://localhost:5173",
    "http://localhost:5174",
    "http://localhost:5175",
    "http://127.0.0.1:5173",
    "http://127.0.0.1:5174",
    "http://127.0.0.1:5175",
]

生产环境默认跨源来源 = [
    "https://www.sakurakugu.com",
    "https://sakurakugu.com",
    "https://www.sakurakugu.top",
    "https://sakurakugu.top",
    "capacitor://localhost",
]


class Settings(BaseSettings):
    """
    应用配置类。

    从 .env 文件加载配置，支持类型验证和默认值。
    所有配置项都可以通过环境变量覆盖。
    """
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",  # 忽略未定义的配置项
    )

    # ── 应用 ──────────────────────────────────────────────
    APP_ENV: str = "production"  # 应用环境：development / production
    APP_DEBUG: bool = False  # 是否开启调试模式
    APP_VERSION: str = "1.0.0"  # 应用版本号，用于 FastAPI OpenAPI 与 MCP Server 元信息
    APP_TIMEZONE: str = "Asia/Shanghai"  # 应用业务时区
    SCHEDULED_TASKS_DIR: str = ".cache/scheduled-tasks"  # 定时任务脚本、依赖缓存与日志的持久目录
    BACKUP_DIR: str = ".cache/backups"  # 后台备份与任务记录的持久目录
    CORS_ORIGINS: str = ""  # 留空时按环境使用默认 CORS 来源（JSON 数组格式）
    # CORS_ALLOW_ORIGIN_REGEX: str = ""  # CORS 允许的正则匹配（暂不使用）

    @property
    def cors_origins_list(self) -> List[str]:
        """
        返回当前环境下实际生效的 CORS 来源列表。

        Returns:
            List[str]: 允许的源列表
        """
        configured = self.CORS_ORIGINS.strip()
        if configured:
            return json.loads(configured)
        if self.APP_ENV == "development":
            return 开发环境默认跨源来源.copy()
        return 生产环境默认跨源来源.copy()

    @property
    def app_timezone(self) -> ZoneInfo:
        """返回业务统一使用的时区对象。"""
        try:
            return ZoneInfo(self.APP_TIMEZONE)
        except ZoneInfoNotFoundError as exc:
            raise ValueError(f"无效的 APP_TIMEZONE 配置: {self.APP_TIMEZONE}") from exc

    # @property
    # def cors_allow_origin_regex(self) -> str | None:
        # return self.CORS_ALLOW_ORIGIN_REGEX or None

    def 校验生产安全配置(self) -> None:
        """生产环境禁止调试登录和不安全的认证配置。"""
        if self.APP_ENV == "development":
            return
        if self.APP_ENV != "production":
            raise ValueError("APP_ENV 必须为 development 或 production")
        if self.APP_DEBUG:
            raise ValueError("生产环境禁止开启 APP_DEBUG")
        if len(self.AUTH_SECRET_KEY) < 32 or self.AUTH_SECRET_KEY == "replace-with-a-very-long-random-string":
            raise ValueError("生产环境必须配置至少 32 位的随机 AUTH_SECRET_KEY")
        if not self.AUTH_COOKIE_SECURE:
            raise ValueError("生产环境必须开启 AUTH_COOKIE_SECURE")
        if self.AUTH_COOKIE_SAMESITE not in {"lax", "strict", "none"}:
            raise ValueError("AUTH_COOKIE_SAMESITE 配置无效")
        if "*" in self.cors_origins_list:
            raise ValueError("带凭证的 CORS 禁止使用通配来源")

    # ── PostgreSQL ───────────────────────────────────────
    POSTGRES_MODE: str = "standalone"
    DATABASE_URL: str = "postgresql+asyncpg://bloguser:change_me_in_production@127.0.0.1:5432/blogdb"

    # ── Redis ────────────────────────────────────────────
    REDIS_KEY_PREFIX: str = ""
    REDIS_URL: str = "redis://127.0.0.1:6379/0"

    # ── 认证 ─────────────────────────────────────────────
    AUTH_SECRET_KEY: str = "replace-with-a-very-long-random-string"  # 认证与文件签名使用的主密钥
    AUTH_SESSION_EXPIRE_DAYS: int = 30  # 登录会话过期时间（天）
    AUTH_SESSION_COOKIE_NAME: str = "session_id"  # Session Cookie 名称
    AUTH_CSRF_COOKIE_NAME: str = "csrf_token"  # CSRF Cookie 名称
    AUTH_CSRF_HEADER_NAME: str = "X-CSRF-Token"  # CSRF 请求头名称
    AUTH_COOKIE_PATH: str = "/"  # 认证 Cookie 生效路径
    AUTH_COOKIE_DOMAIN: str = ""  # 认证 Cookie 域名，留空表示仅当前主机
    AUTH_COOKIE_SAMESITE: str = "lax"  # 认证 Cookie SameSite 策略；原生 App 连接云端时通常需要 none
    AUTH_COOKIE_SECURE: bool = False  # 认证 Cookie 是否仅通过 HTTPS 发送
    AUTH_DEVICE_TOKEN_PREFIX: str = "pst_dev"  # 设备令牌前缀
    AUTH_DEVICE_EXPIRE_DAYS: int = 30  # 桌面端设备会话过期时间（天）
    AUTH_WEBDAV_EXPIRE_DAYS: int = 3650  # WebDAV 应用密码过期时间（天），默认十年

    FILE_MAX_UPLOAD_BYTES: int = 5 * 1024 * 1024 * 1024  # 文件单次上传上限（字节）
    FILE_URL_SIGN_SECRET_KEY: str = ""  # 文件访问签名密钥，留空时回退到主认证密钥
    FILE_URL_SIGN_EXPIRE_SECONDS: int = 900  # 文件签名 URL 默认有效期（秒）

    S3_REGION: str = "us-east-1"  # 对外 S3 入口区域
    S3_PUBLIC_URL: str = ""  # 对外 S3 地址，留空使用当前站点 /s3
    S3_VIRTUAL_HOST_DOMAIN: str = ""  # 虚拟主机寻址域名，需要配置通配 DNS 和 TLS
    S3_KMS_ENDPOINT: str = ""  # KMS 自定义端点，留空使用 AWS KMS
    S3_KMS_KEY_ID: str = ""  # SSE-KMS 默认密钥，KMS 凭证由部署环境提供
    S3_EVENT_SNS_ENDPOINT: str = ""  # SNS 自定义端点，留空使用 AWS
    S3_EVENT_SQS_ENDPOINT: str = ""  # SQS 自定义端点，留空使用 AWS
    S3_EVENT_LAMBDA_ENDPOINT: str = ""  # Lambda 自定义端点，留空使用 AWS

    # ── S3 兼容内容存储 ────────────────────────────────────────────
    STORAGE_ENDPOINT: str = "127.0.0.1:9000"  # S3 兼容服务端点，不含协议头
    STORAGE_ACCESS_KEY: str = "minioadmin"  # 对象存储访问密钥
    STORAGE_SECRET_KEY: str = "minioadmin"  # 对象存储秘密密钥
    STORAGE_BUCKET: str = "feathernest-files"  # 文件存储桶名称
    STORAGE_USE_SSL: bool = False  # 是否使用 TLS 连接内容存储
    STORAGE_REGION: str = ""  # AWS 填实际区域，R2 填 auto，MinIO 可留空
    STORAGE_CA_CERT: str = ""  # 自签名内容存储的 CA 文件路径，留空使用公共 CA
    STORAGE_SESSION_TOKEN: str = ""  # 可选的临时会话令牌
    STORAGE_AUTO_CREATE_BUCKET: bool = False  # 本地 MinIO 可开启自动建桶


    # ── 站点信息 ───────────────────────────────────────────
    SITE_URL: str = "https://www.sakurakugu.com"  # 用于友链自动检测

    # ── 博客静态生成（运行期增量更新） ─────────────────────
    SSG_SERVICE_URL: str = ""  # 内网 SSG Worker 地址，如 http://ssg:9100；留空表示本地未启用
    SSG_SERVICE_TOKEN: str = ""  # 可选内网共享令牌
    SSG_DEBOUNCE_SECONDS: float = 300.0  # 发布后自动触发模式的防抖合并窗口（秒）


# 全局配置实例
settings = Settings()
