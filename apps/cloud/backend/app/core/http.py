"""外部 HTTP 请求辅助。

生产容器的 SSL_CERT_FILE 指向 MinIO 自签证书，访问公共 HTTPS 服务时
统一使用 certifi 的公共 CA，并忽略环境代理设置。
"""

from __future__ import annotations

import ssl

import certifi
import httpx


def 创建外部HTTP客户端(timeout: float = 15.0) -> httpx.AsyncClient:
    """创建访问外部公共服务使用的 HTTP 客户端。"""
    return httpx.AsyncClient(
        timeout=timeout,
        verify=ssl.create_default_context(cafile=certifi.where()),
        trust_env=False,
    )
