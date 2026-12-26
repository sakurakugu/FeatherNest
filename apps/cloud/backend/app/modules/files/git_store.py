"""用原生 Git 处理协议与对象。只在数据库事务成功时发布引用，临时裸仓库可随时丢弃。"""

import asyncio
import os
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory

from sqlalchemy import select
from starlette.concurrency import run_in_threadpool

from app.shared.db.session import async_session_factory
from app.shared.kernel.logger import get_logger
from app.shared.storage.client import 获取对象字节
from .errors import FileError
from .git_models import GitChange, GitPack, GitRepository, 主分支

logger = get_logger(__name__)
包上限 = 256 * 1024 * 1024
# 只在当前进程生命周期内缓存已验证的只读包，仓库锁保证同一缓存不被并发构建。
_缓存 = TemporaryDirectory(prefix="feathernest-git-")


def git(path, *args, data=b"", output=subprocess.PIPE):
    """忽略宿主机全局配置、模板和外部 Git 环境变量，所有命令都在临时裸仓库执行。"""
    env = {k: v for k, v in os.environ.items() if not k.upper().startswith("GIT_")}
    env.update(
        GIT_CONFIG_GLOBAL=os.devnull,
        GIT_CONFIG_NOSYSTEM="1",
        GIT_TERMINAL_PROMPT="0",
        GIT_AUTHOR_NAME="栖羽云",
        GIT_AUTHOR_EMAIL="files@localhost",
        GIT_COMMITTER_NAME="栖羽云",
        GIT_COMMITTER_EMAIL="files@localhost",
    )
    try:
        proc = subprocess.run(
            [
                "git",
                "-c",
                "gc.auto=0",
                "-c",
                "receive.denyDeletes=true",
                "-c",
                "receive.denyNonFastForwards=true",
                "-c",
                "receive.fsckObjects=true",
                "-c",
                "receive.maxInputSize=256m",
                "-c",
                "core.protectNTFS=true",
                "-c",
                "core.protectHFS=true",
                *args,
            ],
            cwd=path,
            env=env,
            stdin=None if isinstance(data, bytes) else data,
            input=data if isinstance(data, bytes) else None,
            stdout=output,
            stderr=subprocess.PIPE,
            timeout=180,
        )
    except (OSError, subprocess.TimeoutExpired) as exc:
        logger.exception("Git 命令不可用或超时：%s", args[0])
        raise FileError("Git 服务不可用，请检查服务器 Git 安装和日志", 503) from exc
    if proc.returncode:
        logger.warning("Git 命令失败：%s %r", args[0], proc.stderr[-500:])
        raise FileError("Git 操作失败，请检查仓库内容和服务日志")
    return proc.stdout


def _挂载包(path, cache, checksum, data):
    cache.mkdir(exist_ok=True)
    name = "pack-" + checksum
    pack = cache / (name + ".pack")
    idx = pack.with_suffix(".idx")
    if data is not None:
        pack.write_bytes(data)
        if git(path, "index-pack", str(pack)).strip().decode() != checksum:
            raise FileError("Git 历史包校验失败", 500)
    for file in (pack, idx):
        os.link(file, path / "objects" / "pack" / file.name)


async def 准备仓库(db, repo, path):
    """调用者持有仓库行锁。仅挂载本次事务可见的包，回滚的引用和对象永远不可见。"""
    await run_in_threadpool(
        git,
        path,
        "init",
        "--bare",
        "--quiet",
        "--template=",
        "--initial-branch=main",
        "--object-format=sha1",
    )
    cache = Path(_缓存.name) / str(repo.id)
    for checksum in await db.scalars(select(GitPack.checksum).where(GitPack.repo_id == repo.id)):
        data = None
        if not (cache / f"pack-{checksum}.idx").exists():
            data = await db.scalar(
                select(GitPack.data).where(GitPack.repo_id == repo.id, GitPack.checksum == checksum)
            )
        await run_in_threadpool(_挂载包, path, cache, checksum, data)
    if repo.refs:
        commands = "".join(f"create {ref} {oid}\n" for ref, oid in repo.refs.items())
        await run_in_threadpool(git, path, "update-ref", "--stdin", data=commands.encode())


def 读取引用(path):
    raw = git(path, "for-each-ref", "--format=%(objectname) %(refname)")
    refs = {}
    for row in raw.splitlines():
        oid, ref = row.split(b" ", 1)
        if not ref.startswith((b"refs/heads/", b"refs/tags/")):
            raise FileError("只允许推送分支和标签")
        try:
            refs[ref.decode()] = oid.decode()
        except UnicodeError as exc:
            raise FileError("分支和标签名称必须使用 UTF-8") from exc
    return refs


