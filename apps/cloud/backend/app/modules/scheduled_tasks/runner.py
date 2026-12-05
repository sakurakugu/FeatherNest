"""服务器脚本执行器：限制日志、清理进程树并持续保存运行状态。"""

import asyncio
import codecs
import logging
import os
import shutil
import subprocess
import sys
from pathlib import Path
from uuid import UUID

import psutil
from sqlalchemy import select

from app.modules.notifications.models import 推送渠道
from app.modules.notifications.service import _发送单渠道, _解密配置
from app.modules.scheduled_tasks.models import 任务运行
from app.core.config import settings
from app.shared.db.session import async_session_factory
from app.shared.db.timestamps import utcnow

logger = logging.getLogger(__name__)
日志上限 = 1_000_000


class 日志缓冲:
    """连续解码并跨分块遮蔽环境变量值，持续排空超过上限的输出。"""

    def __init__(self, secrets: list[str]):
        self.secrets = sorted({value for value in secrets if value}, key=len, reverse=True)
        self.pending = ""
        self.output = ""
        self.truncated = False
        self.decoder = codecs.getincrementaldecoder("utf-8")("replace")
        self.reserve = max((len(value) for value in self.secrets), default=1)

    def feed(self, data: bytes, final: bool = False) -> None:
        self.pending += self.decoder.decode(data, final=final).replace("\0", "")
        # 先替换再切分，确保跨块密钥不会泄露部分字符。
        for value in self.secrets:
            self.pending = self.pending.replace(value, "[已隐藏]")
        count = len(self.pending) if final else max(0, len(self.pending) - self.reserve)
        visible, self.pending = self.pending[:count], self.pending[count:]
        remaining = 日志上限 - len(self.output)
        self.output += visible[:remaining]
        self.truncated |= len(visible) > remaining


def 查找运行时(runtime: str) -> str | None:
    """Windows 优先使用 Git Bash，排除无法执行本机路径的 WSL 启动器。"""
    if runtime == "python":
        return sys.executable
    if runtime == "node":
        return shutil.which("node")
    if os.name == "nt":
        git = shutil.which("git")
        if git:
            candidate = Path(git).parent.parent / "bin" / "bash.exe"
            if candidate.is_file():
                return str(candidate)
        bash = shutil.which("bash")
        if bash and "system32" not in bash.lower():
            return bash
        return None
    return shutil.which("bash")


def 运行命令(runtime: str, path: Path) -> list[str]:
    executable = 查找运行时(runtime)
    if not executable:
        raise RuntimeError("服务器未安装 Node.js" if runtime == "node" else "服务器未安装 Bash")
    return [executable, "-u", str(path)] if runtime == "python" else [executable, str(path)]


def 清理进程(process: subprocess.Popen, children: dict[int, psutil.Process]) -> None:
    """终止整个脚本进程树，兼容 Windows 开发与 Linux 部署。"""
    if os.name != "nt":
        try:
            getattr(os, "killpg")(process.pid, 9)
        except ProcessLookupError:
            pass
    else:
        try:
            for child in psutil.Process(process.pid).children(recursive=True):
                children[child.pid] = child
        except psutil.NoSuchProcess:
            pass
        for child in reversed(list(children.values())):
            try:
                child.kill()
            except psutil.NoSuchProcess:
                pass
        if process.poll() is None:
            process.kill()
    process.wait(timeout=10)


async def 发送结果通知(run_id: UUID) -> None:
    async with async_session_factory() as db:
        run = await db.get(任务运行, run_id)
        if run is None:
            return
        config = run.snapshot
        if config["notify_on"] == "never" or (config["notify_on"] == "failure" and run.status not in {"failed", "timed_out", "interrupted"}):
            return
        ids = [UUID(value) for value in config["channel_ids"]]
        channels = (await db.execute(select(推送渠道).where(推送渠道.id.in_(ids)))).scalars().all() if ids else []
        results = []
        for channel_id in ids:
            channel = next((item for item in channels if item.id == channel_id), None)
            if channel is None or not channel.enabled:
                results.append({"channel_id": str(channel_id), "success": False, "error": "渠道已删除或停用"})
                continue
            try:
                content = f"任务：{run.task_name}\n运行编号：{run.id}\n状态：{run.status}\n退出码：{run.exit_code}\n开始：{run.started_at}\n结束：{run.finished_at}"
                result = await _发送单渠道(channel, f"定时任务：{run.task_name}", content)
                results.append(result.model_dump(mode="json"))
            except Exception:
                logger.exception("定时任务结果通知失败：运行=%s，渠道=%s", run_id, channel_id)
                results.append({"channel_id": str(channel_id), "success": False, "error": "发送异常，请检查后端日志"})
        run.notification_results = results
        custom_script = Path(settings.SCHEDULED_TASKS_DIR).resolve() / "files" / "custom-notification.py"
        if custom_script.is_file():
            try:
                global_environment_path = Path(settings.SCHEDULED_TASKS_DIR).resolve() / "global-environment.enc"
                environment = os.environ.copy()
                if global_environment_path.is_file():
                    environment.update(_解密配置(global_environment_path.read_text(encoding="ascii")))
                environment["FEATHERNEST_NOTIFICATION_API"] = os.getenv("FEATHERNEST_NOTIFICATION_API", "http://127.0.0.1:8000/api/v1/notifications/send")
                dependency_path = Path(settings.SCHEDULED_TASKS_DIR).resolve() / "packages" / "python"
                environment["PYTHONPATH"] = os.pathsep.join(filter(None, [str(dependency_path), environment.get("PYTHONPATH", "")]))
                custom_result = await asyncio.to_thread(
                    subprocess.run,
                    [sys.executable, str(custom_script)],
                    input=(f"任务：{run.task_name}\n运行编号：{run.id}\n状态：{run.status}\n退出码：{run.exit_code}\n日志：" + (Path(settings.SCHEDULED_TASKS_DIR).resolve() / "runs" / str(run_id) / "output.log").read_text(encoding="utf-8"))[:20000],
                    capture_output=True, text=True, timeout=60, env=environment,
                )
                results.append({"channel_id": "custom-script", "name": "自定义通知脚本", "success": custom_result.returncode == 0,
                                "error": None if custom_result.returncode == 0 else "脚本退出异常，请检查通知脚本日志"})
            except Exception as exc:
                logger.error("自定义通知脚本执行失败：运行=%s，类型=%s", run_id, type(exc).__name__)
                results.append({"channel_id": "custom-script", "name": "自定义通知脚本", "success": False, "error": "执行失败，请检查后端日志"})
        run.notification_results = results
        await db.commit()


