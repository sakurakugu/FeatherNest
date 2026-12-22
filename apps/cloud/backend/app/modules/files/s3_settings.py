"""S3 存储桶与对象子资源的 XML 接口及配置校验。"""

import json
import re
from datetime import timedelta
import xml.etree.ElementTree as ET

from starlette.responses import Response

from app.modules.files.s3_access import 校验授权, 校验策略, 所有者ID, 所有用户组, 认证用户组
from app.modules.files.s3_auth import S3Error
from app.modules.files.s3_objects import 校验标签, 解析时间, 校验保留, 归档类型, 存储类型
from app.modules.files.s3_protocol import XML响应, XML子值, 元素, 添加, 读取XML请求, 校验请求摘要
from app.shared.db.timestamps import utcnow
from app.shared.kernel.logger import get_logger

logger = get_logger(__name__)
桶子资源 = {
    "acl": "BucketAcl", "policy": "BucketPolicy", "tagging": "BucketTagging", "versioning": "BucketVersioning",
    "lifecycle": "LifecycleConfiguration", "notification": "BucketNotification", "object-lock": "BucketObjectLockConfiguration",
    "encryption": "EncryptionConfiguration", "cors": "BucketCORS",
}
对象子资源 = {"acl": "ObjectAcl", "tagging": "ObjectTagging", "retention": "ObjectRetention", "legal-hold": "ObjectLegalHold", "restore": "RestoreObject"}


def 子元素(element, name):
    """读取直属子元素，忽略 XML 命名空间前缀。"""
    return [child for child in element if child.tag.rsplit("}", 1)[-1] == name]


def 首个(element, name):
    """读取可选的首个子节点。"""
    return next(iter(子元素(element, name)), None)


def 正整数(value, *, maximum=None):
    """校验规则中的正整数，避免无效生命周期进入后台任务。"""
    try:
        number = int(value)
    except (ValueError, TypeError) as exc:
        raise S3Error("InvalidArgument", "规则需要正整数") from exc
    if number <= 0 or (maximum and number > maximum):
        raise S3Error("InvalidArgument", "规则数值超出有效范围")
    return number


def 解析标签(element, *, maximum=10):
    """读取并校验标签集合。"""
    tag_set = 首个(element, "TagSet")
    if tag_set is None:
        raise S3Error("MalformedXML", "缺少 TagSet")
    pairs = [(XML子值(tag, "Key"), XML子值(tag, "Value")) for tag in 子元素(tag_set, "Tag")]
    if len(dict(pairs)) != len(pairs):
        raise S3Error("InvalidTag", "标签键重复")
    return 校验标签(dict(pairs), maximum=maximum)


def 标签响应(tags):
    """生成标准 Tagging XML。"""
    root = 元素("Tagging")
    tag_set = 添加(root, "TagSet")
    for key, value in tags.items():
        tag = 添加(tag_set, "Tag")
        添加(tag, "Key", key)
        添加(tag, "Value", value)
    return root


def 标准ACL(name="private"):
    """将标准 canned ACL 展开为明确的权限列表。"""
    grants = [{"id": 所有者ID, "permission": "FULL_CONTROL"}]
    if name in {"public-read", "public-read-write"}:
        grants.append({"uri": 所有用户组, "permission": "READ"})
    if name == "public-read-write":
        grants.append({"uri": 所有用户组, "permission": "WRITE"})
    if name == "authenticated-read":
        grants.append({"uri": 认证用户组, "permission": "READ"})
    if name not in {"private", "public-read", "public-read-write", "authenticated-read", "bucket-owner-read", "bucket-owner-full-control", "aws-exec-read", "log-delivery-write"}:
        raise S3Error("InvalidArgument", "ACL 名称无效")
    if name == "log-delivery-write":
        grants.extend([{"uri": "http://acs.amazonaws.com/groups/s3/LogDelivery", "permission": permission} for permission in ("WRITE", "READ_ACP")])
    return {"grants": grants}


def ACL响应(acl):
    """序列化 ACL 所有者与显式授权。"""
    root = 元素("AccessControlPolicy")
    owner = 添加(root, "Owner")
    添加(owner, "ID", 所有者ID)
    添加(owner, "DisplayName", "FeatherNest")
    grants = 添加(root, "AccessControlList")
    for item in (acl or 标准ACL())["grants"]:
        grant = 添加(grants, "Grant")
        grantee = 添加(grant, "Grantee")
        grantee.set("{http://www.w3.org/2001/XMLSchema-instance}type", "Group" if item.get("uri") else "CanonicalUser")
        添加(grantee, "URI" if item.get("uri") else "ID", item.get("uri", item.get("id")))
        添加(grant, "Permission", item["permission"])
    return root


