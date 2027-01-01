# 栖羽 FeatherNest

个人使用的多端系统，当前包含云端站点、手机端应用、桌面端应用、共享前端包、云端后端和开发辅助脚本。主要能力包括博客展示、后台管理、待办、文章、文件、账单、收藏、动态、文娱数据、系统统计、WebDAV 同步，以及后续 AI 与 MCP 工具接入。

## 技术栈

- 后端：FastAPI、SQLAlchemy async、Alembic、PostgreSQL、Redis、MinIO
- 前端：Vue 3、TypeScript、Vite、Pinia、Vue Router、UnoCSS、Element Plus（逐步剔除）
- 桌面端：Electron
- 手机端：React Native + Expo（Android）
- 部署：Docker Compose、Caddy
- 质量检查：Node 使用 `npm run lint && npm run typecheck`，Python 使用 `ruff` 和 `mypy`

## 快速开始

```bash
git clone git@github.com:sakurakugu/FeatherNest.git
cd FeatherNest
```

安装 Node workspace 依赖：

```bash
npm install
```

启动云端开发环境，默认会启动 Docker 依赖、后端热更新、云端前端热更新，并自动执行数据库迁移：

```bash
python ./tools/1.启动项目.py --cloud --start
```

常用入口：

| 能力                      | 命令                                             |
| ------------------------- | ------------------------------------------------ |
| 启动云端开发环境          | `python ./tools/1.启动项目.py --cloud --start`   |
| 查看云端状态              | `python ./tools/1.启动项目.py --cloud --status`  |
| 停止云端开发环境          | `python ./tools/1.启动项目.py --cloud --stop`    |
| 启动桌面端开发环境        | `python ./tools/1.启动项目.py --desktop --start` |
| 构建桌面端 Windows 产物   | `python ./tools/1.启动项目.py --desktop --build` |
| 启动 Android 手机端开发   | `python ./tools/1.启动项目.py --phone`           |
| 构建 Android APK          | `python ./tools/1.启动项目.py --apk`             |
| 创建数据备份              | `python ./tools/2.备份数据.py create`            |

默认端口：

| 服务       | 端口    |
| ---------- | ------- |
| PostgreSQL | `15432` |
| 后端 API   | `8000`  |
| 博客及后台统一入口 | `5173` |
| 后台内部开发服务 | `5176` |
| 手机端前端 | `5174`  |
| 桌面端前端 | `5175`  |

开发日志位于 `.cache/.dev/*.log`，排查本地热更新、后端启动、桌面端和手机端问题时优先查看这里。

## 项目结构

<details>
<summary>点击展开</summary>

| 目录                   | 技术栈                                                                 | 说明                                                   |
| ---------------------- | ---------------------------------------------------------------------- | ------------------------------------------------------ |
| `apps/cloud/`          | Docker Compose + Caddy + PostgreSQL + Redis + MinIO                    | 云端部署入口、本地依赖服务、生产编排                   |
| `apps/blog/` | Vue 3 + Vite + Python Playwright SSG | 公开博客、站点公共外壳与静态页面 |
| `apps/console/` | Vue 3 + Vite + Element Plus | 后台模块清单、登录和工具，入口 `/admin/` |
| `apps/cloud/backend/`  | Python 3.14 + FastAPI + SQLAlchemy + Alembic                           | 云端后端，提供 API、认证、存储和后台能力               |
| `apps/mobile/`         | React Native + Expo + TypeScript                                       | Android 手机端应用                                     |
| `apps/desktop/`        | Vue 3 + TypeScript + Vite + UnoCSS + Electron + Element Plus           | 桌面端应用，提供桌面壳与本地能力接入                   |
| `packages/app-core/`   | TypeScript + Vue Router                                                | 前端公共装配层，负责 bootstrap、模块路由收集、通用守卫 |
| `packages/api/`        | TypeScript                                                             | 统一接口访问层                                         |
| `packages/domain/`     | TypeScript + Pinia                                                     | 业务领域层，放类型、store、接口封装和业务流程          |
| `packages/modules/`    | TypeScript + Vue 3                                                     | 跨端业务模块，每个模块都是独立 workspace 包            |
| `packages/platform/`   | TypeScript                                                             | 平台能力抽象与浏览器、桌面端、手机端适配               |
| `packages/theme/`      | TypeScript + CSS                                                       | 多端共享主题、设计 token 和外观能力                    |
| `packages/ui/`         | Vue 3 + TypeScript                                                     | 多端复用基础 UI 组件                                   |
| `tools/`               | Python                                                                 | 启动、构建、备份等开发辅助脚本                         |

