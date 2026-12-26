"""Git 和 WebDAV 共用的 HTTP Basic 用户名与凭证解析。"""

import base64
import binascii
from typing import Annotated

from pydantic import AfterValidator, Field


def 规范化用户名(value: str) -> str:
    normalized = value.strip()
    if not normalized:
        raise ValueError("用户名不能为空")
    if ":" in normalized:
        raise ValueError("用户名不能包含冒号")
    if any(ord(char) < 32 or ord(char) == 127 for char in normalized):
        raise ValueError("用户名包含非法控制字符")
    return normalized


Basic用户名 = Annotated[str, Field(min_length=1, max_length=100), AfterValidator(规范化用户名)]


def 解析Basic认证(authorization: str | None) -> tuple[str, str] | None:
    """按 UTF-8 解析用户名和密码，密码可以包含冒号。"""
    if not authorization or not authorization.lower().startswith("basic "):
        return None
    encoded = authorization[len("basic ") :].strip()
    try:
        decoded = base64.b64decode(encoded, validate=True).decode("utf-8")
    except (ValueError, binascii.Error):
        return None
    username, separator, password = decoded.partition(":")
    return (username, password) if separator else None
