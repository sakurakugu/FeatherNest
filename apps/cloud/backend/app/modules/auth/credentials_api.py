"""账号与安全中的访问凭证概览，不返回密钥、令牌或摘要。"""

from datetime import datetime
from typing import Literal
from uuid import UUID

from fastapi import APIRouter, Depends
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.mcp.registry import MCP模块索引
from app.modules.auth.credential_models import MCPCredential, MCP权限范围, WebDAVCredential
from app.modules.auth.credential_service import 列出MCP令牌, 列出WebDAV凭证
from app.modules.files.folders import 列出用户文件夹, 构建文件夹完整路径
from app.modules.files.git_models import GitCredential, GitRepository
from app.modules.files.models import FileCredential, FileSpace
from app.modules.users.models import 用户
from app.shared.auth.deps import 获取当前用户
from app.shared.db.session import get_db

router = APIRouter(prefix="/auth", tags=["auth"])


class 访问凭证信息(BaseModel):
    """协议专用凭证的可公开元数据。"""

    id: UUID
    protocol: Literal["webdav", "mcp", "s3", "git"]
    name: str
    read_only: bool
    target: str
    resource_name: str | None = None
    repo_id: UUID | None = None
    created_at: datetime
    last_used_at: datetime | None
    last_ip: str | None
    last_user_agent: str | None
    expires_at: datetime | None = None
    revoked_at: datetime | None


def 访问记录(
    item: WebDAVCredential | MCPCredential | FileCredential | GitCredential,
) -> dict:
    # 凭据签发时会写入签发端信息，不能把它当作客户端首次访问。
    used = item.last_used_at is not None and item.last_used_at > item.created_at
    # MCP 校验器只记录时间，IP 和浏览器信息属于签发端。
    has_source = used and not isinstance(item, MCPCredential)
    return dict(
        id=item.id,
        created_at=item.created_at,
        last_used_at=item.last_used_at if used else None,
        last_ip=item.last_ip if has_source else None,
        last_user_agent=item.last_user_agent if has_source else None,
        revoked_at=item.revoked_at,
    )


@router.get("/credentials")
async def 列出访问凭证(
    user: 用户 = Depends(获取当前用户), db: AsyncSession = Depends(get_db)
) -> list[访问凭证信息]:
    """汇总专用凭证及历史，S3 临时授权归入签发密钥。"""
    folders = {folder.id: folder for folder in await 列出用户文件夹(db, user)}

    def 目录路径(folder_id: UUID | None) -> str:
        if folder_id is None or folder_id not in folders:
            return "入口目录不可用"
        return 构建文件夹完整路径(folders, folders[folder_id])

    result: list[访问凭证信息] = []

    for credential in await 列出WebDAV凭证(db):
        result.append(
            访问凭证信息(
                **访问记录(credential),
                protocol="webdav",
                name=credential.username,
                read_only=False,
                target=目录路径(credential.root_folder_id),
                expires_at=credential.expires_at,
            )
        )

    for credential in await 列出MCP令牌(db):
        target = (
            "、".join(
                MCP模块索引[key].name if key in MCP模块索引 else key
                for key in credential.mcp_modules or []
            )
            or "全部模块"
        )
        result.append(
            访问凭证信息(
                **访问记录(credential),
                protocol="mcp",
                name=credential.name,
                read_only=credential.scope == MCP权限范围.readonly.value,
                target=target,
                expires_at=credential.expires_at,
            )
        )

    keys = await db.execute(
        select(FileCredential, FileSpace.name, FileSpace.root_folder_id)
        .join(FileSpace, FileSpace.id == FileCredential.space_id)
        .where(FileCredential.parent_id.is_(None))
    )
    for key, bucket, folder_id in keys:
        result.append(
            访问凭证信息(
                **访问记录(key),
                protocol="s3",
                name=key.name,
                read_only=key.read_only,
                target=目录路径(folder_id),
                resource_name=bucket,
                expires_at=key.expires_at,
            )
        )

    tokens = await db.execute(
        select(GitCredential, GitRepository.name, GitRepository.root_folder_id).join(
            GitRepository, GitRepository.id == GitCredential.repo_id
        )
    )
    for token, repo, repo_folder_id in tokens:
        result.append(
            访问凭证信息(
                **访问记录(token),
                protocol="git",
                name=token.label.strip(),
                read_only=token.read_only,
                target=目录路径(repo_folder_id),
                resource_name=repo,
                repo_id=token.repo_id,
            )
        )
    return result
