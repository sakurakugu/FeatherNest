"""S3 请求认证，复用 Botocore 的标准 SigV4 实现。"""

from __future__ import annotations

import base64
import hashlib
import hmac
import re
import secrets
from dataclasses import dataclass
from datetime import datetime, timezone
from urllib.parse import urlunsplit

from botocore.auth import S3SigV4Auth, S3SigV4QueryAuth, SigV4Auth, SigV4QueryAuth
from botocore.awsrequest import AWSRequest
from botocore.credentials import Credentials
from cryptography.fernet import Fernet, InvalidToken
from sqlalchemy import select

from app.modules.files.credential_activity import 记录凭证访问
from app.modules.files.models import FileCredential, FileFolder, FileSpace
from app.shared.kernel.config import settings


class S3Error(Exception):
    """携带 S3 标准错误码和 HTTP 状态。"""

    def __init__(self, code: str, message: str, status_code: int = 400):
        super().__init__(message)
        self.code = code
        self.status_code = status_code


class 请求签名头过滤器:
    """只将客户端声明的请求头用于标准验签，内容摘要仍单独参与校验。"""

    def headers_to_sign(self, request):
        headers = super().headers_to_sign(request)
        for name in list(headers):
            if name.lower() not in request.context["s3_signed_headers"]:
                del headers[name]
        return headers


class 请求头签名验证器(请求签名头过滤器, S3SigV4Auth):
    """使用 Botocore 验证请求头认证。"""


class URL签名验证器(请求签名头过滤器, S3SigV4QueryAuth):
    """使用 Botocore 验证预签名地址。"""


class STS请求验证器(请求签名头过滤器, SigV4Auth):
    """使用 STS 标准路径规范化规则。"""


class STS地址验证器(请求签名头过滤器, SigV4QueryAuth):
    """验证 STS 查询字符串签名。"""


@dataclass
class S3Principal:
    """已通过签名校验的凭证与访问空间。"""

    credential: FileCredential | None
    space: FileSpace
    root: FileFolder


def 密钥加密器() -> Fernet:
    """使用带用途标识的应用密钥派生凭证加密密钥。"""
    key = hashlib.sha256(
        ("feathernest-s3-credentials-v1:" + settings.AUTH_SECRET_KEY).encode()
    ).digest()
    return Fernet(base64.urlsafe_b64encode(key))


def 加密秘密密钥(secret: str) -> str:
    """加密保存服务端验签需要的秘密密钥。"""
    return 密钥加密器().encrypt(secret.encode()).decode()


