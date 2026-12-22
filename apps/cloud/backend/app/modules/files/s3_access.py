"""S3 访问策略、ACL 与短期会话的授权边界。"""

import fnmatch
import hashlib
import ipaddress
import json
import secrets
from datetime import datetime, timedelta

from sqlalchemy import select

from app.modules.files.models import FileCredential, FileFolder, FileSpace
from app.modules.files.s3_auth import S3Error, S3Principal, 加密秘密密钥
from app.modules.files.s3_protocol import XML响应, 元素, 添加
from app.shared.db.timestamps import utcnow
from app.shared.kernel.logger import get_logger

logger = get_logger(__name__)
所有用户组 = "http://acs.amazonaws.com/groups/global/AllUsers"
认证用户组 = "http://acs.amazonaws.com/groups/global/AuthenticatedUsers"
所有者ID = "feathernest"


def 列表(value):
    """统一 IAM 中单值与数组的表示。"""
    return value if isinstance(value, list) else [value]


def 匹配任一(value, patterns):
    """按 IAM 通配模式执行大小写敏感匹配。"""
    return any(fnmatch.fnmatchcase(value, str(pattern)) for pattern in 列表(patterns))


def 校验策略(policy, *, session=False):
    """校验策略结构，拒绝不能可靠执行的条件运算。"""
    if not isinstance(policy, dict) or policy.get("Version", "2012-10-17") not in {"2012-10-17", "2008-10-17"}:
        raise S3Error("MalformedPolicy", "策略版本或结构无效")
    statements = 列表(policy.get("Statement", []))
    if not statements or len(json.dumps(policy).encode()) > (2048 if session else 20480):
        raise S3Error("MalformedPolicy", "策略为空或超过大小限制")
    for statement in statements:
        if not isinstance(statement, dict) or statement.get("Effect") not in {"Allow", "Deny"}:
            raise S3Error("MalformedPolicy", "策略需要有效的 Effect")
        if ("Action" in statement) == ("NotAction" in statement):
            raise S3Error("MalformedPolicy", "策略需要 Action 或 NotAction")
        if ("Resource" in statement) == ("NotResource" in statement):
            raise S3Error("MalformedPolicy", "策略需要 Resource 或 NotResource")
        if not session and (("Principal" in statement) == ("NotPrincipal" in statement)):
            raise S3Error("MalformedPolicy", "存储桶策略需要 Principal 或 NotPrincipal")
        for name in ("Action", "NotAction", "Resource", "NotResource"):
            if name in statement and (not 列表(statement[name]) or any(not isinstance(value, str) or not value for value in 列表(statement[name]))):
                raise S3Error("MalformedPolicy", "策略动作和资源需要非空字符串")
        for name in ("Principal", "NotPrincipal"):
            if name not in statement:
                continue
            value = statement[name]
            if isinstance(value, dict):
                if not value or any(key not in {"AWS", "Service", "Federated"} or not 列表(values) or any(not isinstance(item, str) or not item for item in 列表(values)) for key, values in value.items()):
                    raise S3Error("MalformedPolicy", "策略主体结构无效")
            elif not isinstance(value, str) and not (isinstance(value, list) and all(isinstance(item, str) and item for item in value)):
                raise S3Error("MalformedPolicy", "策略主体需要字符串或主体数组")
        conditions = statement.get("Condition", {})
        if not isinstance(conditions, dict):
            raise S3Error("MalformedPolicy", "策略条件需要对象结构")
        for operator, entries in conditions.items():
            if not isinstance(entries, dict) or not entries or any(not isinstance(name, str) or isinstance(value, dict) or not 列表(value) or any(not isinstance(item, (str, int, float, bool)) for item in 列表(value)) for name, value in entries.items()):
                raise S3Error("MalformedPolicy", "策略条件格式无效")
            base = operator.removesuffix("IfExists")
            if base not in {
                "StringEquals", "StringNotEquals", "StringLike", "StringNotLike", "Bool", "Null",
                "IpAddress", "NotIpAddress", "NumericEquals", "NumericLessThan", "NumericLessThanEquals",
                "NumericGreaterThan", "NumericGreaterThanEquals", "DateLessThan", "DateLessThanEquals", "DateGreaterThan", "DateGreaterThanEquals",
                "ArnEquals", "ArnLike", "ArnNotEquals", "ArnNotLike",
            }:
                raise S3Error("MalformedPolicy", "不支持的条件运算：" + operator)
    return policy