当前 `packages/modules/` 下已有：博客、待办、动态、个人、工具、认证、资料库、文件、文娱、文章、账单。

</details>

## 质量检查

<details>
<summary>点击展开</summary>

前端和共享包：

```bash
npm run lint
npm run typecheck
npm run test:unit
# 依赖替换相关的待办、上传并发和缓存测试
npm run test:unit:dependencies
# Markdown 容器测试（会启动一次临时 Vite SSR 测试服务）
npm run test:unit:markdown
```

图片裁剪的功能回归使用 Python Playwright。在开发前端启动后执行（需要安装 Python 的 `playwright` 和 Chromium）：

```bash
python apps/console/tests/test_image_cropper.py --url http://localhost:5173/admin
```

该测试通过独立页面验证鼠标与触屏裁剪、比例、坐标换算、导出和资源清理；桌面能力使用测试替身，不写入真实桌面文件。页面样式仍由人工检查。

云端后端：

```bash
python -m ruff check apps/cloud/backend
python -m mypy apps/cloud/backend

cd apps/cloud/backend
python -m ruff check app alembic
python -m mypy
```

</details>

## 接口类型生成

已迁移模块的前端接口 TypeScript 类型由后端真实路由的 OpenAPI 契约生成，不再手动维护重复的 DTO 字段。

```bash
npm run generate:api
npm run check:api
```

- 修改后端接口的请求、响应或枚举后，运行 `npm run generate:api`，并提交生成文件。
- `npm run check:api` 检查生成文件是否过期，不会覆盖文件。
- 生成命令需要已安装后端 Python 依赖，但不需要启动服务或连接数据库；可通过 `PYTHON` 环境变量指定解释器。
- 输出位于 `packages/api/src/generated/todos.ts` 和 `packages/api/src/generated/system.ts`；领域层只引用生成类型，导入导出等本地业务类型仍单独维护。
- 现有 Axios 客户端继续负责 API 环境、认证及 CSRF，生成类型不引入第二套请求实现。

## 后端约定

<details>
<summary>点击展开</summary>

后端当前按 `bootstrap + shared + modules + integrations` 组织：

```text
apps/cloud/backend/app/
  bootstrap/      # 应用启动、生命周期、中间件、总路由装配
  shared/         # 跨模块基础设施，例如 db/auth/storage/kernel
  modules/        # 业务模块目录，每个模块自带 api/models/schemas/service
  integrations/   # 外部能力集成
  main.py         # 应用实例导出
```

新增后端功能时：

- 启动相关代码放 `bootstrap/`
- 可跨模块复用的基础设施放 `shared/`
- 业务能力优先落到 `modules/<name>/`
- 外部平台或三方能力放 `integrations/`
- 不再新增 `app/services`、`app/schemas`、`app/models` 这类顶层横向目录

</details>

## 前端约定

<details>
<summary>点击展开</summary>

- 通用能力优先放到 `packages/`，`apps/` 只放平台相关入口和适配。
- 业务模块优先沉到 `packages/modules/<模块名>/`，由 `packages/app-core` 收集路由并装配。
- 平台差异走 `packages/platform/`，不要在业务模块里直接散落平台判断。
- UI 基础组件放 `packages/ui/`，主题 token 和全局外观放 `packages/theme/`。

</details>

## 项目文档

<details>
<summary>点击展开</summary>

- [备份与恢复](./docs/备份与恢复.md)
- [前端弹窗开发注意事项](./docs/前端弹窗开发注意事项.md)
- [前端踩坑记录](./docs/前端踩坑记录.md)
- [前端包依赖约定](./docs/前端包依赖约定.md)

</details>

## 云端部署

<details>
<summary>点击展开</summary>

生产环境入口目录是 `apps/cloud`。首次部署时复制 `.env.example` 为 `.env` 并修改敏感配置：

```bash
cd apps/cloud
cp .env.example .env
```

核心配置：

- `DATABASE_URL`：PostgreSQL 连接字符串
- `REDIS_URL`：Redis 连接字符串
- `AUTH_SECRET_KEY`：认证与文件签名主密钥，生产环境请使用随机长字符串
- `AUTH_SESSION_EXPIRE_DAYS`：登录 Session 有效期
- `AUTH_COOKIE_SECURE`：生产环境建议设为 `true`
- `STORAGE_ENDPOINT` / `STORAGE_ACCESS_KEY` / `STORAGE_SECRET_KEY` 用于连接 MinIO、AWS S3 或 Cloudflare R2 内容存储
- 文件页面支持 WebDAV 与 S3 客户端访问，连接方式和实现范围见 [文件多协议访问](docs/文件多协议访问.md)

