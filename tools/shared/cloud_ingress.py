"""生产入口检测、宿主机代理接入及应用入口切换。"""

from __future__ import annotations

import json
import os
import re
import shutil
import socket
import subprocess
import time
import urllib.request
from pathlib import Path

from .config import CLOUD_DIR, ROOT_DIR, STATE_DIR
from .terminal import echo

入口状态文件 = ROOT_DIR / ".cache" / "cloud-ingress.json"


def 记录入口日志(消息: str) -> None:
    STATE_DIR.mkdir(parents=True, exist_ok=True)
    with (STATE_DIR / "ingress.log").open("a", encoding="utf-8") as 文件:
        文件.write(f"{time.strftime('%Y-%m-%d %H:%M:%S')} {消息}\n")
    echo(消息)


def 读取入口模式() -> str:
    if not 入口状态文件.exists():
        return "standalone"
    模式 = json.loads(入口状态文件.read_text(encoding="utf-8"))["mode"]
    if 模式 not in {"standalone", "external"}:
        raise RuntimeError(f"入口状态文件中的模式无效：{入口状态文件}")
    return 模式


def 获取服务器编排文件() -> Path | None:
    指定路径 = os.environ.get("FEATHERNEST_SERVER_COMPOSE")
    路径 = Path(指定路径) if 指定路径 else Path("/etc/feathernest/compose.yml")
    if 指定路径 and not 路径.is_file():
        raise RuntimeError(f"服务器扩展编排文件不存在：{路径}")
    return 路径.resolve() if 路径.is_file() else None


def 获取项目域名() -> list[str]:
    内容 = "\n".join(
        路径.read_text(encoding="utf-8")
        for 路径 in sorted((CLOUD_DIR / "caddy" / "sites").glob("*.caddy"))
    )
    return sorted(set(re.findall(r"\{\$FEATHERNEST_SITE_SCHEME:https\}://([a-z0-9.-]+)", 内容)))


def 检测宿主机入口(模式: str) -> str | None:
    """结合实际监听进程和已安装程序选择入口，排除应用自己的容器。"""
    已安装 = [名称 for 名称 in ("caddy", "nginx") if shutil.which(名称)] if os.name != "nt" else []
    监听信息 = ""
    if shutil.which("ss"):
        监听信息 = subprocess.run(
            ["ss", "-H", "-ltnp", "( sport = :80 or sport = :443 )"],
            check=True, capture_output=True, text=True,
        ).stdout
    正在使用 = {名称 for 名称 in 已安装 if f'"{名称}"' in 监听信息}
    if len(正在使用) > 1:
        raise RuntimeError("Caddy 和 Nginx 同时占用公网端口，请先统一服务器入口")
    已有入口 = next(iter(正在使用), None)
    容器信息 = subprocess.run(
        ["docker", "ps", "--format",
         '{{.Label "com.docker.compose.project"}}|{{.Label "com.docker.compose.service"}}|{{.Ports}}'],
        check=True, capture_output=True, text=True,
    ).stdout.splitlines()
    应用占用 = [条目.rsplit("|", 1)[0] for 条目 in 容器信息
                if re.search(r":(?:80|443)->", 条目.rsplit("|", 1)[-1])]
    if any(条目 != "feathernest|caddy" for 条目 in 应用占用):
        raise RuntimeError("公网端口由其他 Docker 服务发布，请先配置服务器入口")
    for 端口 in (80, 443):
        with socket.socket() as 连接:
            正在监听 = 连接.connect_ex(("127.0.0.1", 端口)) == 0
        if 正在监听 and not 已有入口 and not 应用占用:
            raise RuntimeError(f"宿主机 {端口} 端口已占用，无法识别入口进程")
    if 模式 == "standalone":
        if 已有入口:
            raise RuntimeError(f"{已有入口} 正在提供公网入口，请使用 auto 或 external")
        return None
    if not 已有入口 and len(已安装) > 1:
        raise RuntimeError("同时安装了 Caddy 和 Nginx，请启动要使用的服务器入口后重试")
    已有入口 = 已有入口 or next(iter(已安装), None)
    if 模式 == "external" and not 已有入口:
        raise RuntimeError("external 模式需要宿主机安装 Caddy 或 Nginx")
    记录入口日志(f"检测宿主机入口：{已有入口 or '使用应用自带 Caddy'}")
    return 已有入口


