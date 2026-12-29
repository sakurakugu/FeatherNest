"""校验后台备份，将内容对象恢复到指定空桶。默认仅执行离线校验。"""

import argparse
import hashlib
import json
import os
from contextlib import closing
from pathlib import Path
from zipfile import ZipFile

标准头 = {
    "content-type": "ContentType",
    "content-disposition": "ContentDisposition",
    "content-encoding": "ContentEncoding",
    "content-language": "ContentLanguage",
    "cache-control": "CacheControl",
}


def 对象列表(archive: ZipFile):
    with archive.open("objects.jsonl") as index:
        for line in index:
            yield json.loads(line)


def 校验归档(archive: ZipFile) -> None:
    manifest = json.loads(archive.read("manifest.json"))
    if manifest["version"] != 1 or archive.testzip():
        raise ValueError("归档格式错误或文件损坏")
    with archive.open("postgres.dump") as dump:
        if dump.read(5) != b"PGDMP":
            raise ValueError("数据库归档头无效")
    keys = set()
    for item in 对象列表(archive):
        name = item["path"]
        if name != f"objects/{len(keys):09d}" or item["key"] in keys:
            raise ValueError("对象索引存在重复或顺序异常")
        if archive.getinfo(name).file_size != item["size"]:
            raise ValueError(f"对象大小不符：{name}")
        with archive.open(name) as source:
            if hashlib.file_digest(source, "sha256").hexdigest() != item["sha256"]:
                raise ValueError(f"对象摘要不符：{name}")
        keys.add(item["key"])
    if len(keys) != manifest["object_count"]:
        raise ValueError("对象总数与清单不符")
    print(f"归档校验通过，共 {len(keys)} 个对象")


def 恢复对象(archive: ZipFile, bucket: str) -> None:
    import boto3
    from botocore.config import Config

    client = boto3.client(
        "s3",
        endpoint_url=os.environ["RESTORE_ENDPOINT"],
        aws_access_key_id=os.environ["RESTORE_ACCESS_KEY"],
        aws_secret_access_key=os.environ["RESTORE_SECRET_KEY"],
        region_name=os.getenv("RESTORE_REGION", "us-east-1"),
        verify=os.getenv("RESTORE_CA_CERT") or True,
        config=Config(s3={"addressing_style": "path"}, request_checksum_calculation="when_required"),
    )
    with closing(client):
        if client.list_objects_v2(Bucket=bucket, MaxKeys=1).get("Contents"):
            raise ValueError("目标桶非空，已停止恢复")
        for item in 对象列表(archive):
            headers = {k.lower(): v for k, v in item["headers"].items()}
            extra = {标准头[k]: v for k, v in headers.items() if k in 标准头}
            extra["Metadata"] = {
                k.removeprefix("x-amz-meta-"): v for k, v in headers.items() if k.startswith("x-amz-meta-")
            }
            with archive.open(item["path"]) as source:
                client.upload_fileobj(source, bucket, item["key"], ExtraArgs=extra)
    print(f"对象已恢复到 {bucket}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path, help="后台生成的备份 ZIP")
    parser.add_argument("--bucket", help="恢复到已创建的空桶，省略时只校验")
    args = parser.parse_args()
    with ZipFile(args.archive) as archive:
        校验归档(archive)
        if args.bucket:
            恢复对象(archive, args.bucket)
