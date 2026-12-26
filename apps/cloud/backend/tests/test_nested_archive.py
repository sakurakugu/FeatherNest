"""验证从嵌套目录下载时，文件与空目录都相对于选定的根。"""

import io
import unittest
from unittest.mock import patch
from uuid import uuid4
from zipfile import ZipFile

from app.shared.db import model_registry  # noqa: F401
from app.modules.files.archive import (
    ArchiveEntry,
    构建常规文件归档路径,
    构建归档字节,
    构建归档根名称映射,
    收集子孙文件夹ID,
)
from app.modules.files.models import File, FileFolder


class 目录归档测试(unittest.TestCase):
    def test_下载嵌套笔记库不带选中目录以上的路径(self):
        parent = FileFolder(id=uuid4(), name="备份")
        root = FileFolder(id=uuid4(), parent_id=parent.id, name="Notes")
        child = FileFolder(id=uuid4(), parent_id=root.id, name="文档")
        empty = FileFolder(id=uuid4(), parent_id=child.id, name="空目录")
        folders = {folder.id: folder for folder in (parent, root, child, empty)}
        roots = 构建归档根名称映射([root])
        args = dict(
            folder_map=folders,
            descendant_folder_ids=收集子孙文件夹ID(folders, {root.id}),
            archive_root_name_map=roots,
        )
        entries = [
            ArchiveEntry(uuid4(), "测试.md", "key", 构建常规文件归档路径(File(folder_id=f.id), **args))
            for f in (root, child)
        ]
        with patch("app.modules.files.archive.获取对象字节", return_value=(b"note", "text/plain")):
            data = 构建归档字节(selected_root_folders=[root], archive_entries=entries, **args)
        with ZipFile(io.BytesIO(data)) as archive:
            self.assertCountEqual(
                archive.namelist(),
                ["Notes/", "Notes/文档/", "Notes/文档/空目录/", "Notes/测试.md", "Notes/文档/测试.md"],
            )