def _增量包(path, old, new):
    revisions = [*set(new.values()), *("^" + oid for oid in set(old.values()))]
    prefix = path / "incoming"
    checksums = (
        git(
            path,
            "pack-objects",
            "--revs",
            "--max-pack-size=128m",
            str(prefix),
            data=("\n".join(revisions) + "\n").encode(),
        )
        .decode()
        .splitlines()
    )
    return [(checksum, path / f"incoming-{checksum}.pack") for checksum in checksums]


async def 发布引用(db, repo, refs, path):
    """仅允许追加历史；Git 自身检查分支的快进关系，标签只允许新建。"""
    if repo.refs == refs:
        return
    if any(
        ref not in refs or (ref.startswith("refs/tags/") and refs[ref] != oid)
        for ref, oid in repo.refs.items()
    ):
        raise FileError("禁止删除引用或改写已有标签")
    for checksum, pack in await run_in_threadpool(_增量包, path, repo.refs, refs):
        if pack.stat().st_size > 包上限:
            raise FileError("单个 Git 对象超过可归档上限", 413)
        data = await run_in_threadpool(pack.read_bytes)
        if int.from_bytes(data[8:12], "big"):
            db.add(GitPack(repo_id=repo.id, checksum=checksum, data=data))
            await db.flush()
    repo.refs = refs
    await db.flush()
    logger.info("Git 仓库已生成增量：repo=%s main=%s", repo.name, refs.get(主分支))


def _提交变更(path, base, changes):
    """使用原始字节写入对象；先删除后添加，支持文件与目录互换。"""
    stream = path / "changes"
    with stream.open("wb") as out:
        for index, change in enumerate(changes):
            stamp = int(change.created_at.timestamp())
            message = change.message.encode()
            out.write(
                f"commit {主分支}\ncommitter 栖羽云 <files@localhost> {stamp} +0000\ndata {len(message)}\n".encode()
            )
            out.write(message + b"\n")
            if not index and base:
                out.write(f"from {base}\n".encode())
            for name, entry in sorted(change.changes.items(), key=lambda pair: pair[1] is not None):
                quoted = b'"' + name.encode().replace(b'"', b'\\"') + b'"\n'
                if entry is None:
                    out.write(b"D " + quoted)
                else:
                    key, is_executable = entry
                    mode = b"100755" if is_executable else b"100644"
                    body, _ = 获取对象字节(key)
                    out.write(b"M " + mode + b" inline " + quoted + f"data {len(body)}\n".encode())
                    out.write(body + b"\n")
            out.write(b"\n")
        out.write(b"done\n")
    # 从磁盘流式导入，避免把整个笔记库载入内存。
    with stream.open("rb") as source:
        git(path, "fast-import", "--quiet", "--done", data=source)
    stream.unlink()
    return 读取引用(path)


async def 合并待提交(db, repo, path):
    """读写 Git 前同步已提交的目录事务，保留每次覆盖的内容及时间。"""
    while True:
        changes = list(
            await db.scalars(
                select(GitChange)
                .where(GitChange.repo_id == repo.id)
                .order_by(GitChange.id)
                .limit(32)
            )
        )
        if not changes:
            return
        refs = await run_in_threadpool(_提交变更, path, repo.refs.get(主分支), changes)
        logger.debug("Git 变更已导入：repo=%s count=%d", repo.name, len(changes))
        for change in changes:
            await db.delete(change)
        await 发布引用(db, repo, refs, path)


async def 后台归档():
    """每个仓库各自提交，单个存储故障不会影响其他仓库。"""
    while True:
        try:
            async with async_session_factory() as db:
                ids = list(await db.scalars(select(GitChange.repo_id).distinct()))
            for repo_id in ids:
                try:
                    async with async_session_factory() as db, db.begin():
                        repo = await db.scalar(
                            select(GitRepository)
                            .filter_by(id=repo_id)
                            .with_for_update(skip_locked=True)
                        )
                        if repo:
                            with TemporaryDirectory() as tmp:
                                await 准备仓库(db, repo, Path(tmp))
                                await 合并待提交(db, repo, Path(tmp))
                except Exception:
                    logger.exception("文件夹 Git 归档失败，保留队列重试：repo=%s", repo_id)
        except Exception:
            logger.exception("查询 Git 归档任务失败")
        await asyncio.sleep(10)
