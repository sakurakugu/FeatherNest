"""人机验证、OIDC、扫码登录与认证扩展配置测试。"""

from __future__ import annotations

import json
import types
import unittest
from unittest.mock import AsyncMock, patch

from fastapi import HTTPException
from sqlalchemy.sql.dml import Insert

from app.modules.auth import captcha as captcha_module
from app.modules.auth import oidc as oidc_module
from app.modules.auth import qr_login as qr_module
from app.modules.auth import settings_service
from app.modules.auth.settings_model import 认证设置
from app.modules.auth.settings_schemas import 认证设置更新, 认证运行配置


class 内存Redis:
    """测试用的最小异步 Redis 实现。"""

    def __init__(self) -> None:
        self.数据: dict[str, str] = {}
        self.过期: dict[str, int] = {}

    async def get(self, key: str) -> str | None:
        return self.数据.get(key)

    async def set(self, key: str, value: str) -> None:
        self.数据[key] = value
        self.过期.pop(key, None)

    async def setex(self, key: str, ttl: int, value: str) -> None:
        self.数据[key] = value
        self.过期[key] = ttl

    async def delete(self, *keys: str) -> int:
        removed = 0
        for key in keys:
            if key in self.数据:
                del self.数据[key]
                self.过期.pop(key, None)
                removed += 1
        return removed

    async def ttl(self, key: str) -> int:
        return self.过期.get(key, -2)


class 假查询结果:
    """模拟 SQLAlchemy Result。"""

    def __init__(self, row: 认证设置 | None) -> None:
        self.row = row

    def scalar_one_or_none(self) -> 认证设置 | None:
        return self.row


class 假会话:
    """以内存行模拟认证设置表。"""

    def __init__(self, row: 认证设置 | None = None) -> None:
        self.row = row

    async def execute(self, statement):
        if isinstance(statement, Insert):
            if self.row is None:
                self.row = 认证设置(id=1)
            return 假查询结果(self.row)
        return 假查询结果(self.row)

    async def flush(self) -> None:
        return None


def 构造配置(**覆盖: object) -> 认证运行配置:
    """构造隔离于环境变量的运行时配置。"""
    默认值: dict[str, object] = {
        "captcha_provider": "",
        "turnstile_site_key": "",
        "turnstile_secret_key": "",
        "tencent_captcha_app_id": "",
        "tencent_captcha_app_secret_key": "",
        "aliyun_captcha_access_key_id": "",
        "aliyun_captcha_access_key_secret": "",
        "aliyun_captcha_scene_id": "",
        "aliyun_captcha_prefix": "",
        "oidc_enabled": True,
        "oidc_issuer": "",
        "oidc_client_id": "",
        "oidc_client_secret": "",
    }
    默认值.update(覆盖)
    return 认证运行配置(**默认值)


