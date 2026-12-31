"""待办提醒的时间窗口、循环、去重和重试规则。"""

from datetime import datetime, timedelta
from unittest import TestCase
from uuid import uuid4
from zoneinfo import ZoneInfo

from pydantic import ValidationError

from app.modules.todos.models import Todo, TodoReminder, TodoStatus
from app.modules.todos.reminders import _更新结果, 到期提醒
from app.modules.todos.schemas import ReminderSettings, TodoCreate, TodoUpdate


class 待办提醒测试(TestCase):
    def setUp(self):
        self.now = datetime(2026, 12, 31, 9, tzinfo=ZoneInfo("Asia/Shanghai"))
        self.todo = Todo(
            title="测试", status=TodoStatus.todo, end_date=self.now + timedelta(minutes=10),
            recurrence_type="none", recurrence_count=0, created_at=self.now, recurrence_interval=1,
        )
        self.config = ReminderSettings(
            enabled=True, date_only_time="09:00", default_offset_minutes=10,
            channel_ids=[uuid4(), uuid4()], send_mode="parallel", grace_minutes=30, max_retries=3,
        )

    def due(self, **delta):
        return list(到期提醒(self.todo, self.config, self.now + timedelta(**delta)))

    def test_提前十分钟且仅在补发窗口内有效(self):
        self.assertEqual(self.due(seconds=-1), [])
        self.assertEqual(self.due(), [self.now])
        self.assertEqual(self.due(minutes=30), [self.now])
        self.assertEqual(self.due(minutes=31), [])
        self.todo.end_date += timedelta(hours=1)
        self.assertEqual(self.due(), [])
        self.assertEqual(self.due(hours=1), [self.now + timedelta(hours=1)])

    def test_明确零点和纯日期使用不同时间(self):
        self.todo.end_date = self.now.replace(hour=0)
        self.assertEqual(self.due(hours=-9, minutes=-10), [self.todo.end_date - timedelta(minutes=10)])
        self.todo.end_date_only = True
        self.assertEqual(self.due(hours=-9, minutes=-10), [])
        self.assertEqual(self.due(), [self.now])
        self.assertTrue(TodoCreate(title="全天", end_date="2026-12-31").end_date_only)
        self.assertFalse(TodoUpdate(end_date="2026-12-31T00:00:00+08:00").end_date_only)

    def test_同一时刻合并且独立时间无需截止日期(self):
        self.todo.start_date = self.now
        self.todo.reminders = [
            {"trigger_type": "start"}, {"trigger_type": "end", "offset_minutes": 10},
            {"trigger_type": "custom", "remind_at": self.now.isoformat()},
        ]
        self.assertEqual(self.due(), [self.now])
        self.todo.end_date = self.todo.start_date = None
        self.assertEqual(self.due(), [self.now])
        self.assertEqual(self.due(days=1), [])
        with self.assertRaises(ValidationError):
            TodoUpdate(reminders=[{"trigger_type": "custom"}])

    def test_已删除已完成或关闭时跳过(self):
        self.todo.status = TodoStatus.done
        self.assertEqual(self.due(), [])
        self.todo.status = TodoStatus.todo
        self.todo.is_deleted = True
        self.assertEqual(self.due(), [])
        self.todo.is_deleted = False
        self.todo.reminders = []
        self.assertEqual(self.due(), [])
        self.todo.reminders = None
        self.config.enabled = False
        self.assertEqual(self.due(), [])

    def test_循环按锚点触发并支持下一周期的提前提醒(self):
        self.todo.recurrence_type = "weekly"
        self.todo.recurrence_count = -1
        self.todo.start_date = self.now
        self.todo.end_date += timedelta(days=7)
        self.assertEqual(self.due(), [self.now])
        self.assertEqual(self.due(days=1), [])
        self.assertEqual(self.due(days=14), [])
        self.todo.status = TodoStatus.done
        self.todo.progress_reset_at = self.now.replace(hour=0) + timedelta(days=7)
        self.assertEqual(self.due(), [])
        self.todo.reminders = [{"trigger_type": "start", "offset_minutes": 1440}]
        self.assertEqual(self.due(days=6), [self.now + timedelta(days=6)])

    def test_并发渠道部分成功继续补发而顺序模式停止(self):
        row = TodoReminder(remind_at=self.now, retry_count=0, succeeded=[str(self.config.channel_ids[0])])
        for count, delay in enumerate((1, 3, 5)):
            row.retry_count = count
            _更新结果(row, self.config, self.config.channel_ids, self.now)
            self.assertEqual(row.next_retry_at, self.now + timedelta(minutes=delay))
        row.retry_count = 3
        _更新结果(row, self.config, self.config.channel_ids, self.now)
        self.assertEqual(row.status, "failed")
        self.config.send_mode = "sequential"
        _更新结果(row, self.config, self.config.channel_ids, self.now)
        self.assertEqual(row.status, "sent")
        self.assertIsNone(row.next_retry_at)
