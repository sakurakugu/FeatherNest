"""浏览器 AWS Signature V4 POST Policy 表单上传。"""

import base64
import hashlib
import hmac
import json
from datetime import datetime, timezone
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

from sqlalchemy import select
from starlette.datastructures import Headers, UploadFile
from starlette.requests import Request
from starlette.responses import Response

from app.modules.files.credential_activity import 记录凭证访问
from app.modules.files.models import FileCredential, FileFolder, FileSpace
from app.modules.files.s3_auth import S3Error, S3Principal, 密钥加密器
from app.modules.files.s3_objects import 解析时间
from app.modules.files.s3_protocol import XML响应, 元素, 添加
from app.shared.kernel.config import settings


def 校验表单条件(policy, fields, size):
    """执行精确、前缀及内容长度条件。"""
    covered = set()
    conditions = policy.get("conditions")
    if not isinstance(conditions, list) or not conditions:
        raise S3Error("InvalidPolicyDocument", "POST 策略缺少条件")
    for condition in conditions:
        if isinstance(condition, dict):
            for name, value in condition.items():
                if not isinstance(value, str) or fields.get(name) != value:
                    raise S3Error("AccessDenied", "表单不满足精确匹配条件", 403)
                covered.add(name)
        elif isinstance(condition, list) and len(condition) == 3:
            operator, name, value = condition
            if operator == "content-length-range":
                if not isinstance(name, int) or not isinstance(value, int) or not 0 <= name <= size <= value:
                    raise S3Error("EntityTooLarge", "文件大小不满足上传策略")
                continue
            if operator not in {"eq", "starts-with"} or not isinstance(name, str) or not name.startswith("$") or not isinstance(value, str):
                raise S3Error("InvalidPolicyDocument", "POST 条件格式无效")
            name = name[1:]
            actual = fields.get(name, "")
            values = actual.split(",") if name == "Content-Type" and operator == "starts-with" else [actual]
            if not all(item == value if operator == "eq" else item.startswith(value) for item in values):
                raise S3Error("AccessDenied", "表单不满足上传策略条件", 403)
            covered.add(name)
        else:
            raise S3Error("InvalidPolicyDocument", "POST 条件格式无效")
    exempt = {"policy", "x-amz-signature", "file"}
    if any(name not in covered and name not in exempt and not name.startswith("x-ignore-") for name in fields):
        raise S3Error("AccessDenied", "表单字段缺少策略约束", 403)
    if not {"bucket", "key", "x-amz-algorithm", "x-amz-credential", "x-amz-date"} <= covered:
        raise S3Error("AccessDenied", "上传策略未约束必要字段", 403)


