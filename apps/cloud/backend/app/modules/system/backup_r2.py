"""后台备份专用的 Cloudflare R2 设置与上传。"""

import base64
import hashlib
import logging
from pathlib import Path
from typing import Literal

import boto3
from boto3.s3.transfer import TransferConfig
from botocore.config import Config
from cryptography.fernet import Fernet, InvalidToken
from fastapi import HTTPException
from pydantic import BaseModel, ConfigDict, Field, SecretStr, field_validator
from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.modules.system.models import 系统设置
from app.modules.system.service import _set_str_setting

logger = logging.getLogger("feathernest.backup")
前缀 = "backup.r2."


class R2配置(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True, extra="forbid")

    account_id: str = Field(pattern=r"^[a-f0-9]{32}$")
    jurisdiction: Literal["default", "eu", "fedramp"] = "default"
    bucket: str = Field(pattern=r"^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$")
    prefix: str = Field(default="feathernest", max_length=180)
    access_key_id: str = Field(pattern=r"^[A-Za-z0-9]{1,96}$")
    secret_access_key: SecretStr = SecretStr("")

    @field_validator("prefix")
    @classmethod
    def 校验前缀(cls, value: str) -> str:
        value = value.strip("/")
        if "\\" in value or not value.isprintable() or any(p in {".", ".."} for p in value.split("/")):
            raise ValueError("请填写有效的对象前缀")
        return value

    @property
    def endpoint(self) -> str:
        suffix = "" if self.jurisdiction == "default" else f".{self.jurisdiction}"
        return f"{self.account_id}{suffix}.r2.cloudflarestorage.com"

    def 检查目标(self) -> None:
        source = settings.STORAGE_ENDPOINT.lower().removesuffix(":443").rstrip(".")
        if self.bucket == settings.STORAGE_BUCKET and source == self.endpoint:
            raise HTTPException(400, "备份桶与内容桶不能相同，请使用独立的私有桶")


class R2摘要(BaseModel):
    account_id: str
    jurisdiction: Literal["default", "eu", "fedramp"]
    bucket: str
    prefix: str
    access_key_id: str
    has_secret: bool


def 密钥加密器() -> Fernet:
    if settings.APP_ENV == "development":
        # 开发环境的认证密钥可能是公开的默认值，使用独立于数据库和归档的本机密钥。
        path = Path(settings.BACKUP_DIR) / ".r2.key"
        path.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
        if not path.exists():
            path.touch(mode=0o600, exist_ok=False)
            path.write_bytes(Fernet.generate_key())
        return Fernet(path.read_bytes())
    digest = hashlib.sha256(("feathernest-backup-r2:" + settings.AUTH_SECRET_KEY).encode()).digest()
    return Fernet(base64.urlsafe_b64encode(digest))


async def 读取配置(db: AsyncSession) -> R2配置 | None:
    rows = await db.scalars(select(系统设置).where(系统设置.key.startswith(前缀)))
    data = {row.key.removeprefix(前缀): row.str_value or "" for row in rows}
    if not data:
        return None
    try:
        data["secret_access_key"] = 密钥加密器().decrypt(data["secret_access_key"].encode()).decode()
    except (KeyError, InvalidToken):
        logger.warning("R2 备份密钥无法解密，请重新设置")
        data["secret_access_key"] = ""
    return R2配置.model_validate(data)


async def 保存配置(db: AsyncSession, body: R2配置) -> None:
    body.检查目标()
    secret = body.secret_access_key.get_secret_value()
    if not secret:
        old = await 读取配置(db)
        if not old or (old.account_id, old.access_key_id) != (body.account_id, body.access_key_id):
            raise HTTPException(400, "首次设置或更改账号、访问密钥 ID 时请填写秘密密钥")
        secret = old.secret_access_key.get_secret_value()
    if not secret or len(secret) > 96 or not secret.isascii() or not secret.isprintable():
        raise HTTPException(400, "请填写有效的 R2 秘密密钥")
    data = body.model_dump(exclude={"secret_access_key"})
    data["secret_access_key"] = 密钥加密器().encrypt(secret.encode()).decode()
    for key, value in data.items():
        await _set_str_setting(db, 前缀 + key, value)
    await db.commit()
    logger.info("已更新 R2 备份配置")


async def 清除配置(db: AsyncSession) -> None:
    await db.execute(delete(系统设置).where(系统设置.key.startswith(前缀)))
    await db.commit()
    logger.info("已清除 R2 备份配置")


def 创建客户端(config: R2配置):
    return boto3.client(
        "s3",
        endpoint_url=f"https://{config.endpoint}",
        aws_access_key_id=config.access_key_id,
        aws_secret_access_key=config.secret_access_key.get_secret_value(),
        region_name="auto",
        config=Config(
            signature_version="s3v4",
            s3={"addressing_style": "path"},
            request_checksum_calculation="when_required",
            response_checksum_validation="when_required",
            connect_timeout=10,
            read_timeout=120,
            retries={"max_attempts": 3},
        ),
    )


def 上传备份(client, bucket: str, key: str, path: Path, digest: str) -> None:
    client.upload_file(
        str(path), bucket, key,
        ExtraArgs={"ContentType": "application/zip", "Metadata": {"sha256": digest}},
        Config=TransferConfig(max_concurrency=3, preferred_transfer_client="classic"),
    )
    result = client.head_object(Bucket=bucket, Key=key)
    if result["ContentLength"] != path.stat().st_size or result["Metadata"].get("sha256") != digest:
        raise ValueError("R2 备份大小或摘要元数据校验失败")
