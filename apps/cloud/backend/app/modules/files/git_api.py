"""目录 Git 管理和标准 Smart HTTP 访问。"""

import gzip
import hashlib
from io import BytesIO
import zlib
from pathlib import Path
import secrets
from tempfile import TemporaryDirectory
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import BaseModel, Field
from sqlalchemy import func, select, update
from sqlalchemy.ext.asyncio import AsyncSession
from starlette.concurrency import run_in_threadpool

from app.modules.users.models import 用户
from app.shared.auth.basic import Basic用户名, 解析Basic认证
from app.shared.auth.deps import 获取当前用户
from app.shared.db.session import get_db
from app.shared.db.timestamps import utcnow
from app.shared.kernel.logger import get_logger
from .credential_activity import 记录凭证访问
from .folders import get_folder_or_404, 列出用户文件夹, 构建文件夹完整路径
from .git_models import GitChange, GitCredential, GitRepository, 主分支, 登记目录变更
from .git_store import git, 准备仓库, 包上限, 合并待提交
from .git_sync import 接收推送, 文件树, 选取文件版本
from .locking import 锁定文件事务
from .s3_auth import S3Error

logger = get_logger(__name__)
router = APIRouter(
    prefix="/files/protocols/git", tags=["files"], dependencies=[Depends(获取当前用户)]
)
http_router = APIRouter(prefix="/git", include_in_schema=False)
Git认证域 = 'Basic realm="FeatherNest Git", charset="UTF-8"'


class GitCreate(BaseModel):
    name: str = Field(pattern=r"^[A-Za-z0-9][A-Za-z0-9_-]{0,62}$")
    root_folder_id: UUID


class GitTokenCreate(BaseModel):
    label: Basic用户名
    read_only: bool = False


class GitRevision(BaseModel):
    commit: str = Field(pattern="^[0-9a-f]{40}$")
    file: str | None = Field(default=None, min_length=1)


class GitRestore(GitRevision):
    head: str = Field(pattern="^[0-9a-f]{40}$")


def 吊销仓库令牌(repo_id: UUID):
    """统一保留单个吊销和停用仓库时的凭证历史。"""
    return (
        update(GitCredential)
        .where(GitCredential.repo_id == repo_id, GitCredential.revoked_at.is_(None))
        .values(revoked_at=utcnow())
    )


async def 锁定仓库(db, repo_id):
    repo = await db.scalar(select(GitRepository).filter_by(id=repo_id).with_for_update())
    if not repo:
        raise HTTPException(404, "仓库不存在")
    return repo


@router.get("")
async def 仓库列表(db: AsyncSession = Depends(get_db), user: 用户 = Depends(获取当前用户)):
    folders = {f.id: f for f in await 列出用户文件夹(db, user)}
    tokens = list(await db.scalars(
        select(GitCredential).where(GitCredential.revoked_at.is_(None)).order_by(GitCredential.created_at)
    ))
    pending = dict(
        (
            await db.execute(select(GitChange.repo_id, func.count()).group_by(GitChange.repo_id))
        ).all()
    )
    return [
        dict(
            id=r.id,
            name=r.name,
            root_folder_id=r.root_folder_id,
            enabled=r.enabled,
            path=构建文件夹完整路径(folders, folders[r.root_folder_id])
            if r.root_folder_id in folders
            else None,
            url=f"/git/{r.name}.git",
            head=r.refs.get(主分支),
            pending=pending.get(r.id, 0),
            tokens=[
                dict(id=t.id, label=t.label.strip(), read_only=t.read_only)
                for t in tokens
                if t.repo_id == r.id
            ],
        )
        for r in await db.scalars(select(GitRepository).order_by(GitRepository.created_at))
    ]