class 人机验证测试(unittest.IsolatedAsyncioTestCase):
    """验证各方案的配置下发与服务端拒绝逻辑。"""

    @staticmethod
    def _请求() -> types.SimpleNamespace:
        return types.SimpleNamespace(client=types.SimpleNamespace(host="127.0.0.1"))

    def test_默认关闭时不展示验证(self) -> None:
        配置 = 构造配置()
        self.assertIsNone(captcha_module.获取人机验证公开配置(配置))
        self.assertEqual(captcha_module.当前验证方案(配置), "")

    def test_三种方案公开配置不泄露密钥(self) -> None:
        配置 = 构造配置(
            captcha_provider="turnstile",
            turnstile_site_key="site",
            turnstile_secret_key="secret",
        )
        self.assertEqual(
            captcha_module.获取人机验证公开配置(配置),
            {"provider": "turnstile", "site_key": "site"},
        )
        配置 = 构造配置(
            captcha_provider="tencent",
            tencent_captcha_app_id="123",
            tencent_captcha_app_secret_key="app-secret",
        )
        self.assertEqual(
            captcha_module.获取人机验证公开配置(配置),
            {"provider": "tencent", "app_id": "123"},
        )
        配置 = 构造配置(
            captcha_provider="aliyun",
            aliyun_captcha_access_key_id="ak",
            aliyun_captcha_access_key_secret="sk",
            aliyun_captcha_scene_id="scene",
            aliyun_captcha_prefix="prefix",
        )
        self.assertEqual(
            captcha_module.获取人机验证公开配置(配置),
            {"provider": "aliyun", "scene_id": "scene", "prefix": "prefix"},
        )

    def test_缺少必要密钥时视为未配置(self) -> None:
        配置 = 构造配置(captcha_provider="turnstile", turnstile_site_key="site")
        self.assertEqual(captcha_module.当前验证方案(配置), "")

    async def test_未配置时直接放行(self) -> None:
        await captcha_module.校验人机验证(
            self._请求(), captcha_token=None, 配置=构造配置()
        )

    async def test_已配置但缺少凭证时拒绝登录(self) -> None:
        配置 = 构造配置(
            captcha_provider="turnstile",
            turnstile_site_key="site",
            turnstile_secret_key="secret",
        )
        with self.assertRaises(HTTPException) as error:
            await captcha_module.校验人机验证(self._请求(), captcha_token=" ", 配置=配置)
        self.assertEqual(error.exception.status_code, 400)

    async def test_校验失败时拒绝登录(self) -> None:
        配置 = 构造配置(
            captcha_provider="turnstile",
            turnstile_site_key="site",
            turnstile_secret_key="secret",
        )
        with patch.object(captcha_module, "_校验Turnstile", AsyncMock(return_value=False)):
            with self.assertRaises(HTTPException) as error:
                await captcha_module.校验人机验证(self._请求(), captcha_token="token", 配置=配置)
        self.assertEqual(error.exception.status_code, 400)

    async def test_上游异常返回服务不可用(self) -> None:
        配置 = 构造配置(
            captcha_provider="turnstile",
            turnstile_site_key="site",
            turnstile_secret_key="secret",
        )
        with patch.object(
            captcha_module, "_校验Turnstile", AsyncMock(side_effect=RuntimeError("boom"))
        ):
            with self.assertRaises(HTTPException) as error:
                await captcha_module.校验人机验证(self._请求(), captcha_token="token", 配置=配置)
        self.assertEqual(error.exception.status_code, 503)

    def test_腾讯云签名头格式(self) -> None:
        header = captcha_module._计算腾讯云TC3签名(
            secret_id="AKID",
            secret_key="SECRET",
            service="captcha",
            host="captcha.tencentcloudapi.com",
            action=captcha_module.腾讯云验证码动作,
            version=captcha_module.腾讯云验证码版本,
            region="ap-guangzhou",
            payload="{}",
            timestamp=1700000000,
        )
        self.assertTrue(header.startswith("TC3-HMAC-SHA256 Credential=AKID/2023-11-14/captcha/tc3_request"))
        self.assertIn("SignedHeaders=content-type;host", header)
        self.assertIn("Signature=", header)

    def test_阿里云签名头格式(self) -> None:
        header = captcha_module._计算阿里云ACS3签名(
            access_key_id="AK",
            access_key_secret="SK",
            host="captcha.cn-shanghai.aliyuncs.com",
            action=captcha_module.阿里云验证码动作,
            version=captcha_module.阿里云验证码版本,
            payload="{}",
            timestamp="2023-11-14T00:00:00Z",
            nonce="nonce",
        )
        self.assertTrue(header.startswith("ACS3-HMAC-SHA256 Credential=AK"))
        self.assertIn("x-acs-action", header)


class OIDC权限测试(unittest.TestCase):
    """验证 OIDC 绑定与白名单规则。"""

    def test_已绑定身份只允许同一主体(self) -> None:
        user = types.SimpleNamespace(oidc_subject="sub-1", oidc_issuer="https://idp.example.com")
        oidc_module.校验OIDC登录权限(
            user, "https://idp.example.com", "sub-1", None, 构造配置()
        )
        with self.assertRaises(oidc_module.OIDC错误):
            oidc_module.校验OIDC登录权限(
                user, "https://idp.example.com", "sub-2", None, 构造配置()
            )
        with self.assertRaises(oidc_module.OIDC错误):
            oidc_module.校验OIDC登录权限(
                user, "https://other.example.com", "sub-1", None, 构造配置()
            )

    def test_白名单限制首次绑定(self) -> None:
        user = types.SimpleNamespace(oidc_subject=None, oidc_issuer=None)
        配置 = 构造配置(oidc_allowed_emails="owner@example.com")
        with self.assertRaises(oidc_module.OIDC错误):
            oidc_module.校验OIDC登录权限(
                user, "https://idp.example.com", "sub-1", "other@example.com", 配置
            )
        oidc_module.校验OIDC登录权限(
            user, "https://idp.example.com", "sub-1", "Owner@Example.com", 配置
        )

    def test_未配置白名单时允许首次绑定(self) -> None:
        user = types.SimpleNamespace(oidc_subject=None, oidc_issuer=None)
        oidc_module.校验OIDC登录权限(
            user, "https://idp.example.com", "sub-1", None, 构造配置()
        )

    def test_跳转路径只允许站内相对路径(self) -> None:
        self.assertEqual(oidc_module._校验跳转路径("/admin/", 构造配置()), "/admin/")
        self.assertEqual(oidc_module._校验跳转路径("//evil.com", 构造配置()), "/")
        self.assertEqual(
            oidc_module._校验跳转路径("https://evil.com", 构造配置(oidc_redirect_path="/home")),
            "/home",
        )