async def 表单上传(request, db, bucket, key):
    """限制大小、验证策略后复用对象发布流程。"""
    from app.modules.files.s3_api import 上传对象
    from app.modules.files.locking import 锁定文件事务
    from app.modules.files.s3_objects import 同步目录索引
    from app.modules.users.models import 用户

    if not bucket or key:
        raise S3Error("InvalidRequest", "POST 表单需要提交到存储桶根路径")
    received = 0

    async def limited_receive():
        nonlocal received
        message = await request.receive()
        received += len(message.get("body", b""))
        if received > settings.FILE_MAX_UPLOAD_BYTES + 1024 * 1024:
            raise S3Error("EntityTooLarge", "表单超过上传大小限制", 413)
        return message

    parsed = Request(request.scope, limited_receive)
    async with parsed.form(max_files=1, max_fields=100, max_part_size=65536) as form:
        fields = {}
        upload = None
        for name, value in form.multi_items():
            if name in fields or (name == "file" and upload is not None):
                raise S3Error("InvalidArgument", "表单字段不能重复")
            if isinstance(value, UploadFile):
                if name != "file":
                    raise S3Error("InvalidArgument", "文件字段名称必须为 file")
                upload = value
            else:
                fields[name] = value
        if upload is None or upload.size is None or upload.size > settings.FILE_MAX_UPLOAD_BYTES:
            raise S3Error("InvalidRequest", "缺少文件或文件超过大小限制")
        try:
            encoded = fields["policy"]
            policy = json.loads(base64.b64decode(encoded, validate=True))
            scope = fields["x-amz-credential"].split("/")
            timestamp = fields["x-amz-date"]
            signed_at = datetime.strptime(timestamp, "%Y%m%dT%H%M%SZ").replace(tzinfo=timezone.utc)
            age = (datetime.now(timezone.utc) - signed_at).total_seconds()
            if not isinstance(policy, dict) or 解析时间(policy["expiration"]) <= datetime.now(timezone.utc):
                raise ValueError()
            if len(scope) != 5 or scope[1] != timestamp[:8] or scope[2] != settings.S3_REGION or scope[3:] != ["s3", "aws4_request"] or fields["x-amz-algorithm"] != "AWS4-HMAC-SHA256" or not -900 <= age <= 604800:
                raise ValueError()
        except (KeyError, ValueError, TypeError) as exc:
            raise S3Error("InvalidPolicyDocument", "上传策略、日期或凭证范围无效") from exc
        row = (await db.execute(select(FileCredential, FileSpace, FileFolder)
            .join(FileSpace, FileCredential.space_id == FileSpace.id)
            .join(FileFolder, FileSpace.root_folder_id == FileFolder.id)
            .where(FileCredential.access_key_id == scope[0], FileCredential.revoked_at.is_(None), FileSpace.name == bucket, FileFolder.is_deleted.is_(False)))).one_or_none()
        if row is None:
            raise S3Error("InvalidAccessKeyId", "访问密钥或存储桶不可用", 403)
        credential, space, root = row
        token = fields.get("x-amz-security-token", "")
        parent = None
        if credential.expires_at:
            parent = await db.get(FileCredential, credential.parent_id)
            if credential.expires_at <= datetime.now(timezone.utc) or parent is None or parent.revoked_at or not hmac.compare_digest(hashlib.sha256(token.encode()).hexdigest(), credential.session_token_hash or ""):
                raise S3Error("ExpiredToken", "临时会话无效或已过期", 403)
        elif token:
            raise S3Error("InvalidToken", "会话令牌无效", 403)
        secret = 密钥加密器().decrypt(credential.encrypted_secret.encode()).decode()
        signing_key = ("AWS4" + secret).encode()
        for component in scope[1:]:
            signing_key = hmac.new(signing_key, component.encode(), hashlib.sha256).digest()
        expected = hmac.new(signing_key, encoded.encode(), hashlib.sha256).hexdigest()
        if not hmac.compare_digest(expected, fields.get("x-amz-signature", "")):
            raise S3Error("SignatureDoesNotMatch", "POST 策略签名不匹配", 403)
        fields["bucket"] = bucket
        fields["key"] = fields.get("key", "").replace("$" + "{filename}", (upload.filename or "").replace("\\", "/").rsplit("/", 1)[-1])
        校验表单条件(policy, fields, upload.size)
        redirect = fields.get("success_action_redirect")
        status = fields.get("success_action_status", "204")
        if status not in {"200", "201", "204"}:
            raise S3Error("InvalidArgument", "上传成功状态只能使用 200、201 或 204")
        if redirect:
            url = urlsplit(redirect)
            if url.scheme not in {"http", "https"} or not url.netloc:
                raise S3Error("InvalidArgument", "上传重定向地址无效")
        headers = {name.lower(): value for name, value in fields.items() if name.lower().startswith("x-amz-") or name.lower() in {"acl", "content-type", "cache-control", "content-disposition", "content-encoding", "content-language", "expires"}}
        if "acl" in headers:
            headers["x-amz-acl"] = headers.pop("acl")
        headers.setdefault("content-type", upload.content_type or "application/octet-stream")
        headers["content-length"] = str(upload.size)

        class 文件请求:
            """把验证后的文件字段交给统一上传流。"""
            def __init__(self):
                self.headers = Headers(headers)
                self.state = request.state
                self.url = request.url
                self.method = "POST"
                self.query_params = request.query_params
                self.client = request.client

            async def stream(self):
                while chunk := await upload.read(1024 * 1024):
                    yield chunk

        proxy = 文件请求()
        proxy.state.s3_payload_hash = "UNSIGNED-PAYLOAD"
        proxy.state.s3_event_name = "ObjectCreated:Post"
        proxy.state.s3_key = fields["key"]
        principal = S3Principal(credential, space, root)
        await 锁定文件事务(db)
        记录凭证访问(credential, request)
        if parent is not None:
            记录凭证访问(parent, request)
        await 同步目录索引(db, principal)
        user = await db.scalar(select(用户).limit(1))
        response = await 上传对象(proxy, db, principal, user, fields["key"])
        if redirect:
            query = parse_qsl(url.query, keep_blank_values=True) + [("bucket", bucket), ("key", fields["key"]), ("etag", response.headers["etag"])]
            return Response(status_code=303, headers={"Location": urlunsplit((url.scheme, url.netloc, url.path, urlencode(query), url.fragment))}), principal
        if status == "201":
            result = 元素("PostResponse")
            location = str(request.url).split("?", 1)[0].rstrip("/") + "/" + fields["key"]
            for name, value in (("Location", location), ("Bucket", bucket), ("Key", fields["key"]), ("ETag", response.headers["etag"])):
                添加(result, name, value)
            return XML响应(result, 201, headers={"ETag": response.headers["etag"]}), principal
        return Response(status_code=int(status), headers={"ETag": response.headers["etag"]}), principal
