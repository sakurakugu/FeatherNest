"""文件协议入口、S3 访问空间和凭证管理。"""

from datetime import datetime
import ipaddress
import re
import secrets
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Request, status
from pydantic import BaseModel, ConfigDict, Field, field_validator
from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.files.folders import get_folder_or_404, 列出用户文件夹, 构建文件夹完整路径
from app.modules.files.models import FileCredential, FileSpace, S3ObjectVersion
from app.modules.files.locking import 锁定文件事务
from app.modules.files.s3_auth import 加密秘密密钥
from app.modules.users.models import 用户
from app.shared.auth.deps import 获取当前用户
from app.shared.db.session import get_db
from app.shared.db.timestamps import utcnow
from app.shared.kernel.config import settings
from app.shared.kernel.logger import get_logger

router = APIRouter(prefix="/files/protocols", tags=["files"])
logger = get_logger(__name__)

已实现S3能力 = [
    "Signature V4 请求头认证与预签名 URL",
    "ListBuckets、HeadBucket、GetBucketLocation",
    "ListObjects / ListObjectsV2、前缀、分隔符与分页",
    "GetObject、HeadObject、Range、ETag 与条件请求",
    "PutObject、CopyObject、DeleteObject、DeleteObjects",
    "Multipart Upload 创建、分片上传、列举、完成和中止",
    "自定义对象元数据、目录标记、只读凭证与回收站",
    "虚拟主机式 Bucket、aws-chunked 流与尾部校验和",
    "CRC32 / CRC32C / CRC64NVME / SHA1 / SHA256 校验和",
    "UploadPartCopy、浏览器 POST 表单直传与标准分片校验和",
    "版本控制、对象标签、ACL、Bucket Policy 与 STS 临时凭证",
    "生命周期、事件通知、对象锁、SSE-S3 / SSE-C / SSE-KMS",
    "任意 S3 对象键的精确索引与扁平投影",
]
待实现S3能力: list[str] = []


class SpaceCreate(BaseModel):
    """创建目录到 S3 Bucket 的映射。"""

    name: str = Field(min_length=3, max_length=63)
    root_folder_id: UUID

    @field_validator("name")
    @classmethod
    def 校验存储桶名称(cls, value: str) -> str:
        if not re.fullmatch(r"[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]", value) or ".." in value:
            raise ValueError("存储桶名称需要使用 3 至 63 位小写字母、数字、点或连字符")
        try:
            ipaddress.ip_address(value)
        except ValueError:
            return value
        raise ValueError("存储桶名称不能是 IP 地址")


class CredentialCreate(BaseModel):
    """生成绑定单个访问空间的 S3 密钥。"""

    space_id: UUID
    name: str = Field(min_length=1, max_length=100)
    read_only: bool = False


class CredentialRead(BaseModel):
    """可公开给管理页面的访问密钥信息。"""

    model_config = ConfigDict(from_attributes=True)
    id: UUID
    space_id: UUID
    name: str
    access_key_id: str
    read_only: bool
    created_at: datetime
    last_used_at: datetime | None


class CredentialCreated(BaseModel):
    """秘密密钥仅在创建响应中显示。"""

    credential: CredentialRead
    secret_access_key: str


class SpaceRead(BaseModel):
    """存储桶映射和当前可用凭证。"""

    id: UUID
    name: str
    root_folder_id: UUID
    root_folder_path: str
    available: bool
    credentials: list[CredentialRead]


class ProtocolSettingsRead(BaseModel):
    """连接参数及实现范围。"""

    endpoint: str
    region: str
    path_style: bool = True
    spaces: list[SpaceRead]
    supported: list[str]
    pending: list[str]


