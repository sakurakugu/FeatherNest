"""脚本任务校验、日志处理和真实 PostgreSQL 执行测试。"""

import asyncio
import os
import unittest
from datetime import UTC, datetime, timedelta
from pathlib import Path
from unittest.mock import AsyncMock, patch
from uuid import uuid4

from fastapi import HTTPException
from pydantic import ValidationError
from sqlalchemy import select, text
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

from app.modules.notifications.models import 推送渠道, 推送记录
from app.modules.notifications.schemas import 推送结果项
from app.modules.notifications.service import _加密配置
from app.modules.scheduled_tasks import runner, scheduler, service
from app.modules.scheduled_tasks.models import 定时任务, 任务运行
from app.modules.scheduled_tasks.schemas import 下次执行时间, 任务配置
from app.shared.db.timestamps import utcnow
from app.core.config import settings


class 脚本基础测试(unittest.TestCase):
    def test_时区和表达式校验(self):
        after = datetime(2026, 11, 16, 0, 30, tzinfo=UTC)
        self.assertEqual(下次执行时间("0 9 * * *", "Asia/Shanghai", after).astimezone(UTC).hour, 1)
        for changes in ({"cron": "* * * * * *"}, {"cron": "99 * * * *"}, {"timezone": "不存在"},
                        {"environment": {"BAD-NAME": "值"}}, {"environment": {"OK": "\0"}}):
            with self.subTest(changes=changes), self.assertRaises(ValidationError):
                任务配置(name="测试", script="print(1)", **changes)

    def test_跨分块密钥与多字节字符脱敏(self):
        buffer = runner.日志缓冲(["secret-value"])
        output = "中文 secret-value 尾部\0".encode()
        for byte in output:
            buffer.feed(bytes([byte]))
        buffer.feed(b"", final=True)
        self.assertEqual(buffer.output, "中文 [已隐藏] 尾部")

    def test_超出日志上限仍持续排空(self):
        buffer = runner.日志缓冲([])
        buffer.feed(b"x" * (runner.日志上限 + 100), final=True)
        self.assertEqual(len(buffer.output), runner.日志上限)
        self.assertTrue(buffer.truncated)


