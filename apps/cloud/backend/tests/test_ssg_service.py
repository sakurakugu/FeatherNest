"""SSG 增量更新调度与配置测试。"""

from __future__ import annotations

import asyncio
from contextlib import asynccontextmanager
import unittest
from unittest.mock import AsyncMock, patch

from app.modules.system import ssg
from app.modules.system.schemas import SSG重建响应, 系统设置信息
from app.modules.system.service import _解析SSG定时间隔, _解析SSG更新模式


def _构建虚拟会话工厂():
    @asynccontextmanager
    async def _factory():
        yield AsyncMock()

    return _factory


class SSG调度测试(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self) -> None:
        await ssg.停止SSG定时任务()
        ssg._待刷新slugs.clear()
        ssg._待刷新原因.clear()
        ssg._上次定时触发时刻 = 0.0

    async def asyncTearDown(self) -> None:
        await ssg.停止SSG定时任务()
        ssg._待刷新slugs.clear()
        ssg._待刷新原因.clear()
        ssg._上次定时触发时刻 = 0.0

    def test_解析配置默认值与边界(self) -> None:
        self.assertEqual(_解析SSG更新模式(None), "on_publish")
        self.assertEqual(_解析SSG更新模式("invalid"), "on_publish")
        self.assertEqual(_解析SSG更新模式("scheduled"), "scheduled")
        self.assertEqual(_解析SSG定时间隔(None), 60)
        self.assertEqual(_解析SSG定时间隔("abc"), 60)
        self.assertEqual(_解析SSG定时间隔("1"), 5)
        self.assertEqual(_解析SSG定时间隔("9999"), 1440)
        self.assertEqual(_解析SSG定时间隔("30"), 30)

    async def test_发布后模式防抖合并多次变更(self) -> None:
        发送mock = AsyncMock(return_value=SSG重建响应(accepted=True, status="queued", mode="incremental"))
        设置 = 系统设置信息(ssg_update_mode="on_publish", ssg_schedule_interval_minutes=60)
        with (
            patch.object(ssg.settings, "SSG_SERVICE_URL", "http://ssg:9100"),
            patch.object(ssg.settings, "SSG_DEBOUNCE_SECONDS", 0.05),
            patch.object(ssg, "async_session_factory", _构建虚拟会话工厂()),
            patch.object(ssg, "读取系统设置", AsyncMock(return_value=设置)),
            patch.object(ssg, "发送SSG重建请求", 发送mock),
        ):
            await ssg.通知SSG内容变更(slugs=["post-b"], reason="发布文章")
            await ssg.通知SSG内容变更(slugs=["post-a"], reason="更新文章")
            await asyncio.sleep(0.12)

        发送mock.assert_awaited_once_with(
            mode="incremental",
            slugs=["post-a", "post-b"],
            reason="发布文章；更新文章",
        )

    async def test_定时模式下发布不即时触发(self) -> None:
        发送mock = AsyncMock()
        设置 = 系统设置信息(ssg_update_mode="scheduled", ssg_schedule_interval_minutes=30)
        with (
            patch.object(ssg.settings, "SSG_SERVICE_URL", "http://ssg:9100"),
            patch.object(ssg, "async_session_factory", _构建虚拟会话工厂()),
            patch.object(ssg, "读取系统设置", AsyncMock(return_value=设置)),
            patch.object(ssg, "发送SSG重建请求", 发送mock),
        ):
            await ssg.通知SSG内容变更(slugs=["post-a"], reason="发布文章")
            await asyncio.sleep(0.05)

        发送mock.assert_not_awaited()

    async def test_定时检查按间隔触发并在发布模式下跳过(self) -> None:
        发送mock = AsyncMock(return_value=SSG重建响应(accepted=True, status="queued", mode="incremental"))
        定时设置 = 系统设置信息(ssg_update_mode="scheduled", ssg_schedule_interval_minutes=30)
        发布设置 = 系统设置信息(ssg_update_mode="on_publish", ssg_schedule_interval_minutes=30)
        with (
            patch.object(ssg.settings, "SSG_SERVICE_URL", "http://ssg:9100"),
            patch.object(ssg, "async_session_factory", _构建虚拟会话工厂()),
            patch.object(ssg, "发送SSG重建请求", 发送mock),
        ):
            with patch.object(ssg, "读取系统设置", AsyncMock(return_value=发布设置)):
                self.assertFalse(await ssg.检查并执行定时SSG(now=1000.0))

            with patch.object(ssg, "读取系统设置", AsyncMock(return_value=定时设置)):
                # 首次到达立即触发
                self.assertTrue(await ssg.检查并执行定时SSG(now=1000.0))
                # 未满 30 分钟跳过
                self.assertFalse(await ssg.检查并执行定时SSG(now=1000.0 + 600.0))
                # 超过 30 分钟再次触发
                self.assertTrue(await ssg.检查并执行定时SSG(now=1000.0 + 1800.0))

        self.assertEqual(发送mock.await_count, 2)


if __name__ == "__main__":
    unittest.main()
