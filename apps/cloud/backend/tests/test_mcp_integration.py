"""MCP 接入基础测试。"""

from __future__ import annotations

from datetime import date, datetime, timedelta, timezone
import unittest
from types import SimpleNamespace
from typing import cast
from uuid import uuid4
from unittest.mock import AsyncMock, patch

from fastapi import HTTPException

from app.mcp.registry import 从OpenAI工具名解析, 构建OpenAI工具定义
from app.mcp.runtime import _是否允许调用
from app.mcp.models import MCP操作日志, MCP操作状态
from app.mcp.operation_log import _校验可撤销, _序列化操作日志, 构建撤销截止时间, 撤销操作
from app.mcp.article_content import 定位正文片段, 替换正文片段, 构建正文摘要, 解析Markdown大纲, 计算片段哈希
from app.mcp.tools.stats import _构建活动趋势响应
from app.mcp.tools.articles import _校验最后编辑时间
from app.mcp.tools.files import 校验文件更新时间
from app.mcp.tools.materials import 校验资料更新时间
from app.mcp.tools.media import 校验文娱更新时间
from app.mcp.tools.moments import 校验动态最后编辑时间
from app.modules.auth.credential_models import MCP权限范围
from app.modules.auth.credential_schemas import MCP令牌创建请求
from app.modules.auth.device_models import 设备会话范围, 设备会话类型
from app.modules.auth.device_service import 校验设备权限范围
from app.modules.users.models import 用户


def _测试用户() -> 用户:
    """构造撤销分发测试使用的轻量用户对象。"""
    return cast(用户, SimpleNamespace(id=uuid4()))


def _未来可撤销时间() -> datetime:
    """生成仍处于撤销期限内的截止时间，避免测试随真实时间流逝而失效。"""
    return datetime.now(timezone.utc) + timedelta(days=7)