def 条件匹配(conditions, context):
    """执行请求头、来源地址、对象标签和会话属性条件。"""
    for operator, entries in conditions.items():
        for name, expected in entries.items():
            actual = context.get(name)
            if operator.endswith("IfExists") and actual is None:
                continue
            base = operator.removesuffix("IfExists")
            values = [str(value) for value in 列表(expected)]
            if base == "Null":
                matched = str(actual is None).lower() in [value.lower() for value in values]
            elif actual is None:
                matched = base in {"StringNotEquals", "StringNotLike", "ArnNotEquals", "ArnNotLike", "NotIpAddress"}
            elif base in {"StringEquals", "ArnEquals", "Bool", "StringNotEquals", "ArnNotEquals"}:
                matched = str(actual) in values
                if base in {"StringNotEquals", "ArnNotEquals"}:
                    matched = not matched
            elif base in {"StringLike", "ArnLike", "StringNotLike", "ArnNotLike"}:
                matched = 匹配任一(str(actual), values)
                if base in {"StringNotLike", "ArnNotLike"}:
                    matched = not matched
            elif base in {"IpAddress", "NotIpAddress"}:
                try:
                    matched = any(ipaddress.ip_address(actual) in ipaddress.ip_network(value, strict=False) for value in values)
                    if base == "NotIpAddress":
                        matched = not matched
                except ValueError:
                    matched = False
            else:
                try:
                    convert = (lambda value: datetime.fromisoformat(value.replace("Z", "+00:00"))) if base.startswith("Date") else float
                    number = convert(str(actual))
                    targets = [convert(value) for value in values]
                    comparison = {
                        "NumericEquals": lambda value: number == value,
                        "NumericLessThan": lambda value: number < value,
                        "NumericLessThanEquals": lambda value: number <= value,
                        "NumericGreaterThan": lambda value: number > value,
                        "NumericGreaterThanEquals": lambda value: number >= value,
                        "DateLessThan": lambda value: number < value,
                        "DateLessThanEquals": lambda value: number <= value,
                        "DateGreaterThan": lambda value: number > value,
                        "DateGreaterThanEquals": lambda value: number >= value,
                    }[base]
                    matched = any(comparison(value) for value in targets)
                except (ValueError, TypeError, KeyError):
                    matched = False
            if not matched:
                return False
    return True


def 策略结果(policy, action, resource, identity, context):
    """返回显式拒绝、显式允许或未匹配。"""
    result = None
    for statement in 列表((policy or {}).get("Statement", [])):
        principal = statement.get("Principal", statement.get("NotPrincipal", "*"))
        if isinstance(principal, dict):
            principal = principal.get("AWS", [])
        principal_matches = 匹配任一(identity, principal)
        if "NotPrincipal" in statement:
            principal_matches = not principal_matches
        action_matches = 匹配任一(action.lower(), [str(value).lower() for value in 列表(statement.get("Action", statement.get("NotAction", [])))])
        if "NotAction" in statement:
            action_matches = not action_matches
        resource_matches = 匹配任一(resource, statement.get("Resource", statement.get("NotResource", [])))
        if "NotResource" in statement:
            resource_matches = not resource_matches
        if not (principal_matches and action_matches and resource_matches and 条件匹配(statement.get("Condition", {}), context)):
            continue
        if statement["Effect"] == "Deny":
            return False
        result = True
    return result


def 请求上下文(request, principal, version=None):
    """构造策略条件可读取的请求属性。"""
    context = {
        "aws:SecureTransport": str(request.url.scheme == "https").lower(),
        "aws:SourceIp": request.client.host if request.client else "",
        "aws:CurrentTime": utcnow().isoformat(),
        "aws:EpochTime": str(int(utcnow().timestamp())),
        "aws:UserAgent": request.headers.get("user-agent", ""),
        "aws:Referer": request.headers.get("referer", ""),
        "aws:userid": principal.credential.access_key_id if principal.credential else "anonymous",
        "aws:PrincipalArn": 身份ARN(principal),
        "s3:authType": "REST-QUERY-STRING" if "X-Amz-Algorithm" in request.query_params else "REST-HEADER",
        "s3:signatureversion": "AWS4-HMAC-SHA256",
    }
    for name, value in request.query_params.items():
        context["s3:" + name] = value
    for name, value in request.headers.items():
        context["s3:" + name] = value
    for name, value in (version.options.get("tags", {}) if version else {}).items():
        context["s3:ExistingObjectTag/" + name] = value
    return context


def 身份ARN(principal):
    """返回当前凭证的稳定主体标识。"""
    if principal.credential is None:
        return "anonymous"
    return "arn:aws:iam::feathernest:user/" + principal.credential.access_key_id


def 校验授权(request, principal, action, key="", version=None):
    """只读限制与会话权限取交集，显式 Deny 始终优先。"""
    resource = "arn:aws:s3:::" + principal.space.name + ("/" + key if key else "")
    context = 请求上下文(request, principal, version)
    identity = 身份ARN(principal)
    policy = principal.space.configuration.get("policy")
    result = 策略结果(policy, action, resource, identity, context)
    credential = principal.credential
    if result is False:
        raise S3Error("AccessDenied", "存储桶策略拒绝该操作", 403)
    if credential is not None:
        if credential.read_only and action not in {
            "s3:GetObject", "s3:GetObjectVersion", "s3:ListBucket", "s3:ListBucketVersions",
            "s3:GetBucketLocation", "s3:ListAllMyBuckets", "s3:GetObjectTagging", "s3:GetObjectVersionTagging",
        }:
            raise S3Error("AccessDenied", "该凭证只有读取权限", 403)
        if credential.session_policy is not None and 策略结果(credential.session_policy, action, resource, identity, context) is not True:
            raise S3Error("AccessDenied", "操作超出临时会话权限", 403)
        return
    permission = {
        "s3:GetObject": "READ", "s3:GetObjectVersion": "READ", "s3:ListBucket": "READ",
        "s3:PutObject": "WRITE", "s3:DeleteObject": "WRITE",
        "s3:GetObjectAcl": "READ_ACP", "s3:GetBucketAcl": "READ_ACP",
        "s3:PutObjectAcl": "WRITE_ACP", "s3:PutBucketAcl": "WRITE_ACP",
    }.get(action)
    acl = (version.options if version else principal.space.configuration).get("acl", {})
    public = permission and any(grant.get("uri") == 所有用户组 and grant.get("permission") in {permission, "FULL_CONTROL"} for grant in acl.get("grants", []))
    if result is not True and not public:
        raise S3Error("AccessDenied", "匿名请求未获得授权", 403)


