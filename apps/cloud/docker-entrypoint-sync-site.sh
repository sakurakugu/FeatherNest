#!/bin/sh
set -eu

SRC_DIR="/opt/site-dist"
DST_DIR="/usr/share/nginx/html"
SRC_ID_FILE="${SRC_DIR}/.build-id"
DST_ID_FILE="${DST_DIR}/.build-id"

if [ ! -f "${SRC_ID_FILE}" ]; then
    exit 0
fi

SRC_ID="$(cat "${SRC_ID_FILE}")"
DST_ID=""
if [ -f "${DST_ID_FILE}" ]; then
    DST_ID="$(cat "${DST_ID_FILE}")"
fi

if [ "${SRC_ID}" != "${DST_ID}" ]; then
    echo "[frontend] 检测到新的前端构建版本（${SRC_ID}），正在同步静态资源到共享卷..."
    mkdir -p "${DST_DIR}"
    # 覆盖镜像内随前端构建产出的文件，保留共享卷中运行期生成的文章页、OG 图、
    # Markdown、站点地图以及旧版资源；旧版资源留到 SSG 全量刷新完成，避免更新期间
    # 已生成的静态页引用失效。
    for item in "${SRC_DIR}"/* "${SRC_DIR}"/.[!.]* "${SRC_DIR}"/..?*; do
        [ -e "${item}" ] || continue
        base="$(basename "${item}")"
        [ "${base}" = ".build-id" ] && continue
        # 首页和 robots.txt 由运行期 SSG 维护，已有静态产物时不在同步阶段覆盖。
        if [ "${base}" = "index.html" ] && [ -f "${DST_DIR}/index.html" ] && [ -f "${DST_DIR}/_spa.html" ]; then
            continue
        fi
        if [ "${base}" = "robots.txt" ] && [ -f "${DST_DIR}/robots.txt" ] && [ -f "${DST_DIR}/ssg-manifest.json" ]; then
            continue
        fi
        if [ -d "${item}" ]; then
            mkdir -p "${DST_DIR}/${base}"
            cp -a "${item}/." "${DST_DIR}/${base}/"
        else
            cp -a "${item}" "${DST_DIR}/${base}"
        fi
    done
    # 记录本次镜像携带的前端静态资源，供 SSG 全量刷新完成后清理旧版本资源。
    (
        cd "${SRC_DIR}"
        find assets admin -type f 2>/dev/null | sort
    ) > "${DST_DIR}/_image-assets.tmp"
    mv "${DST_DIR}/_image-assets.tmp" "${DST_DIR}/_image-assets"
    # 最后原子写入构建标识，SSG 监视线程只在同步完成后开始检查。
    printf '%s\n' "${SRC_ID}" > "${DST_DIR}/.build-id.tmp"
    mv "${DST_DIR}/.build-id.tmp" "${DST_DIR}/.build-id"
    echo "[frontend] 静态资源同步完成"
else
    echo "[frontend] 前端构建版本未变化（${SRC_ID}），保留运行期增量生成的静态页面"
fi

# 镜像内的构建产物与运行期生成的文件都可能以 root 独占权限落盘，统一放开读取权限。
find "${DST_DIR}" -type d -exec chmod 755 {} +
find "${DST_DIR}" -type f -exec chmod 644 {} +
