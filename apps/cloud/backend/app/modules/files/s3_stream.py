"""按 AWS Signature V4 格式验证并解码分块上传。"""

import hashlib
import hmac
import re

from app.modules.files.s3_auth import S3Error
from app.modules.files.uploads import 接收上传临时文件


class 分块读取器:
    """跨网络分片读取固定长度内容和有界头行。"""

    def __init__(self, stream):
        self.stream = stream.__aiter__()
        self.buffer = bytearray()

    async def 填充(self):
        try:
            self.buffer.extend(await anext(self.stream))
        except StopAsyncIteration as exc:
            raise S3Error("IncompleteBody", "分块上传意外结束") from exc

    async def 读取(self, size):
        while len(self.buffer) < size:
            await self.填充()
        result = bytes(self.buffer[:size])
        del self.buffer[:size]
        return result

    async def 读取行(self):
        while b"\r\n" not in self.buffer:
            if len(self.buffer) > 8192:
                raise S3Error("InvalidRequest", "分块头行过长")
            await self.填充()
        end = self.buffer.index(b"\r\n")
        if end > 8192:
            raise S3Error("InvalidRequest", "分块头行过长")
        return await self.读取(end + 2)

    async def 确认结束(self):
        if self.buffer:
            raise S3Error("InvalidRequest", "结束分块后出现多余数据")
        async for chunk in self.stream:
            if chunk:
                raise S3Error("InvalidRequest", "结束分块后出现多余数据")


async def 解码请求流(request):
    """验证每个签名分块及尾部签名，限制解码后大小由上传入口完成。"""
    mode = getattr(request.state, "s3_payload_hash", "UNSIGNED-PAYLOAD")
    if not mode.startswith("STREAMING-"):
        if "aws-chunked" in request.headers.get("content-encoding", ""):
            raise S3Error("InvalidRequest", "aws-chunked 缺少对应的内容签名模式")
        async for chunk in request.stream():
            yield chunk
        return
    reader = 分块读取器(request.stream())
    signed = mode != "STREAMING-UNSIGNED-PAYLOAD-TRAILER"
    previous = getattr(request.state, "s3_seed_signature", "")
    total = 0
    while True:
        line = (await reader.读取行()).removesuffix(b"\r\n")
        pattern = rb"([0-9a-fA-F]+);chunk-signature=([0-9a-f]{64})" if signed else rb"([0-9a-fA-F]+)"
        match = re.fullmatch(pattern, line)
        if match is None:
            raise S3Error("InvalidRequest", "分块头格式无效")
        size = int(match[1], 16)
        if size > 16 * 1024 * 1024:
            raise S3Error("InvalidRequest", "单个编码分块超过 16 MiB")
        chunk = await reader.读取(size)
        if signed:
            value = "\n".join([
                "AWS4-HMAC-SHA256-PAYLOAD", request.state.s3_signing_timestamp,
                request.state.s3_signing_scope, previous, hashlib.sha256(b"").hexdigest(),
                hashlib.sha256(chunk).hexdigest(),
            ])
            expected = hmac.new(request.state.s3_signing_key, value.encode(), hashlib.sha256).hexdigest()
            supplied = match[2].decode()
            if not hmac.compare_digest(expected, supplied):
                raise S3Error("SignatureDoesNotMatch", "上传分块签名不匹配", 403)
            previous = supplied
        if size == 0:
            break
        if await reader.读取(2) != b"\r\n":
            raise S3Error("InvalidRequest", "分块结束标记无效")
        total += size
        yield chunk
    trailers = {}
    while True:
        line = await reader.读取行()
        if line == b"\r\n":
            break
        try:
            name, value = line[:-2].decode("ascii").split(":", 1)
        except (ValueError, UnicodeDecodeError) as exc:
            raise S3Error("InvalidRequest", "尾部请求头格式无效") from exc
        name = name.lower().strip()
        if name in trailers or len(trailers) >= 8:
            raise S3Error("InvalidRequest", "尾部请求头重复或过多")
        trailers[name] = value.strip()
    declared = set(filter(None, request.headers.get("x-amz-trailer", "").lower().split(",")))
    declared = {name.strip() for name in declared}
    if set(trailers) - {"x-amz-trailer-signature"} != declared:
        raise S3Error("InvalidRequest", "尾部请求头与声明不一致")
    if signed and mode.endswith("-TRAILER"):
        canonical = "".join(name + ":" + trailers[name] + "\n" for name in sorted(declared))
        value = "\n".join([
            "AWS4-HMAC-SHA256-TRAILER", request.state.s3_signing_timestamp,
            request.state.s3_signing_scope, previous, hashlib.sha256(canonical.encode()).hexdigest(),
        ])
        expected = hmac.new(request.state.s3_signing_key, value.encode(), hashlib.sha256).hexdigest()
        if not hmac.compare_digest(expected, trailers.get("x-amz-trailer-signature", "")):
            raise S3Error("SignatureDoesNotMatch", "尾部请求头签名不匹配", 403)
    try:
        declared_length = int(request.headers["x-amz-decoded-content-length"])
    except (ValueError, KeyError) as exc:
        raise S3Error("InvalidRequest", "缺少有效的解码内容长度") from exc
    if declared_length != total:
        raise S3Error("IncompleteBody", "解码内容长度不匹配")
    request.state.s3_trailers = trailers
    await reader.确认结束()


async def 接收S3临时文件(request, *, max_bytes):
    """复用公共上传落盘逻辑，并以解码后字节数计算上限。"""
    class 解码请求:
        headers = {} if getattr(request.state, "s3_payload_hash", "").startswith("STREAMING-") else request.headers

        def stream(self):
            return 解码请求流(request)

    return await 接收上传临时文件(解码请求(), max_bytes=max_bytes)
