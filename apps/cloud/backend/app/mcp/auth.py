"""MCP Bearer Token 校验。"""

from __future__ import annotations

from mcp.server.auth.provider import AccessToken

from app.modules.auth.credential_models import MCP权限范围
from app.modules.auth.credential_service import 按令牌获取MCP令牌
from app.shared.db.session import async_session_factory


class 设备令牌校验器:
    """将独立存储的 MCP 令牌适配为 MCP Bearer Token 校验器。"""

    async def verify_token(self, token: str) -> AccessToken | None:
        """校验 MCP 令牌并返回访问令牌信息。"""
        async with async_session_factory() as db:
            try:
                credential = await 按令牌获取MCP令牌(db, token)
            except Exception:
                return None
            scopes = [credential.scope]
            if credential.scope == MCP权限范围.full.value:
                scopes.append(MCP权限范围.readonly.value)
            claims: dict[str, object] = {"credential_id": str(credential.id)}
            if credential.mcp_modules is not None:
                claims["mcp_modules"] = list(credential.mcp_modules)
            await db.commit()
            return AccessToken(
                token=token,
                client_id=str(credential.id),
                scopes=scopes,
                expires_at=int(credential.expires_at.timestamp()),
                subject="owner",
                claims=claims,
            )