class MCP接入基础测试(unittest.TestCase):
    """MCP 设备权限和工具定义测试。"""

    def test_mcp_令牌只接受_mcp_scope(self) -> None:
        """MCP 令牌权限范围只支持只读与读写。"""
        from pydantic import ValidationError

        self.assertEqual(MCP令牌创建请求(scope=MCP权限范围.readonly).scope, MCP权限范围.readonly)
        self.assertEqual(MCP令牌创建请求(scope=MCP权限范围.full).scope, MCP权限范围.full)
        with self.assertRaises(ValidationError):
            MCP令牌创建请求(scope="full_client")

    def test_普通设备只接受完整客户端权限(self) -> None:
        """普通设备会话只能使用 full_client。"""
        校验设备权限范围(设备会话类型.desktop, 设备会话范围.full_client)

    def test_openai_工具名会映射回_mcp_工具名(self) -> None:
        """OpenAI 函数名兼容 MCP 点分工具名，合并后的工具名可正常解析。"""
        tools = 构建OpenAI工具定义()
        tool_names = {item["function"]["name"] for item in tools}
        expected_names = {
            "articles__list",
            "articles__get",
            "articles__create",
            "articles__metadata__update",
            "articles__content__replace",
            "articles__content__patch",
            "blogs__list",
            "blogs__publish",
            "blogs__withdraw",
            "files__list",
            "files__search",
            "files__get",
            "files__trash__list",
            "files__manage",
            "materials__list",
            "materials__get",
            "materials__tags__list",
            "materials__create",
            "materials__update",
            "materials__convert",
            "materials__manage",
            "media__list",
            "media__facets__get",
            "media__get",
            "media__create",
            "media__metadata__update",
            "media__manage",
            "moments__list",
            "moments__get",
            "moments__create",
            "moments__update",
            "moments__manage",
            "todos__list",
            "todos__get",
            "todos__create",
            "todos__update",
            "todos__manage",
            "stats__blog__overview",
            "stats__content__overview",
            "stats__activity__trend",
            "operations__list",
            "operations__get",
            "operations__undo",
            "system__status",
        }
        self.assertEqual(tool_names, expected_names)
        self.assertEqual(从OpenAI工具名解析("todos__update"), "todos.update")
        self.assertEqual(从OpenAI工具名解析("articles__get"), "articles.get")
        self.assertEqual(从OpenAI工具名解析("articles__content__patch"), "articles.content.patch")
        self.assertEqual(从OpenAI工具名解析("stats__activity__trend"), "stats.activity.trend")
        self.assertEqual(从OpenAI工具名解析("moments__manage"), "moments.manage")
        self.assertEqual(从OpenAI工具名解析("media__facets__get"), "media.facets.get")
        self.assertEqual(从OpenAI工具名解析("materials__convert"), "materials.convert")
        self.assertEqual(从OpenAI工具名解析("files__manage"), "files.manage")

    def test_工具可按模块和权限过滤(self) -> None:
        """工具注册表支持按启用模块与权限筛选，并拒绝未知模块。"""
        from app.mcp.registry import 列出工具, 规范化模块列表

        self.assertEqual(规范化模块列表(None), None)
        self.assertEqual(规范化模块列表(["todos", "todos", "media"]), ["todos", "media"])
        with self.assertRaises(ValueError):
            规范化模块列表(["unknown"])
        with self.assertRaises(ValueError):
            规范化模块列表([])

        todo_tools = 列出工具(modules=["todos"])
        self.assertTrue(todo_tools)
        self.assertEqual({tool.module for tool in todo_tools}, {"todos"})
        readonly_todo_tools = 列出工具(modules=["todos"], permission="readonly")
        self.assertEqual({tool.name for tool in readonly_todo_tools}, {"todos.list", "todos.get"})

        openai_tools = 构建OpenAI工具定义(permission="readonly", modules=["stats"])
        self.assertEqual(
            {item["function"]["name"] for item in openai_tools},
            {"stats__blog__overview", "stats__content__overview", "stats__activity__trend"},
        )

    def test_stats_工具都是只读权限(self) -> None:
        """统计工具只能作为只读工具注册。"""
        tools = {item["function"]["name"]: item["function"] for item in 构建OpenAI工具定义()}

        self.assertIn("start_date", tools["stats__activity__trend"]["parameters"].get("properties", {}))
        self.assertTrue(_是否允许调用(MCP权限范围.readonly, "readonly"))
        self.assertTrue(_是否允许调用(MCP权限范围.full, "readonly"))
        self.assertFalse(_是否允许调用(MCP权限范围.readonly, "full"))

    def test_stats_活动趋势返回稳定补零结构(self) -> None:
        """活动趋势按日期和模块补零，方便 AI 稳定消费。"""
        article_day = date(2026, 6, 1)
        response = _构建活动趋势响应(
            {"articles": {article_day: 2}},
            start_date=date(2026, 6, 1),
            end_date=date(2026, 6, 2),
            modules=["articles", "todos"],
        )

        self.assertEqual(response["start_date"], "2026-06-01")
        self.assertEqual(response["end_date"], "2026-06-02")
        self.assertEqual(response["totals"], {"articles": 2, "todos": 0})
        self.assertEqual(
            response["days"],
            [
                {"date": "2026-06-01", "counts": {"articles": 2, "todos": 0}},
                {"date": "2026-06-02", "counts": {"articles": 0, "todos": 0}},
            ],
        )

    def test_文章列表和读取工具_schema_不包含正文入参(self) -> None:
        """文章列表和读取工具入参不会要求正文，避免默认泄露正文。"""
        tools = {item["function"]["name"]: item["function"] for item in 构建OpenAI工具定义()}

        list_schema = tools["articles__list"]["parameters"]
        get_schema = tools["articles__get"]["parameters"]

        self.assertNotIn("content", list_schema.get("properties", {}))
        self.assertNotIn("content", get_schema.get("properties", {}))
        self.assertIn("mode", get_schema.get("properties", {}))

    def test_文章列表工具支持多个标签筛选(self) -> None:
        """MCP 文章列表使用 tag_ids 数组，与站内文章列表的筛选能力一致。"""
        tools = {item["function"]["name"]: item["function"] for item in 构建OpenAI工具定义()}
        properties = tools["articles__list"]["parameters"].get("properties", {})

        self.assertNotIn("tag_id", properties)
        tag_ids = properties["tag_ids"]
        array_schema = tag_ids if tag_ids.get("type") == "array" else next(
            option for option in tag_ids.get("anyOf", []) if option.get("type") == "array"
        )
        self.assertEqual(array_schema["items"]["format"], "uuid")

    def test_文章大纲包含片段哈希且不返回正文(self) -> None:
        """Markdown 大纲只返回定位信息和哈希。"""
        content = "# 标题\n正文\n## 小节\n内容\n# 第二章\n结尾\n"

        outline = 解析Markdown大纲(content)

        self.assertEqual(outline[0]["heading_path"], ["标题"])
        self.assertEqual(outline[1]["heading_path"], ["标题", "小节"])
        self.assertIn("hash", outline[0])
        self.assertNotIn("content", outline[0])

    def test_文章片段定位和替换使用_hash_保护(self) -> None:
        """局部替换可按标题定位并计算稳定哈希。"""
        content = "# 标题\n正文\n## 小节\n旧内容\n# 第二章\n结尾\n"
        fragment = 定位正文片段(content, {"type": "heading", "heading_path": ["标题", "小节"]})

        self.assertEqual(fragment.content, "## 小节\n旧内容\n")
        self.assertEqual(计算片段哈希(fragment.content), 计算片段哈希("## 小节\n旧内容\n"))
        self.assertIn("新内容", 替换正文片段(content, fragment, "## 小节\n新内容\n"))

    def test_正文摘要可用于空片段撤销保护(self) -> None:
        """正文摘要包含全文哈希，可保护删除片段后的插回撤销。"""
        content = "# 标题\n正文\n"

        summary = 构建正文摘要(content)

        self.assertEqual(summary["hash"], 计算片段哈希(content))
        self.assertEqual(summary["length"], len(content))

    def test_文章最后编辑时间不一致会拒绝(self) -> None:
        """文章局部写入必须基于最新 last_edited_at。"""
        actual = datetime(2026, 6, 6, 1, 0, tzinfo=timezone.utc)

        with self.assertRaises(HTTPException):
            _校验最后编辑时间(actual, "2026-06-06T01:01:00+00:00")

    def test_动态更新工具要求最后编辑时间(self) -> None:
        """动态更新工具必须携带 last_edited_at 版本校验。"""
        tools = {item["function"]["name"]: item["function"] for item in 构建OpenAI工具定义()}

        update_schema = tools["moments__update"]["parameters"]

        self.assertIn("expected_last_edited_at", update_schema.get("required", []))

    def test_动态最后编辑时间不一致会拒绝(self) -> None:
        """动态普通写入必须基于最新 last_edited_at。"""
        actual = datetime(2026, 6, 6, 1, 0, tzinfo=timezone.utc)

        with self.assertRaises(HTTPException):
            校验动态最后编辑时间(actual, "2026-06-06T01:01:00+00:00")

    def test_文娱更新工具只开放低风险元信息字段(self) -> None:
        """文娱 MCP 更新开放公开可见性但不开放封面、资源和外部来源写入字段。"""
        tools = {item["function"]["name"]: item["function"] for item in 构建OpenAI工具定义()}

        update_schema = tools["media__metadata__update"]["parameters"]
        properties = update_schema.get("properties", {})

        self.assertIn("expected_updated_at", update_schema.get("required", []))
        self.assertIn("title", properties)
        self.assertIn("rating", properties)
        self.assertIn("is_visible", properties)
        self.assertNotIn("primary_cover_asset_id", properties)
        self.assertNotIn("assets", properties)
        self.assertNotIn("external_sources", properties)

    def test_文娱创建工具复用创建_schema(self) -> None:
        """文娱 MCP 创建工具复用手动创建字段。"""
        tools = {item["function"]["name"]: item["function"] for item in 构建OpenAI工具定义()}

        create_schema = tools["media__create"]["parameters"]
        properties = create_schema.get("properties", {})

        self.assertIn("title", create_schema.get("required", []))
        self.assertIn("media_type", create_schema.get("required", []))
        self.assertIn("status", create_schema.get("required", []))
        self.assertIn("summary", properties)
        self.assertIn("is_visible", properties)

    def test_文娱聚合工具包含筛选维度参数(self) -> None:
        """文娱聚合工具支持按类型读取标签统计并限制创作者数量。"""
        tools = {item["function"]["name"]: item["function"] for item in 构建OpenAI工具定义()}

        facets_schema = tools["media__facets__get"]["parameters"]
        properties = facets_schema.get("properties", {})

        self.assertIn("media_type", properties)
        self.assertIn("creator_keyword", properties)
        self.assertIn("creator_limit", properties)

    def test_文娱更新时间不一致会拒绝(self) -> None:
        """文娱元信息写入必须基于最新 updated_at。"""
        actual = datetime(2026, 6, 6, 1, 0, tzinfo=timezone.utc)

        with self.assertRaises(HTTPException):
            校验文娱更新时间(actual, "2026-06-06T01:01:00+00:00")

    def test_资料库更新工具要求更新时间且支持附件关系(self) -> None:
        """资料库 MCP 更新必须携带 updated_at，并可快照恢复标签和附件关系。"""
        tools = {item["function"]["name"]: item["function"] for item in 构建OpenAI工具定义()}

        update_schema = tools["materials__update"]["parameters"]
        properties = update_schema.get("properties", {})

        self.assertIn("expected_updated_at", update_schema.get("required", []))
        self.assertIn("title", properties)
        self.assertIn("content_text", properties)
        self.assertIn("note", properties)
        self.assertIn("status", properties)
        self.assertIn("tags", properties)
        self.assertIn("assets", properties)

    def test_资料库更新时间不一致会拒绝(self) -> None:
        """资料库写入必须基于最新 updated_at。"""
        actual = datetime(2026, 6, 6, 1, 0, tzinfo=timezone.utc)

        with self.assertRaises(HTTPException):
            校验资料更新时间(actual, "2026-06-06T01:01:00+00:00")

    def test_资料库标签和转换工具_schema_可发现(self) -> None:
        """资料库 MCP 支持查看标签并通过统一转换工具转为资料、文章或待办。"""
        tools = {item["function"]["name"]: item["function"] for item in 构建OpenAI工具定义()}

        tags_schema = tools["materials__tags__list"]["parameters"]
        convert_schema = tools["materials__convert"]["parameters"]
        properties = convert_schema.get("properties", {})

        self.assertIn("is_deleted", tags_schema.get("properties", {}))
        self.assertIn("material_id", convert_schema.get("required", []))
        self.assertEqual(properties["target"]["enum"], ["material", "article", "todo"])
        self.assertIn("include_assets", properties)
        self.assertIn("tag_names", properties)
        self.assertIn("category_id", properties)
        self.assertIn("importance", properties)
        self.assertIn("urgency", properties)
        self.assertIn("tags", properties)
        manage_properties = tools["materials__manage"]["parameters"]["properties"]
        self.assertIn("action", manage_properties)
        self.assertIn("material_id", manage_properties)

    def test_文件写工具只开放普通文件整理字段(self) -> None:
        """文件 MCP 写入统一走整理工具，且只开放普通文件整理字段。"""
        tools = {item["function"]["name"]: item["function"] for item in 构建OpenAI工具定义()}

        metadata_schema = tools["files__get"]["parameters"]
        manage_schema = tools["files__manage"]["parameters"]
        manage_properties = manage_schema.get("properties", {})
        trash_schema = tools["files__trash__list"]["parameters"]

        self.assertIn("purpose", metadata_schema.get("properties", {}))
        self.assertEqual(manage_schema.get("required", []), ["action"])
        self.assertEqual(
            manage_properties["action"]["enum"],
            ["create_folder", "rename", "move", "delete", "restore"],
        )
        self.assertIn("expected_updated_at", manage_properties)
        self.assertIn("parent_id", manage_properties)
        self.assertNotIn("content", manage_properties)
        self.assertEqual(trash_schema.get("additionalProperties"), False)

    def test_文件更新时间不一致会拒绝(self) -> None:
        """文件整理写入必须基于最新 updated_at。"""
        actual = datetime(2026, 6, 6, 1, 0, tzinfo=timezone.utc)

        with self.assertRaises(HTTPException):
            校验文件更新时间(actual, "2026-06-06T01:01:00+00:00")

    def test_撤销截止时间只给可撤销操作(self) -> None:
        """只有可撤销操作会生成撤销截止时间。"""
        now = datetime(2026, 6, 6, 1, 0, tzinfo=timezone.utc)
        self.assertIsNone(构建撤销截止时间(undoable=False, now=now))
        self.assertEqual(构建撤销截止时间(undoable=True, now=now), now + timedelta(days=7))

    def test_操作日志序列化隐藏详情(self) -> None:
        """最近操作列表不返回完整快照。"""
        operation = MCP操作日志(
            id=uuid4(),
            tool_name="todos.create",
            status=MCP操作状态.success,
            target_type="todo",
            target_id=str(uuid4()),
            duration_ms=12,
            is_undoable=True,
            undoable_until=_未来可撤销时间(),
            created_at=datetime(2026, 6, 6, 1, 0, tzinfo=timezone.utc),
            updated_at=datetime(2026, 6, 6, 1, 0, tzinfo=timezone.utc),
        )

        data = _序列化操作日志(operation, include_detail=False)

        self.assertTrue(data["undoable"])
        self.assertEqual(data["target"]["type"], "todo")
        self.assertNotIn("before", data)

    def test_已撤销操作不能再次撤销(self) -> None:
        """已撤销操作不能重复撤销。"""
        operation = MCP操作日志(
            tool_name="todos.create",
            status=MCP操作状态.undone,
            is_undoable=True,
            duration_ms=1,
            undone_at=datetime(2026, 6, 6, 1, 0, tzinfo=timezone.utc),
        )

        with self.assertRaises(HTTPException):
            _校验可撤销(operation)

    def test_撤销期限内的成功操作允许撤销(self) -> None:
        """撤销窗口内的成功操作通过可撤销校验。"""
        operation = MCP操作日志(
            id=uuid4(),
            tool_name="todos.create",
            status=MCP操作状态.success,
            target_type="todo",
            target_id=str(uuid4()),
            duration_ms=1,
            is_undoable=True,
            undoable_until=_未来可撤销时间(),
        )

        _校验可撤销(operation)

    def test_超过撤销期限的操作不能撤销(self) -> None:
        """撤销窗口过期的操作必须被拒绝，不能变成永久可撤销。"""
        operation = MCP操作日志(
            id=uuid4(),
            tool_name="todos.create",
            status=MCP操作状态.success,
            target_type="todo",
            target_id=str(uuid4()),
            duration_ms=1,
            is_undoable=True,
            undoable_until=datetime.now(timezone.utc) - timedelta(seconds=1),
        )

        with self.assertRaises(HTTPException) as captured:
            _校验可撤销(operation)

        self.assertEqual(captured.exception.status_code, 400)
        self.assertEqual(captured.exception.detail, "该操作已超过撤销期限")