class 扫码登录服务测试(unittest.IsolatedAsyncioTestCase):
    """扫码登录票据生命周期测试。"""

    def setUp(self) -> None:
        self.redis = 内存Redis()
        self.patcher = patch.object(qr_module, "get_redis", AsyncMock(return_value=self.redis))
        self.patcher.start()

    def tearDown(self) -> None:
        self.patcher.stop()

    async def test_完整扫码确认流程(self) -> None:
        ticket = await qr_module.创建扫码登录票据(
            last_ip="127.0.0.1", last_user_agent="UA"
        )
        self.assertTrue(ticket["qr_content"].startswith(qr_module.扫码登录协议前缀))
        self.assertIsNone(await qr_module.校验轮询凭证(ticket["qr_id"], "wrong"))
        data = await qr_module.校验轮询凭证(ticket["qr_id"], ticket["poll_secret"])
        self.assertIsNotNone(data)
        assert data is not None
        self.assertEqual(data["status"], "pending")

        token = ticket["qr_content"][len(qr_module.扫码登录协议前缀):]
        found = await qr_module.按令牌查找票据(token)
        self.assertIsNotNone(found)
        qr_id, ticket_data = found  # type: ignore[misc]
        await qr_module.标记手机已扫描(qr_id, ticket_data)
        await qr_module.确认扫码登录(qr_id, ticket_data, channel="device")

        confirmed = await qr_module.校验轮询凭证(ticket["qr_id"], ticket["poll_secret"])
        assert confirmed is not None
        self.assertEqual(confirmed["status"], "confirmed")
        self.assertIsNotNone(confirmed["scanned_at"])
        self.assertEqual(confirmed["confirmed_channel"], "device")

        await qr_module.消费已确认票据(ticket["qr_id"])
        self.assertIsNone(await qr_module.校验轮询凭证(ticket["qr_id"], ticket["poll_secret"]))

    async def test_无效令牌返回空(self) -> None:
        self.assertIsNone(await qr_module.按令牌查找票据("not-exists"))

    async def test_票据序列化保留字段(self) -> None:
        ticket = await qr_module.创建扫码登录票据(
            last_ip=None, last_user_agent=None
        )
        raw = self.redis.数据[qr_module._票据键(ticket["qr_id"])]
        data = json.loads(raw)
        self.assertEqual(data["status"], "pending")
        self.assertNotIn("expires_at", data)
        self.assertNotIn(qr_module._票据键(ticket["qr_id"]), self.redis.过期)