启动生产环境：

```bash
python ./tools/1.启动项目.py --cloud --prod --start
```

也可以使用云端目录里的脚本：

```bash
cd apps/cloud
./start.sh
```

说明：

- 云端后端实际读取 `apps/cloud/.env`
- 根目录 `.env` 不是当前云端启动脚本和后端的正式配置来源
- 生产启动脚本会构建容器、启动服务、重启 Caddy 刷新 upstream 解析，并执行数据库迁移
- Caddy 配置位于 `apps/cloud/caddy/Caddyfile`，证书会自动申请并保存在 Docker volume 中，不再需要手动挂载 `/etc/letsencrypt`

### 首个 owner 用户

单用户模式下数据库使用单行 `user` 表保存账号资料。首次部署可以通过启动时的自动初始化创建用户，也可以显式执行一次性命令：

```bash
cd apps/cloud
docker compose exec backend python -m app.cli.create_owner
```

该命令会在 `user` 表为空时创建默认账号 `admin` / `change_me_admin`；已有账号时直接退出，不会修改或新增账号。默认密码写死在代码中，首次登录后请在账号与安全中立即修改。

</details>

## 认证说明

<details>
<summary>点击展开</summary>

当前项目使用服务端 `Session Cookie` 认证：

- 登录成功后，后端写入 `session_id` 与 `csrf_token`
- 前端写操作会自动携带 `X-CSRF-Token`
- 后端不再提供 refresh token，登录失效后需要重新登录
- 账号与安全页同时管理浏览器 Cookie 会话和原生设备令牌，可单独退出或批量退出其他登录
- 修改密码、重置密码、停用账号、删除账号时，会主动撤销已有登录会话，访问凭证保持不变

生产环境建议：

- `AUTH_COOKIE_SECURE=true`
- 纯浏览器站点可使用 `AUTH_COOKIE_SAMESITE=lax`
- 如果手机原生 App 需要直接访问云端接口，建议使用 `AUTH_COOKIE_SAMESITE=none`
- 登录态 Cookie 只在 HTTPS 下部署
- 开发环境三端默认都通过各自的 Vite 代理访问 `/api`

手机原生 App 直连云端接口时，可参考：

```dotenv
AUTH_COOKIE_SECURE=true
AUTH_COOKIE_SAMESITE=none
CORS_ORIGINS=["https://www.sakurakugu.com","https://sakurakugu.com","http://localhost","capacitor://localhost"]
```

</details>

## 文件访问说明

<details>
<summary>点击展开</summary>

文件访问分为两类：

- 需要登录态的后台文件访问：依赖 `Session Cookie`
- 文章图片、文章封面、文件预览等对外展示地址：优先使用后端签名 URL

注意：

- 前端与原生端会把站内 `/files/...` 链接解析到当前 API 基址
- 如果后续新增文件访问功能，不走签名 URL 时必须确保请求会携带 Cookie
- 如果要把文件链接发给未登录用户长期使用，应继续使用签名 URL

</details>

## 手动启动开发环境

<details>
<summary>点击展开</summary>

如果不使用统一启动脚本，也可以手动启动：

```bash
# 1. 启动依赖服务
cd apps/cloud
docker compose -f docker-compose.yml -f docker-compose.dev.yml up -d postgres redis minio

# 2. 后端开发服务器
cd backend
uvicorn app.main:app --reload --host 0.0.0.0 --port 8000

# 3. 博客和后台开发服务器（另开终端，在仓库根目录执行）
npm run dev --workspace blog
```

</details>

## 博客与后台

启动器支持按服务复用服务器已有的 Caddy、PostgreSQL、Redis 和对象存储，详见[入口与服务接入](apps/cloud/入口部署.md)。

云端开发启动器自动加载 `apps/cloud/docker-compose.dev.yml`，让本地 MinIO 使用 HTTP 9000，并在健康检查通过后启动后端。生产环境继续使用主 Compose 中的 S3 TLS 配置。

博客由 `apps/blog` 提供，后台页面和模块装配由 `apps/console` 提供。同域名下 `/` 为博客，`/admin/` 为后台，`/admin/login` 为后台登录入口，`/admin/tools` 为工具。两个 HTML 入口共用 `apps/blog` 的 Vue 外壳、路由和顶栏，站内通过客户端路由切换，后台页面按需加载；切换时保留顶栏 DOM，通过 CSS 完成过渡，不进行整页刷新。博客中的登录入口直接打开共享认证弹窗。手机端和桌面端继续使用 `packages/modules` 的共享业务页面及平台适配。

