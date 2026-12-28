FROM python:3.14.8-slim AS runtime-base

WORKDIR /app

# 定时任务需要 Node.js 和 Bash，文件版本管理需要 Git。
# 根据基础镜像自动识别发行版代号，避免 bookworm/trixie 混源导致更新变慢。
RUN set -eux; \
	rm -f /etc/apt/sources.list.d/*.sources; \
	. /etc/os-release; \
	echo "deb http://mirrors.tencentyun.com/debian ${VERSION_CODENAME} main contrib non-free non-free-firmware" > /etc/apt/sources.list; \
	echo "deb http://mirrors.tencentyun.com/debian ${VERSION_CODENAME}-updates main contrib non-free non-free-firmware" >> /etc/apt/sources.list; \
	echo "deb http://mirrors.tencentyun.com/debian-security ${VERSION_CODENAME}-security main contrib non-free non-free-firmware" >> /etc/apt/sources.list; \
	if ! (apt-get update && apt-get install -y --no-install-recommends libpq5 nodejs bash git); then \
		echo "deb https://mirrors.tuna.tsinghua.edu.cn/debian ${VERSION_CODENAME} main contrib non-free non-free-firmware" > /etc/apt/sources.list; \
		echo "deb https://mirrors.tuna.tsinghua.edu.cn/debian ${VERSION_CODENAME}-updates main contrib non-free non-free-firmware" >> /etc/apt/sources.list; \
		echo "deb https://mirrors.tuna.tsinghua.edu.cn/debian-security ${VERSION_CODENAME}-security main contrib non-free non-free-firmware" >> /etc/apt/sources.list; \
		apt-get update; \
		apt-get install -y --no-install-recommends libpq5 nodejs bash git; \
	fi; \
	rm -rf /var/lib/apt/lists/*

# 编译器和开发头文件仅用于构建原生扩展。
FROM runtime-base AS dependencies
RUN apt-get update && apt-get install -y --no-install-recommends gcc libpq-dev \
    && rm -rf /var/lib/apt/lists/*
COPY requirements.txt .
RUN pip install --prefix=/install --no-compile --no-cache-dir --retries 5 --timeout 120 \
    -i https://mirrors.tencent.com/pypi/simple -r requirements.txt

FROM runtime-base AS backend
COPY --from=dependencies /install/ /usr/local/
COPY . .

CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000", "--workers", "1"]
