"""记录文件协议凭证最近一次成功访问的来源。"""

from fastapi import Request

from app.shared.db.timestamps import utcnow
from .git_models import GitCredential
from .models import FileCredential


def 记录凭证访问(credential: FileCredential | GitCredential, request: Request) -> bool:
    """同一客户端五分钟内的重复访问合并写入。"""
    now = utcnow()
    ip = request.client.host[:64] if request.client else None
    agent = request.headers.get("user-agent", "")[:500] or None
    if (
        credential.last_used_at is not None
        and (now - credential.last_used_at).total_seconds() < 300
        and credential.last_ip == ip
        and credential.last_user_agent == agent
    ):
        return False
    credential.last_used_at = now
    credential.last_ip = ip
    credential.last_user_agent = agent
    return True
