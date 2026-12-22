"""通过标准 AES-GCM 和 KMS 信封加密保护内容存储中的对象。"""

import base64
from contextvars import ContextVar
import hashlib
import json
import os
import secrets
import struct
import tempfile

import boto3
from cryptography.hazmat.primitives.ciphers.aead import AESGCM

from app.shared.kernel.config import settings

加密上下文 = ContextVar("s3_encryption_context", default=None)
加密标记 = b"FNENC01\n"
加密块大小 = 1024 * 1024


def Base64解码(value):
    """严格解析协议中的 Base64 字段。"""
    return base64.b64decode(value, validate=True)


def 客户密钥(headers, prefix="x-amz-server-side-encryption-customer-"):
    """验证 SSE-C 密钥及其传输校验和，调用方负责 TLS。"""
    algorithm = headers.get(prefix + "algorithm")
    if algorithm is None:
        return None
    try:
        key = Base64解码(headers.get(prefix + "key", ""))
        supplied = headers.get(prefix + "key-md5", "")
    except ValueError as exc:
        raise ValueError("SSE-C 密钥格式无效") from exc
    expected = base64.b64encode(hashlib.md5(key, usedforsecurity=False).digest()).decode()
    if algorithm != "AES256" or len(key) != 32 or not secrets.compare_digest(expected, supplied):
        raise ValueError("SSE-C 需要 256 位 AES 密钥及匹配的 MD5")
    return key


def 主加密密钥():
    """为内容加密使用独立的用途标识。"""
    return hashlib.sha256(("feathernest-content-encryption-v1:" + settings.AUTH_SECRET_KEY).encode()).digest()


def KMS客户端():
    """通过部署环境的 AWS 凭证连接 KMS。"""
    return boto3.client("kms", region_name=settings.S3_REGION, endpoint_url=settings.S3_KMS_ENDPOINT or None)


def 写入加密配置(request, principal, options):
    """读取显式加密参数或存储桶默认加密规则。"""
    from app.modules.files.s3_auth import S3Error

    try:
        customer = 客户密钥(request.headers)
    except ValueError as exc:
        raise S3Error("InvalidArgument", str(exc)) from exc
    default = principal.space.configuration.get("encryption", {})
    explicit = request.headers.get("x-amz-server-side-encryption")
    if customer is not None:
        if explicit:
            raise S3Error("InvalidRequest", "SSE-C 与服务端托管密钥参数不能同时使用")
        if request.url.scheme != "https":
            raise S3Error("InvalidRequest", "SSE-C 需要 HTTPS")
        encryption = {"algorithm": "SSE-C", "key_md5": base64.b64encode(hashlib.md5(customer, usedforsecurity=False).digest()).decode()}
    else:
        algorithm = explicit or default.get("algorithm")
        if algorithm is None:
            return options
        if algorithm not in {"AES256", "aws:kms"}:
            raise S3Error("InvalidArgument", "服务端加密算法无效")
        encryption = {"algorithm": algorithm}
        if algorithm == "aws:kms":
            key_id = request.headers.get("x-amz-server-side-encryption-aws-kms-key-id", default.get("kms_key_id", "")) or settings.S3_KMS_KEY_ID
            if not key_id:
                raise S3Error("InvalidRequest", "SSE-KMS 需要配置 KMS 密钥 ID")
            encryption["kms_key_id"] = key_id
            encoded = request.headers.get("x-amz-server-side-encryption-context")
            if encoded:
                try:
                    context = json.loads(Base64解码(encoded))
                    if not isinstance(context, dict) or any(not isinstance(value, str) for value in context.values()):
                        raise ValueError()
                    encryption["context"] = context
                except (ValueError, TypeError) as exc:
                    raise S3Error("InvalidArgument", "KMS 加密上下文无效") from exc
    return {**options, "encryption": encryption}


def 设置请求加密上下文(request, options=None, *, source=False):
    """客户密钥只存在于本次请求上下文，不写日志或数据库。"""
    from app.modules.files.s3_auth import S3Error

    try:
        key = 客户密钥(request.headers, "x-amz-copy-source-server-side-encryption-customer-" if source else "x-amz-server-side-encryption-customer-")
    except ValueError as exc:
        raise S3Error("InvalidArgument", str(exc)) from exc
    if key is not None and request.url.scheme != "https":
        raise S3Error("InvalidRequest", "SSE-C 需要 HTTPS")
    return 加密上下文.set({"customer_key": key, "upload": (options or {}).get("encryption")})


def 加密响应头(options):
    """返回允许公开的加密信息。"""
    encryption = options.get("encryption", {})
    algorithm = encryption.get("algorithm")
    if not algorithm:
        return {}
    if algorithm == "SSE-C":
        return {"x-amz-server-side-encryption-customer-algorithm": "AES256", "x-amz-server-side-encryption-customer-key-MD5": encryption["key_md5"]}
    result = {"x-amz-server-side-encryption": algorithm}
    if algorithm == "aws:kms":
        result["x-amz-server-side-encryption-aws-kms-key-id"] = encryption["kms_key_id"]
    return result