async def 解析ACL(request):
    """接收 canned ACL、授权头或完整 XML。"""
    if "x-amz-acl" in request.headers:
        if request.method == "PUT" and not getattr(request.state, "s3_key", ""):
            from app.modules.files.s3_protocol import 读取空请求
            await 读取空请求(request)
        return 标准ACL(request.headers["x-amz-acl"])
    grants = []
    for header, permission in {
        "x-amz-grant-read": "READ", "x-amz-grant-write": "WRITE", "x-amz-grant-read-acp": "READ_ACP",
        "x-amz-grant-write-acp": "WRITE_ACP", "x-amz-grant-full-control": "FULL_CONTROL",
    }.items():
        for field in filter(None, request.headers.get(header, "").split(",")):
            match = re.fullmatch(r'\s*(id|uri)="([^"]+)"\s*', field)
            if match is None:
                raise S3Error("InvalidArgument", "ACL 授权头格式无效")
            grants.append({match[1]: match[2], "permission": permission})
    if grants:
        return {"grants": grants}
    body = await 读取XML请求(request)
    if XML子值(首个(body, "Owner") or [], "ID") != 所有者ID:
        raise S3Error("InvalidArgument", "ACL 所有者 ID 无效")
    access = 首个(body, "AccessControlList")
    if access is None:
        raise S3Error("MalformedXML", "缺少 AccessControlList")
    for grant in 子元素(access, "Grant"):
        grantee = 首个(grant, "Grantee")
        if grantee is None:
            raise S3Error("MalformedXML", "缺少授权主体")
        identity = XML子值(grantee, "ID")
        uri = XML子值(grantee, "URI")
        permission = XML子值(grant, "Permission")
        if not (identity or uri) or permission not in {"READ", "WRITE", "READ_ACP", "WRITE_ACP", "FULL_CONTROL"}:
            raise S3Error("InvalidArgument", "ACL 主体或权限无效")
        grants.append({"id" if identity else "uri": identity or uri, "permission": permission})
    return {"grants": grants}


def 解析筛选(element):
    """解析生命周期和事件的对象键、标签及大小筛选。"""
    result = {}
    for child in element:
        name = child.tag.rsplit("}", 1)[-1]
        if name in {"Filter", "And"}:
            result.update(解析筛选(child))
        elif name == "Prefix":
            result["prefix"] = child.text or ""
        elif name == "Tag":
            result.setdefault("tags", {})[XML子值(child, "Key")] = XML子值(child, "Value")
        elif name in {"ObjectSizeGreaterThan", "ObjectSizeLessThan"}:
            try:
                result[name] = int(child.text or "")
                if result[name] < 0:
                    raise ValueError()
            except ValueError as exc:
                raise S3Error("InvalidArgument", "对象大小筛选无效") from exc
    return result


