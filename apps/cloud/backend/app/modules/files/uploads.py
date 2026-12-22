"""各协议共用的流式上传与临时文件清理。"""

import os
import tempfile
from fastapi import HTTPException


async def 接收上传临时文件(request, *, max_bytes: int) -> tuple[str, int]:
    """将请求体流式写入临时文件，返回临时路径与字节数。"""
    declared_length = request.headers.get("content-length")
    if declared_length:
        try:
            if int(declared_length) > max_bytes:
                raise HTTPException(status_code=413, detail="文件过大")
        except ValueError:
            pass

    temp_file = tempfile.NamedTemporaryFile(prefix="webdav-", suffix=".upload", delete=False)
    temp_path = temp_file.name
    size = 0
    try:
        async for chunk in request.stream():
            if not chunk:
                continue
            size += len(chunk)
            if size > max_bytes:
                raise HTTPException(status_code=413, detail="文件过大")
            temp_file.write(chunk)
        temp_file.close()
    except BaseException:
        temp_file.close()
        try:
            os.unlink(temp_path)
        except OSError:
            pass
        raise
    return temp_path, size


async def 接收页面上传(file, *, max_bytes: int) -> tuple[str, int]:
    """分块读取页面上传，避免把完整文件载入内存。"""

    class 上传请求:
        headers = {}

        async def stream(self):
            while chunk := await file.read(1024 * 1024):
                yield chunk

    return await 接收上传临时文件(上传请求(), max_bytes=max_bytes)


def 删除临时文件(temp_path: str) -> None:
    """清理临时上传文件。"""
    try:
        os.unlink(temp_path)
    except OSError:
        pass