@router.post("", status_code=201)
async def 创建仓库(
    body: GitCreate, db: AsyncSession = Depends(get_db), user: 用户 = Depends(获取当前用户)
):
    await 锁定文件事务(db)
    await get_folder_or_404(db, user, body.root_folder_id)
    if await db.scalar(
        select(GitRepository.id).where(
            (func.lower(GitRepository.name) == body.name.lower())
            | (GitRepository.root_folder_id == body.root_folder_id)
        )
    ):
        raise HTTPException(409, "仓库名称已存在（不区分大小写）或文件夹已绑定")
    repo = GitRepository(name=body.name, root_folder_id=body.root_folder_id)
    db.add(repo)
    await db.flush()
    await db.run_sync(登记目录变更, repo, 首次备份=True)
    with TemporaryDirectory() as tmp:
        await 准备仓库(db, repo, Path(tmp))
        await 合并待提交(db, repo, Path(tmp))
    await db.commit()
    logger.info("已启用目录 Git 仓库：repo=%s folder=%s", repo.name, repo.root_folder_id)
    return repo.id


@router.put("/{repo_id}/enabled", status_code=204)
async def 设置仓库状态(repo_id: UUID, enabled: bool, db: AsyncSession = Depends(get_db)):
    await 锁定文件事务(db)
    repo = await 锁定仓库(db, repo_id)
    repo.enabled = enabled
    if enabled:
        await db.run_sync(登记目录变更, repo)
    else:
        await db.execute(吊销仓库令牌(repo_id))
    await db.commit()
    logger.info("已更新 Git 映射：repo=%s enabled=%s", repo.name, enabled)


@router.post("/{repo_id}/tokens", status_code=201)
async def 生成令牌(repo_id: UUID, body: GitTokenCreate, db: AsyncSession = Depends(get_db)):
    repo = await 锁定仓库(db, repo_id)
    if not repo.enabled:
        raise HTTPException(409, "请先启用仓库")
    # 在仓库锁内判重，使用与登录相同的 Unicode 大小写规则。
    labels = await db.scalars(
        select(GitCredential.label).where(GitCredential.repo_id == repo.id, GitCredential.revoked_at.is_(None))
    )
    if any(label.strip().casefold() == body.label.casefold() for label in labels):
        raise HTTPException(409, "该仓库已使用此 Git 用户名（不区分大小写）")
    value = "fng_" + secrets.token_urlsafe(32)
    token = GitCredential(
        repo_id=repo.id,
        label=body.label,
        read_only=body.read_only,
        digest=hashlib.sha256(value.encode()).hexdigest(),
    )
    db.add(token)
    await db.commit()
    logger.info("已生成 Git 仓库令牌：repo=%s id=%s", repo.name, token.id)
    return Response(
        value, media_type="text/plain", status_code=201, headers={"Cache-Control": "no-store"}
    )


@router.delete("/{repo_id}/tokens/{token_id}", status_code=204)
async def 吊销令牌(repo_id: UUID, token_id: UUID, db: AsyncSession = Depends(get_db)):
    await 锁定仓库(db, repo_id)
    await db.execute(吊销仓库令牌(repo_id).where(GitCredential.id == token_id))
    await db.commit()
    logger.info("已吊销 Git 仓库令牌：repo=%s id=%s", repo_id, token_id)


@router.get("/{repo_id}/history")
async def 读取历史(repo_id: UUID, db: AsyncSession = Depends(get_db)):
    repo = await 锁定仓库(db, repo_id)
    with TemporaryDirectory() as tmp:
        path = Path(tmp)
        await 准备仓库(db, repo, path)
        await 合并待提交(db, repo, path)
        if not repo.refs.get(主分支):
            return []
        raw = await run_in_threadpool(
            git, path, "log", "--first-parent", "-50", "--format=%H%x00%aI%x00%an%x00%s", 主分支
        )
    await db.commit()
    return [
        dict(zip(("oid", "date", "author", "message"), row.split("\0", 3)))
        for row in raw.decode(errors="replace").split("\n")
        if row
    ]