def 解析生命周期(body):
    """校验过期、非当前版本、转换和中止分片规则。"""
    rules = []
    ids = set()
    for rule in 子元素(body, "Rule"):
        identifier = XML子值(rule, "ID", str(len(rules)))
        status = XML子值(rule, "Status")
        if identifier in ids or status not in {"Enabled", "Disabled"}:
            raise S3Error("InvalidArgument", "生命周期规则 ID 重复或状态无效")
        ids.add(identifier)
        item = {"id": identifier, "enabled": status == "Enabled", "filter": 解析筛选(rule), "transitions": [], "noncurrent_transitions": []}
        expiration = 首个(rule, "Expiration")
        if expiration is not None:
            if XML子值(expiration, "Days"):
                item["expiration_days"] = 正整数(XML子值(expiration, "Days"))
            elif XML子值(expiration, "Date"):
                item["expiration_date"] = 解析时间(XML子值(expiration, "Date")).isoformat()
            elif XML子值(expiration, "ExpiredObjectDeleteMarker") == "true":
                item["expired_marker"] = True
            else:
                raise S3Error("MalformedXML", "对象过期规则无效")
        for tag, target in (("Transition", "transitions"), ("NoncurrentVersionTransition", "noncurrent_transitions")):
            for transition in 子元素(rule, tag):
                storage_class = XML子值(transition, "StorageClass")
                if storage_class not in 存储类型:
                    raise S3Error("InvalidStorageClass", "生命周期转换存储类型无效")
                entry = {"storage_class": storage_class}
                if XML子值(transition, "Date"):
                    entry["date"] = 解析时间(XML子值(transition, "Date")).isoformat()
                else:
                    entry["days"] = 正整数(XML子值(transition, "Days" if tag == "Transition" else "NoncurrentDays"))
                if XML子值(transition, "NewerNoncurrentVersions"):
                    entry["newer"] = 正整数(XML子值(transition, "NewerNoncurrentVersions"), maximum=100)
                item[target].append(entry)
        noncurrent = 首个(rule, "NoncurrentVersionExpiration")
        if noncurrent is not None:
            item["noncurrent_days"] = 正整数(XML子值(noncurrent, "NoncurrentDays"))
            if XML子值(noncurrent, "NewerNoncurrentVersions"):
                item["newer"] = 正整数(XML子值(noncurrent, "NewerNoncurrentVersions"), maximum=100)
        abort = 首个(rule, "AbortIncompleteMultipartUpload")
        if abort is not None:
            item["abort_days"] = 正整数(XML子值(abort, "DaysAfterInitiation"))
        if not any(key in item for key in ("expiration_days", "expiration_date", "expired_marker", "noncurrent_days", "abort_days")) and not item["transitions"] and not item["noncurrent_transitions"]:
            raise S3Error("InvalidArgument", "生命周期规则缺少操作")
        rules.append(item)
    if not 1 <= len(rules) <= 1000:
        raise S3Error("InvalidArgument", "需要 1 至 1000 条生命周期规则")
    return rules


def 解析通知(body):
    """保存 SNS、SQS 和 Lambda 通知目标与过滤条件。"""
    destinations = []
    for kind, field in (("TopicConfiguration", "Topic"), ("QueueConfiguration", "Queue"), ("CloudFunctionConfiguration", "CloudFunction")):
        for element in 子元素(body, kind):
            arn = XML子值(element, field)
            service = {"Topic": "sns", "Queue": "sqs", "CloudFunction": "lambda"}[field]
            if not re.fullmatch(r"arn:aws[a-z-]*:" + service + r":[^:]+:[^:]+:.+", arn):
                raise S3Error("InvalidArgument", "通知目标 ARN 无效")
            events = [node.text for node in 子元素(element, "Event")]
            if not events or any(not event or not re.fullmatch(r"s3:((ObjectCreated|ObjectRemoved|ObjectRestore|ObjectTagging|ObjectAcl|LifecycleExpiration):[A-Za-z*]+|LifecycleTransition)", event) for event in events):
                raise S3Error("InvalidArgument", "通知事件无效")
            filters = {}
            for node in element.iter():
                if node.tag.rsplit("}", 1)[-1] == "FilterRule":
                    name = XML子值(node, "Name")
                    if name not in {"prefix", "suffix"} or name in filters:
                        raise S3Error("InvalidArgument", "通知筛选条件无效")
                    filters[name] = XML子值(node, "Value")
            destinations.append({"kind": service, "arn": arn, "events": events, "filter": filters, "id": XML子值(element, "Id")})
    return destinations