开发时使用原有启动器，或在根目录执行 `npm run dev --workspace blog`。该命令同时启动博客 5173 和后台内部服务 5176；通过 `http://localhost:5173/admin/` 访问后台，保持 API Cookie 和文件服务同源。5176 为内部代理端口，不用于对外入口。

后台从 `packages/modules/*/src/manifest.ts` 和 `apps/console/src/modules/*/manifest.ts` 收集路由与导航。共享业务模块导出 `AppModule` 清单，本地管理与工具也使用同一格式；添加符合清单格式的模块后无需修改后台路由和侧边栏。业务授权仍由后端接口执行。

主题明暗逻辑与存储统一在 `packages/theme`，根元素使用 `data-theme` 和配套的 `dark` 类，色相与设计变量由共享主题维护；`base.css` 定义独立设计令牌，`element-plus.css` 负责映射组件库变量。两个入口使用同一份全局样式和顶栏，博客装饰及后台布局由路由状态控制；现有博客组件仍按需依赖 Element Plus。

### 站点固定配置

`packages/domain/src/site-config/index.ts` 存放部署时一次确定的站点级配置，不提供后台界面修改：

- `站点时区`：IANA 时区标识（默认 `Asia/Shanghai`），统一博客与后台的日期分组和时间显示（文章、归档、日历、动态、公告、分享海报等）；纯日期字符串按原日历日期显示，不做时区偏移。
- `随机封面图接口`：文章封面地址填写 `api` 时按顺序尝试的随机图接口列表，同一篇文章会按 slug 生成稳定种子。

修改后需要重新构建前端产物。分享图脚本 `apps/blog/scripts/generate-og-image.mjs` 目前固定使用 `Asia/Shanghai`，调整站点时区时需同步修改该脚本。

### 静态生成与发布

博客静态页由运行期 `ssg` 容器按需生成：在匿名浏览器中渲染栏目、公开文章和公开动态的完整 HTML，以及 `sitemap.xml`、`robots.txt`、`ssg-manifest.json`。无需 JavaScript 即可读取文章正文，加载 JavaScript 后继续使用搜索、评论等交互。生成不会登录，也不会发送页面访问统计。文章另由 Takumi 与本地 Noto Sans SC 字体生成 1200×630 的分享图（`og/<slug>.png`），站点默认分享图为 `og-default.png`，静态 HTML 同步写入 Open Graph 图片与 Twitter Card 元数据。

前端镜像构建只生成 SPA 资源，不再在镜像构建阶段请求公开 API 预渲染全部页面，因此重新发版不需要等待全量静态生成。本机需要手动生成时，先安装 Python Playwright 与浏览器：

```powershell
python -m pip install -r apps/blog/scripts/requirements.txt
python -m playwright install chromium
$env:SSG_API_BASE_URL = 'http://localhost:8000/api/v1'
$env:SITE_URL = 'https://www.sakurakugu.com'
python apps/blog/scripts/generate-static.py --mode incremental
```

`SSG_API_BASE_URL` 是运行时可访问的公开 API，默认本机后端；`SITE_URL` 用于 canonical 和站点地图，默认正式域名。公开 API 不可达或页面执行失败时生成失败。生成过程记录每个页面及失效源文件，方便定位数据问题。

前端产物分别为 `apps/blog/dist` 和 `apps/console/dist`。`apps/cloud/Dockerfile` 会构建两者，Nginx 将后台放入 `/admin/`，博客优先返回对应静态页面。前端容器启动时按 `.build-id` 同步新的 SPA 资源到共享卷，保留运行期生成的静态页面、OG 图、Markdown、站点地图和旧版资源；`ssg` 容器监听到构建标识变化后自动触发检查，并依据 `ssg-manifest.json` 中的 `spa_hash` 判断是否需要全量刷新。普通重启不会重新做全量生成。

### 运行期增量更新

线上静态页与站点地图由 `ssg` 容器在运行期增量维护，前端与 `ssg` 通过 `ssgdata` 共享卷读写同一份产物。后台「系统设置 → 静态页面生成（SSG）」提供二选一策略：

