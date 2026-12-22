"""对象存储客户端与文件读写能力。"""

from __future__ import annotations

import io
from collections.abc import Iterable
from dataclasses import dataclass
import logging
from urllib.parse import quote
from uuid import UUID

import certifi
import urllib3

from minio import Minio
from minio.commonconfig import CopySource
from minio.error import S3Error

from app.shared.kernel.config import settings
from app.utils.uuid import generate_uuid7

_minio_client: Minio | None = None
logger = logging.getLogger(__name__)


@dataclass(frozen=True)
class ObjectStream:
    """对象存储流式读取结果。"""

    chunks: Iterable[bytes]
    content_type: str
    content_length: int | None


class StorageBucketMissingError(RuntimeError):
    """对象存储桶不存在。"""


def _获取_minio_客户端() -> Minio:
    """获取 S3 兼容内容存储客户端并确保存储桶存在。"""
    global _minio_client
    if _minio_client is None:
        candidate = 创建存储客户端()
        确保存储桶存在(candidate)
        _minio_client = candidate
    return _minio_client


def 创建存储客户端() -> Minio:
    """创建 S3 兼容内容存储客户端。"""
    return Minio(
        settings.STORAGE_ENDPOINT,
        access_key=settings.STORAGE_ACCESS_KEY,
        secret_key=settings.STORAGE_SECRET_KEY,
        secure=settings.STORAGE_USE_SSL,
        region=settings.STORAGE_REGION or None,
        session_token=settings.STORAGE_SESSION_TOKEN or None,
        http_client=urllib3.PoolManager(
            timeout=urllib3.Timeout(connect=30, read=300),
            maxsize=10,
            cert_reqs="CERT_REQUIRED",
            ca_certs=settings.STORAGE_CA_CERT or certifi.where(),
            retries=urllib3.Retry(total=5, backoff_factor=0.2, status_forcelist=[500, 502, 503, 504]),
        ),
    )


def 确保存储桶存在(client: Minio | None = None) -> None:
    """确保目标存储桶存在，不存在时自动创建。

    多 worker 首次启动时，多个进程可能同时通过 ``bucket_exists`` 检查并并发创建，
    后创建者会收到 BucketAlreadyOwnedByYou/BucketAlreadyExists；此时桶已存在，视为成功。
    """
    target_client = client or 创建存储客户端()
    if target_client.bucket_exists(settings.STORAGE_BUCKET):
        return

    if not settings.STORAGE_AUTO_CREATE_BUCKET:
        raise StorageBucketMissingError("存储桶不存在，请预先创建或开启 STORAGE_AUTO_CREATE_BUCKET")

    桶名 = settings.STORAGE_BUCKET
    try:
        target_client.make_bucket(桶名)
    except S3Error as exc:
        if exc.code in {"BucketAlreadyOwnedByYou", "BucketAlreadyExists"}:
            logger.info("存储桶已由其他进程创建，跳过: %s", 桶名)
            return
        logger.error("创建存储桶失败: %s (code=%s)", 桶名, exc.code, exc_info=True)
        raise
    logger.info("已创建存储桶: %s", 桶名)


def 检查存储健康() -> None:
    """检查内容存储服务与目标存储桶是否可用。"""
    client = 创建存储客户端()
    if not client.bucket_exists(settings.STORAGE_BUCKET):
        raise StorageBucketMissingError("存储桶不存在")


def 构建存储键(user_id: UUID, filename: str, *, directory: str = "") -> str:
    """按用户目录与业务子目录生成对象存储路径。"""
    ext = filename.rsplit(".", 1)[-1] if "." in filename else ""
    object_id = generate_uuid7()
    normalized_directory = directory.strip("/")
    prefix = f"{user_id}/{normalized_directory}" if normalized_directory else str(user_id)
    return f"{prefix}/{object_id}.{ext}" if ext else f"{prefix}/{object_id}"


def 构建内容存储键(filename: str, *, directory: str) -> str:
    """按业务内容目录生成对象存储路径。

    当前为单用户系统，图片归属由文章、动态或文娱条目的 ID 区分，
    不再在路径中加入用户 ID，例如 articles/{文章ID}/{图片ID}.webp。
    """
    normalized_directory = directory.strip().strip("/")
    if not normalized_directory:
        raise ValueError("内容存储目录不能为空")
    ext = filename.rsplit(".", 1)[-1] if "." in filename else ""
    object_id = generate_uuid7()
    return f"{normalized_directory}/{object_id}.{ext}" if ext else f"{normalized_directory}/{object_id}"