class MCP模块配置测试(unittest.TestCase):
    """MCP 模块启用在 AI 配置与令牌请求中的校验测试。"""

    def test_ai配置可限制启用工具模块(self) -> None:
        """AI 运行配置支持全部模块与指定模块两种模式，并拒绝未知模块。"""
        from pydantic import ValidationError

        from app.modules.ai_chat.schemas import AI运行配置

        default = AI运行配置()
        self.assertIsNone(default.tool_modules)
        restricted = AI运行配置(tool_modules=["todos", "articles", "todos"])
        self.assertEqual(restricted.tool_modules, ["todos", "articles"])
        with self.assertRaises(ValidationError):
            AI运行配置(tool_modules=["unknown"])
        with self.assertRaises(ValidationError):
            AI运行配置(tool_modules=[])

        token_request = MCP令牌创建请求(mcp_modules=["todos"])
        self.assertEqual(token_request.mcp_modules, ["todos"])
        with self.assertRaises(ValidationError):
            MCP令牌创建请求(mcp_modules=["unknown"])


class MCP动态撤销测试(unittest.IsolatedAsyncioTestCase):
    """MCP 动态撤销分发测试。"""

    async def test_动态更新撤销会调用快照恢复(self) -> None:
        """moments.update 撤销走服务端定义的快照恢复处理器。"""
        operation_id = str(uuid4())
        target_id = str(uuid4())
        user = _测试用户()
        operation = MCP操作日志(
            id=uuid4(),
            tool_name="moments.update",
            status=MCP操作状态.success,
            target_type="moment",
            target_id=target_id,
            before_json={"title": "旧标题", "content": "旧内容", "is_published": True},
            duration_ms=1,
            is_undoable=True,
            undoable_until=_未来可撤销时间(),
        )
        db = AsyncMock()
        db.add = lambda _value: None

        with (
            patch("app.mcp.operation_log._获取操作或404", AsyncMock(return_value=operation)),
            patch("app.mcp.operation_log._按快照恢复动态", AsyncMock()) as restore_mock,
        ):
            result = await 撤销操作(db, user, operation_id=operation_id, device_session=None)

        restore_mock.assert_awaited_once_with(db, user, target_id, operation.before_json)
        self.assertEqual(result["summary"], "已撤销动态更新")
        self.assertEqual(result["target"]["type"], "moment")