- **发布后更新**（默认）：文章或动态发布、更新、改可见性、撤下、删除后，后端防抖合并同一时间窗内的变更再通知 `ssg`，只重渲染受影响的路由。
- **定时更新**：后端按设定间隔（5～1440 分钟）主动比对内容指纹，有差异才渲染；适合集中改稿后统一更新。

增量生成读取 `ssg-manifest.json` 中的文章/动态指纹，只重渲染变更页与受影响的栏目页，撤下内容会删除对应静态目录并同步 `sitemap.xml`；无变更时不启动浏览器，通常在 1 秒内结束。首次运行、清单版本不一致或前端 SPA 模板变化时自动回退为全量生成，前端模板变化后旧静态页会使用保留的旧资源继续工作，待后台全量刷新完成。变更文章会同步重建对应的分享图，撤下文章会删除旧图，缺失的分享图会在下一次增量检查时补生成；全量生成还会清理不再是公开文章的过期 OG 图。原始 SPA 入口保存在 `_spa.html`，既作为渲染模板，也作为尚未生成静态页时的回退入口。后台面板可查看最近一次结果并手动触发「立即增量更新」。

容器启动时按镜像内的 `.build-id` 判断是否需要同步新的构建产物：发版会覆盖共享卷中的 SPA 资源并保留运行期静态产物，普通重启则完全复用已有静态页面。后端通过 `apps/cloud/.env` 的 `SSG_SERVICE_URL`、`SSG_SERVICE_TOKEN`、`SSG_DEBOUNCE_SECONDS` 连接 `ssg` 服务，未配置时静默跳过，不影响本地开发。

本地可用生产形态验证整套链路（复用开发用 postgres/redis/minio，额外启动 backend、frontend、ssg）：

```powershell
cd apps/cloud
 docker compose -f docker-compose.yml -f docker-compose.dev.yml -f docker-compose.local.yml up -d --build backend frontend ssg
```

启动后访问 `http://localhost:3000`（后台 `http://localhost:3000/admin/`）。`.env` 中的正式配置会通过该覆盖文件改成本地地址与 HTTP Cookie 策略。

**公开内容发布、修改、删除或可见性变更后，静态页面由运行期增量更新跟上（见上一节），无需重新构建镜像。** 静态文件不包含登录内容。文件资源优先使用后端仍会检查公开权限的稳定链接；仅支持签名访问的公开资源会随构建保存到 `ssg-assets`，与静态正文一起更新。源站已经丢失的资源会记录日志，其链接仍保持失效，需在内容管理中修复。

## 手机端开发

<details>
<summary>点击展开</summary>

手机端使用 React Native + Expo（Android），工程在 `apps/mobile`。

```bash
# 先启动云端开发环境
python ./tools/1.启动项目.py --cloud --start

# 启动 Android 手机端（Expo 生成 Android 工程并安装调试版）
python ./tools/1.启动项目.py --phone

# 只启动 Metro 打包服务
python ./tools/1.启动项目.py --phone --metro
```

说明：

- `--phone` 会准备兼容的 JDK、按需安装 CMake、给已连接设备设置 `adb reverse tcp:8000`，然后运行 `expo run:android`；旧别名 `--mobile` 仍可使用。
- 调试版包名为 `com.sakurakugu.feathernest.dev`，Release 版包名为 `com.sakurakugu.feathernest`，可同时安装。
- 首次运行会自动安装 `apps/mobile` 的依赖。Android 工程由 Expo 根据 `app.json` 和 `plugins/` 生成，不提交到仓库。
- 登录页默认地址为 `http://127.0.0.1:8000/api/v1`（真机经 adb reverse），模拟器可用 `http://10.0.2.2:8000/api/v1`。
- 原生代码、通知图标和人机验证/扫码/文件选择等桥接放在 `apps/mobile/plugins/`；修改后运行 `npx expo prebuild --platform android --no-install` 重新生成。
- `--phone` 不会启动云端前后端，请先启动云端开发环境。

### 构建 Android APK

```bash
# 默认构建 release 包（4 个架构合并，文件名带 -all）
python ./tools/1.启动项目.py --apk

# 构建 debug 包
python ./tools/1.启动项目.py --apk --debug

# 只构建 arm64-v8a 的 release 包
python ./tools/1.启动项目.py --apk --release --arm-v8a

# 按旧版习惯构建全部 7 个架构档位（--all、--x86-all 等）
python ./tools/1.启动项目.py --apk --all
```

架构参数沿用旧版：`--all`、`--x86-all`、`--arm64-all`、`--x86`、`--x86_64`、`--arm-v8a`、`--arm-v7a`；不传时默认 `--all`（单个包含 4 个架构的包）。加 `--install` 时若未指定架构，会按设备架构选择对应 APK））。构建产物归档在 `apps/mobile/.cache/apk/<debug|release>/architectures/`。