async def 处理桶子资源(request, db, principal, name):
    """配置更新与对象操作使用同一授权检查。"""
    method = request.method
    if method not in {"GET", "PUT", "DELETE"}:
        raise S3Error("MethodNotAllowed", "该子资源不支持此方法", 405)
    action = ("Get" if method == "GET" else "Delete" if method == "DELETE" else "Put") + 桶子资源[name]
    校验授权(request, principal, "s3:" + action)
    if method in {"GET", "DELETE"}:
        from app.modules.files.s3_protocol import 读取空请求
        await 读取空请求(request)
    config = dict(principal.space.configuration)
    if method == "GET":
        if name == "versioning":
            root = 元素("VersioningConfiguration")
            if config.get(name):
                添加(root, "Status", config[name])
            return XML响应(root)
        if name == "acl":
            return XML响应(ACL响应(config.get("acl")))
        if name == "policy":
            if not config.get(name):
                raise S3Error("NoSuchBucketPolicy", "存储桶尚未配置策略", 404)
            return Response(json.dumps(config[name]), media_type="application/json")
        if name == "tagging":
            if name not in config:
                raise S3Error("NoSuchTagSet", "存储桶尚未配置标签", 404)
            return XML响应(标签响应(config[name]))
        if name + "_xml" in config:
            return Response(config[name + "_xml"], media_type="application/xml")
        if name == "notification":
            return XML响应(元素("NotificationConfiguration"))
        codes = {"lifecycle": "NoSuchLifecycleConfiguration", "cors": "NoSuchCORSConfiguration", "encryption": "ServerSideEncryptionConfigurationNotFoundError", "object-lock": "ObjectLockConfigurationNotFoundError"}
        raise S3Error(codes[name], "存储桶尚未配置该子资源", 404)
    if method == "DELETE":
        if name in {"versioning", "object-lock", "notification", "acl"}:
            raise S3Error("MethodNotAllowed", "该配置需要通过 PUT 更新", 405)
        config.pop(name, None)
        config.pop(name + "_xml", None)
        principal.space.configuration = config
        await db.commit()
        return Response(status_code=204)
    if name == "policy":
        body = bytearray()
        async for chunk in request.stream():
            body.extend(chunk)
            if len(body) > 20480:
                raise S3Error("MalformedPolicy", "策略超过 20 KiB")
        校验请求摘要(request, [body])
        try:
            config[name] = 校验策略(json.loads(body))
        except (ValueError, UnicodeDecodeError) as exc:
            raise S3Error("MalformedPolicy", "策略不是有效 JSON") from exc
    elif name == "acl":
        config[name] = await 解析ACL(request)
    else:
        body = await 读取XML请求(request)
        if name == "versioning":
            status = XML子值(body, "Status")
            if status not in {"Enabled", "Suspended"} or XML子值(body, "MfaDelete"):
                raise S3Error("InvalidArgument", "版本控制状态无效")
            if status == "Suspended" and config.get("object-lock", {}).get("enabled") == "Enabled":
                raise S3Error("InvalidBucketState", "对象锁开启时不能暂停版本控制")
            config[name] = status
        elif name == "tagging":
            config[name] = 解析标签(body, maximum=50)
        elif name == "lifecycle":
            config[name] = 解析生命周期(body)
        elif name == "notification":
            config[name] = 解析通知(body)
        elif name == "object-lock":
            if XML子值(body, "ObjectLockEnabled") != "Enabled":
                raise S3Error("InvalidArgument", "对象锁一旦开启便不能关闭")
            lock = {"enabled": "Enabled"}
            for rule in body.iter():
                if rule.tag.rsplit("}", 1)[-1] == "DefaultRetention":
                    mode = XML子值(rule, "Mode")
                    days, years = XML子值(rule, "Days"), XML子值(rule, "Years")
                    if mode not in {"GOVERNANCE", "COMPLIANCE"} or bool(days) == bool(years):
                        raise S3Error("InvalidArgument", "默认保留规则无效")
                    lock["default"] = {"mode": mode, "days" if days else "years": 正整数(days or years)}
            config[name] = lock
            config["versioning"] = "Enabled"
        elif name == "encryption":
            rules = 子元素(body, "Rule")
            if len(rules) != 1:
                raise S3Error("InvalidArgument", "需要一条默认加密规则")
            default = 首个(rules[0], "ApplyServerSideEncryptionByDefault")
            algorithm = XML子值(default if default is not None else [], "SSEAlgorithm")
            if algorithm not in {"AES256", "aws:kms"}:
                raise S3Error("InvalidArgument", "服务端加密算法无效")
            config[name] = {"algorithm": algorithm, "kms_key_id": XML子值(default, "KMSMasterKeyID")}
        elif name == "cors":
            rules = 子元素(body, "CORSRule")
            if not 1 <= len(rules) <= 100:
                raise S3Error("InvalidArgument", "需要 1 至 100 条 CORS 规则")
            config[name] = []
            for rule in rules:
                origins = [node.text or "" for node in 子元素(rule, "AllowedOrigin")]
                methods = [node.text or "" for node in 子元素(rule, "AllowedMethod")]
                if not origins or not methods or set(methods) - {"GET", "HEAD", "PUT", "POST", "DELETE"}:
                    raise S3Error("InvalidArgument", "CORS 来源或方法无效")
                config[name].append({"origins": origins, "methods": methods, "headers": [node.text or "" for node in 子元素(rule, "AllowedHeader")], "expose": [node.text or "" for node in 子元素(rule, "ExposeHeader")], "max_age": str(正整数(XML子值(rule, "MaxAgeSeconds"))) if XML子值(rule, "MaxAgeSeconds") not in {"", "0"} else "0"})
        config[name + "_xml"] = ET.tostring(body, encoding="unicode")
    principal.space.configuration = config
    await db.commit()
    logger.info("S3 存储桶配置已更新：bucket=%s resource=%s", principal.space.name, name)
    return Response(status_code=200)


