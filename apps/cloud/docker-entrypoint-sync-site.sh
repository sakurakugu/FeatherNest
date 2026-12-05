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
    # 清空目标目录内旧文件（保留挂载点目录本身），避免残留已删除或旧 hash 文件
    find "${DST_DIR}" -mindepth 1 -maxdepth 1 -exec rm -rf {} +
    cp -a "${SRC_DIR}/." "${DST_DIR}/"
    echo "[frontend] 静态资源同步完成"
else
    echo "[frontend] 前端构建版本未变化（${SRC_ID}），保留运行期增量生成的静态页面"
fi

# 镜像内的构建产物与运行期生成的文件都可能以 root 独占权限落盘，统一放开读取权限。
find "${DST_DIR}" -type d -exec chmod 755 {} +
find "${DST_DIR}" -type f -exec chmod 644 {} +
