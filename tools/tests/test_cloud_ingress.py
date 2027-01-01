"""验证入口选择、端口隔离和配置失败恢复。"""

from __future__ import annotations

import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import MagicMock, patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from shared import cloud_ingress as 入口
from shared.docker_utils import 组合Compose命令


class 生产入口测试(unittest.TestCase):
    def setUp(self) -> None:
        self.临时目录 = tempfile.TemporaryDirectory()
        self.addCleanup(self.临时目录.cleanup)
        self.目录 = Path(self.临时目录.name)
        self.状态 = self.目录 / "state.json"
        self.环境 = {}
        self.补丁("入口状态文件", self.状态)
        self.补丁("ROOT_DIR", self.目录)
        self.补丁("记录入口日志", MagicMock())
        self.补丁("os", SimpleNamespace(name="posix", environ=self.环境))

    def 补丁(self, 名称, 值):
        对象 = patch.object(入口, 名称, 值)
        对象.start()
        self.addCleanup(对象.stop)

    def 检测(self, 已安装=(), 监听="", 容器="", 模式="auto", 端口占用=False):
        def 执行(命令, **参数):
            return SimpleNamespace(stdout=监听 if 命令[0] == "ss" else 容器, returncode=0)

        with patch.object(入口.shutil, "which", side_effect=lambda 名称: 名称 if 名称 in (*已安装, "ss") else None), \
             patch.object(入口.subprocess, "run", side_effect=执行), \
             patch.object(入口.socket, "socket") as 连接:
            连接.return_value.__enter__.return_value.connect_ex.return_value = 0 if 端口占用 else 1
            return 入口.检测宿主机入口(模式)

    def test_无宿主机入口时独立运行(self):
        self.assertIsNone(self.检测())

    def test_优先实际监听的入口(self):
        self.assertEqual(self.检测(("caddy", "nginx"), '"nginx"'), "nginx")

    def test_已安装入口优先于应用容器(self):
        self.assertEqual(self.检测(("caddy",), 容器="feathernest|caddy|0.0.0.0:80->80/tcp", 端口占用=True), "caddy")

    def test_已有官方容器直接代理业务网络(self):
        类型 = self.检测(容器="proxy|web|caddy:2-alpine|gateway|0.0.0.0:443->443/tcp")
        self.assertEqual(类型, "docker:gateway")
        配置 = 入口.生成宿主机站点(类型)
        self.assertIn("feathernest-backend:8000", 配置)
        self.assertIn("feathernest-frontend:80", 配置)

    def test_宿主机直连不启动项目入口(self):
        with patch.object(入口, "检测宿主机入口", return_value="caddy"), \
             patch.object(入口, "更新宿主机入口") as 更新, patch.object(入口.urllib.request, "urlopen") as 请求, \
             patch.object(入口.subprocess, "check_output", return_value=""), patch.object(入口.subprocess, "run") as 执行:
            请求.return_value.__enter__.return_value.status = 200
            入口._执行入口配置("auto")
            执行.assert_not_called()
            更新.assert_called_once_with("caddy")
            self.assertEqual(入口.读取入口模式(), "direct")

    def test_前端发布端口不影响检测(self):
        self.assertIsNone(self.检测(容器="feathernest|frontend|127.0.0.1:3000->80/tcp"))

    def test_其他容器占用公网端口时中断(self):
        with self.assertRaisesRegex(RuntimeError, "其他 Docker"):
            self.检测(容器="other|gateway|[::]:443->443/tcp")

    def test_无法识别的监听程序中断(self):
        with self.assertRaisesRegex(RuntimeError, "无法识别"):
            self.检测(端口占用=True)

    def test_两个未运行入口要求明确选择(self):
        with self.assertRaisesRegex(RuntimeError, "同时安装"):
            self.检测(("caddy", "nginx"))

    def test_external需要宿主机入口(self):
        with self.assertRaisesRegex(RuntimeError, "需要宿主机"):
            self.检测(模式="external")

    def test_独立模式避免占用宿主机入口(self):
        with self.assertRaisesRegex(RuntimeError, "正在提供公网入口"):
            self.检测(("caddy",), '"caddy"', 模式="standalone")

    def test_模式记录控制编排文件(self):
        for 模式 in ("standalone", "external"):
            self.状态.write_text(json.dumps({"mode": 模式}), encoding="utf-8")
            命令 = 组合Compose命令("config")
            self.assertIn(f"docker-compose.{模式}.yml", " ".join(命令))
            另一个模式 = "external" if 模式 == "standalone" else "standalone"
            self.assertNotIn(f"docker-compose.{另一个模式}.yml", " ".join(命令))

    def test_宿主机配置包含全部项目域名(self):
        配置 = 入口.生成宿主机站点("caddy")
        self.assertIn("s3.sakurakugu.com", 配置)
        self.assertIn("127.0.0.1:8000", 配置)
        self.assertIn("127.0.0.1:3000", 配置)
        self.assertNotIn("18080", 配置)
        self.assertNotIn("couchdb", 配置)

    def test_Nginx保留请求路径和转发信息(self):
        证书 = self.目录 / "cert.pem"
        证书.touch()
        self.环境.update(FEATHERNEST_TLS_CERTIFICATE=证书.as_posix(), FEATHERNEST_TLS_CERTIFICATE_KEY=证书.as_posix())
        配置 = 入口.生成宿主机站点("nginx")
        self.assertIn("proxy_pass http://127.0.0.1:18080;", 配置)
        self.assertIn("proxy_set_header Host $http_host;", 配置)
        self.assertIn("proxy_set_header X-Forwarded-Proto $scheme;", 配置)

    def test_校验失败恢复宿主机原配置(self):
        配置 = self.目录 / "Caddyfile"
        原内容 = "existing.example.com {\n    respond ok\n}\n"
        配置.write_text(原内容, encoding="utf-8")
        self.环境["FEATHERNEST_CADDY_CONFIG"] = str(配置)

        def 执行(命令, **参数):
            if "validate" in 命令:
                raise subprocess.CalledProcessError(1, 命令)
            return SimpleNamespace(returncode=0)

        with patch.object(入口.subprocess, "run", side_effect=执行):
            with self.assertRaises(subprocess.CalledProcessError):
                入口.更新宿主机入口("caddy")
        self.assertEqual(配置.read_text(encoding="utf-8"), 原内容)
        self.assertFalse((self.目录 / "feathernest" / "feathernest.caddy").exists())

    def test_配置校验失败时保持运行中的应用容器(self):
        self.状态.write_text('{"mode": "standalone"}', encoding="utf-8")
        with patch.object(入口, "检测宿主机入口", return_value=None), \
             patch.object(入口.subprocess, "run", side_effect=subprocess.CalledProcessError(1, "校验")) as 执行:
            with self.assertRaises(subprocess.CalledProcessError):
                入口._执行入口配置("auto")
        self.assertEqual(执行.call_count, 1)
        self.assertEqual(入口.读取入口模式(), "standalone")


if __name__ == "__main__":
    unittest.main()
