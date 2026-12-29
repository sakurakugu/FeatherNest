"""跨平台本地开发启动器。

本脚本主要进行转发，常用命令：

云端模式（默认，后端 + Web 前端 + Docker）：
  python tools/1.启动项目.py                 — 启动/重启云端开发环境
  python tools/1.启动项目.py --stop          — 停止云端开发环境
  python tools/1.启动项目.py --status        — 查看云端环境状态
  python tools/1.启动项目.py --prod          — 使用生产模式
  python tools/1.启动项目.py --venv          — 使用 Python 虚拟环境

桌面端模式（Electron）：
  python tools/1.启动项目.py --desktop       — 启动桌面端（别名 --pc）
  python tools/1.启动项目.py --desktop --stop  — 停止桌面端
  python tools/1.启动项目.py --desktop --status — 查看桌面端状态
  python tools/1.启动项目.py --desktop --build — 构建桌面端安装包

手机端模式（React Native + Expo）：
  python tools/1.启动项目.py --phone         — 启动安卓开发版（别名 --mobile）
  python tools/1.启动项目.py --phone --metro — 仅启动 Metro 打包服务
  python tools/1.启动项目.py --apk           — 构建 Android Release 安装包（默认 4 架构合并）
  python tools/1.启动项目.py --apk --debug   — 构建 Android Debug 安装包（需连接 Metro）
  python tools/1.启动项目.py --apk --install — 构建后直接安装到已连接的 Android 设备
  python tools/1.启动项目.py --apk --debug --install — 构建 Debug 并直接安装
  python tools/1.启动项目.py --apk --arm-v8a — 指定架构构建（可选 --x86/--x86_64/--arm-v8a/--arm-v7a/--x86-all/--arm64-all/--all）
  python tools/1.启动项目.py --help          — 查看本帮助
"""

from __future__ import annotations

import subprocess
import sys
import time
from pathlib import Path

TOOLS_DIR = Path(__file__).resolve().parent


def _转发(script: str, *, skip_flags: set[str] | None = None) -> int:
    script_path = TOOLS_DIR / "commands" / script
    filtered_args = [sys.executable, str(script_path)]

    route_flags = skip_flags or set()
    for arg in sys.argv[1:]:
        if arg not in route_flags:
            filtered_args.append(arg)

    process = subprocess.Popen(filtered_args, cwd=TOOLS_DIR.parent)
    while True:
        try:
            return process.wait(timeout=0.2)
        except subprocess.TimeoutExpired:
            continue
        except KeyboardInterrupt:
            # 子脚本会自行处理 Ctrl+C；这里继续等待，避免外层转发器打印回溯。
            if process.poll() is not None:
                return process.returncode
            time.sleep(0.1)


def main() -> int:
    args = sys.argv[1:]

    # 转发模式（日志转发）
    if args and args[0] == "__relay__":
        # 日志转发已迁移到 tools/shared/_relay.py
        sys.path.insert(0, str(TOOLS_DIR))
        from shared._relay import _run_relay
        return _run_relay()

    # 判断目标脚本
    if "--phone" in args or "--mobile" in args or "--apk" in args:
        return _转发("启动手机端.py", skip_flags={"--phone", "--mobile"})
    if "--desktop" in args or "--pc" in args:
        return _转发("启动桌面端.py", skip_flags={"--desktop", "--pc"})

    # 帮助 / 无参数
    if not args or "--help" in args or "-h" in args:
        print(__doc__)
        return 0

    return _转发("启动云端.py", skip_flags={"--cloud"})


if __name__ == "__main__":
    raise SystemExit(main())