def 生成宿主机站点(类型: str) -> str:
    域名 = 获取项目域名()
    if not 域名:
        raise RuntimeError("项目 Caddy 站点配置未声明域名")
    if 类型 == "caddy":
        return ("# 由 FeatherNest 部署脚本生成，仅维护本应用域名。\n"
                + ", ".join(域名)
                + " {\n    reverse_proxy 127.0.0.1:18080\n}\n")
    证书 = os.environ.get("FEATHERNEST_TLS_CERTIFICATE", "")
    私钥 = os.environ.get("FEATHERNEST_TLS_CERTIFICATE_KEY", "")
    if not 证书 or not 私钥:
        raise RuntimeError(
            "接入 Nginx 需要设置 FEATHERNEST_TLS_CERTIFICATE 和 "
            "FEATHERNEST_TLS_CERTIFICATE_KEY，证书须覆盖所有项目域名"
        )
    for 路径 in (证书, 私钥):
        if not Path(路径).is_file() or re.search(r'[\s;{}\"\\]', 路径):
            raise RuntimeError(f"Nginx 证书路径无效：{路径}")
    名称 = " ".join(域名)
    return f"""# 由 FeatherNest 部署脚本生成，仅维护本应用域名。
server {{
    listen 80;
    server_name {名称};
    return 308 https://$host$request_uri;
}}
server {{
    listen 443 ssl;
    server_name {名称};
    ssl_certificate {证书};
    ssl_certificate_key {私钥};
    client_max_body_size 0;
    location / {{
        proxy_pass http://127.0.0.1:18080;
        proxy_http_version 1.1;
        proxy_set_header Host $http_host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $remote_addr;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection $feathernest_connection;
        proxy_read_timeout 3600s;
        proxy_send_timeout 3600s;
        proxy_request_buffering off;
        proxy_buffering off;
    }}
}}
map $http_upgrade $feathernest_connection {{
    default upgrade;
    '' close;
}}
"""


def 更新宿主机入口(类型: str) -> None:
    """校验后重载，失败时恢复配置，并尝试恢复原服务。"""
    默认配置 = "/etc/caddy/Caddyfile" if 类型 == "caddy" else "/etc/nginx/nginx.conf"
    配置 = Path(os.environ.get(f"FEATHERNEST_{类型.upper()}_CONFIG", 默认配置)).resolve()
    原内容 = 配置.read_text(encoding="utf-8")
    目录 = 配置.parent / "feathernest"
    目录.mkdir(exist_ok=True)
    后缀 = "caddy" if 类型 == "caddy" else "conf"
    站点 = 目录 / f"feathernest.{后缀}"
    内容 = 生成宿主机站点(类型)
    导入路径 = (目录 / f"*.{后缀}").as_posix()
    新内容 = 原内容
    if 导入路径 not in 原内容:
        if 类型 == "caddy":
            新内容 += f"\n# FeatherNest 应用入口\nimport {导入路径}\n"
        else:
            新内容, 次数 = re.subn(
                r"(?m)^([ \t]*http\s*\{)",
                lambda 匹配: 匹配[0] + f"\n    include {导入路径};", 原内容, count=1,
            )
            if 次数 != 1:
                raise RuntimeError(f"无法定位 Nginx 的 http 配置块：{配置}")
    旧站点 = 站点.read_bytes() if 站点.exists() else None
    校验 = ["caddy", "validate", "--config", str(配置), "--adapter", "caddyfile"]
    if 类型 == "nginx":
        校验 = ["nginx", "-t", "-c", str(配置)]
    活跃 = subprocess.run(["systemctl", "is-active", "--quiet", 类型]).returncode == 0
    备份目录 = ROOT_DIR / ".cache" / "ingress-backups" / str(time.time_ns())
    备份目录.mkdir(parents=True)
    (备份目录 / 配置.name).write_text(原内容, encoding="utf-8")
    if 旧站点 is not None:
        (备份目录 / 站点.name).write_bytes(旧站点)
    try:
        配置.write_text(新内容, encoding="utf-8")
        站点.write_text(内容, encoding="utf-8")
        subprocess.run(校验, check=True)
        if 类型 == "caddy" and 活跃:
            subprocess.run(["caddy", "reload", "--config", str(配置), "--adapter", "caddyfile"], check=True)
        elif 类型 == "nginx" and 活跃:
            subprocess.run(["nginx", "-s", "reload", "-c", str(配置)], check=True)
        else:
            subprocess.run(["systemctl", "start", 类型], check=True)
    except BaseException:
        配置.write_text(原内容, encoding="utf-8")
        if 旧站点 is None:
            站点.unlink(missing_ok=True)
        else:
            站点.write_bytes(旧站点)
        subprocess.run(["systemctl", "reload" if 活跃 else "stop", 类型], check=False)
        记录入口日志(f"宿主机 {类型} 接入失败，已恢复配置；备份位于 {备份目录}")
        raise
    记录入口日志(f"已接入宿主机 {类型}，站点配置位于 {站点}")