def 校验客户读取密钥(options, *, head=False):
    """即使 HEAD 没有读取内容，也验证 SSE-C 凭证。"""
    from app.modules.files.s3_auth import S3Error

    encryption = options.get("encryption", {})
    customer = (加密上下文.get() or {}).get("customer_key")
    if encryption.get("algorithm") == "SSE-C":
        actual = base64.b64encode(hashlib.md5(customer, usedforsecurity=False).digest()).decode() if customer else ""
        if not secrets.compare_digest(actual, encryption.get("key_md5", "")):
            raise S3Error("AccessDenied", "需要提供匹配的 SSE-C 客户密钥", 403)
    elif customer is not None:
        raise S3Error("InvalidRequest", "该对象未使用 SSE-C")


def 加密临时内容(path):
    """为每个对象生成数据密钥，各分块使用独立 nonce 和认证数据。"""
    config = (加密上下文.get() or {}).get("upload")
    if not config:
        return path, False
    key = secrets.token_bytes(32)
    algorithm = config["algorithm"]
    nonce = secrets.token_bytes(12)
    context = config.get("context", {})
    header = {"algorithm": algorithm, "nonce_prefix": base64.b64encode(secrets.token_bytes(4)).decode(), "size": os.path.getsize(path)}
    if algorithm == "aws:kms":
        result = KMS客户端().encrypt(KeyId=config["kms_key_id"], Plaintext=key, EncryptionContext=context)
        header.update({"wrapped_key": base64.b64encode(result["CiphertextBlob"]).decode(), "kms_key_id": result["KeyId"], "context": context})
    else:
        wrapping_key = (加密上下文.get() or {}).get("customer_key") if algorithm == "SSE-C" else 主加密密钥()
        if wrapping_key is None:
            raise ValueError("缺少 SSE-C 密钥")
        wrapped = AESGCM(wrapping_key).encrypt(nonce, key, b"feathernest-s3-envelope-v1")
        header.update({"wrapped_key": base64.b64encode(wrapped).decode(), "wrap_nonce": base64.b64encode(nonce).decode()})
    encoded = json.dumps(header, separators=(",", ":")).encode()
    target = tempfile.NamedTemporaryFile(prefix="s3-encrypted-", delete=False)
    try:
        target.write(加密标记 + struct.pack(">I", len(encoded)) + encoded)
        associated = hashlib.sha256(encoded).digest()
        prefix = Base64解码(header["nonce_prefix"])
        cipher = AESGCM(key)
        counter = 0
        with open(path, "rb") as source:
            while True:
                chunk = source.read(加密块大小)
                sequence = counter.to_bytes(8, "big")
                ciphertext = cipher.encrypt(prefix + sequence, chunk, associated + sequence)
                target.write(struct.pack(">I", len(ciphertext)) + ciphertext)
                counter += 1
                if not chunk:
                    break
        target.close()
        return target.name, True
    except BaseException:
        target.close()
        os.unlink(target.name)
        raise


def 解密对象响应(response, *, offset=0, length=0):
    """在响应返回前解析信封，流式认证分块并提供明文范围。"""
    from app.shared.storage.client import ObjectStream

    def read_exact(size):
        data = bytearray()
        while len(data) < size:
            chunk = response.read(size - len(data))
            if not chunk:
                raise ValueError("加密内容被截断")
            data.extend(chunk)
        return bytes(data)

    try:
        if read_exact(len(加密标记)) != 加密标记:
            raise ValueError("加密对象格式无效")
        size = struct.unpack(">I", read_exact(4))[0]
        if not 1 <= size <= 65536:
            raise ValueError("加密对象头长度无效")
        encoded = read_exact(size)
        header = json.loads(encoded)
        wrapped = Base64解码(header["wrapped_key"])
        if header["algorithm"] == "aws:kms":
            key = KMS客户端().decrypt(CiphertextBlob=wrapped, KeyId=header["kms_key_id"], EncryptionContext=header["context"])["Plaintext"]
        else:
            wrapping = (加密上下文.get() or {}).get("customer_key") if header["algorithm"] == "SSE-C" else 主加密密钥()
            if wrapping is None:
                raise ValueError("需要 SSE-C 客户密钥")
            key = AESGCM(wrapping).decrypt(Base64解码(header["wrap_nonce"]), wrapped, b"feathernest-s3-envelope-v1")
        cipher = AESGCM(key)
        associated = hashlib.sha256(encoded).digest()
        prefix = Base64解码(header["nonce_prefix"])
    except BaseException:
        response.close()
        response.release_conn()
        raise

    def chunks():
        position = 0
        counter = 0
        end = offset + length if length else header["size"]
        try:
            while True:
                encrypted_size = struct.unpack(">I", read_exact(4))[0]
                if not 16 <= encrypted_size <= 加密块大小 + 16:
                    raise ValueError("加密分块长度无效")
                sequence = counter.to_bytes(8, "big")
                chunk = cipher.decrypt(prefix + sequence, read_exact(encrypted_size), associated + sequence)
                counter += 1
                if not chunk:
                    if position != header["size"] or response.read(1):
                        raise ValueError("加密内容长度不匹配")
                    break
                start = max(0, offset - position)
                stop = min(len(chunk), end - position)
                if stop > start:
                    yield chunk[start:stop]
                position += len(chunk)
                if length and position >= end:
                    break
        finally:
            response.close()
            response.release_conn()
    return ObjectStream(chunks=chunks(), content_type=response.headers.get("Content-Type", "application/octet-stream"), content_length=min(length or header["size"], max(0, header["size"] - offset)))