def 构建公开URL(storage_key: str) -> str:
    """构造文件公开访问地址。"""
    normalized_storage_key = quote(storage_key, safe="/")
    return f"/files/{normalized_storage_key}"


def upload_bytes(*, storage_key: str, content: bytes, content_type: str) -> None:
    """上传字节内容到对象存储。"""
    client = _获取_minio_客户端()
    client.put_object(
        settings.STORAGE_BUCKET,
        storage_key,
        io.BytesIO(content),
        length=len(content),
        content_type=content_type,
    )


def 获取对象字节(storage_key: str) -> tuple[bytes, str]:
    """读取对象存储中的文件内容与媒体类型。"""
    stream = 打开对象流(storage_key)
    return b"".join(stream.chunks), stream.content_type


def _解析内容长度(value: str | None) -> int | None:
    """解析响应头中的内容长度。"""
    if value is None:
        return None
    try:
        return int(value)
    except (TypeError, ValueError):
        return None


def 上传文件路径(*, storage_key: str, file_path: str, content_type: str) -> None:
    """将本地临时文件上传到对象存储，支持大文件分片。"""
    client = _获取_minio_客户端()
    from app.modules.files.s3_encryption import 加密临时内容
    import os

    upload_path, encrypted = 加密临时内容(file_path)
    try:
        client.fput_object(
            settings.STORAGE_BUCKET, storage_key, upload_path, content_type=content_type,
            metadata={"feathernest-encrypted": "1"} if encrypted else None,
        )
    finally:
        if encrypted:
            os.unlink(upload_path)


def 复制对象(*, source_key: str, dest_key: str) -> None:
    """在对象存储内复制单个对象。"""
    client = _获取_minio_客户端()
    client.copy_object(
        settings.STORAGE_BUCKET,
        dest_key,
        CopySource(settings.STORAGE_BUCKET, source_key),
    )


def 打开对象流(
    storage_key: str,
    *,
    chunk_size: int = 64 * 1024,
    offset: int = 0,
    length: int = 0,
) -> ObjectStream:
    """以流式方式读取对象存储中的文件内容，可按字节范围读取。"""
    client = _获取_minio_客户端()
    response = client.get_object(settings.STORAGE_BUCKET, storage_key)
    if response.headers.get("x-amz-meta-feathernest-encrypted") == "1":
        from app.modules.files.s3_encryption import 解密对象响应

        return 解密对象响应(response, offset=offset, length=length)
    if offset or length:
        response.close()
        response.release_conn()
        response = client.get_object(
            settings.STORAGE_BUCKET,
            storage_key,
            offset=offset,
            length=length,
        )
    content_type = response.headers.get("Content-Type", "application/octet-stream")
    content_length = _解析内容长度(response.headers.get("Content-Length"))

    def iterate_chunks() -> Iterable[bytes]:
        try:
            while True:
                chunk = response.read(chunk_size)
                if not chunk:
                    break
                yield chunk
        finally:
            response.close()
            response.release_conn()

    return ObjectStream(
        chunks=iterate_chunks(),
        content_type=content_type,
        content_length=content_length,
    )


def 尽力删除对象(storage_key: str) -> None:
    """尽力删除单个对象。"""
    尽力删除多个对象([storage_key])


def 删除对象(storage_key: str) -> None:
    """删除对象，失败时由调用方登记重试。"""
    client = _获取_minio_客户端()
    client.remove_object(settings.STORAGE_BUCKET, storage_key)


def 尽力删除多个对象(storage_keys: Iterable[str]) -> None:
    """尽力批量删除对象，失败时静默跳过。"""
    keys = [storage_key for storage_key in storage_keys if storage_key]
    if not keys:
        return

    try:
        client = _获取_minio_客户端()
        for storage_key in keys:
            client.remove_object(settings.STORAGE_BUCKET, storage_key)
    except Exception:
        logger.warning("对象删除失败，已跳过清理，共 %s 个对象", len(keys), exc_info=True)
