"""持久化 S3 事件投递和生命周期执行。"""

import asyncio
import fnmatch
import json
from datetime import timedelta
from urllib.parse import quote_plus

import boto3
from sqlalchemy import select
from starlette.concurrency import run_in_threadpool

from app.modules.files.models import FileFolder, FileMultipartUpload, FileSpace, S3Event, S3ObjectVersion
from app.modules.files.s3_auth import S3Principal, S3Error
from app.modules.files.s3_objects import 删除对象版本, 解析时间, 校验保留
from app.modules.files.maintenance import 安排对象清理
from app.shared.db.session import async_session_factory
from app.shared.db.timestamps import utcnow
from app.shared.kernel.config import settings
from app.shared.kernel.logger import get_logger

logger = get_logger(__name__)
_后台任务 = None


async def 记录对象事件(db, principal, version, event_name, request=None):
    """事件记录与对象事务原子提交，投递采用至少一次语义。"""
    destinations = principal.space.configuration.get("notification", [])
    for destination in destinations:
        filters = destination.get("filter", {})
        if not any(fnmatch.fnmatchcase("s3:" + event_name, event) for event in destination["events"]):
            continue
        if not version.object_key.startswith(filters.get("prefix", "")) or not version.object_key.endswith(filters.get("suffix", "")):
            continue
        object_id = str(version.id)
        record = {
            "eventVersion": "2.1", "eventSource": "aws:s3", "awsRegion": settings.S3_REGION,
            "eventTime": utcnow().isoformat().replace("+00:00", "Z"), "eventName": event_name,
            "userIdentity": {"principalId": principal.credential.access_key_id if principal.credential else "feathernest"},
            "requestParameters": {"sourceIPAddress": request.client.host if request and request.client else ""},
            "responseElements": {"x-amz-request-id": object_id},
            "s3": {"s3SchemaVersion": "1.0", "configurationId": destination.get("id", ""),
                   "bucket": {"name": principal.space.name, "ownerIdentity": {"principalId": "feathernest"}, "arn": "arn:aws:s3:::" + principal.space.name},
                   "object": {"key": quote_plus(version.object_key), "size": version.size, "eTag": version.etag or "", "versionId": version.version_id, "sequencer": object_id.replace("-", "").upper()}},
        }
        db.add(S3Event(space_id=principal.space.id, destination=destination, payload={"Records": [record]}))


def 投递事件(destination, payload):
    """调用部署环境授权的 AWS 目标，支持本地兼容服务端点。"""
    kind, arn = destination["kind"], destination["arn"]
    region = arn.split(":")[3]
    endpoint = getattr(settings, "S3_EVENT_" + kind.upper() + "_ENDPOINT") or None
    client = boto3.client(kind, region_name=region, endpoint_url=endpoint)
    body = json.dumps(payload, ensure_ascii=False)
    if kind == "sns":
        client.publish(TopicArn=arn, Message=body)
    elif kind == "sqs":
        _, _, _, _, owner, queue = arn.split(":", 5)
        url = client.get_queue_url(QueueName=queue, QueueOwnerAWSAccountId=owner)["QueueUrl"]
        kwargs = {"MessageGroupId": "feathernest-s3", "MessageDeduplicationId": payload["Records"][0]["responseElements"]["x-amz-request-id"]} if queue.endswith(".fifo") else {}
        client.send_message(QueueUrl=url, MessageBody=body, **kwargs)
    else:
        client.invoke(FunctionName=arn, InvocationType="Event", Payload=body.encode())


async def 投递待处理事件(db):
    """锁定当前批次，失败后指数退避，成功后删除队列项。"""
    now = utcnow()
    events = list(await db.scalars(select(S3Event).where(S3Event.next_attempt_at <= now).order_by(S3Event.next_attempt_at).limit(50).with_for_update(skip_locked=True)))
    for event in events:
        try:
            await run_in_threadpool(投递事件, event.destination, event.payload)
            await db.delete(event)
            logger.info("S3 事件已投递：event_id=%s target=%s", event.id, event.destination["arn"])
        except Exception:
            event.attempts += 1
            event.next_attempt_at = now + timedelta(seconds=min(3600, 2 ** min(event.attempts, 12)))
            logger.warning("S3 事件投递失败，将重试：event_id=%s attempts=%s", event.id, event.attempts, exc_info=True)
    await db.commit()


