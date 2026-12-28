"""Android 安装包构建辅助：Gradle 命令与 Release 签名配置。"""

from __future__ import annotations

import os
from pathlib import Path
from typing import Dict

from .config import (
    ANDROID_SIGNING_OPTIONAL_KEYS,
    ANDROID_SIGNING_REQUIRED_KEYS,
    PHONE_ENV_EXAMPLE_FILE,
    PHONE_ENV_FILE,
)
from .env_utils import 清理环境变量值, 读取键值文件, 解析路径_相对项目根目录


def 解析Gradlew命令(android_dir: Path) -> list[str]:
    """返回当前平台的 Gradle Wrapper 命令。"""
    filename = "gradlew.bat" if os.name == "nt" else "gradlew"
    gradlew = android_dir / filename
    if not gradlew.exists():
        raise RuntimeError("未找到 gradlew，请先运行 npx expo prebuild --platform android")
    return [str(gradlew)]


def 合并Android签名配置(env: Dict[str, str]) -> bool:
    """把 apps/mobile/.env 里的 ANDROID_SIGNING_* 读进构建环境。

    只在至少填写了一个签名字段时返回 True；字段缺项、签名文件不存在时直接报错。
    """
    env_map: Dict[str, str] = {}
    if PHONE_ENV_FILE.exists():
        env_map = 读取键值文件(PHONE_ENV_FILE, strip_quotes=True)
    elif PHONE_ENV_EXAMPLE_FILE.exists():
        env_map = 读取键值文件(PHONE_ENV_EXAMPLE_FILE, strip_quotes=True)
    signing_values: Dict[str, str] = {}

    for key in (*ANDROID_SIGNING_REQUIRED_KEYS, *ANDROID_SIGNING_OPTIONAL_KEYS):
        raw_value = 清理环境变量值(env.get(key, "")) or 清理环境变量值(env_map.get(key, ""))
        if raw_value:
            signing_values[key] = raw_value

    if not any(signing_values.get(key) for key in ANDROID_SIGNING_REQUIRED_KEYS):
        return False

    missing_required = [key for key in ANDROID_SIGNING_REQUIRED_KEYS if not signing_values.get(key)]
    if missing_required:
        raise RuntimeError("Android Release 签名配置不完整，缺少: " + "、".join(missing_required))

    store_file = 解析路径_相对项目根目录(signing_values["ANDROID_SIGNING_STORE_FILE"])
    if not store_file.exists():
        raise RuntimeError(f"未找到 Android 签名文件: {store_file}")

    env["ANDROID_SIGNING_STORE_FILE"] = str(store_file)
    env["ANDROID_SIGNING_STORE_PASSWORD"] = signing_values["ANDROID_SIGNING_STORE_PASSWORD"]
    env["ANDROID_SIGNING_KEY_ALIAS"] = signing_values["ANDROID_SIGNING_KEY_ALIAS"]
    env["ANDROID_SIGNING_KEY_PASSWORD"] = signing_values["ANDROID_SIGNING_KEY_PASSWORD"]

    store_type = signing_values.get("ANDROID_SIGNING_STORE_TYPE", "").strip()
    if store_type:
        env["ANDROID_SIGNING_STORE_TYPE"] = store_type

    return True
