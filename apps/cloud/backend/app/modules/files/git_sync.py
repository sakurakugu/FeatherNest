"""把主分支的变化投影到统一文件服务，分支和标签不改变目录。"""

from pathlib import Path
from typing import NamedTuple

from starlette.concurrency import run_in_threadpool

from app.shared.kernel.logger import get_logger
from .errors import FileError
from .filesystem import 保存文件内容, 文件入口, 校验资源名称, 确保路径目录
from .git_models import 主分支, 单文件限制, 构建清单, 校验片段, 读取目录
from .git_store import git, 读取引用, 发布引用
from .locking import 校验节点写权限
from .models import File, FileFolder
from .trash import 移入回收站文件夹子树, 移入回收站文件记录

logger = get_logger(__name__)


class Git文件(NamedTuple):
    oid: bytes
    size: int
    is_executable: bool


def 文件树(path, oid):
    files = {}
    if oid is None:
        return files
    for row in git(path, "ls-tree", "-rlz", oid).split(b"\0"):
        if not row:
            continue
        meta, name = row.split(b"\t", 1)
        mode, kind, obj, size = meta.split()
        if kind != b"blob" or mode not in (b"100644", b"100755"):
            raise FileError("映射的主分支仅支持普通文件，不支持符号链接与子模块")
        if int(size) > 单文件限制:
            raise FileError("Git 主分支单文件不能超过 100 MiB", 413)
        try:
            name = name.decode()
        except UnicodeError as exc:
            raise FileError("文件名必须使用 UTF-8") from exc
        for part in name.split("/"):
            校验资源名称(part)
            校验片段(part)
        files[name] = Git文件(obj, int(size), mode == b"100755")
    return files


def 选取文件版本(path, head, commit, filename):
    """从当前树替换单个条目，禁止单文件恢复隐式删除其他路径。"""
    files = 文件树(path, head)
    if any(other.startswith(filename + "/") or filename.startswith(other + "/") for other in files):
        raise FileError("该路径存在文件与目录冲突，请先移走冲突项")
    if filename not in 文件树(path, commit):
        raise FileError("该版本中找不到需要恢复的文件")
    git(path, "read-tree", head)
    entry = git(path, "--literal-pathspecs", "ls-tree", "-z", commit, "--", filename)
    git(path, "update-index", "-z", "--index-info", data=entry)
    return git(path, "write-tree").strip().decode()


def _导出内容(path, changes):
    """批量读取原始 Git 对象，不检出工作区，不执行属性过滤器。"""
    dest = path / "blobs"
    request = b"".join(entry.oid + b"\n" for entry in changes.values())
    with dest.open("wb") as stream:
        git(path, "cat-file", "--batch", data=request, output=stream)
    return dest


def _提取文件(source, target, oid, size):
    if source.readline().split() != [oid, b"blob", str(size).encode()]:
        raise FileError("Git 对象读取失败")
    with target.open("wb") as out:
        while size:
            chunk = source.read(min(size, 1024 * 1024))
            if not chunk:
                raise FileError("Git 对象不完整")
            out.write(chunk)
            size -= len(chunk)
    if source.read(1) != b"\n":
        raise FileError("Git 对象长度不匹配")


async def 接收推送(db, repo, path: Path, user):
    refs = await run_in_threadpool(读取引用, path)
    old, new = repo.refs.get(主分支), refs.get(主分支)
    if old == new:
        await 发布引用(db, repo, refs, path)
        return
    before = await run_in_threadpool(文件树, path, old)
    after = await run_in_threadpool(文件树, path, new)
    changes = {}
    mode_changes = {}
    for name, entry in after.items():
        previous = before.get(name)
        if previous is None or previous.oid != entry.oid:
            changes[name] = entry
        elif previous.is_executable != entry.is_executable:
            mode_changes[name] = entry.is_executable
    if sum(entry.size for entry in changes.values()) > 512 * 1024 * 1024:
        raise FileError("一次推送展开的文件超过 512 MiB，请分批推送", 413)
    files, folders = await db.run_sync(读取目录, repo.root_folder_id)
    if 构建清单(files) != repo.manifest or before.keys() != files.keys():
        raise FileError("目录已有其他修改，请先拉取最新历史")
    await 发布引用(db, repo, refs, path)
    scope = 文件入口(folder=await db.get(FileFolder, repo.root_folder_id), exposed=False)
    for name in before.keys() - after.keys():
        await 移入回收站文件记录(db, user, files[name].node_id, commit=False)
    # 单独切换可执行位不重写内容，也不改变对象元数据或产生 S3 内容版本。
    for name, is_executable in mode_changes.items():
        record = await db.get(File, files[name].node_id)
        await 校验节点写权限(db, record.parent_id, record.name)
        record.is_executable = is_executable
    if mode_changes:
        logger.info("Git 同步文件可执行位：repo=%s count=%d", repo.name, len(mode_changes))
    await db.flush()
    # Git 不跟踪空目录，仅在文件替换同名目录时移除原目录。
    for name in changes.keys() & folders.keys():
        await 移入回收站文件夹子树(db, user, folders[name], commit=False)
    await db.flush()
    if changes:
        dest = await run_in_threadpool(_导出内容, path, changes)
        with dest.open("rb") as source:
            for name, entry in changes.items():
                *segments, filename = name.split("/")
                parent = await 确保路径目录(db, tuple(segments), 根=scope)
                temp = path / "upload"
                await run_in_threadpool(_提取文件, source, temp, entry.oid, entry.size)
                await 保存文件内容(
                    db,
                    user,
                    parent_id=parent,
                    name=filename,
                    mime_type=None,
                    temp_path=str(temp),
                    size=entry.size,
                    is_executable=entry.is_executable,
                    commit=False,
                )
    files, _ = await db.run_sync(读取目录, repo.root_folder_id)
    if files.keys() != after.keys() or any(
        files[name].is_executable != entry.is_executable for name, entry in after.items()
    ):
        raise FileError("Git 主分支和文件目录不一致")
    # 已经有原始作者和提交，避免事务监听器再生成一次提交。
    repo.manifest = 构建清单(files)