async def 执行脚本(run_id: UUID) -> None:
    process = None
    reader = None
    children: dict[int, psutil.Process] = {}
    buffer = 日志缓冲([])
    status, error, exit_code = "failed", None, None
    directory = Path(settings.SCHEDULED_TASKS_DIR).resolve() / "runs" / str(run_id)
    try:
        async with async_session_factory() as db:
            run = await db.get(任务运行, run_id)
            if run is None:
                return
            config = run.snapshot
        environment = _解密配置(config["environment_ciphertext"])
        global_environment_path = Path(settings.SCHEDULED_TASKS_DIR).resolve() / "global-environment.enc"
        if global_environment_path.is_file():
            environment = {**_解密配置(global_environment_path.read_text(encoding="ascii")), **environment}
        buffer = 日志缓冲(list(environment.values()))
        # 默认仅继承解释器和系统运行所需变量，业务密钥需通过任务显式配置。
        allowed = {"PATH", "PATHEXT", "SYSTEMROOT", "WINDIR", "TEMP", "TMP", "HOME", "USERPROFILE", "LANG", "LC_ALL", "TZ"}
        env = {key: value for key, value in os.environ.items() if key.upper() in allowed}
        env.update({"PYTHONIOENCODING": "utf-8", "PYTHONUNBUFFERED": "1", **environment})
        dependency_path = Path(settings.SCHEDULED_TASKS_DIR).resolve() / "packages" / "python"
        env["PYTHONPATH"] = os.pathsep.join(filter(None, [str(dependency_path), env.get("PYTHONPATH", "")]))
        node_dependency_path = Path(settings.SCHEDULED_TASKS_DIR).resolve() / "packages" / "node" / "node_modules"
        env["NODE_PATH"] = os.pathsep.join(filter(None, [str(node_dependency_path), env.get("NODE_PATH", "")]))
        suffix = {"python": ".py", "node": ".cjs", "shell": ".sh"}[config["runtime"]]
        directory.mkdir(parents=True, exist_ok=True)
        path = directory / f"script{suffix}"
        path.write_text(config["script"].replace("\r\n", "\n"), encoding="utf-8")
        process = subprocess.Popen(运行命令(config["runtime"], path), cwd=directory, env=env,
                                   stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                                   start_new_session=os.name != "nt")
        logger.info("定时任务开始执行：运行=%s，进程=%s", run_id, process.pid)

        async def 读取输出():
            assert process is not None and process.stdout is not None
            while data := await asyncio.to_thread(process.stdout.read1, 8192):
                buffer.feed(data)
            buffer.feed(b"", final=True)

        reader = asyncio.create_task(读取输出())
        while True:
            async with async_session_factory() as db:
                run = await db.get(任务运行, run_id)
                if run is None:
                    raise RuntimeError("运行记录丢失")
                cancel = run.cancel_requested
                await db.commit()
            (directory / "output.log").write_text(buffer.output, encoding="utf-8")
            if cancel:
                status = "cancelled"
                break
            if process.poll() is not None:
                status = "success" if process.returncode == 0 else "failed"
                break
            if os.name == "nt":
                try:
                    for child in psutil.Process(process.pid).children(recursive=True):
                        children[child.pid] = child
                except psutil.NoSuchProcess:
                    pass
            await asyncio.sleep(0.5)
    except asyncio.CancelledError:
        status, error = "interrupted", "调度器关闭或失去数据库连接，执行已中断"
    except Exception as exc:
        # 不记录脚本异常原文，避免环境变量值出现在后端日志中。
        logger.error("定时任务执行异常：运行=%s，类型=%s", run_id, type(exc).__name__)
        error = str(exc) if isinstance(exc, RuntimeError) else "脚本启动或执行失败，请检查运行时及后端日志"
    finally:
        if process is not None:
            await asyncio.to_thread(清理进程, process, children)
            exit_code = process.returncode
        if reader is not None:
            await reader
        if process is not None and process.stdout is not None:
            process.stdout.close()
        if directory.exists():
            (directory / "output.log").write_text(buffer.output, encoding="utf-8")
        async with async_session_factory() as db:
            run = await db.get(任务运行, run_id)
            if run:
                run.status, run.error, run.exit_code = status, error, exit_code
                run.output_truncated = buffer.truncated
                run.finished_at = utcnow()
                await db.commit()
        logger.info("定时任务执行结束：运行=%s，状态=%s，退出码=%s", run_id, status, exit_code)
    try:
        await 发送结果通知(run_id)
    except Exception:
        logger.exception("定时任务通知处理异常：运行=%s", run_id)