class OIDC令牌校验测试(unittest.IsolatedAsyncioTestCase):
    """使用真实 RSA 密钥验证 ID Token 签名与 nonce。"""

    async def asyncSetUp(self) -> None:
        import jwt
        from cryptography.hazmat.primitives.asymmetric import rsa

        self.private_key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
        jwk_dict = json.loads(jwt.algorithms.RSAAlgorithm.to_jwk(self.private_key.public_key()))
        jwk_dict["kid"] = "test-key"
        jwk_dict["use"] = "sig"
        jwk_dict["alg"] = "RS256"
        self.jwks = {"keys": [jwk_dict]}
        self.配置 = 构造配置(
            oidc_issuer="https://idp.example.com",
            oidc_client_id="client-id",
            oidc_client_secret="client-secret",
        )

    def _签名令牌(self, *, nonce: str, audience: str = "client-id", issuer: str = "https://idp.example.com") -> str:
        import time
        import jwt

        now = int(time.time())
        return jwt.encode(
            {
                "sub": "sub-1",
                "aud": audience,
                "iss": issuer,
                "exp": now + 300,
                "iat": now,
                "nonce": nonce,
                "email": "owner@example.com",
            },
            self.private_key,
            algorithm="RS256",
            headers={"kid": "test-key"},
        )

    async def test_IDToken校验通过(self) -> None:
        token = self._签名令牌(nonce="nonce-1")
        document = {"jwks_uri": "https://idp.example.com/jwks", "issuer": "https://idp.example.com"}
        with patch.object(oidc_module, "获取JWKS", AsyncMock(return_value=self.jwks)):
            claims = await oidc_module._解析并校验IDToken(document, token, "nonce-1", self.配置)
        self.assertEqual(claims["sub"], "sub-1")

    async def test_nonce不一致被拒绝(self) -> None:
        token = self._签名令牌(nonce="nonce-1")
        document = {"jwks_uri": "https://idp.example.com/jwks"}
        with patch.object(oidc_module, "获取JWKS", AsyncMock(return_value=self.jwks)):
            with self.assertRaises(oidc_module.OIDC错误):
                await oidc_module._解析并校验IDToken(document, token, "nonce-2", self.配置)

    async def test_受众不一致被拒绝(self) -> None:
        token = self._签名令牌(nonce="nonce-1", audience="other-client")
        document = {"jwks_uri": "https://idp.example.com/jwks"}
        with patch.object(oidc_module, "获取JWKS", AsyncMock(return_value=self.jwks)):
            with self.assertRaises(oidc_module.OIDC错误):
                await oidc_module._解析并校验IDToken(document, token, "nonce-1", self.配置)

    async def test_授权地址包含PKCE与一次性状态(self) -> None:
        redis = 内存Redis()
        document = {
            "authorization_endpoint": "https://idp.example.com/authorize",
            "token_endpoint": "https://idp.example.com/token",
            "issuer": "https://idp.example.com",
            "jwks_uri": "https://idp.example.com/jwks",
        }
        request = types.SimpleNamespace(base_url="http://localhost:5173/")
        db = 假会话(
            认证设置(
                id=1,
                oidc_enabled=True,
                oidc_issuer="https://idp.example.com",
                oidc_client_id="client-id",
                oidc_client_secret_ciphertext=settings_service._加密("client-secret"),
            )
        )
        with patch.object(oidc_module, "获取OIDC发现文档", AsyncMock(return_value=document)), patch.object(
            oidc_module, "get_redis", AsyncMock(return_value=redis)
        ):
            url = await oidc_module.构建OIDC授权地址(db, request, "/admin/")
            self.assertIn("code_challenge_method=S256", url)
            self.assertIn("client_id=client-id", url)
            self.assertIn("state=", url)
            state = url.split("state=")[1].split("&")[0]
            state_data = await oidc_module._取出并删除状态(state)
            self.assertEqual(state_data["redirect_path"], "/admin/")
            with self.assertRaises(oidc_module.OIDC错误):
                await oidc_module._取出并删除状态(state)


