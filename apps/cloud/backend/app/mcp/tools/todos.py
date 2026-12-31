"""待办相关 MCP 工具。"""

from __future__ import annotations

from datetime import date
from typing import Any, Literal

from fastapi import HTTPException
from pydantic import BaseModel, Field

from app.mcp.context import MCP调用上下文
from app.mcp.registry import MCP工具定义, 注册工具
from app.modules.todos.schemas import TodoCreate, TodoRead, TodoUpdate
from app.modules.todos.service import (
    complete_todo,
    create_todo,
    delete_todo,
    get_todo_or_404,
    list_todos,
    restore_todo,
    update_todo,
    _local_today,
    _获取最近完成日,
    获取已删待办或404,
    取消完成待办,
)


class 待办列表参数(BaseModel):
    """待办列表查询参数。"""

    status: str | None = Field(default=None, description="状态筛选：todo 或 done")
    tag: str | None = Field(default=None, description="标签筛选")
    is_deleted: bool = Field(default=False, description="是否查询回收站")
    is_pinned: bool | None = Field(default=None, description="是否只查询置顶")
    sort_by: str = Field(default="is_pinned", description="排序字段")
    sort_desc: bool = Field(default=True, description="是否倒序")


class 待办ID参数(BaseModel):
    """单个待办 ID 参数。"""

    todo_id: str = Field(description="待办 ID")


class 待办更新参数(TodoUpdate):
    """待办更新、完成或取消完成参数。"""

    action: Literal["update", "complete", "uncomplete"] = Field(
        default="update", description="操作类型：update 普通更新，complete 完成，uncomplete 取消完成"
    )
    todo_id: str = Field(description="待办 ID")
    occurred_on: date | None = Field(
        default=None, description="完成或取消完成的本地日期，格式 YYYY-MM-DD，仅 complete/uncomplete 使用"
    )


class 待办管理参数(BaseModel):
    """待办回收站操作参数。"""

    action: Literal["delete", "restore"] = Field(description="delete 移入回收站，restore 从回收站恢复")
    todo_id: str = Field(description="待办 ID")


def _待办读取(todo: Any) -> dict[str, Any]:
    """将待办 ORM 对象转为稳定 JSON。"""
    return TodoRead.model_validate(todo).model_dump(mode="json")


def _获取MCP会话(context: MCP调用上下文):
    """获取当前 MCP 运行时数据库会话。"""
    if context.db is None:
        raise RuntimeError("MCP 工具缺少数据库会话")
    return context.db


async def todos_list(args: dict[str, Any], context: MCP调用上下文) -> dict[str, Any]:
    """查询当前用户待办。"""
    body = 待办列表参数.model_validate(args)
    db = _获取MCP会话(context)
    todos = await list_todos(
        db,
        context.user,
        status=body.status,
        tag=body.tag,
        is_deleted=body.is_deleted,
        is_pinned=body.is_pinned,
        sort_by=body.sort_by,
        sort_desc=body.sort_desc,
    )
    return {"items": [_待办读取(todo) for todo in todos], "total": len(todos)}


async def todos_get(args: dict[str, Any], context: MCP调用上下文) -> dict[str, Any]:
    """读取单个待办详情。"""
    body = 待办ID参数.model_validate(args)
    db = _获取MCP会话(context)
    todo = await get_todo_or_404(db, context.user, body.todo_id)
    return _待办读取(todo)


async def todos_create(args: dict[str, Any], context: MCP调用上下文) -> dict[str, Any]:
    """创建待办。"""
    body = TodoCreate.model_validate(args)
    db = _获取MCP会话(context)
    todo = await create_todo(db, context.user, body)
    after = _待办读取(todo)
    return {
        "summary": f"已创建待办：{todo.title}",
        "target": {"type": "todo", "id": str(todo.id)},
        "undoable": True,
        "undo_tool_name": "todos.manage",
        "after": after,
        "data": after,
    }


async def todos_update(args: dict[str, Any], context: MCP调用上下文) -> dict[str, Any]:
    """统一处理待办普通更新、完成与取消完成。"""
    body = 待办更新参数.model_validate(args)
    db = _获取MCP会话(context)

    if body.action != "update":
        extra_fields = body.model_fields_set - {"action", "todo_id", "occurred_on"}
        if extra_fields:
            raise HTTPException(400, "完成或取消完成只接受 todo_id 与 occurred_on")
        return await _处理待办完成动作(body, context, args)

    if body.occurred_on is not None:
        raise HTTPException(400, "occurred_on 仅用于 complete 或 uncomplete")
    provided = body.model_dump(include=set(TodoUpdate.model_fields), exclude_unset=True)
    update_body = TodoUpdate.model_validate(provided)
    before_todo = await get_todo_or_404(db, context.user, body.todo_id)
    before = _待办读取(before_todo)
    todo = await update_todo(db, context.user, body.todo_id, update_body)
    after = _待办读取(todo)
    return {
        "summary": f"已更新待办：{todo.title}",
        "target": {"type": "todo", "id": str(todo.id)},
        "undoable": True,
        "undo_tool_name": "todos.update",
        "before": before,
        "after": after,
        "data": after,
    }


