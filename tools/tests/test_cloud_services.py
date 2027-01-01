"""验证开发、生产复用已有服务时的选择、隔离和失败行为。"""

import sys
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from shared import cloud_services as 服务
from commands import 启动云端 as 启动器


class 服务选择测试(unittest.TestCase):
    def setUp(self):
        self.配置 = dict(POSTGRES_USER="user", POSTGRES_PASSWORD="p@ss", POSTGRES_DB="fn",
                       DATABASE_URL="postgresql+asyncpg://user:sample@postgres:5432/fn",
                       REDIS_URL="redis://redis:6379/0", STORAGE_ENDPOINT="minio:9002")

    def test_项目端口范围与未发布的私有容器不触发复用(self):
        with patch.object(服务.subprocess, "run") as 命令, patch.object(服务.socket, "create_connection", side_effect=OSError):
            命令.return_value.stdout = ("feathernest|minio|127.0.0.1:9000-9002->9000-9002/tcp\n"
                                  "feathernest|postgres|127.0.0.1:15432->5432/tcp\nother|redis|6379/tcp")
            self.assertEqual(服务.检测已有服务(), set())
            命令.return_value.stdout = "other|db|127.0.0.1:5433->5432/tcp"
            self.assertEqual(服务.检测已有服务(), {"postgres"})

    def test_发现候选实例缺配置或强制外部缺地址均中止(self):
        for 名称, 变量 in 服务.连接变量.items():
            with self.assertRaisesRegex(RuntimeError, 变量):
                服务.解析服务(self.配置, {名称}, True)
            with self.assertRaisesRegex(RuntimeError, 变量):
                服务.解析服务({**self.配置, 名称.upper() + "_MODE": "external"}, set(), False)

    def test_开发和生产连接相同项目库且保留参数(self):
        self.配置.update(DATABASE_URL="postgresql://app:p%40ss@localhost:5432/fn?ssl=require",
                       REDIS_URL="rediss://cache:6380/3")
        开发 = 服务.解析服务(self.配置, set(), False)
        生产 = 服务.解析服务(self.配置, set(), True)
        self.assertEqual(开发["DATABASE_URL"], "postgresql+asyncpg://app:p%40ss@localhost:5432/fn?ssl=require")
        self.assertEqual(生产["DATABASE_URL"], 开发["DATABASE_URL"].replace("localhost", "host.docker.internal"))
        self.assertEqual(生产["REDIS_KEY_PREFIX"], "feathernest:")
        self.assertEqual(生产["MINIO_MODE"], "standalone")

    def test_强制独立不使用外部地址(self):
        self.配置.update(POSTGRES_MODE="standalone", DATABASE_URL="postgresql://app@host/fn")
        环境 = 服务.解析服务(self.配置, {"postgres"}, False)
        self.assertEqual(环境["DATABASE_URL"], "postgresql+asyncpg://user:p%40ss@127.0.0.1:15432/fn")
        self.assertFalse(环境["REDIS_KEY_PREFIX"])

    def test_无效模式及系统数据库均拒绝(self):
        for 变更 in (dict(REDIS_MODE="bad"), dict(DATABASE_URL="postgresql://admin@host/postgres")):
            with self.assertRaises(ValueError):
                服务.解析服务({**self.配置, **变更}, set(), True)

    def test_仅启动独立服务且检查失败不回退(self):
        self.配置.update(REDIS_URL="redis://cache:6379/0", DATABASE_URL="postgresql://app@db/fn")
        环境 = 服务.解析服务(self.配置, set(), True)
        with patch.object(启动器, "加载服务", return_value=环境), patch.object(启动器, "组合Compose命令", side_effect=lambda *参数: list(参数)), \
             patch.object(启动器, "等待DockerCompose服务就绪") as 等待, patch.object(启动器.subprocess, "run") as 执行:
            启动器.准备依赖(None)
            self.assertEqual(执行.call_args.args[0], ["up", "-d", "minio"])
            等待.assert_called_once_with("minio", timeout=90)
            执行.reset_mock()
            执行.side_effect = RuntimeError("无法连接")
            with self.assertRaises(RuntimeError):
                启动器.准备依赖(None)
            self.assertEqual(执行.call_count, 1)
            self.assertIn("--no-deps", 执行.call_args.args[0])
