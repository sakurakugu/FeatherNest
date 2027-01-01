"""用户相关 Schema。"""

from __future__ import annotations

from datetime import datetime
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.shared.kernel.validation import 校验用户名


class 用户信息(BaseModel):
    """用户信息公开数据。"""

    model_config = ConfigDict(from_attributes=True)

    id: UUID
    username: str
    about: str | None = None
    created_at: datetime


class 用户公开信息(BaseModel):
    """用户公开身份，仅包含展示所需的字段，不暴露登录用户名。"""

    model_config = ConfigDict(from_attributes=True)

    id: UUID


class 站点主人公开资料(BaseModel):
    """站点主人公开资料，仅包含前台展示所需字段，不暴露登录用户名。"""

    model_config = ConfigDict(from_attributes=True)

    id: UUID
    about: str | None = None
    created_at: datetime


class 用户更新(BaseModel):
    """用户资料更新请求。"""

    username: str | None = Field(default=None, min_length=2, max_length=50)
    about: str | None = Field(default=None, max_length=50000)

    @field_validator("username")
    @classmethod
    def 校验用户名字段(cls, value: str | None) -> str | None:
        """规范化用户名。"""
        if value is None:
            return None
        return 校验用户名(value)


class 用户修改密码(BaseModel):
    """用户修改自己密码请求。"""

    current_password: str = Field(min_length=6, max_length=128)
    new_password: str = Field(min_length=6, max_length=128)