def 规则匹配(rule, version):
    """执行生命周期对象筛选。"""
    filters = rule.get("filter", {})
    return (
        rule["enabled"] and version.object_key.startswith(filters.get("prefix", ""))
        and all(version.options.get("tags", {}).get(key) == value for key, value in filters.get("tags", {}).items())
        and version.size > filters.get("ObjectSizeGreaterThan", -1)
        and version.size < filters.get("ObjectSizeLessThan", float("inf"))
    )


def 已到期(action, age, now):
    """同时处理日期和按天计时的生命周期操作。"""
    return ("days" in action and age >= timedelta(days=action["days"])) or ("date" in action and now >= 解析时间(action["date"]))


async def 执行生命周期(db, *, now=None):
    """过期删除遵守对象锁，转换与删除均产生可重试通知。"""
    from app.modules.files.locking import 锁定文件事务

    now = now or utcnow()
    await 锁定文件事务(db)
    for space in await db.scalars(select(FileSpace)):
        rules = space.configuration.get("lifecycle", [])
        if not rules:
            continue
        root = await db.get(FileFolder, space.root_folder_id)
        if root is None or root.is_deleted:
            continue
        principal = S3Principal(None, space, root)
        versions = list(await db.scalars(select(S3ObjectVersion).where(S3ObjectVersion.space_id == space.id).order_by(S3ObjectVersion.object_key, S3ObjectVersion.created_at.desc(), S3ObjectVersion.id.desc())))
        groups = {}
        for version in versions:
            groups.setdefault(version.object_key, []).append(version)
        for key, history in groups.items():
            for index, version in enumerate(history):
                age = now - (history[index - 1].created_at if index > 0 else version.created_at)
                for rule in rules:
                    if not 规则匹配(rule, version):
                        continue
                    expiration = {"days": rule["expiration_days"]} if "expiration_days" in rule else {"date": rule["expiration_date"]} if "expiration_date" in rule else {}
                    expire_current = version.is_current and not version.delete_marker and 已到期(expiration, age, now)
                    expire_marker = version.is_current and version.delete_marker and rule.get("expired_marker") and len(history) == 1
                    expire_old = not version.is_current and "noncurrent_days" in rule and age >= timedelta(days=rule["noncurrent_days"]) and index > rule.get("newer", 0)
                    try:
                        if expire_current or expire_marker or expire_old:
                            校验保留(version)
                            await 删除对象版本(db, principal, key, version_id=None if expire_current else version.version_id, commit=False)
                            logger.info("S3 生命周期已清理对象：bucket=%s key=%s version=%s", space.name, key, version.version_id)
                            break
                        transitions = rule["transitions"] if version.is_current else rule["noncurrent_transitions"]
                        for transition in sorted(transitions, key=lambda value: value.get("days", 0)):
                            if 已到期(transition, age, now) and (version.is_current or index > transition.get("newer", 0)) and version.options.get("storage_class", "STANDARD") != transition["storage_class"]:
                                version.options = {**version.options, "storage_class": transition["storage_class"]}
                                await 记录对象事件(db, principal, version, "LifecycleTransition")
                    except S3Error:
                        logger.debug("S3 生命周期跳过保留对象：bucket=%s key=%s version=%s", space.name, key, version.version_id)
        for upload in await db.scalars(select(FileMultipartUpload).where(FileMultipartUpload.space_id == space.id)):
            for rule in rules:
                if rule.get("abort_days") and rule["enabled"] and upload.object_key.startswith(rule.get("filter", {}).get("prefix", "")) and now - upload.created_at >= timedelta(days=rule["abort_days"]):
                    await 安排对象清理(db, [part["storage_key"] for part in upload.parts.values()])
                    await db.delete(upload)
                    break
    await db.commit()


async def 后台循环():
    """事件每两秒重试，生命周期每小时检查。"""
    lifecycle_at = 0.0
    loop = asyncio.get_running_loop()
    while True:
        try:
            async with async_session_factory() as db:
                await 投递待处理事件(db)
                if loop.time() >= lifecycle_at:
                    await 执行生命周期(db)
                    lifecycle_at = loop.time() + 3600
        except asyncio.CancelledError:
            raise
        except Exception:
            logger.exception("S3 后台任务失败，将继续重试")
        await asyncio.sleep(2)


def 启动S3后台任务():
    """跟随应用生命周期启动工作协程。"""
    global _后台任务
    if _后台任务 is None or _后台任务.done():
        _后台任务 = asyncio.create_task(后台循环())


async def 停止S3后台任务():
    """停止前等待协程回滚未完成事务。"""
    global _后台任务
    if _后台任务:
        _后台任务.cancel()
        try:
            await _后台任务
        except asyncio.CancelledError:
            pass
        _后台任务 = None