class MCP待办撤销测试(unittest.IsolatedAsyncioTestCase):
    """MCP 待办合并工具撤销分发测试。"""

    async def test_待办完成动作撤销会取消完成记录(self) -> None:
        """todos.update(action=complete) 撤销走取消完成服务。"""
        operation_id = str(uuid4())
        target_id = str(uuid4())
        user = _测试用户()
        operation = MCP操作日志(
            id=uuid4(),
            tool_name="todos.update",
            status=MCP操作状态.success,
            target_type="todo",
            target_id=target_id,
            args_json={"action": "complete", "todo_id": target_id, "occurred_on": "2026-06-06"},
            duration_ms=1,
            is_undoable=True,
            undoable_until=_未来可撤销时间(),
        )
        db = AsyncMock()
        db.add = lambda _value: None

        with (
            patch("app.mcp.operation_log._获取操作或404", AsyncMock(return_value=operation)),
            patch("app.mcp.operation_log.取消完成待办", AsyncMock()) as uncomplete_mock,
        ):
            result = await 撤销操作(db, user, operation_id=operation_id, device_session=None)

        uncomplete_mock.assert_awaited_once()
        self.assertEqual(uncomplete_mock.call_args.kwargs["occurred_on"].isoformat(), "2026-06-06")
        self.assertEqual(result["summary"], "已撤销待办完成")
        self.assertEqual(result["target"]["type"], "todo")