@unittest.skipUnless(os.getenv("FEATHERNEST_TEST_DATABASE_URL"), "真实执行测试需要 FEATHERNEST_TEST_DATABASE_URL")
class 脚本数据库测试(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.schema = "task_test_" + uuid4().hex
        self.base_engine = create_async_engine(os.environ["FEATHERNEST_TEST_DATABASE_URL"])
        self.engine = self.base_engine.execution_options(schema_translate_map={None: self.schema})
        async with self.base_engine.begin() as conn:
            await conn.execute(text(f'CREATE SCHEMA "{self.schema}"'))
        async with self.engine.begin() as conn:
            for table in (推送渠道.__table__, 推送记录.__table__, 定时任务.__table__, 任务运行.__table__):
                await conn.run_sync(table.create)
        self.sessions = async_sessionmaker(self.engine, expire_on_commit=False)
        self.patches = [patch.object(runner, "async_session_factory", self.sessions),
                        patch.object(scheduler, "async_session_factory", self.sessions),
                        patch.object(scheduler, "engine", self.engine),
                        patch.object(scheduler, "调度锁", int(uuid4().hex[:12], 16))]
        for item in self.patches:
            item.start()

    async def asyncTearDown(self):
        for item in self.patches:
            item.stop()
        async with self.base_engine.begin() as conn:
            await conn.execute(text(f'DROP SCHEMA "{self.schema}" CASCADE'))
        await self.base_engine.dispose()

    async def 入队(self, **kwargs):
        async with self.sessions() as db:
            task = await service.保存任务(db, 任务配置(name="测试任务", script=kwargs.pop("script", "print('完成')"), **kwargs))
            run = await service.加入队列(db, task, "manual")
            run.status, run.started_at = "running", utcnow()
            await db.commit()
            return task.id, run.id

    async def 读取(self, run_id):
        async with self.sessions() as db:
            return await db.get(任务运行, run_id)

    async def test_三种运行时真实执行和环境隔离(self):
        scripts = {
            "python": "import os,sys; print('中文完成'); print(os.environ['EXAMPLE']); print(os.getenv('AUTH_SECRET_KEY', '未继承')); print('错误流', file=sys.stderr)",
            "node": "console.log('中文完成'); console.log(process.env.EXAMPLE); console.error('错误流')",
            "shell": "printf '中文完成\\n%s\\n' \"$EXAMPLE\"; printf '错误流\\n' >&2",
        }
        for runtime, script in scripts.items():
            with self.subTest(runtime=runtime):
                self.assertTrue(runner.查找运行时(runtime), f"本机缺少 {runtime} 运行时")
                _, run_id = await self.入队(runtime=runtime, script=script, environment={"EXAMPLE": "sensitive-value"})
                with patch.dict(os.environ, {"AUTH_SECRET_KEY": "不应继承"}):
                    await runner.执行脚本(run_id)
                run = await self.读取(run_id)
                output = (Path(settings.SCHEDULED_TASKS_DIR) / "runs" / str(run.id) / "output.log").read_text(encoding="utf-8")
                self.assertEqual(run.status, "success", output or run.error)
                self.assertIn("中文完成", output)
                self.assertIn("错误流", output)
                self.assertIn("[已隐藏]", output)
                self.assertNotIn("sensitive-value", output)
                self.assertNotIn("不应继承", output)

    async def test_退出码超时取消和进程中断(self):
        for mode, expected in (("exit", "failed"), ("cancel", "cancelled"), ("shutdown", "interrupted")):
            with self.subTest(mode=mode):
                script = "raise SystemExit(7)" if mode == "exit" else "import time; print('启动', flush=True); time.sleep(30)"
                _, run_id = await self.入队(script=script)
                execution = asyncio.create_task(runner.执行脚本(run_id))
                if mode in {"cancel", "shutdown"}:
                    await asyncio.sleep(0.3)
                    if mode == "cancel":
                        async with self.sessions() as db:
                            await service.停止运行(db, run_id)
                            await db.commit()
                    else:
                        execution.cancel()
                await asyncio.wait_for(execution, 10)
                run = await self.读取(run_id)
                self.assertEqual(run.status, expected, run.error)
                self.assertIsNotNone(run.finished_at)
                if mode == "exit":
                    self.assertEqual(run.exit_code, 7)

    async def test_配置加密快照和重复入队保护(self):
        task_id, run_id = await self.入队(environment={"TOKEN": "secret-value"})
        async with self.sessions() as db:
            task = await service.获取任务(db, task_id)
            self.assertNotIn("secret-value", task.environment_ciphertext)
            self.assertEqual(service.任务响应(task).environment_keys, ["TOKEN"])
            with self.assertRaises(HTTPException) as error:
                await service.加入队列(db, task, "manual")
            self.assertEqual(error.exception.status_code, 409)
            await service.保存任务(db, 任务配置(name="修改后", script="print('新内容')"), task_id)
            await db.commit()
        await runner.执行脚本(run_id)
        run = await self.读取(run_id)
        self.assertEqual(run.task_name, "测试任务")
        output = (Path(settings.SCHEDULED_TASKS_DIR) / "runs" / str(run.id) / "output.log").read_text(encoding="utf-8")
        self.assertIn("完成", output)
        self.assertNotIn("新内容", output)

    async def test_通知策略和发送失败记录(self):
        async with self.sessions() as db:
            channel = 推送渠道(name="测试渠道", provider="bark", config_ciphertext=_加密配置({}), enabled=True)
            db.add(channel)
            await db.commit()
            channel_id = channel.id
        result = 推送结果项(channel_id=channel_id, name="测试渠道", success=False, error="模拟发送失败")
        send = AsyncMock(return_value=result)
        with patch("app.modules.notifications.service._发送单渠道", send):
            _, success_id = await self.入队(channel_ids=[channel_id], notify_on="failure")
            await runner.执行脚本(success_id)
            send.assert_not_awaited()
            _, failed_id = await self.入队(script="raise SystemExit(1)", channel_ids=[channel_id], notify_on="failure")
            await runner.执行脚本(failed_id)
        run = await self.读取(failed_id)
        self.assertEqual(run.status, "failed")
        self.assertFalse(run.notification_results[0]["success"])
        self.assertEqual(send.await_count, 1)

    async def test_串行通知按入队快照发送(self):
        async with self.sessions() as db:
            channels = [推送渠道(name=f"渠道{i}", provider="bark", config_ciphertext=_加密配置({})) for i in range(3)]
            db.add_all(channels)
            await db.commit()
        ids = [channel.id for channel in reversed(channels)]
        task_id, run_id = await self.入队(channel_ids=ids, notify_on="always", send_mode="sequential")
        async with self.sessions() as db:
            await service.保存任务(db, 任务配置(name="修改后", script="print(1)", send_mode="parallel"), task_id)
            await db.commit()
        outcomes = [推送结果项(channel_id=value, name="测试", success=i == 1) for i, value in enumerate(ids)]
        with patch("app.modules.notifications.service._发送单渠道", side_effect=outcomes) as send:
            await runner.发送结果通知(run_id)
        self.assertEqual([call.args[0].id for call in send.await_args_list], ids[:2])
        run = await self.读取(run_id)
        self.assertEqual([r["success"] for r in run.notification_results], [False, True])

    async def test_多调度器竞争只执行一次并跳过历史积压(self):
        async with self.sessions() as db:
            task = await service.保存任务(db, 任务配置(name="定时任务", script="print('一次')", enabled=True, cron="0 0 1 1 *"))
            task.next_run_at = utcnow() - timedelta(days=2)
            await db.commit()
        loops = [asyncio.create_task(scheduler._循环()) for _ in range(2)]
        try:
            for _ in range(50):
                await asyncio.sleep(0.1)
                async with self.sessions() as db:
                    runs = (await db.execute(select(任务运行))).scalars().all()
                if runs and runs[0].status == "success":
                    break
            self.assertEqual(len(runs), 1)
            self.assertEqual(runs[0].status, "success")
            async with self.sessions() as db:
                saved = await db.get(定时任务, task.id)
                self.assertGreater(saved.next_run_at, utcnow())
        finally:
            for loop in loops:
                loop.cancel()
            await asyncio.gather(*loops, return_exceptions=True)


if __name__ == "__main__":
    unittest.main()