class 认证配置服务测试(unittest.IsolatedAsyncioTestCase):
    """认证扩展配置读写、加密与校验测试。"""

    async def test_未保存时使用模型默认值(self) -> None:
        db = 假会话()
        result = await settings_service.读取认证设置(db)
        self.assertEqual(result.oidc_provider_name, "统一身份认证")
        self.assertFalse(result.captcha_ready)
        self.assertFalse(result.oidc_ready)

    async def test_保存验证码配置并加密密钥(self) -> None:
        db = 假会话()
        body = 认证设置更新(
            captcha_provider="turnstile",
            turnstile_site_key="site-key",
            turnstile_secret_key="turn-secret",
        )
        result = await settings_service.更新认证设置(db, body)
        self.assertTrue(result.captcha_ready)
        self.assertTrue(result.has_turnstile_secret)
        assert db.row is not None
        self.assertNotIn("turn-secret", db.row.turnstile_secret_ciphertext or "")
        配置 = await settings_service.读取认证运行配置(db)
        self.assertEqual(配置.turnstile_secret_key, "turn-secret")
        self.assertEqual(
            captcha_module.获取人机验证公开配置(配置),
            {"provider": "turnstile", "site_key": "site-key"},
        )
        # 省略密钥沿用已保存值
        result2 = await settings_service.更新认证设置(
            db, 认证设置更新(captcha_provider="turnstile", turnstile_site_key="site-key-2")
        )
        self.assertTrue(result2.has_turnstile_secret)
        self.assertEqual(result2.turnstile_site_key, "site-key-2")
        # 空字符串清除密钥
        result3 = await settings_service.更新认证设置(
            db, 认证设置更新(captcha_provider="", turnstile_secret_key="")
        )
        self.assertFalse(result3.has_turnstile_secret)
        self.assertFalse(result3.captcha_ready)

    async def test_开启验证码但缺少密钥被拒绝(self) -> None:
        db = 假会话()
        with self.assertRaises(HTTPException) as error:
            await settings_service.更新认证设置(
                db, 认证设置更新(captcha_provider="turnstile", turnstile_site_key="site")
            )
        self.assertEqual(error.exception.status_code, 400)

    async def test_保存OIDC配置并校验完整性(self) -> None:
        db = 假会话()
        with self.assertRaises(HTTPException):
            await settings_service.更新认证设置(
                db, 认证设置更新(oidc_enabled=True, oidc_issuer="https://idp.example.com")
            )
        result = await settings_service.更新认证设置(
            db,
            认证设置更新(
                oidc_enabled=True,
                oidc_issuer="https://idp.example.com/",
                oidc_client_id="client",
                oidc_client_secret="secret",
                oidc_provider_name="Keycloak",
                oidc_allowed_emails="a@b.com",
            ),
        )
        self.assertTrue(result.oidc_ready)
        self.assertTrue(result.has_oidc_client_secret)
        self.assertEqual(result.oidc_issuer, "https://idp.example.com")
        self.assertIsNone(result.oidc_client_secret if hasattr(result, "oidc_client_secret") else None)
        配置 = await settings_service.读取认证运行配置(db)
        self.assertEqual(
            oidc_module.获取OIDC公开配置(配置), {"provider_name": "Keycloak"}
        )

    async def test_关闭OIDC后不展示登录入口(self) -> None:
        db = 假会话()
        result = await settings_service.更新认证设置(
            db,
            认证设置更新(
                oidc_enabled=False,
                oidc_issuer="https://idp.example.com",
                oidc_client_id="client",
                oidc_client_secret="secret",
            ),
        )
        self.assertFalse(result.oidc_ready)
        配置 = await settings_service.读取认证运行配置(db)
        self.assertIsNone(oidc_module.获取OIDC公开配置(配置))

    async def test_跳转路径校验(self) -> None:
        db = 假会话()
        with self.assertRaises(HTTPException):
            await settings_service.更新认证设置(db, 认证设置更新(oidc_redirect_path="//evil.com"))

    async def test_阿里云与腾讯云方案完整校验(self) -> None:
        db = 假会话()
        with self.assertRaises(HTTPException):
            await settings_service.更新认证设置(
                db, 认证设置更新(captcha_provider="tencent", tencent_captcha_app_id="123")
            )
        result = await settings_service.更新认证设置(
            db,
            认证设置更新(
                captcha_provider="tencent",
                tencent_captcha_app_id="123",
                tencent_captcha_app_secret_key="app-secret",
            ),
        )
        self.assertTrue(result.captcha_ready)
        with self.assertRaises(HTTPException):
            await settings_service.更新认证设置(
                db,
                认证设置更新(
                    captcha_provider="aliyun",
                    aliyun_captcha_access_key_id="ak",
                    aliyun_captcha_access_key_secret="sk",
                    aliyun_captcha_scene_id="scene",
                ),
            )
        result = await settings_service.更新认证设置(
            db,
            认证设置更新(
                captcha_provider="aliyun",
                aliyun_captcha_access_key_id="ak",
                aliyun_captcha_access_key_secret="sk",
                aliyun_captcha_scene_id="scene",
                aliyun_captcha_prefix="prefix",
            ),
        )
        self.assertTrue(result.captcha_ready)
        self.assertEqual(result.aliyun_captcha_endpoint, "captcha.cn-shanghai.aliyuncs.com")