class MCP文娱撤销测试(unittest.IsolatedAsyncioTestCase):
    """MCP 文娱撤销分发测试。"""

    async def test_文娱创建撤销会软删除新建文娱(self) -> None:
        """media.create 撤销只软删除新建条目。"""
        operation_id = str(uuid4())
        target_id = str(uuid4())
        user = _测试用户()
        operation = MCP操作日志(
            id=uuid4(),
            tool_name="media.create",
            status=MCP操作状态.success,
            target_type="media",
            target_id=target_id,
            duration_ms=1,
            is_undoable=True,
            undoable_until=_未来可撤销时间(),
        )
        db = AsyncMock()
        db.add = lambda _value: None

        with (
            patch("app.mcp.operation_log._获取操作或404", AsyncMock(return_value=operation)),
            patch("app.mcp.operation_log.删除文娱", AsyncMock()) as delete_mock,
        ):
            result = await 撤销操作(db, user, operation_id=operation_id, device_session=None)

        delete_mock.assert_awaited_once_with(db, user, target_id, permanent=False)
        self.assertEqual(result["summary"], "已撤销文娱创建")
        self.assertEqual(result["target"]["type"], "media")

    async def test_文娱元信息更新撤销会调用文娱更新服务(self) -> None:
        """media.metadata.update 撤销走服务端定义的元信息快照。"""
        operation_id = str(uuid4())
        target_id = str(uuid4())
        user = _测试用户()
        operation = MCP操作日志(
            id=uuid4(),
            tool_name="media.metadata.update",
            status=MCP操作状态.success,
            target_type="media",
            target_id=target_id,
            before_json={"title": "旧标题", "status": "planned", "rating": 8, "tags": ["旧标签"]},
            duration_ms=1,
            is_undoable=True,
            undoable_until=_未来可撤销时间(),
        )
        db = AsyncMock()
        db.add = lambda _value: None

        with (
            patch("app.mcp.operation_log._获取操作或404", AsyncMock(return_value=operation)),
            patch("app.mcp.operation_log.更新文娱", AsyncMock()) as update_mock,
        ):
            result = await 撤销操作(db, user, operation_id=operation_id, device_session=None)

        update_mock.assert_awaited_once()
        self.assertEqual(update_mock.call_args.args[2], target_id)
        self.assertEqual(result["summary"], "已撤销文娱元信息更新")
        self.assertEqual(result["target"]["type"], "media")

    async def test_文娱删除撤销会恢复文娱(self) -> None:
        """media.delete 撤销只恢复软删除条目。"""
        operation_id = str(uuid4())
        target_id = str(uuid4())
        user = _测试用户()
        operation = MCP操作日志(
            id=uuid4(),
            tool_name="media.manage",
            status=MCP操作状态.success,
            target_type="media",
            target_id=target_id,
            args_json={"action": "delete", "media_id": target_id},
            duration_ms=1,
            is_undoable=True,
            undoable_until=_未来可撤销时间(),
        )
        db = AsyncMock()
        db.add = lambda _value: None

        with (
            patch("app.mcp.operation_log._获取操作或404", AsyncMock(return_value=operation)),
            patch("app.mcp.operation_log.恢复文娱", AsyncMock()) as restore_mock,
        ):
            result = await 撤销操作(db, user, operation_id=operation_id, device_session=None)

        restore_mock.assert_awaited_once_with(db, user, target_id)
        self.assertEqual(result["summary"], "已撤销文娱删除")
        self.assertEqual(result["target"]["type"], "media")

    async def test_文娱恢复撤销会再次软删除(self) -> None:
        """media.restore 撤销只执行软删除。"""
        operation_id = str(uuid4())
        target_id = str(uuid4())
        user = _测试用户()
        operation = MCP操作日志(
            id=uuid4(),
            tool_name="media.manage",
            status=MCP操作状态.success,
            target_type="media",
            target_id=target_id,
            args_json={"action": "restore", "media_id": target_id},
            duration_ms=1,
            is_undoable=True,
            undoable_until=_未来可撤销时间(),
        )
        db = AsyncMock()
        db.add = lambda _value: None

        with (
            patch("app.mcp.operation_log._获取操作或404", AsyncMock(return_value=operation)),
            patch("app.mcp.operation_log.删除文娱", AsyncMock()) as delete_mock,
        ):
            result = await 撤销操作(db, user, operation_id=operation_id, device_session=None)

        delete_mock.assert_awaited_once_with(db, user, target_id, permanent=False)
        self.assertEqual(result["summary"], "已撤销文娱恢复")
        self.assertEqual(result["target"]["type"], "media")


