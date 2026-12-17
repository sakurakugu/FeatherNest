"""Responses 与 Chat Completions 协议适配。"""

from __future__ import annotations

from collections.abc import AsyncIterator
from dataclasses import dataclass, field
from typing import Any

import httpx
from httpx_sse import aconnect_sse

from app.modules.ai_chat.schemas import AI运行配置


@dataclass
class AI单轮结果:
    """保留下一轮工具调用所需的完整供应商输出。"""

    output: list[dict[str, Any]] = field(default_factory=list)
    tool_calls: list[dict[str, Any]] = field(default_factory=list)
    usage: dict[str, int | None] = field(default_factory=dict)
    finish_reason: str = ""


def 构建供应商请求(
    config: AI运行配置, messages: list[dict[str, Any]], tools: list[dict[str, Any]]
) -> tuple[str, dict[str, Any]]:
    """按协议生成请求，未设置的可选参数交由模型决定。"""
    payload: dict[str, Any] = {"model": config.model, "stream": True, "store": False}
    if config.api_format == "responses":
        payload["input"] = messages
        if config.max_output_tokens is not None:
            payload["max_output_tokens"] = config.max_output_tokens
        if config.reasoning_effort:
            payload["reasoning"] = {"effort": config.reasoning_effort}
        if tools:
            payload["tools"] = [
                {"type": "function", **tool["function"], "strict": False} for tool in tools
            ]
        return f"{config.base_url}/responses", payload
    payload.update(
        messages=messages,
        stream_options={"include_usage": True},
    )
    if config.max_output_tokens is not None:
        payload["max_completion_tokens"] = config.max_output_tokens
    if config.reasoning_effort:
        payload["reasoning_effort"] = config.reasoning_effort
    if tools:
        payload["tools"] = tools
    return f"{config.base_url}/chat/completions", payload


def 提取用量(data: dict[str, Any], api_format: str) -> dict[str, int | None]:
    """统一两种协议的输入、输出、缓存与推理用量。"""
    is_responses = api_format == "responses"
    input_details = (
        data.get("input_tokens_details" if is_responses else "prompt_tokens_details") or {}
    )
    output_details = (
        data.get("output_tokens_details" if is_responses else "completion_tokens_details") or {}
    )
    return {
        "prompt_tokens": data.get("input_tokens" if is_responses else "prompt_tokens"),
        "completion_tokens": data.get("output_tokens" if is_responses else "completion_tokens"),
        "total_tokens": data.get("total_tokens"),
        "cached_tokens": input_details.get("cached_tokens"),
        "reasoning_tokens": output_details.get("reasoning_tokens"),
    }


def 提取供应商错误(data: Any) -> str:
    """从错误响应中提取有限长度的可读信息。"""
    if isinstance(data, dict):
        error = data.get("error", data)
        if isinstance(error, dict):
            return str(error.get("message") or error.get("code") or "模型服务返回错误")[:1000]
        if isinstance(error, str):
            return error[:1000]
    return "模型服务返回了无法解析的错误"


async def 校验供应商响应(response: httpx.Response) -> None:
    """读取 HTTP 错误响应，避免仅显示状态码和地址。"""
    if response.is_error:
        await response.aread()
        try:
            detail = 提取供应商错误(response.json())
        except ValueError:
            detail = "请检查接口地址、密钥与模型权限"
        raise ValueError(f"模型服务 HTTP {response.status_code}，{detail}")


async def 读取供应商流(
    client: httpx.AsyncClient,
    config: AI运行配置,
    secret: str,
    messages: list[dict[str, Any]],
    tools: list[dict[str, Any]],
    result: AI单轮结果,
) -> AsyncIterator[str]:
    """解析完整 SSE 生命周期，并保留工具与推理输出用于续轮。"""
    url, payload = 构建供应商请求(config, messages, tools)
    headers = {"Content-Type": "application/json"}
    if secret:
        headers["Authorization"] = f"Bearer {secret}"
    tool_deltas: dict[int, dict[str, Any]] = {}
    text_parts: list[str] = []
    reasoning_parts: list[str] = []
    completed = False
    async with aconnect_sse(client, "POST", url, json=payload, headers=headers) as source:
        await 校验供应商响应(source.response)
        async for event in source.aiter_sse():
            if event.data == "[DONE]":
                completed = bool(result.finish_reason)
                break
            if not event.data:
                continue
            data = event.json()
            if not isinstance(data, dict):
                raise ValueError("模型服务 SSE 数据必须是 JSON 对象")
            event_type = data.get("type", event.event)
            if data.get("error") or event_type in {"error", "response.failed"}:
                raise ValueError(提取供应商错误(data.get("response", data)))
            if config.api_format == "responses":
                if event_type in {"response.output_text.delta", "response.refusal.delta"}:
                    delta = data.get("delta")
                    if isinstance(delta, str):
                        text_parts.append(delta)
                        yield delta
                elif event_type in {"response.completed", "response.incomplete"}:
                    response = data.get("response") or {}
                    result.output = response.get("output") or []
                    result.tool_calls = [
                        item for item in result.output if item.get("type") == "function_call"
                    ]
                    result.usage = 提取用量(response.get("usage") or {}, config.api_format)
                    result.finish_reason = (
                        (response.get("incomplete_details") or {}).get("reason")
                        or response.get("status")
                        or "completed"
                    )
                    if not text_parts:
                        for item in result.output:
                            for part in item.get("content", []):
                                text = part.get("text") or part.get("refusal")
                                if text:
                                    yield text
                    completed = True
                    break
                continue
            if isinstance(data.get("usage"), dict):
                result.usage = 提取用量(data["usage"], config.api_format)
            choices = data.get("choices") or []
            if not choices:
                continue
            choice = choices[0]
            if choice.get("finish_reason"):
                result.finish_reason = choice["finish_reason"]
            delta = choice.get("delta") or {}
            text = delta.get("content") or delta.get("refusal")
            if isinstance(text, str) and text:
                text_parts.append(text)
                yield text
            if isinstance(delta.get("reasoning_content"), str):
                reasoning_parts.append(delta["reasoning_content"])
            for call in delta.get("tool_calls") or []:
                current = tool_deltas.setdefault(
                    call["index"],
                    {"id": "", "type": "function", "function": {"name": "", "arguments": ""}},
                )
                if call.get("id"):
                    current["id"] = call["id"]
                function = call.get("function") or {}
                for key in ("name", "arguments"):
                    current["function"][key] += function.get(key) or ""
    if not completed:
        raise ValueError("模型事件流意外结束，未收到完成事件")
    if config.api_format == "chat_completions":
        calls = [tool_deltas[index] for index in sorted(tool_deltas)]
        assistant: dict[str, Any] = {"role": "assistant", "content": "".join(text_parts)}
        if reasoning_parts:
            assistant["reasoning_content"] = "".join(reasoning_parts)
        if calls:
            assistant["tool_calls"] = calls
        result.output = [assistant]
        result.tool_calls = [{"call_id": call["id"], **call["function"]} for call in calls]
