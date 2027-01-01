"""按服务选择外部实例或项目容器。"""

from __future__ import annotations

import os
import re
import socket
import subprocess
import time
from urllib.parse import quote, unquote, urlsplit

from .config import CLOUD_ENV_FILE, STATE_DIR
from .env_utils import 读取键值文件
from .terminal import echo

端口表 = {"postgres": (5432, 15432), "redis": (6379,), "minio": (9000, 9002, 9001)}
连接变量 = {"postgres": "DATABASE_URL", "redis": "REDIS_URL", "minio": "STORAGE_ENDPOINT"}


def 检测已有服务() -> set[str]:
    """排除项目自己的端口以及其他项目未发布的私有容器。"""
    容器 = subprocess.run([
        "docker", "ps", "--format",
        '{{.Label "com.docker.compose.project"}}|{{.Label "com.docker.compose.service"}}|{{.Ports}}',
    ], check=True, capture_output=True, text=True).stdout.splitlines()
    自有端口 = set()
    已有 = set()
    for 行 in 容器:
        项目, 服务, 映射 = 行.split("|", 2)
        for 宿主, 末尾, 内部 in re.findall(r":(\d+)(?:-(\d+))?->(\d+)(?:-\d+)?/tcp", 映射):
            if 项目 == "feathernest" and 服务 in 端口表:
                自有端口.update(range(int(宿主), int(末尾 or 宿主) + 1))
                continue
            for 名称, 端口组 in 端口表.items():
                if int(宿主) in 端口组 or int(内部) == 端口组[0]:
                    已有.add(名称)
    for 名称, 端口组 in 端口表.items():
        for 端口 in 端口组:
            if 端口 in 自有端口:
                continue
            try:
                with socket.create_connection(("localhost", 端口), timeout=0.4):
                    已有.add(名称)
                    break
            except OSError:
                continue
    return 已有


def 解析服务(配置: dict[str, str], 已有: set[str], 生产: bool, 范围=tuple(端口表)) -> dict[str, str]:
    用户, 密码, 库 = (quote(配置.get(k, ""), safe="") for k in ("POSTGRES_USER", "POSTGRES_PASSWORD", "POSTGRES_DB"))
    主机 = "postgres:5432" if 生产 else "127.0.0.1:15432"
    环境 = dict(DATABASE_URL=f"postgresql+asyncpg://{用户}:{密码}@{主机}/{库}",
              REDIS_URL="redis://redis:6379/0" if 生产 else "redis://127.0.0.1:6379/0",
              STORAGE_ENDPOINT="minio:9002" if 生产 else "127.0.0.1:9000",
              STORAGE_USE_SSL="true" if 生产 else "false", STORAGE_CA_CERT="/certs/public.crt" if 生产 else "")
    if not 生产:
        环境.update({k: v for k, v in 配置.items() if k.startswith("STORAGE_") and k not in 环境})
        环境.setdefault("STORAGE_AUTO_CREATE_BUCKET", "true")
    for 名称 in 范围:
        键 = 名称.upper() + "_MODE"
        模式 = 配置.get(键, "auto").lower()
        if 模式 not in {"standalone", "auto", "external"}:
            raise ValueError(f"{键} 仅支持 auto、standalone 或 external")
        环境[键] = "standalone"
        if 模式 == "standalone":
            continue
        变量 = 连接变量[名称]
        值 = 配置.get(变量, "")
        try:
            地址 = urlsplit("//" + 值 if 名称 == "minio" else 值)
            端口 = 地址.port
        except ValueError:
            raise ValueError(f"{变量} 格式错误") from None
        if not 值 or 地址.hostname == 名称:
            if 模式 == "external" or 名称 in 已有:
                raise RuntimeError(f"请为已有的 {名称} 配置 {变量}，若要使用项目容器请指定 {键}=standalone")
            continue
        if not 地址.hostname or 地址.fragment:
            raise ValueError(f"{变量} 格式错误，请对特殊字符进行 URL 编码")
        if 名称 == "postgres":
            if 地址.scheme not in {"postgresql+asyncpg", "postgresql"} or not 地址.username or unquote(地址.path).lower() in {"", "/", "/postgres", "/template0", "/template1"}:
                raise ValueError("DATABASE_URL 需要指定 PostgreSQL 项目专属用户和数据库")
            地址 = 地址._replace(scheme="postgresql+asyncpg")
        if 名称 == "redis" and 地址.scheme not in {"redis", "rediss"}:
            raise ValueError("REDIS_URL 需要使用 redis:// 或 rediss://")
        if 名称 == "minio":
            if 地址.path or 地址.username or 地址.query:
                raise ValueError("STORAGE_ENDPOINT 仅填写主机和端口")
            for 字段 in ("STORAGE_ACCESS_KEY", "STORAGE_SECRET_KEY", "STORAGE_BUCKET"):
                if not 配置.get(字段):
                    raise ValueError(f"外部对象存储需要配置 {字段}")
            环境["STORAGE_USE_SSL"] = 配置.get("STORAGE_USE_SSL", "true")
            证书 = 配置.get("STORAGE_CA_CERT", "")
            环境["STORAGE_CA_CERT"] = "" if 证书 == "/certs/public.crt" else 证书
        if 生产 and 地址.hostname in {"127.0.0.1", "localhost", "::1"}:
            凭据 = 地址.netloc.rpartition("@")[0]
            地址 = 地址._replace(netloc=(凭据 + "@" if 凭据 else "") + "host.docker.internal" + (f":{端口}" if 端口 else ""))
        环境[变量] = 地址.netloc if 名称 == "minio" else 地址.geturl()
        环境[键] = "external"
    环境["REDIS_KEY_PREFIX"] = 配置.get("REDIS_KEY_PREFIX") or ("feathernest:" if 环境.get("REDIS_MODE") == "external" else "")
    return 环境


def 加载服务(生产: bool, 范围=tuple(端口表)) -> dict[str, str]:
    配置 = 读取键值文件(CLOUD_ENV_FILE, strip_quotes=True)
    for 键, 值 in 配置.items():
        if len(值) >= 2 and 值.startswith("'") and 值.endswith("'"):
            配置[键] = 值[1:-1]
    if "FN_INIT_PG_USER" in 配置 or "FN_INIT_PG_PASSWORD" in 配置:
        raise ValueError("建库管理员信息仅允许在本次启动的进程环境中提供，请从 .env 中移除")
    环境 = 解析服务(配置, 检测已有服务(), 生产, 范围)
    if 环境.get("MINIO_MODE") == "standalone" and not all(配置.get(k) for k in ("MINIO_ROOT_USER", "MINIO_ROOT_PASSWORD")):
        raise ValueError("独立 MinIO 需要配置 MINIO_ROOT_USER 和 MINIO_ROOT_PASSWORD")
    消息 = "基础服务选择 " + "，".join(f"{名称}={环境[名称.upper() + '_MODE']}" for 名称 in 范围)
    echo(消息)
    STATE_DIR.mkdir(parents=True, exist_ok=True)
    with (STATE_DIR / "services.log").open("a", encoding="utf-8") as 日志:
        日志.write(f"{time.strftime('%Y-%m-%d %H:%M:%S')} {消息}\n")
    if 生产:
        os.environ.update({"FN_" + 键: 值 for 键, 值 in 环境.items()})
    return 环境