class MCP资料库撤销测试(unittest.IsolatedAsyncioTestCase):
    """MCP 资料库撤销分发测试。"""

    async def test_资料库更新撤销会调用资料更新服务(self) -> None:
        """materials.update 撤销走服务端定义的标签和附件关系快照。"""
        operation_id = str(uuid4())
        target_id = str(uuid4())
        user = _测试用户()
        operation = MCP操作日志(
            id=uuid4(),
            tool_name="materials.update",
            status=MCP操作状态.success,
            target_type="material",
            target_id=target_id,
            before_json={"title": "旧标题", "status": "active", "tags": ["旧标签"], "assets": []},
            duration_ms=1,
            is_undoable=True,
            undoable_until=_未来可撤销时间(),
        )
        db = AsyncMock()
        db.add = lambda _value: None

        with (
            patch("app.mcp.operation_log._获取操作或404", AsyncMock(return_value=operation)),
            patch("app.mcp.operation_log.更新资料", AsyncMock()) as update_mock,
        ):
            result = await 撤销操作(db, user, operation_id=operation_id, device_session=None)

        update_mock.assert_awaited_once()
        self.assertEqual(update_mock.call_args.args[2], target_id)
        self.assertEqual(result["summary"], "已撤销资料更新")
        self.assertEqual(result["target"]["type"], "material")

    async def test_资料库删除撤销会恢复资料(self) -> None:
        """materials.delete 撤销只恢复软删除资料。"""
        operation_id = str(uuid4())
        target_id = str(uuid4())
        user = _测试用户()
        operation = MCP操作日志(
            id=uuid4(),
            tool_name="materials.manage",
            status=MCP操作状态.success,
            target_type="material",
            target_id=target_id,
            args_json={"action": "delete", "material_id": target_id},
            duration_ms=1,
            is_undoable=True,
            undoable_until=_未来可撤销时间(),
        )
        db = AsyncMock()
        db.add = lambda _value: None

        with (
            patch("app.mcp.operation_log._获取操作或404", AsyncMock(return_value=operation)),
            patch("app.mcp.operation_log.恢复资料", AsyncMock()) as restore_mock,
        ):
            result = await 撤销操作(db, user, operation_id=operation_id, device_session=None)

        restore_mock.assert_awaited_once_with(db, user, target_id)
        self.assertEqual(result["summary"], "已撤销资料删除")
        self.assertEqual(result["target"]["type"], "material")

    async def test_资料转文章撤销会软删除新文章(self) -> None:
        """materials.convert.to_article 撤销会删除新建文章。"""
        operation_id = str(uuid4())
        target_id = str(uuid4())
        user = _测试用户()
        operation = MCP操作日志(
            id=uuid4(),
            tool_name="materials.convert",
            status=MCP操作状态.success,
            target_type="article",
            target_id=target_id,
            args_json={"target": "article", "material_id": str(uuid4())},
            duration_ms=1,
            is_undoable=True,
            undoable_until=_未来可撤销时间(),
        )
        db = AsyncMock()
        db.add = lambda _value: None

        with (
            patch("app.mcp.operation_log._获取操作或404", AsyncMock(return_value=operation)),
            patch("app.mcp.operation_log.删除文章", AsyncMock()) as delete_mock,
        ):
            result = await 撤销操作(db, user, operation_id=operation_id, device_session=None)

        delete_mock.assert_awaited_once_with(db, target_id, user, permanent=False)
        self.assertEqual(result["summary"], "已撤销资料转文章")
        self.assertEqual(result["target"]["type"], "article")

    async def test_资料转待办撤销会软删除新待办(self) -> None:
        """materials.convert.to_todo 撤销会删除新建待办。"""
        operation_id = str(uuid4())
        target_id = str(uuid4())
        user = _测试用户()
        operation = MCP操作日志(
            id=uuid4(),
            tool_name="materials.convert",
            status=MCP操作状态.success,
            target_type="todo",
            target_id=target_id,
            args_json={"target": "todo", "material_id": str(uuid4())},
            duration_ms=1,
            is_undoable=True,
            undoable_until=_未来可撤销时间(),
        )
        db = AsyncMock()
        db.add = lambda _value: None

        with (
            patch("app.mcp.operation_log._获取操作或404", AsyncMock(return_value=operation)),
            patch("app.mcp.operation_log.delete_todo", AsyncMock()) as delete_mock,
        ):
            result = await 撤销操作(db, user, operation_id=operation_id, device_session=None)

        delete_mock.assert_awaited_once_with(db, user, target_id, permanent=False)
        self.assertEqual(result["summary"], "已撤销资料转待办")
        self.assertEqual(result["target"]["type"], "todo")