@router.get("", response_model=ProtocolSettingsRead)
async def 获取文件协议设置(
    request: Request, user: 用户 = Depends(获取当前用户), db: AsyncSession = Depends(get_db)
):
    """读取 S3 连接地址、存储桶映射和协议能力。"""
    spaces = list(await db.scalars(select(FileSpace).order_by(FileSpace.created_at)))
    credentials = list(
        await db.scalars(
            select(FileCredential)
            .where(FileCredential.revoked_at.is_(None), FileCredential.parent_id.is_(None))
            .order_by(FileCredential.created_at)
        )
    )
    folders = {folder.id: folder for folder in await 列出用户文件夹(db, user)}
    return ProtocolSettingsRead(
        endpoint=settings.S3_PUBLIC_URL or str(request.base_url).rstrip("/") + "/s3",
        region=settings.S3_REGION,
        spaces=[
            SpaceRead(
                id=space.id,
                name=space.name,
                root_folder_id=space.root_folder_id,
                root_folder_path=构建文件夹完整路径(folders, folders[space.root_folder_id])
                if space.root_folder_id in folders
                else "入口目录已删除",
                available=space.root_folder_id in folders,
                credentials=[
                    CredentialRead.model_validate(item)
                    for item in credentials
                    if item.space_id == space.id
                ],
            )
            for space in spaces
        ],
        supported=已实现S3能力,
        pending=待实现S3能力,
    )


@router.post("/spaces", response_model=UUID, status_code=status.HTTP_201_CREATED)
async def 创建文件空间(
    body: SpaceCreate, user: 用户 = Depends(获取当前用户), db: AsyncSession = Depends(get_db)
):
    """将已有文件夹发布为 S3 Bucket。"""
    await 锁定文件事务(db)
    await get_folder_or_404(db, user, body.root_folder_id)
    if await db.scalar(select(FileSpace.id).where(FileSpace.name == body.name)):
        raise HTTPException(409, "存储桶名称已存在")
    space = FileSpace(name=body.name, root_folder_id=body.root_folder_id)
    db.add(space)
    await db.commit()
    logger.info(
        "已创建 S3 文件空间：space_id=%s bucket=%s root=%s",
        space.id,
        space.name,
        space.root_folder_id,
    )
    return space.id


@router.delete("/spaces/{space_id}", status_code=status.HTTP_204_NO_CONTENT)
async def 删除文件空间(
    space_id: UUID, user: 用户 = Depends(获取当前用户), db: AsyncSession = Depends(get_db)
):
    """删除协议发布配置，并使该空间全部密钥失效。"""
    await 锁定文件事务(db)
    space = await db.get(FileSpace, space_id)
    if space is None:
        raise HTTPException(404, "文件空间不存在")
    await get_folder_or_404(db, user, space.root_folder_id)
    version_count = await db.scalar(select(S3ObjectVersion.id).where(S3ObjectVersion.space_id == space_id).limit(1))
    if version_count is not None:
        raise HTTPException(409, "该存储桶仍有对象版本或删除标记，请先清空版本后再移除映射")
    await db.execute(delete(FileSpace).where(FileSpace.id == space_id))
    await db.commit()
    logger.info("已删除 S3 文件空间：space_id=%s", space_id)


@router.post("/credentials", response_model=CredentialCreated, status_code=status.HTTP_201_CREATED)
async def 创建S3凭证(
    body: CredentialCreate, user: 用户 = Depends(获取当前用户), db: AsyncSession = Depends(get_db)
):
    """生成一对 S3 访问密钥。"""
    await 锁定文件事务(db)
    space = await db.get(FileSpace, body.space_id)
    if space is None:
        raise HTTPException(404, "文件空间不存在")
    await get_folder_or_404(db, user, space.root_folder_id)
    secret = secrets.token_urlsafe(30)
    credential = FileCredential(
        space_id=space.id,
        name=body.name,
        read_only=body.read_only,
        access_key_id="FN" + secrets.token_hex(10).upper(),
        encrypted_secret=加密秘密密钥(secret),
    )
    db.add(credential)
    await db.commit()
    logger.info(
        "已创建 S3 访问密钥：credential_id=%s space_id=%s read_only=%s",
        credential.id,
        space.id,
        credential.read_only,
    )
    return CredentialCreated(
        credential=CredentialRead.model_validate(credential), secret_access_key=secret
    )


@router.delete("/credentials/{credential_id}", status_code=status.HTTP_204_NO_CONTENT)
async def 吊销S3凭证(
    credential_id: UUID, user: 用户 = Depends(获取当前用户), db: AsyncSession = Depends(get_db)
):
    """即时吊销访问密钥。"""
    credential = await db.get(FileCredential, credential_id)
    if credential is None:
        raise HTTPException(404, "访问密钥不存在")
    credential.revoked_at = utcnow()
    await db.commit()
    logger.info("已吊销 S3 访问密钥：credential_id=%s", credential.id)
