# syntax=docker/dockerfile:1
FROM node:24-bookworm AS ssg-base
WORKDIR /app

# 腾讯云内网软件源：本机在腾讯云 VPC 内解析到内网链路，避免跨境访问 debian/pypi 官方源。
ARG TENCENT_MIRROR=http://mirrors.tencentyun.com
# Playwright 浏览器镜像
ARG PLAYWRIGHT_MIRROR_CDN=https://cdn.npmmirror.com/binaries/chrome-for-testing
ARG PLAYWRIGHT_MIRROR_PW=https://cdn.npmmirror.com/binaries/playwright
# 构建与运行期 SSG 共用脚本依赖清单。
COPY apps/blog/scripts/requirements.txt /opt/ssg-requirements.txt

# 先装系统依赖与 Playwright，再拷贝业务代码：
# 业务代码变动不会让这层缓存失效，日常改前端无需重装浏览器。
RUN sed -i "s|http://deb.debian.org|${TENCENT_MIRROR}|g; s|http://security.debian.org|${TENCENT_MIRROR}|g" /etc/apt/sources.list.d/debian.sources \
    && apt-get update \
    && apt-get install -y --no-install-recommends python3 python3-venv unzip \
    && rm -rf /var/lib/apt/lists/* \
    && python3 -m venv /opt/ssg \
    && /opt/ssg/bin/pip install --no-cache-dir -i "${TENCENT_MIRROR}/pypi/simple" --trusted-host mirrors.tencentyun.com -r /opt/ssg-requirements.txt
ENV PATH="/opt/ssg/bin:${PATH}"

# ffmpeg 在 npmmirror 上位于 playwright 前缀下，与 chromium 的 chrome-for-testing 前缀不同，
# 而 PLAYWRIGHT_DOWNLOAD_HOST 会作用于全部下载，因此先手动解压进缓存目录，后续安装即跳过下载。
# 注意：这里不能用 --mount=type=cache，缓存目录不会写进镜像层，SSG 运行时会找不到浏览器。
RUN mkdir -p /root/.cache/ms-playwright/ffmpeg-1011 \
    && curl -fsSL "${PLAYWRIGHT_MIRROR_PW}/builds/ffmpeg/1011/ffmpeg-linux.zip" -o /tmp/ffmpeg.zip \
    && unzip -q -o /tmp/ffmpeg.zip -d /root/.cache/ms-playwright/ffmpeg-1011 \
    && touch /root/.cache/ms-playwright/ffmpeg-1011/INSTALLATION_COMPLETE \
    && chmod +x /root/.cache/ms-playwright/ffmpeg-1011/ffmpeg-linux \
    && rm -f /tmp/ffmpeg.zip \
    && PLAYWRIGHT_DOWNLOAD_HOST="${PLAYWRIGHT_MIRROR_CDN}" playwright install --with-deps chromium

# 前端与构建期全量 SSG 构建阶段
FROM ssg-base AS builder
WORKDIR /app
COPY --parents package.json package-lock.json ./
COPY --parents apps/blog/package.json apps/console/package.json ./
COPY --parents packages/*/package.json packages/modules/*/package.json ./
RUN --mount=type=cache,target=/root/.npm npm ci --workspace blog --workspace console --include-workspace-root=true --no-audit --fund=false
COPY apps/blog ./apps/blog
COPY apps/console ./apps/console
COPY configs ./configs
COPY packages ./packages
ARG SSG_API_BASE_URL=https://www.sakurakugu.com/api/v1
ARG SITE_URL=https://www.sakurakugu.com
ENV SSG_API_BASE_URL=${SSG_API_BASE_URL} SITE_URL=${SITE_URL} VITE_API_BASE=/api/v1
RUN npm run build --workspace console && npm run build --workspace blog \
    && mkdir -p /opt/site-dist \
    && cp -a /app/apps/blog/dist/. /opt/site-dist/ \
    && mkdir -p /opt/site-dist/admin \
    && cp -a /app/apps/console/dist/. /opt/site-dist/admin/ \
    && (find /opt/site-dist/assets /opt/site-dist/admin /opt/site-dist/og -type f 2>/dev/null | sort | xargs sha256sum; sha256sum /opt/site-dist/_spa.html /opt/site-dist/og-default.png /app/apps/blog/scripts/generate-static.py /app/apps/blog/scripts/requirements.txt) | sha256sum | awk '{print $1}' > /opt/site-dist/.build-id

# 运行期 SSG 增量更新服务镜像（复用已安装的 Playwright 与 Chromium）
# 运行增量更新时同样需要 Takumi 原生包与中文字体，因此从 builder 复制运行期依赖包与字体。
FROM ssg-base AS ssg
WORKDIR /app
COPY apps/blog/scripts/generate-static.py apps/blog/scripts/ssg-server.py apps/blog/scripts/generate-og-image.mjs /app/scripts/
COPY apps/blog/public/favicon/icon-512.png /app/public/favicon/icon-512.png
# 固定为 2.23.1：2.23.2 的 linux-x64-gnu 原生包尚未发布。
# npm 会把同版本的 JS 包与 Linux 原生包分置在 workspace 和根 node_modules，这里统一合并到 /app/node_modules。
COPY --from=builder /app/apps/blog/node_modules/takumi-js /app/node_modules/takumi-js
COPY --from=builder /app/apps/blog/node_modules/@takumi-rs /app/node_modules/@takumi-rs
COPY --from=builder /app/node_modules/@takumi-rs /app/node_modules/@takumi-rs
COPY --from=builder /app/node_modules/@fontsource-variable/noto-sans-sc /app/node_modules/@fontsource-variable/noto-sans-sc
ENV SSG_DIST_DIR=/data/site SSG_SERVER_HOST=0.0.0.0 SSG_SERVER_PORT=9100
EXPOSE 9100
CMD ["python", "/app/scripts/ssg-server.py"]

FROM nginx:alpine AS frontend
COPY --from=builder /opt/site-dist /opt/site-dist
COPY apps/cloud/docker-entrypoint-sync-site.sh /docker-entrypoint.d/10-sync-site.sh
RUN sed -i 's/\r$//' /docker-entrypoint.d/10-sync-site.sh && chmod +x /docker-entrypoint.d/10-sync-site.sh
COPY apps/cloud/nginx.conf /etc/nginx/conf.d/default.conf