class MCP文件撤销测试(unittest.IsolatedAsyncioTestCase):
    """MCP 文件撤销分发测试。"""

    async def test_文件重命名撤销会恢复原文件名(self) -> None:
        """files.file.rename 撤销走普通文件重命名服务。"""
        operation_id = str(uuid4())
        target_id = str(uuid4())
        user = _测试用户()
        operation = MCP操作日志(
            id=uuid4(),
            tool_name="files.manage",
            status=MCP操作状态.success,
            target_type="file",
            target_id=target_id,
            args_json={"action": "rename", "kind": "file", "target_id": target_id},
            before_json={"original_name": "旧文件名.txt"},
            duration_ms=1,
            is_undoable=True,
            undoable_until=_未来可撤销时间(),
        )
        db = AsyncMock()
        db.add = lambda _value: None

        with (
            patch("app.mcp.operation_log._获取操作或404", AsyncMock(return_value=operation)),
            patch("app.mcp.operation_log.重命名文件", AsyncMock()) as rename_mock,
        ):
            result = await 撤销操作(db, user, operation_id=operation_id, device_session=None)

        rename_mock.assert_awaited_once()
        self.assertEqual(rename_mock.call_args.kwargs["original_name"], "旧文件名.txt")
        self.assertEqual(result["summary"], "已撤销文件重命名")
        self.assertEqual(result["target"]["type"], "file")

    async def test_文件夹删除撤销会恢复文件夹(self) -> None:
        """files.folder.delete 撤销走文件夹恢复服务。"""
        operation_id = str(uuid4())
        target_id = str(uuid4())
        user = _测试用户()
        operation = MCP操作日志(
            id=uuid4(),
            tool_name="files.manage",
            status=MCP操作状态.success,
            target_type="file_folder",
            target_id=target_id,
            args_json={"action": "delete", "kind": "folder", "target_id": target_id},
            duration_ms=1,
            is_undoable=True,
            undoable_until=_未来可撤销时间(),
        )
        db = AsyncMock()
        db.add = lambda _value: None

        with (
            patch("app.mcp.operation_log._获取操作或404", AsyncMock(return_value=operation)),
            patch("app.mcp.operation_log.恢复回收站文件夹", AsyncMock()) as restore_mock,
        ):
            result = await 撤销操作(db, user, operation_id=operation_id, device_session=None)

        restore_mock.assert_awaited_once()
        self.assertEqual(result["summary"], "已撤销文件夹删除")
        self.assertEqual(result["target"]["type"], "file_folder")


if __name__ == "__main__":
    unittest.main()