async def 认证S3请求(request, db) -> S3Principal:
    """验证请求头签名或预签名 URL，并绑定可见存储桶。"""
    query = request.query_params
    presigned = "X-Amz-Algorithm" in query
    if presigned:
        if query.get("X-Amz-Algorithm") != "AWS4-HMAC-SHA256":
            raise S3Error("InvalidRequest", "仅支持 AWS Signature V4")
        credential_text = query.get("X-Amz-Credential", "")
        signed_headers = query.get("X-Amz-SignedHeaders", "")
        signature = query.get("X-Amz-Signature", "")
        timestamp = query.get("X-Amz-Date", "")
    else:
        authorization = request.headers.get("authorization", "")
        if not authorization and not query.get("X-Amz-Credential"):
            from app.modules.files.s3_access import 匿名主体

            request.state.s3_payload_hash = "UNSIGNED-PAYLOAD"
            return await 匿名主体(request, db)
        if not authorization.startswith("AWS4-HMAC-SHA256 "):
            raise S3Error("AccessDenied", "需要 S3 访问密钥与 Signature V4 签名", 403)
        fields = dict(re.findall(r"(Credential|SignedHeaders|Signature)=([^, ]+)", authorization))
        credential_text = fields.get("Credential", "")
        signed_headers = fields.get("SignedHeaders", "")
        signature = fields.get("Signature", "")
        timestamp = request.headers.get("x-amz-date", "")
    scope = credential_text.split("/")
    if len(scope) != 5 or scope[2] != settings.S3_REGION or scope[3] not in {"s3", "sts"} or scope[4] != "aws4_request":
        raise S3Error("AuthorizationHeaderMalformed", "凭证范围格式不正确")
    if not re.fullmatch(r"[0-9a-f]{64}", signature):
        raise S3Error("SignatureDoesNotMatch", "请求签名格式不正确", 403)
    try:
        signed_at = datetime.strptime(timestamp, "%Y%m%dT%H%M%SZ").replace(tzinfo=timezone.utc)
        age = (datetime.now(timezone.utc) - signed_at).total_seconds()
        expires = int(query.get("X-Amz-Expires", "0")) if presigned else 900
    except ValueError as exc:
        raise S3Error("AccessDenied", "签名日期或有效期无效", 403) from exc
    if (
        scope[1] != timestamp[:8]
        or age < -900
        or age > expires
        or (presigned and not 1 <= expires <= 604800)
    ):
        raise S3Error("RequestTimeTooSkewed", "请求时间偏差过大或签名已过期", 403)
    header_names = signed_headers.split(";")
    if "host" not in header_names or header_names != sorted(set(header_names)):
        raise S3Error("AuthorizationHeaderMalformed", "签名请求头列表无效")
    headers = {}
    for name in header_names:
        value = request.headers.get(name)
        if value is None:
            raise S3Error("SignatureDoesNotMatch", "缺少已签名请求头", 403)
        headers[name] = value
    sts_body = b""
    if scope[3] == "sts":
        body = bytearray()
        async for chunk in request.stream():
            body.extend(chunk)
            if len(body) > 32768:
                raise S3Error("InvalidRequest", "STS 请求体超过 32 KiB")
        sts_body = bytes(body)
        request._body = sts_body
    if not presigned:
        if "x-amz-date" not in headers:
            raise S3Error("AccessDenied", "日期必须参与请求签名", 403)
        payload_hash = request.headers.get("x-amz-content-sha256", "")
        if not payload_hash and scope[3] == "sts":
            payload_hash = hashlib.sha256(sts_body).hexdigest()
        if not payload_hash:
            raise S3Error("InvalidRequest", "缺少 x-amz-content-sha256")
        if scope[3] == "s3" or "x-amz-content-sha256" in request.headers:
            headers["x-amz-content-sha256"] = payload_hash
    else:
        payload_hash = request.headers.get("x-amz-content-sha256", "UNSIGNED-PAYLOAD")
    streaming_modes = {"STREAMING-AWS4-HMAC-SHA256-PAYLOAD", "STREAMING-AWS4-HMAC-SHA256-PAYLOAD-TRAILER", "STREAMING-UNSIGNED-PAYLOAD-TRAILER"}
    if payload_hash not in streaming_modes | {"UNSIGNED-PAYLOAD"} and not re.fullmatch(r"[0-9a-f]{64}", payload_hash):
        raise S3Error("InvalidRequest", "内容摘要格式无效")
    row = (
        await db.execute(
            select(FileCredential, FileSpace, FileFolder)
            .join(FileSpace, FileCredential.space_id == FileSpace.id)
            .join(FileFolder, FileSpace.root_folder_id == FileFolder.id)
            .where(
                FileCredential.access_key_id == scope[0],
                FileCredential.revoked_at.is_(None),
                FileFolder.is_deleted.is_(False),
            )
        )
    ).one_or_none()
    if row is None:
        raise S3Error("InvalidAccessKeyId", "访问密钥不存在、已吊销或入口目录不可用", 403)
    credential, space, root = row
    now = datetime.now(timezone.utc)
    parent = None
    if credential.expires_at is not None:
        token = query.get("X-Amz-Security-Token", request.headers.get("x-amz-security-token", ""))
        if credential.expires_at <= now or not secrets.compare_digest(hashlib.sha256(token.encode()).hexdigest(), credential.session_token_hash or ""):
            raise S3Error("ExpiredToken", "临时会话令牌无效或已过期", 403)
        parent = await db.get(FileCredential, credential.parent_id)
        if parent is None or parent.revoked_at is not None:
            raise S3Error("InvalidAccessKeyId", "父访问密钥已吊销", 403)
    elif query.get("X-Amz-Security-Token") or request.headers.get("x-amz-security-token"):
        raise S3Error("InvalidToken", "长期凭证不接受会话令牌", 403)
    try:
        secret = 密钥加密器().decrypt(credential.encrypted_secret.encode()).decode()
    except InvalidToken as exc:
        raise S3Error("InternalError", "无法读取访问密钥，请重新生成凭证", 500) from exc
    raw_path = request.scope.get("raw_path", b"/").decode("ascii")
    raw_query = request.scope.get("query_string", b"").decode("ascii")
    if presigned:
        raw_query = "&".join(
            part for part in raw_query.split("&") if part.split("=", 1)[0] != "X-Amz-Signature"
        )
    url = urlunsplit((request.url.scheme, request.headers["host"], raw_path, raw_query, ""))
    aws_request = AWSRequest(method=request.method, url=url, headers=headers, data=sts_body)
    aws_request.context["timestamp"] = timestamp
    aws_request.context["s3_signed_headers"] = set(header_names)
    signer_type = URL签名验证器 if presigned else 请求头签名验证器
    if scope[3] == "sts":
        signer_type = STS地址验证器 if presigned else STS请求验证器
    signer = signer_type(Credentials(scope[0], secret), scope[3], scope[2])
    canonical = signer.canonical_request(aws_request)
    expected = signer.signature(signer.string_to_sign(aws_request, canonical), aws_request)
    if not secrets.compare_digest(signature, expected):
        raise S3Error("SignatureDoesNotMatch", "请求签名不匹配，请检查密钥、地址和代理路径", 403)
    request.state.s3_payload_hash = payload_hash
    request.state.s3_signing_scope = "/".join(scope[1:])
    request.state.s3_signing_timestamp = timestamp
    request.state.s3_seed_signature = signature
    request.state.s3_service = scope[3]
    signing_key = ("AWS4" + secret).encode()
    for component in scope[1:]:
        signing_key = hmac.new(signing_key, component.encode(), hashlib.sha256).digest()
    request.state.s3_signing_key = signing_key
    # 临时令牌的使用也计入签发它的长期密钥。
    changed = 记录凭证访问(credential, request)
    if parent is not None:
        changed = 记录凭证访问(parent, request) or changed
    if changed:
        await db.commit()
    return S3Principal(credential, space, root)
