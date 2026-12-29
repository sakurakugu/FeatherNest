# WebDAV 同步

项目内置 WebDAV 服务，供支持 WebDAV 的客户端（如 Obsidian Remotely Save、rclone、RaiDrive、系统文件管理器）同步文件。通过 WebDAV 上传的内容直接保存到现有「文件」模块中，会和后台「文件」页面共用同一套文件夹、文件和回收站。

## 入口地址

| 环境 | 地址 |
| --- | --- |
| 生产（独立子域，推荐） | `https://dav.sakurakugu.com/` |
| 生产（主域路径） | `https://www.sakurakugu.com/dav/` |
| 本地开发（后端直连） | `http://localhost:8000/dav/` |
| 本地开发（前端代理） | `http://localhost:5173/dav/` |

`dav.sakurakugu.com` 由 Caddy 转发到后端的 `/dav`，并通过 `X-Forwarded-Prefix: /` 让返回的 href 保持客户端可见路径；独立子域需要 DNS 解析到部署服务器并放行 443 端口。

`api.sakurakugu.com` 虽然也能转发 `/dav`，但该站点保留 12MB 请求体限制，不适合大文件同步，请优先使用 `dav.sakurakugu.com` 或主域 `/dav/`。

## 连接方式

1. 打开后台「文件」页面的「协议访问」弹窗，切到「WebDAV 同步」标签（与 S3 连接在同一弹窗中管理）。
2. 填写一个 WebDAV 用户名，选择一个入口文件夹并选择路径方式，点击「生成访问密码」，复制只显示一次的访问密码。
3. 在 WebDAV 客户端中填写：
   - 服务器地址：使用凭证列表中该用户显示的「地址」（见下方路径方式说明），也可以使用上表中的地址
   - 方式一（推荐）：用户名填写创建时填写的 WebDAV 用户名，密码填写刚才生成的专用访问密码
   - 方式二：用户名填写当前账号名，密码填写当前账号的登录密码（可访问全部文件）
4. 每个 WebDAV 用户名只能访问自己绑定的入口文件夹，不同用户名可使用相同或不同的入口文件夹，互不越界。
5. 凭证生成后可以在列表中点击「编辑」修改入口文件夹和路径方式，不会改变用户名与访问密码；也可以点击「复制地址」直接复制该凭证对应的完整地址。

### 路径方式

| 路径方式 | 根目录下的表现 | 客户端地址示例 |
| --- | --- | --- |
| 不暴露入口文件夹（默认） | 入口文件夹直接作为 WebDAV 根目录，文件直接平铺在 `/` 下 | `https://dav.sakurakugu.com/` 或 `https://www.sakurakugu.com/dav/` |
| 暴露入口文件夹 | 根目录下先显示一层入口文件夹，如 `/备份与同步/xxx` | `https://dav.sakurakugu.com/备份与同步/` |

- 不暴露入口文件夹时，客户端看到的就是入口文件夹内部，根目录下不会再出现入口文件夹名称这一层；访问范围仍然被限制在入口文件夹内。
- 暴露入口文件夹时，不能在 WebDAV 中删除、移动或复制入口文件夹本身，只能在后台调整。
- FlClash 这类只填写一个地址、不会先列目录的客户端，需要在地址里带上入口文件夹（或使用默认的「不暴露入口文件夹」方式），否则它拼出的 `/FlClash` 会因父目录不存在而返回 409。

专用访问密码保存在独立的 WebDAV 凭证表（`credentials_webdav`）中，默认有效期 10 年，可通过 `AUTH_WEBDAV_EXPIRE_DAYS` 调整。在「账号与安全」的访问凭证列表或「文件」页面「协议访问」的 WebDAV 面板中吊销后，使用该密码的客户端会立即失效。

使用登录密码登录 WebDAV 时，连续失败 10 次会触发 10 分钟的频率限制；改用专用访问密码可以避免客户端长期保存登录密码，也能单独吊销而不影响网站登录。

## 数据映射

- WebDAV 根目录对应后台「文件」的根目录。
- 目录与文件共用 `file_nodes`，文件内容信息保存在 `file_blobs`，仅暴露 `purpose=file` 的普通文件。
- WebDAV `DELETE` 与后台删除一致，移入回收站并保留 30 天，不做物理删除；需要彻底删除请到后台回收站操作。
- `PUT` 原样保存上传字节，不经过后台图片转 AVIF 的处理流程，避免同步文件被改写。
- 名称区分大小写，同级文件与文件夹共用名称约束，`a.txt` 与 `A.txt` 可同时存在。

## 协议能力

支持的方法：`OPTIONS`、`GET`、`HEAD`、`PROPFIND`、`PROPPATCH`、`PUT`、`DELETE`、`MKCOL`、`COPY`、`MOVE`、`LOCK`、`UNLOCK`。

浏览器直接 `GET` 目录地址时会返回简单的 HTML 文件列表，方便在浏览器中浏览和下载文件；WebDAV 客户端列目录仍使用 `PROPFIND`。

- `PROPFIND` 支持 `Depth: 0 / 1 / infinity`。
- `GET` 支持 `Range`、`ETag`、`If-None-Match`、`If-Modified-Since`。
- 写入支持 `If-Match`、`If-None-Match`、`If-Unmodified-Since` 条件校验。
- `COPY` / `MOVE` 支持 `Destination` 和 `Overwrite`，文件夹复制支持递归（`Depth: 0` 只复制空目录）。
- 写锁为单进程内存锁，匹配当前 `uvicorn --workers 1` 部署；如果以后改为多 worker，需要把锁迁移到 Redis。
- 单文件上传上限默认 5 GiB，通过 `FILE_MAX_UPLOAD_BYTES` 调整，`file_blobs.size` 使用 `BigInteger`。

## 部署清单

- 数据库执行迁移：本地 `python tools/1.启动项目.py --cloud --db-upgrade`，生产 `python tools/1.启动项目.py --cloud --prod --db-upgrade`。
- 生产部署需要重新构建后端镜像并重载 Caddy（Caddyfile 已新增 `/dav` 路径和 `dav.sakurakugu.com` 站点）。
- 本地生产形态验证（`nginx.local.conf`）已增加 `/dav` 转发与 `client_max_body_size 5g`。
- 本地 Vite 开发代理已在 `configs/frontend/vite-shared.ts` 中代理 `/dav`。

## 限制

- 仍是单拥有者系统，WebDAV 的「多用户」通过专用访问密码模拟：每个 WebDAV 用户名绑定一个入口文件夹，只能访问该文件夹子树；主账号登录密码不绑定入口文件夹，可访问全部文件。
- 入口文件夹本身不能在 WebDAV 中删除、移动或复制（无论是否暴露入口文件夹），只能在后台调整；如果在后台删除入口文件夹，对应 WebDAV 用户会认证失败。
- 修改入口文件夹或路径方式后，客户端使用的地址可能变化（特别是暴露入口文件夹时的地址带有文件夹名），需要重新复制凭证地址并更新客户端配置。
- 回收站内已删除文件不会在 WebDAV 中出现；与回收站中已删除文件夹同名的路径可直接重新创建，恢复回收站时需先在后台处理重名冲突。
- `PROPPATCH` 会返回 403，不支持修改 WebDAV 扩展属性。