async def 匿名主体(request, db):
    """为公开策略请求查找其明确指定的空间。"""
    row = (await db.execute(
        select(FileSpace, FileFolder).join(FileFolder, FileFolder.id == FileSpace.root_folder_id)
        .where(FileSpace.name == request.state.s3_bucket, FileFolder.is_deleted.is_(False))
    )).one_or_none()
    if row is None:
        raise S3Error("AccessDenied", "存储桶不可用", 403)
    return S3Principal(None, *row)


async def 创建临时会话(request, db, principal, fields):
    """签发继承当前密钥权限的 STS 短期凭证。"""
    from app.modules.files.s3_auth import 密钥加密器

    if principal.credential is None or principal.credential.parent_id is not None:
        raise S3Error("AccessDenied", "需要使用长期访问密钥创建会话", 403)
    action = fields.get("Action")
    if action not in {"GetSessionToken", "AssumeRole", "GetCallerIdentity"}:
        raise S3Error("InvalidAction", "无效的 STS 操作")
    namespace = "https://sts.amazonaws.com/doc/2011-06-15/"
    root = 元素(action + "Response")
    root.tag = "{" + namespace + "}" + action + "Response"
    result = 添加(root, action + "Result")
    identity = 身份ARN(principal)
    if action == "GetCallerIdentity":
        添加(result, "UserId", principal.credential.access_key_id)
        添加(result, "Account", "feathernest")
        添加(result, "Arn", identity)
        for element in root.iter():
            element.tag = "{" + namespace + "}" + element.tag.rsplit("}", 1)[-1]
        return XML响应(root)
    try:
        duration = int(fields.get("DurationSeconds", "3600"))
        policy = json.loads(fields["Policy"]) if fields.get("Policy") else None
    except (ValueError, TypeError) as exc:
        raise S3Error("InvalidParameterValue", "会话时长或策略格式无效") from exc
    maximum = 43200 if action == "AssumeRole" else 129600
    if not 900 <= duration <= maximum:
        raise S3Error("InvalidParameterValue", "会话时长超出支持范围")
    if action == "AssumeRole":
        expected = "arn:aws:iam::feathernest:role/" + principal.space.name
        if fields.get("RoleArn") != expected or not fields.get("RoleSessionName"):
            raise S3Error("AccessDenied", "仅可扮演当前存储桶角色，且必须指定会话名称", 403)
    if policy is not None:
        校验策略(policy, session=True)
    secret = secrets.token_urlsafe(30)
    token = secrets.token_urlsafe(48)
    credential = FileCredential(
        space_id=principal.space.id, name="STS 会话", access_key_id="FNT" + secrets.token_hex(10).upper(),
        encrypted_secret=加密秘密密钥(secret), read_only=principal.credential.read_only,
        parent_id=principal.credential.id, session_token_hash=hashlib.sha256(token.encode()).hexdigest(),
        expires_at=utcnow() + timedelta(seconds=duration), session_policy=policy,
    )
    db.add(credential)
    await db.commit()
    credentials = 添加(result, "Credentials")
    添加(credentials, "AccessKeyId", credential.access_key_id)
    添加(credentials, "SecretAccessKey", 密钥加密器().decrypt(credential.encrypted_secret.encode()).decode())
    添加(credentials, "SessionToken", token)
    添加(credentials, "Expiration", credential.expires_at.isoformat().replace("+00:00", "Z"))
    if action == "AssumeRole":
        assumed = 添加(result, "AssumedRoleUser")
        添加(assumed, "AssumedRoleId", str(credential.id) + ":" + fields["RoleSessionName"])
        添加(assumed, "Arn", "arn:aws:sts::feathernest:assumed-role/" + principal.space.name + "/" + fields["RoleSessionName"])
    metadata = 添加(root, "ResponseMetadata")
    添加(metadata, "RequestId", secrets.token_hex(12))
    for element in root.iter():
        element.tag = "{" + namespace + "}" + element.tag.rsplit("}", 1)[-1]
    logger.info("已签发 S3 临时会话：credential_id=%s parent_id=%s expires=%s", credential.id, credential.parent_id, credential.expires_at)
    return XML响应(root)