Release 签名配置放在 `apps/mobile/.env`：

```dotenv
ANDROID_SIGNING_STORE_FILE=secrets/android/release.jks
ANDROID_SIGNING_STORE_PASSWORD=你的仓库密码
ANDROID_SIGNING_KEY_ALIAS=你的别名
ANDROID_SIGNING_KEY_PASSWORD=你的密钥密码
ANDROID_SIGNING_STORE_TYPE=JKS
```

- 没有填写任何 `ANDROID_SIGNING_*` 时会输出未签名的 Release 安装包；字段不完整或签名文件不存在会直接报错。
- `ANDROID_SIGNING_STORE_FILE` 支持绝对路径和相对项目根目录的路径。
- 修改 `app.json`、图标或原生插件后，`--apk` 会自动运行 Expo prebuild。
- 应用图标为 `apps/mobile/assets/icon.png`，Android 自适应前景为 `apps/mobile/assets/adaptive-icon.png`。
</details>

## 桌面端开发

<details>
<summary>点击展开</summary>

启动桌面端开发环境：

```bash
python ./tools/1.启动项目.py --desktop --start
```

构建桌面端 Windows 产物：

```bash
# 默认构建 NSIS 安装包
python ./tools/1.启动项目.py --desktop --build

# 构建 MSI
python ./tools/1.启动项目.py --desktop --build --msi

# 构建全部 Windows 产物
python ./tools/1.启动项目.py --desktop --build --all
```

</details>

## 数据备份

<details>
<summary>点击展开</summary>

默认备份 PostgreSQL、MinIO，产物保存在仓库根目录 `backups/` 下：

```bash
# 创建默认备份
python ./tools/2.备份数据.py create

# 追加 Redis
python ./tools/2.备份数据.py create --with-redis

# 查看已有备份
python ./tools/2.备份数据.py list

# 查看备份明细
python ./tools/2.备份数据.py list --verbose

# 清理旧备份，仅保留最近 7 份
python ./tools/2.备份数据.py prune --keep 7
```

更多说明见 [备份与恢复](./docs/备份与恢复.md)。

</details>

## 数据库迁移

<details>
<summary>点击展开</summary>

启动脚本会在云端启动或执行 `db-upgrade` 时自动运行迁移；**检测到有待执行的迁移时，会自动先备份再升级**（备份目标数据库和本次启动的独立 MinIO，单独迁移时只备份数据库，产出放在仓库根目录 `backups/`）：

```bash
# 开发环境启动时自动迁移（有迁移时才备份）
python ./tools/1.启动项目.py --cloud --start

# 生产环境启动时自动迁移（有迁移时才备份）
python ./tools/1.启动项目.py --cloud --prod --start
```

也可以单独执行迁移：

```bash
# 开发环境
python ./tools/1.启动项目.py --cloud --db-upgrade

# 生产环境
python ./tools/1.启动项目.py --cloud --prod --db-upgrade
```

创建或回滚迁移仍使用 Alembic：

```bash
cd apps/cloud/backend

alembic revision --autogenerate -m "描述"
alembic upgrade head
alembic downgrade -1
```

</details>

## 故障排除

<details>
<summary>点击展开</summary>

### 502 Bad Gateway

现象：更新代码并重新部署后，访问网站显示 `502 Bad Gateway`，Caddy 日志显示上游连接失败。

原因：Docker 网络 DNS 或上游容器启动顺序问题，Caddy 可能暂时连不到新的容器地址。

生产环境启动脚本会自动重启 Caddy：

```bash
python ./tools/1.启动项目.py --cloud --prod --start
```

如果已经手动部署完成，但仍然遇到该问题，可以单独重启 Caddy：

```bash
cd apps/cloud
docker compose restart caddy
```

### 查看日志

```bash
# 查看开发日志
Get-ChildItem .cache/.dev

# 查看 Docker 服务日志
cd apps/cloud
docker compose logs -f
docker compose logs -f backend
docker compose logs -f caddy
```

</details>

## 默认账号

<details>
<summary>点击展开</summary>

部署完成后，首次启动会自动创建默认账号：

- 用户名：`admin`
- 初始密码：`change_me_admin`

登录后可以在界面中修改用户名、关于我和密码。`user` 表带单行唯一约束，只能存在一个账号。生产环境首次登录后应立即修改初始密码。

</details>
