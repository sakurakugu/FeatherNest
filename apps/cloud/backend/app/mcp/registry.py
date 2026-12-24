"""MCP 工具注册表。"""

from __future__ import annotations

from collections.abc import Awaitable, Callable, Iterable
from dataclasses import dataclass
import importlib
from typing import Any, Literal

from app.mcp.context import MCP调用上下文

MCP工具权限 = Literal["readonly", "full"]
MCP工具处理器 = Callable[[dict[str, Any], MCP调用上下文], Awaitable[dict[str, Any]]]


@dataclass(frozen=True, slots=True)
class MCP模块定义:
    """MCP 工具模块定义。"""

    id: str
    name: str
    description: str


MCP模块列表: tuple[MCP模块定义, ...] = (
    MCP模块定义("articles", "文章", "文章列表、读取、创建、元信息与正文读写"),
    MCP模块定义("blogs", "博客发布", "查看博客发布快照、发布与撤下"),
    MCP模块定义("files", "文件", "资源管理器、搜索、元信息与文件整理"),
    MCP模块定义("materials", "资料库", "资料条目、标签、转换与回收站"),
    MCP模块定义("media", "文娱", "文娱条目、筛选聚合与回收站"),
    MCP模块定义("moments", "动态", "动态列表、读取、创建更新与回收站"),
    MCP模块定义("todos", "待办", "待办列表、创建更新、完成记录与回收站"),
    MCP模块定义("stats", "统计", "博客与内容统计、活动趋势"),
    MCP模块定义("operations", "操作记录", "最近 MCP 操作查询与撤销"),
    MCP模块定义("system", "系统", "云端系统状态快照"),
)
MCP模块索引: dict[str, MCP模块定义] = {item.id: item for item in MCP模块列表}
MCP模块ID集合: frozenset[str] = frozenset(MCP模块索引)


def 列出工具模块() -> list[MCP模块定义]:
    """列出可供启用的 MCP 工具模块。"""
    return list(MCP模块列表)


def 规范化模块列表(modules: Iterable[str] | None) -> list[str] | None:
    """规范化模块 ID 列表；None 表示启用全部模块。"""
    if modules is None:
        return None
    result = list(dict.fromkeys(modules))
    invalid = [item for item in result if item not in MCP模块ID集合]
    if invalid:
        raise ValueError(f"未知的 MCP 模块：{', '.join(invalid)}")
    if not result:
        raise ValueError("至少选择一个 MCP 模块，或留空表示启用全部模块")
    return result


@dataclass(frozen=True, slots=True)
class MCP工具定义:
    """MCP 工具定义。"""

    name: str
    module: str
    description: str
    input_schema: dict[str, Any]
    permission: MCP工具权限
    handler: MCP工具处理器


工具注册表: dict[str, MCP工具定义] = {}
_工具已加载 = False


def _确保工具已加载() -> None:
    """确保工具模块已经完成注册。"""
    global _工具已加载
    if _工具已加载:
        return
    importlib.import_module("app.mcp.tools")
    _工具已加载 = True


def 注册工具(tool: MCP工具定义) -> None:
    """注册单个 MCP 工具。"""
    if tool.module not in MCP模块ID集合:
        raise ValueError(f"未定义的 MCP 模块：{tool.module}")
    工具注册表[tool.name] = tool


def 列出工具(
    *,
    permission: MCP工具权限 | None = None,
    modules: Iterable[str] | None = None,
) -> list[MCP工具定义]:
    """列出所有 MCP 工具，可按权限和模块过滤。"""
    _确保工具已加载()
    module_filter = frozenset(modules) if modules is not None else None
    return [
        tool
        for tool in 工具注册表.values()
        if (permission is None or tool.permission == permission)
        and (module_filter is None or tool.module in module_filter)
    ]


def 获取工具(name: str) -> MCP工具定义:
    """按名称获取 MCP 工具。"""
    _确保工具已加载()
    return 工具注册表[name]


def 构建OpenAI工具定义(
    *,
    permission: MCP工具权限 | None = None,
    modules: Iterable[str] | None = None,
) -> list[dict[str, Any]]:
    """构建 OpenAI 工具定义，并按需筛选权限与模块。"""
    return [
        {
            "type": "function",
            "function": {
                "name": tool.name.replace(".", "__"),
                "description": tool.description,
                "parameters": tool.input_schema,
            },
        }
        for tool in 列出工具(permission=permission, modules=modules)
    ]


def 从OpenAI工具名解析(name: str) -> str:
    """将 OpenAI 函数名还原为 MCP 工具名。"""
    return name.replace("__", ".")
