"""运行期 SSG 增量更新内网服务：串行执行并合并重复触发请求。"""

from __future__ import annotations

import asyncio
from datetime import datetime, timezone
import hmac
import importlib.util
import json
import os
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any

脚本路径 = Path(__file__).resolve().parent / "generate-static.py"
_规格 = importlib.util.spec_from_file_location("generate_static", 脚本路径)
assert _规格 is not None and _规格.loader is not None
静态生成模块 = importlib.util.module_from_spec(_规格)
_规格.loader.exec_module(静态生成模块)


class SSG协调器:
    """以单线程/单事件循环串行运行 SSG，自动合并排队中的增量请求。"""

    def __init__(self, 产物目录: Path | None = None) -> None:
        self.产物目录 = 产物目录
        self._锁 = threading.Lock()
        self._事件 = threading.Event()
        self._运行中 = False
        self._待执行模式: str | None = None
        self._待执行slugs: set[str] = set()
        self._待执行原因: list[str] = []
        self._状态: dict[str, Any] = {
            "status": "idle",
            "pending": False,
            "last_started_at": None,
            "last_finished_at": None,
            "last_reason": None,
            "last_result": None,
            "last_error": None,
        }
        self._线程 = threading.Thread(target=self._工作循环, name="ssg-worker", daemon=True)
        self._线程.start()
        self._构建标识路径 = (Path(产物目录) if 产物目录 else Path(静态生成模块.默认产物目录)) / ".build-id"
        self._构建监视线程 = threading.Thread(target=self._构建监视循环, name="ssg-build-watch", daemon=True)
        self._构建监视线程.start()

    def 获取状态(self) -> dict[str, Any]:
        with self._锁:
            return {
                **self._状态,
                "status": "running" if self._运行中 else "idle",
                "pending": self._待执行模式 is not None,
            }

    def 提交任务(self, *, 模式: str = "incremental", slugs: list[str] | None = None, 原因: str = "") -> dict[str, Any]:
        if 模式 not in ("incremental", "full"):
            raise ValueError("mode 仅支持 incremental 或 full")
        with self._锁:
            # 已有 full 排队时保持 full；否则升级为新模式
            if self._待执行模式 != "full":
                self._待执行模式 = 模式
            if slugs:
                self._待执行slugs.update(s.strip() for s in slugs if s and s.strip())
            if 原因:
                self._待执行原因.append(原因)
            self._事件.set()
            return {
                "accepted": True,
                "status": "running" if self._运行中 else "queued",
                "mode": self._待执行模式,
            }

    def _读取构建标识(self) -> str | None:
        try:
            return self._构建标识路径.read_text(encoding="utf-8").strip() or None
        except OSError:
            return None

    def _构建监视循环(self) -> None:
        """前端容器写入新构建标识后触发增量检查，由清单中的 SPA 指纹决定是否全量刷新。"""
        上次标识: str | None = None
        while True:
            当前标识 = self._读取构建标识()
            if 当前标识 and 当前标识 != 上次标识:
                上次标识 = 当前标识
                print(f"[SSG-Server] 检测到前端构建标识 {当前标识[:12]}，提交增量检查", flush=True)
                self.提交任务(模式="incremental", 原因="前端构建版本检查")
            time.sleep(2)

    def _工作循环(self) -> None:
        循环 = asyncio.new_event_loop()
        asyncio.set_event_loop(循环)
        while True:
            self._事件.wait()
            with self._锁:
                self._事件.clear()
                模式 = self._待执行模式
                if 模式 is None:
                    continue
                slugs = sorted(self._待执行slugs)
                原因 = "；".join(dict.fromkeys(self._待执行原因)) or "手动触发"
                self._待执行模式 = None
                self._待执行slugs.clear()
                self._待执行原因.clear()
                self._运行中 = True
                self._状态["last_started_at"] = datetime.now(timezone.utc).isoformat()
                self._状态["last_reason"] = 原因

            print(f"[SSG-Server] 开始执行任务：mode={模式}，slugs={slugs}，reason={原因}", flush=True)
            try:
                结果 = 循环.run_until_complete(
                    静态生成模块.生成(
                        模式=模式,
                        产物目录=self.产物目录,
                        指定文章slug列表=slugs or None,
                    )
                )
                with self._锁:
                    self._状态["last_result"] = 结果
                    self._状态["last_error"] = None
                    self._状态["last_finished_at"] = datetime.now(timezone.utc).isoformat()
            except Exception as 错误:
                print(f"[SSG-Server] 执行失败：{错误}", flush=True)
                with self._锁:
                    self._状态["last_error"] = str(错误)
                    self._状态["last_finished_at"] = datetime.now(timezone.utc).isoformat()
            finally:
                with self._锁:
                    self._运行中 = False


def 构建处理器(协调器: SSG协调器, 令牌: str):
    class 请求处理器(BaseHTTPRequestHandler):
        def _发送JSON(self, 状态码: int, 数据: dict[str, Any]) -> None:
            正文 = json.dumps(数据, ensure_ascii=False).encode("utf-8")
            self.send_response(状态码)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(正文)))
            self.end_headers()
            self.wfile.write(正文)

        def _校验令牌(self) -> bool:
            if not 令牌:
                return True
            传入令牌 = self.headers.get("X-SSG-Token", "")
            return hmac.compare_digest(传入令牌, 令牌)

        def do_GET(self) -> None:
            if self.path == "/health":
                self._发送JSON(200, 协调器.获取状态())
                return
            self._发送JSON(404, {"detail": "not found"})

        def do_POST(self) -> None:
            if not self._校验令牌():
                self._发送JSON(403, {"detail": "invalid token"})
                return
            if self.path != "/rebuild":
                self._发送JSON(404, {"detail": "not found"})
                return
            长度 = int(self.headers.get("Content-Length", "0") or "0")
            try:
                原始正文 = self.rfile.read(长度) if 长度 > 0 else b"{}"
                参数 = json.loads(原始正文.decode("utf-8"))
                if not isinstance(参数, dict):
                    raise ValueError("请求体必须为 JSON 对象")
            except (UnicodeDecodeError, json.JSONDecodeError, ValueError) as 错误:
                self._发送JSON(400, {"detail": str(错误)})
                return

            模式 = str(参数.get("mode") or "incremental")
            slugs = 参数.get("slugs")
            if slugs is not None and (not isinstance(slugs, list) or not all(isinstance(s, str) for s in slugs)):
                self._发送JSON(400, {"detail": "slugs 必须为字符串数组"})
                return
            原因 = str(参数.get("reason") or "")
            try:
                响应 = 协调器.提交任务(模式=模式, slugs=slugs, 原因=原因)
            except ValueError as 错误:
                self._发送JSON(400, {"detail": str(错误)})
                return
            self._发送JSON(202, 响应)

        def log_message(self, *_args) -> None:
            pass

    return 请求处理器


def main() -> None:
    主机 = os.environ.get("SSG_SERVER_HOST", "0.0.0.0")
    端口 = int(os.environ.get("SSG_SERVER_PORT", "9100"))
    令牌 = os.environ.get("SSG_SERVICE_TOKEN", "").strip()
    产物目录 = Path(os.environ["SSG_DIST_DIR"]) if os.environ.get("SSG_DIST_DIR") else None

    协调器 = SSG协调器(产物目录=产物目录)
    服务器 = ThreadingHTTPServer((主机, 端口), 构建处理器(协调器, 令牌))
    print(f"[SSG-Server] 已启动，监听 http://{主机}:{端口}，产物目录={产物目录 or '默认'}", flush=True)
    try:
        服务器.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        服务器.server_close()


if __name__ == "__main__":
    main()