def 配置生产入口(模式: str = "auto") -> None:
    """串行更新入口状态和代理配置，防止并行部署互相覆盖。"""
    入口状态文件.parent.mkdir(parents=True, exist_ok=True)
    with 入口状态文件.with_suffix(".lock").open("a+b") as 锁文件:
        if os.name == "nt":
            import msvcrt
            锁文件.write(b"0")
            锁文件.flush()
            锁文件.seek(0)
            msvcrt.locking(锁文件.fileno(), msvcrt.LK_NBLCK, 1)
        else:
            import fcntl
            fcntl.flock(锁文件, fcntl.LOCK_EX | fcntl.LOCK_NB)
        _执行入口配置(模式)


def _执行入口配置(模式: str) -> None:
    from .docker_utils import 组合Compose命令

    类型 = 检测宿主机入口(模式)
    if 类型:
        # 证书等必要信息在切换应用端口前检查。
        生成宿主机站点(类型)
    旧状态 = 入口状态文件.read_bytes() if 入口状态文件.exists() else None
    新模式 = "external" if 类型 else "standalone"
    配置文件 = "Caddyfile.external" if 类型 else "Caddyfile"
    入口状态文件.parent.mkdir(parents=True, exist_ok=True)
    临时文件 = 入口状态文件.with_suffix(".tmp")
    临时文件.write_text(json.dumps({"mode": 新模式, "provider": 类型}), encoding="utf-8")
    临时文件.replace(入口状态文件)
    已更新容器 = False
    try:
        subprocess.run(组合Compose命令(
            "run", "--rm", "--no-deps", "-T", "caddy", "caddy", "validate",
            "--config", f"/etc/caddy/{配置文件}", "--adapter", "caddyfile",
        ), check=True, cwd=ROOT_DIR)
        已更新容器 = True
        subprocess.run(组合Compose命令("up", "-d", "--no-deps", "caddy"), check=True, cwd=ROOT_DIR)
        subprocess.run(组合Compose命令(
            "exec", "-T", "caddy", "caddy", "reload", "--config",
            f"/etc/caddy/{配置文件}", "--adapter", "caddyfile",
        ), check=True, cwd=ROOT_DIR)
        if 类型:
            请求 = urllib.request.Request("http://127.0.0.1:18080/api/health", headers={"Host": "www.sakurakugu.com"})
            with urllib.request.urlopen(请求, timeout=10) as 响应:
                if 响应.status != 200:
                    raise RuntimeError("应用内部入口健康检查失败")
            更新宿主机入口(类型)
    except BaseException:
        if 旧状态 is None:
            入口状态文件.unlink(missing_ok=True)
        else:
            入口状态文件.write_bytes(旧状态)
        if 已更新容器:
            subprocess.run(组合Compose命令("up", "-d", "--no-deps", "caddy"), check=False, cwd=ROOT_DIR)
        记录入口日志("入口切换失败，已恢复原模式并尝试恢复应用入口")
        raise
    记录入口日志(f"生产入口已就绪：{新模式}；服务器扩展编排：{获取服务器编排文件() or '无'}")