@router.get("/{repo_id}/bundle")
async def 导出历史(repo_id: UUID, db: AsyncSession = Depends(get_db)):
    repo = await 锁定仓库(db, repo_id)
    with TemporaryDirectory() as tmp:
        path = Path(tmp)
        await 准备仓库(db, repo, path)
        await 合并待提交(db, repo, path)
        if not repo.refs:
            raise HTTPException(409, "空仓库没有可导出的历史")
        data = await run_in_threadpool(git, path, "bundle", "create", "-", "--all")
    await db.commit()
    return Response(
        data,
        media_type="application/octet-stream",
        headers={
            "Content-Disposition": f'attachment; filename="{repo.name}.bundle"',
            "Cache-Control": "no-store",
        },
    )


@router.post("/{repo_id}/changes")
async def 查看差异(repo_id: UUID, body: GitRevision, db: AsyncSession = Depends(get_db)):
    """比较提交和第一父提交。每次仅预览一个文件，页面不执行文件内容。"""
    repo = await 锁定仓库(db, repo_id)
    with TemporaryDirectory() as tmp:
        path = Path(tmp)
        await 准备仓库(db, repo, path)
        await run_in_threadpool(git, path, "merge-base", "--is-ancestor", body.commit, 主分支)
        parents = (
            (await run_in_threadpool(git, path, "rev-list", "--parents", "-n1", body.commit))
            .decode()
            .split()
        )
        parent = parents[1] if len(parents) > 1 else None
        before = await run_in_threadpool(文件树, path, parent)
        after = await run_in_threadpool(文件树, path, body.commit)
        if body.file is None:
            return [
                {
                    "name": name,
                    "status": "新增"
                    if name not in before
                    else "删除"
                    if name not in after
                    else "修改",
                    "version": body.commit if name in after else parent,
                }
                for name in sorted(before.keys() | after.keys())
                if before.get(name) != after.get(name)
            ]
        name = body.file
        if before.get(name) == after.get(name):
            raise HTTPException(404, "提交中没有该文件的变化")
        if max(tree[name].size for tree in (before, after) if name in tree) > 512 * 1024:
            return "文件超过 512 KiB，请克隆仓库查看差异。"
        commits = [parent, body.commit] if parent else ["--root", body.commit]
        patch = await run_in_threadpool(
            git,
            path,
            "--literal-pathspecs",
            "-c",
            "core.quotePath=false",
            "diff-tree",
            "-p",
            "-r",
            "--no-commit-id",
            "--no-ext-diff",
            "--no-textconv",
            "--no-renames",
            *commits,
            "--",
            name,
        )
        return patch[:65536].decode(errors="replace") + (
            "\n… 差异已截断" if len(patch) > 65536 else ""
        )


@router.post("/{repo_id}/restore", status_code=204)
async def 恢复历史(
    repo_id: UUID,
    body: GitRestore,
    db: AsyncSession = Depends(get_db),
    user: 用户 = Depends(获取当前用户),
):
    await 锁定文件事务(db)
    repo = await 锁定仓库(db, repo_id)
    with TemporaryDirectory() as tmp:
        path = Path(tmp)
        await 准备仓库(db, repo, path)
        await 合并待提交(db, repo, path)
        if not repo.enabled or repo.refs.get(主分支) != body.head:
            raise HTTPException(409, "仓库已停用或目录有更新，请刷新历史再恢复")
        await run_in_threadpool(git, path, "merge-base", "--is-ancestor", body.commit, body.head)
        tree = body.commit + "^{tree}"
        if body.file is not None:
            tree = await run_in_threadpool(选取文件版本, path, body.head, body.commit, body.file)
        oid = await run_in_threadpool(
            git,
            path,
            "commit-tree",
            tree,
            "-p",
            body.head,
            "-m",
            f"恢复: {body.file or '整个目录'}（{body.commit[:12]}）",
        )
        await run_in_threadpool(git, path, "update-ref", 主分支, oid.strip().decode(), body.head)
        await 安全写入(db, repo, path, user)
    await db.commit()
    logger.info("已恢复 Git 目录：repo=%s commit=%s", repo.name, body.commit)