async def _处理待办完成动作(
    body: 待办更新参数, context: MCP调用上下文, args: dict[str, Any]
) -> dict[str, Any]:
    """处理待办的完成与取消完成。"""
    db = _获取MCP会话(context)
    before_todo = await get_todo_or_404(db, context.user, body.todo_id)
    before = _待办读取(before_todo)

    actual_occurred_on: date | None
    if body.action == "complete":
        actual_occurred_on = body.occurred_on or _local_today()
        args["occurred_on"] = actual_occurred_on.isoformat()
        todo = await complete_todo(db, context.user, body.todo_id, occurred_on=actual_occurred_on)
        after = _待办读取(todo)
        undoable = before != after or body.occurred_on is not None
        return {
            "summary": f"已完成待办：{todo.title}",
            "target": {"type": "todo", "id": str(todo.id)},
            "undoable": undoable,
            "undo_tool_name": "todos.update",
            "before": before,
            "after": after,
            "data": after,
        }

    actual_occurred_on = body.occurred_on or await _获取最近完成日(db, todo_id=before_todo.id)
    args["occurred_on"] = actual_occurred_on.isoformat() if actual_occurred_on else None
    todo = await 取消完成待办(db, context.user, body.todo_id, occurred_on=actual_occurred_on)
    after = _待办读取(todo)
    undoable = actual_occurred_on is not None
    return {
        "summary": f"已撤销待办完成：{todo.title}",
        "target": {"type": "todo", "id": str(todo.id)},
        "undoable": undoable,
        "undo_tool_name": "todos.update",
        "before": before,
        "after": after,
        "data": after,
    }


async def todos_manage(args: dict[str, Any], context: MCP调用上下文) -> dict[str, Any]:
    """统一处理待办移入回收站与恢复。"""
    body = 待办管理参数.model_validate(args)
    db = _获取MCP会话(context)
    if body.action == "delete":
        todo = await get_todo_or_404(db, context.user, body.todo_id)
        title = todo.title
        target_id = str(todo.id)
        before = _待办读取(todo)
        await delete_todo(db, context.user, body.todo_id, permanent=False)
        deleted_todo = await 获取已删待办或404(db, context.user, body.todo_id)
        return {
            "summary": f"已移入回收站：{title}",
            "target": {"type": "todo", "id": target_id},
            "undoable": True,
            "undo_tool_name": "todos.manage",
            "before": before,
            "after": _待办读取(deleted_todo),
        }
    before_todo = await 获取已删待办或404(db, context.user, body.todo_id)
    before = _待办读取(before_todo)
    todo = await restore_todo(db, context.user, body.todo_id)
    after = _待办读取(todo)
    return {
        "summary": f"已恢复待办：{todo.title}",
        "target": {"type": "todo", "id": str(todo.id)},
        "undoable": True,
        "undo_tool_name": "todos.manage",
        "before": before,
        "after": after,
        "data": after,
    }


注册工具(
    MCP工具定义(
        name="todos.list",
        module="todos",
        description="查询当前用户的待办列表。",
        input_schema=待办列表参数.model_json_schema(),
        permission="readonly",
        handler=todos_list,
    )
)
注册工具(
    MCP工具定义(
        name="todos.get",
        module="todos",
        description="读取当前用户的一条待办详情。",
        input_schema=待办ID参数.model_json_schema(),
        permission="readonly",
        handler=todos_get,
    )
)
注册工具(
    MCP工具定义(
        name="todos.create",
        module="todos",
        description="创建待办。reminders 可指定多次提醒，省略时跟随全局截止提醒，空数组关闭。",
        input_schema=TodoCreate.model_json_schema(),
        permission="full",
        handler=todos_create,
    )
)
注册工具(
    MCP工具定义(
        name="todos.update",
        module="todos",
        description="更新当前用户待办：action=update 更新字段和提醒规则；action=complete 完成待办；action=uncomplete 撤销完成记录。complete/uncomplete 可指定 occurred_on，且只接受 todo_id 与该参数。",
        input_schema=待办更新参数.model_json_schema(),
        permission="full",
        handler=todos_update,
    )
)
注册工具(
    MCP工具定义(
        name="todos.manage",
        module="todos",
        description="管理待办回收站：action=delete 移入回收站，action=restore 从回收站恢复，不执行永久删除。",
        input_schema=待办管理参数.model_json_schema(),
        permission="full",
        handler=todos_manage,
    )
)
