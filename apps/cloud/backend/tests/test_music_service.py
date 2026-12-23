"""音乐播放器配置与在线歌单代理单元测试。"""

from __future__ import annotations

import asyncio
import unittest
from unittest.mock import patch

from fastapi import HTTPException

from app.modules.music import service


def _在线配置(**覆盖) -> service.在线歌单运行时配置:
    参数 = {
        "api": "https://primary.example/api?server=:server&type=:type&id=:id&r=:r",
        "server": "netease",
        "type": "playlist",
        "id": "10046455237",
        "auth": "",
        "fallback_apis": ("https://fallback.example/api?server=:server&type=:type&id=:id",),
        "cache_ttl_seconds": 60,
    }
    参数.update(覆盖)
    return service.在线歌单运行时配置(**参数)


class 音乐服务测试(unittest.TestCase):
    def setUp(self) -> None:
        service._清除在线缓存()

    def tearDown(self) -> None:
        service._清除在线缓存()

    def test_解析在线响应兼容常见字段并跳过不可播放项(self) -> None:
        曲目列表 = service._解析在线响应([
            {
                "title": "歌曲一",
                "author": "歌手一",
                "url": "https://cdn.example/a.mp3",
                "pic": "https://cdn.example/a.jpg",
                "lrc": "https://lrc.example/a",
            },
            {
                "name": "歌曲二",
                "artist": "",
                "url": "https://cdn.example/b.mp3",
            },
            {"title": "没有播放地址"},
            "不是对象",
        ])
        self.assertEqual(len(曲目列表), 2)
        self.assertEqual(曲目列表[0].name, "歌曲一")
        self.assertEqual(曲目列表[0].artist, "歌手一")
        self.assertEqual(曲目列表[0].cover, "https://cdn.example/a.jpg")
        self.assertEqual(曲目列表[1].name, "歌曲二")
        self.assertEqual(曲目列表[1].artist, "未知歌手")
        self.assertTrue(曲目列表[0].id)

    def test_解析在线响应支持data包装并拒绝空歌单(self) -> None:
        曲目列表 = service._解析在线响应({
            "data": [{"title": "歌曲", "author": "歌手", "url": "https://cdn.example/a.mp3"}],
        })
        self.assertEqual(len(曲目列表), 1)
        with self.assertRaises(service.在线歌单异常):
            service._解析在线响应([])
        with self.assertRaises(service.在线歌单异常):
            service._解析在线响应({"data": []})

    def test_构建接口地址支持认证与特殊字符(self) -> None:
        配置 = _在线配置(id="歌单 1", auth="tok en")
        地址 = service._构建接口地址(配置.api, 配置)
        self.assertIn("server=netease", 地址)
        self.assertIn("id=%E6%AD%8C%E5%8D%95%201", 地址)
        self.assertIn("&auth=tok%20en", 地址)
        self.assertNotIn(":server", 地址)

    def test_在线曲目歌词转换为后端代理地址(self) -> None:
        链接曲目 = service.内部音乐曲目(
            id="track-1",
            name="歌曲",
            artist="歌手",
            url="https://cdn.example/a.mp3",
            cover="",
            lrc_raw="https://lrc.example/a",
        )
        文本曲目 = service.内部音乐曲目(
            id="track-2",
            name="歌曲",
            artist="歌手",
            url="https://cdn.example/b.mp3",
            cover="",
            lrc_raw="[00:00.00]歌词文本",
        )
        self.assertEqual(service._在线曲目转公开(链接曲目).lrc, "/music/public/lyric/track-1")
        self.assertEqual(service._在线曲目转公开(文本曲目).lrc, "[00:00.00]歌词文本")

    def test_本地曲目转换过滤无效项并生成稳定编号(self) -> None:
        曲目列表 = service._本地曲目转公开([
            {"name": "歌曲", "artist": "", "url": "/assets/music/a.mp3", "cover": "/a.jpg", "lrc": ""},
            {"name": "", "url": "/assets/music/b.mp3"},
        ])
        self.assertEqual(len(曲目列表), 1)
        self.assertTrue(曲目列表[0].id.startswith("local-"))
        self.assertEqual(曲目列表[0].artist, "未知歌手")
        self.assertEqual(
            曲目列表[0].id,
            service._本地曲目转公开([{"name": "歌曲", "url": "/assets/music/a.mp3"}])[0].id,
        )

    def test_校验在线参数拒绝非法值(self) -> None:
        with self.assertRaises(HTTPException) as 错误:
            service._校验在线参数(api="", id="1", fallback_apis=[])
        self.assertEqual(错误.exception.status_code, 400)

        with self.assertRaises(HTTPException):
            service._校验在线参数(api="ftp://example.com", id="1", fallback_apis=[])

        with self.assertRaises(HTTPException):
            service._校验在线参数(api="https://example.com", id="   ", fallback_apis=[])

        with self.assertRaises(HTTPException):
            service._校验在线参数(
                api="https://example.com",
                id="1",
                fallback_apis=["https://ok.example", "not-a-url"],
            )

        规范化api, 规范化id, 规范化备用 = service._校验在线参数(
            api=" https://example.com/api ",
            id=" 123 ",
            fallback_apis=[" https://a.example/api ", "https://a.example/api", ""],
        )
        self.assertEqual(规范化api, "https://example.com/api")
        self.assertEqual(规范化id, "123")
        self.assertEqual(规范化备用, ["https://a.example/api"])

    def test_拉取在线歌单主接口失败后使用备用并缓存(self) -> None:
        配置 = _在线配置()
        调用地址: list[str] = []

        async def 假请求(地址: str, *, 超时) -> list[service.内部音乐曲目]:
            _ = 超时
            调用地址.append(地址)
            if "primary" in 地址:
                raise service.在线歌单异常("接口返回 HTTP 500")
            return [
                service.内部音乐曲目(
                    id="t1",
                    name="歌曲",
                    artist="歌手",
                    url="https://cdn.example/a.mp3",
                    cover="",
                    lrc_raw="https://lrc.example/a",
                ),
            ]

        with patch.object(service, "_请求在线接口", 假请求):
            第一次 = asyncio.run(service._拉取在线歌单(配置))
            第二次 = asyncio.run(service._拉取在线歌单(配置))

        self.assertEqual(len(第一次), 1)
        self.assertEqual(len(第二次), 1)
        self.assertEqual(len(调用地址), 2)
        self.assertIn("primary", 调用地址[0])
        self.assertIn("fallback", 调用地址[1])

    def test_解析代理播放地址为真实直链(self) -> None:
        代理曲目 = service.内部音乐曲目(
            id="t1",
            name="歌曲一",
            artist="歌手一",
            url="https://api.example/meting/?server=netease&type=url&id=2155422573",
            cover="",
            lrc_raw="",
        )
        直链曲目 = service.内部音乐曲目(
            id="t2",
            name="歌曲二",
            artist="歌手二",
            url="https://cdn.example/b.mp3",
            cover="",
            lrc_raw="",
        )
        配置 = _在线配置()
        尝试过的地址: list[str] = []

        async def 假跟随(client, 地址: str) -> str:
            _ = client
            尝试过的地址.append(地址)
            if "id=2155422573" in 地址:
                return "https://m801.music.126.net/real.mp3"
            raise service.在线歌单异常("不应走到这里")

        with patch.object(service, "_跟随播放重定向", 假跟随):
            结果 = asyncio.run(service._解析歌单播放地址([代理曲目, 直链曲目], 配置))

        self.assertEqual([track.id for track in 结果], ["t1", "t2"])
        self.assertEqual(结果[0].url, "https://m801.music.126.net/real.mp3")
        self.assertEqual(结果[1].url, "https://cdn.example/b.mp3")
        # 直链曲目不产生任何解析请求。
        self.assertEqual(len(尝试过的地址), 1)
        self.assertEqual(尝试过的地址[0], 代理曲目.url)

    def test_解析直链失败时回退备用接口并跳过不可播曲目(self) -> None:
        代理曲目 = service.内部音乐曲目(
            id="t1",
            name="歌曲一",
            artist="歌手",
            url="https://primary.example/meting/?server=netease&type=url&id=2155422573",
            cover="",
            lrc_raw="",
        )
        配置 = _在线配置()
        尝试过的地址: list[str] = []

        async def 假跟随(client, 地址: str) -> str:
            _ = client
            尝试过的地址.append(地址)
            if "fallback" in 地址:
                return "https://cdn.example/real.mp3"
            raise service.在线歌单异常("播放地址返回 HTTP 404")

        with patch.object(service, "_跟随播放重定向", 假跟随):
            结果 = asyncio.run(service._解析歌单播放地址([代理曲目], 配置))

        self.assertEqual(结果[0].url, "https://cdn.example/real.mp3")
        self.assertTrue(any("fallback" in 地址 and "type=url" in 地址 for 地址 in 尝试过的地址))

        async def 全部失败(client, 地址: str) -> str:
            _ = (client, 地址)
            raise service.在线歌单异常("播放地址返回 HTTP 404")

        with patch.object(service, "_跟随播放重定向", 全部失败):
            with self.assertRaises(service.在线歌单异常):
                asyncio.run(service._解析歌单播放地址([代理曲目], 配置))

    def test_拉取在线歌单全部接口失败时抛出异常(self) -> None:
        配置 = _在线配置(fallback_apis=())

        async def 假请求(地址: str, *, 超时) -> list[service.内部音乐曲目]:
            _ = (地址, 超时)
            raise service.在线歌单异常("接口返回 HTTP 502")

        with patch.object(service, "_请求在线接口", 假请求):
            with self.assertRaises(service.在线歌单异常) as 错误:
                asyncio.run(service._拉取在线歌单(配置))
        self.assertIn("HTTP 502", str(错误.exception))


if __name__ == "__main__":
    unittest.main()