async def 安全写入(db, repo, path, user):
    try:
        await 接收推送(db, repo, path, user)
    except S3Error as exc:
        raise HTTPException(exc.status_code, str(exc)) from exc


async def 认证仓库(db, name, auth, write, *, lock=False):
    if auth and all(auth):
        username, password = auth
        stmt = (
            select(GitRepository, GitCredential)
            .join(GitCredential, GitCredential.repo_id == GitRepository.id)
            .where(
                GitRepository.enabled,
                GitCredential.revoked_at.is_(None),
                func.lower(GitRepository.name) == name.lower(),
                GitCredential.digest == hashlib.sha256(password.encode()).hexdigest(),
            )
        )
        if lock:
            stmt = stmt.with_for_update().execution_options(populate_existing=True)
        result = (await db.execute(stmt)).first()
        if result and username.casefold() == result[1].label.strip().casefold():
            if write and result[1].read_only:
                raise HTTPException(403, "该令牌只允许读取")
            return result
        logger.warning("Git 仓库认证失败，请核对用户名和令牌：repo=%s", name)
    raise HTTPException(
        401, "请使用令牌名称作为用户名、仓库令牌作为密码", headers={"WWW-Authenticate": Git认证域}
    )


async def 读取请求(request):
    data = bytearray()
    async for chunk in request.stream():
        if len(data) + len(chunk) > 包上限:
            raise HTTPException(413, "Git 请求超过 256 MiB")
        data.extend(chunk)
    encoding = request.headers.get("content-encoding", "identity")
    if encoding == "gzip":
        try:
            with gzip.GzipFile(fileobj=BytesIO(data)) as source:
                data = source.read(包上限 + 1)
        except (EOFError, OSError, zlib.error) as exc:
            raise HTTPException(400, "无效的压缩请求") from exc
        if len(data) > 包上限:
            raise HTTPException(413, "Git 请求解压后超过 256 MiB")
    elif encoding != "identity":
        raise HTTPException(415, "不支持的压缩格式")
    return bytes(data)


@http_router.get("/{name}.git/info/refs")
@http_router.post("/{name}.git/{rpc}")
async def 智能协议(
    name: str,
    request: Request,
    rpc: str | None = None,
    db: AsyncSession = Depends(get_db),
):
    """仅开放 Git 原生无状态 RPC，禁用静态对象访问。协议 v0 兼容浅克隆和移动端。"""
    advertise = request.method == "GET"
    service = request.query_params.get("service") if advertise else rpc
    if service not in ("git-upload-pack", "git-receive-pack"):
        raise HTTPException(404)
    write = service == "git-receive-pack"
    auth = 解析Basic认证(request.headers.get("authorization"))
    await 认证仓库(db, name, auth, write)
    if not advertise and request.headers.get("content-type") != f"application/x-{service}-request":
        raise HTTPException(415)
    body = b"" if advertise else await 读取请求(request)
    if write and not advertise:
        await 锁定文件事务(db)
    repo, credential = await 认证仓库(db, name, auth, write, lock=True)
    记录凭证访问(credential, request)
    with TemporaryDirectory() as tmp:
        path = Path(tmp)
        await 准备仓库(db, repo, path)
        await 合并待提交(db, repo, path)
        args = [service[4:], "--stateless-rpc"]
        if advertise:
            args.append("--advertise-refs")
        output = await run_in_threadpool(git, path, *args, ".", data=body)
        if advertise:
            line = f"# service={service}\n".encode()
            output = f"{len(line) + 4:04x}".encode() + line + b"0000" + output
        elif write:
            await 安全写入(db, repo, path, await db.scalar(select(用户)))
    await db.commit()
    if write and not advertise:
        logger.info("Git 推送处理完成：repo=%s main=%s", name, repo.refs.get(主分支))
    kind = "advertisement" if advertise else "result"
    return Response(
        output, media_type=f"application/x-{service}-{kind}", headers={"Cache-Control": "no-store"}
    )
