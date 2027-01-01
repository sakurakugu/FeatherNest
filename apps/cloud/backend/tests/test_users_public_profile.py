"""验证站点对外公开的用户资料不包含登录用户名。"""

import unittest
from datetime import datetime, timezone
from uuid import uuid4

from app.modules.users.api import router
from app.modules.users.models import 用户
from app.modules.users.schemas import 站点主人公开资料, 用户公开信息


class 用户公开资料测试(unittest.TestCase):
    def _构建用户(self) -> 用户:
        return 用户(
            id=uuid4(),
            username="login-name-secret",
            password_hash="x",
            about="关于我",
            created_at=datetime(2026, 1, 1, tzinfo=timezone.utc),
        )

    def test_用户公开信息不包含登录用户名(self) -> None:
        资料 = 用户公开信息.model_validate(self._构建用户())
        self.assertEqual(set(资料.model_dump()), {"id"})

    def test_站点主人公开资料不包含登录用户名(self) -> None:
        资料 = 站点主人公开资料.model_validate(self._构建用户())
        self.assertEqual(资料.about, "关于我")
        self.assertNotIn("username", 资料.model_dump())

    def test_站点主人接口使用不含用户名的响应模型(self) -> None:
        路由 = next(route for route in router.routes if getattr(route, "path", None) == "/users/owner")
        self.assertIs(路由.response_model, 站点主人公开资料)


if __name__ == "__main__":
    unittest.main()