async def 处理对象子资源(request, db, principal, version, name):
    """标签、ACL、保留与恢复状态均绑定对象的具体版本。"""
    method = request.method
    verb = "Get" if method == "GET" else "Delete" if method == "DELETE" else "Put"
    action = "s3:" + ("RestoreObject" if name == "restore" else verb + 对象子资源[name])
    if name == "tagging" and "versionId" in request.query_params:
        action = action.replace("ObjectTagging", "ObjectVersionTagging")
    校验授权(request, principal, action, version.object_key, version)
    if method in {"GET", "DELETE"}:
        from app.modules.files.s3_protocol import 读取空请求
        await 读取空请求(request)
    options = dict(version.options)
    if method == "GET":
        if name == "tagging":
            return XML响应(标签响应(options.get("tags", {})), headers={"x-amz-version-id": version.version_id})
        if name == "acl":
            return XML响应(ACL响应(options.get("acl")))
        if name == "retention":
            root = 元素("Retention")
            retention = options.get("retention", {})
            if retention:
                添加(root, "Mode", retention["mode"])
                添加(root, "RetainUntilDate", retention["until"])
            return XML响应(root)
        if name == "legal-hold":
            root = 元素("LegalHold")
            添加(root, "Status", options.get("legal_hold", "OFF"))
            return XML响应(root)
    elif name == "tagging" and method == "DELETE":
        options["tags"] = {}
    elif name == "acl" and method == "PUT":
        options["acl"] = await 解析ACL(request)
    elif name in {"tagging", "retention", "legal-hold"} and method == "PUT":
        body = await 读取XML请求(request)
        if name == "tagging":
            options["tags"] = 解析标签(body)
        else:
            if principal.space.configuration.get("object-lock", {}).get("enabled") != "Enabled":
                raise S3Error("InvalidRequest", "存储桶未开启对象锁")
            if name == "legal-hold":
                status = XML子值(body, "Status")
                if status not in {"ON", "OFF"}:
                    raise S3Error("InvalidArgument", "法律保留状态无效")
                options["legal_hold"] = status
            else:
                mode, until = XML子值(body, "Mode"), XML子值(body, "RetainUntilDate")
                retention = {} if not mode and not until else {"mode": mode, "until": 解析时间(until).isoformat()}
                if retention and (mode not in {"GOVERNANCE", "COMPLIANCE"} or 解析时间(until) <= utcnow()):
                    raise S3Error("InvalidArgument", "对象保留模式或期限无效")
                old = options.get("retention", {})
                if old.get("until") and 解析时间(old["until"]) > utcnow():
                    shortening = not retention or 解析时间(retention["until"]) < 解析时间(old["until"]) or (old["mode"] == "COMPLIANCE" and mode != "COMPLIANCE")
                    if shortening:
                        bypass = request.headers.get("x-amz-bypass-governance-retention") == "true"
                        if bypass:
                            校验授权(request, principal, "s3:BypassGovernanceRetention", version.object_key, version)
                        校验保留(version, bypass=bypass)
                options["retention"] = retention
    elif name == "restore" and method == "POST":
        body = await 读取XML请求(request)
        if options.get("storage_class") not in 归档类型:
            raise S3Error("InvalidObjectState", "该对象不需要归档恢复", 403)
        options["restore_until"] = (utcnow() + timedelta(days=正整数(XML子值(body, "Days")))).isoformat()
    else:
        raise S3Error("MethodNotAllowed", "对象子资源不支持该方法", 405)
    version.options = options
    from app.modules.files.s3_tasks import 记录对象事件

    if name in {"tagging", "acl", "restore"}:
        event = "ObjectTagging:" + ("Delete" if method == "DELETE" else "Put") if name == "tagging" else "ObjectAcl:Put" if name == "acl" else "ObjectRestore:Completed"
        await 记录对象事件(db, principal, version, event, request)
    await db.commit()
    logger.info("S3 对象属性已更新：bucket=%s key=%s version=%s resource=%s", principal.space.name, version.object_key, version.version_id, name)
    return Response(status_code=202 if name == "restore" else 204 if method == "DELETE" else 200, headers={"x-amz-version-id": version.version_id})
