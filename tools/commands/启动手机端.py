"""手机端模式启动器：启动栖羽 React Native 手机端（Expo）。"""

import argparse
import os
import platform
import re
import shutil
import subprocess
import time
import urllib.request
import zipfile
from pathlib import Path

import sys

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from shared.android_build import 合并Android签名配置, 解析Gradlew命令
from shared.config import APK_ARCH_CONFIG, APK_FULL_BUILD_ORDER, PHONE_DEV_PORT, PHONE_DIR
from shared.process_manager import 停止进程

# Expo SDK 58 使用 Gradle 9.4 / AGP 9.2，支持的 JDK 主版本范围为 17~25。
_JDK_主版本下限 = 17
_JDK_主版本上限 = 25

# AGP 默认 CMake 3.22.1 内置的 Ninja 不支持 Windows 长路径，需要 3.31.6 及以上版本。
_CMAKE_最低版本 = (3, 31, 6)
_CMAKE_最高主版本 = 4
_CMAKE_安装版本 = "4.4.5"
_CMAKE_下载地址 = "https://dl.google.com/android/repository/cmake-{版本}-{平台}.zip"


def _java_主版本(java: Path) -> int | None:
    """读取 java 可执行文件的主版本号，失败返回 None。"""
    try:
        output = subprocess.run(
            [str(java), "-version"],
            capture_output=True,
            text=True,
            timeout=10,
        ).stderr
    except (OSError, subprocess.SubprocessError):
        return None
    match = re.search(r'version "(\d+)', output)
    return int(match.group(1)) if match else None


def _候选_JDK_目录() -> list[Path]:
    """收集可能安装了 JDK 的目录。"""
    candidates: list[Path] = []
    java_home = os.environ.get("JAVA_HOME")
    if java_home:
        home = Path(java_home)
        candidates.append(home)
        # 与当前 JAVA_HOME 同级的多版本 JDK 目录（例如 C:\Software\Deps\Java\jdk-17）
        if home.parent.is_dir():
            candidates.extend(sorted(home.parent.glob("jdk*"), reverse=True))
    for base in (
        Path("C:/Program Files/Java"),
        Path("C:/Program Files/Eclipse Adoptium"),
        Path("C:/Program Files/Android/Android Studio/jbr"),
        Path.home() / ".jdks",
        Path("/usr/lib/jvm"),
        Path("/Library/Java/JavaVirtualMachines"),
    ):
        if not base.is_dir():
            continue
        if (base / "bin").is_dir():
            candidates.append(base)
        candidates.extend(sorted(base.glob("jdk*"), reverse=True))
    return candidates


def _java可执行文件(jdk: Path) -> Path:
    return jdk / "bin" / ("java.exe" if os.name == "nt" else "java")


def _是否兼容(major: int | None) -> bool:
    return major is not None and _JDK_主版本下限 <= major <= _JDK_主版本上限


def _当前_JDK_兼容() -> bool:
    java_home = os.environ.get("JAVA_HOME")
    if not java_home:
        return False
    java = _java可执行文件(Path(java_home))
    return java.exists() and _是否兼容(_java_主版本(java))


def _选择兼容的_JDK() -> Path | None:
    """挑选一个 Gradle 能用的 JDK，优先已安装的最高兼容版本。"""
    seen: set[Path] = set()
    compatible: list[tuple[int, Path]] = []
    for home in _候选_JDK_目录():
        try:
            resolved = home.resolve()
        except OSError:
            continue
        if resolved in seen or not (resolved / "bin").is_dir():
            continue
        seen.add(resolved)
        java = _java可执行文件(resolved)
        if not java.exists():
            continue
        major = _java_主版本(java)
        if _是否兼容(major):
            compatible.append((major, resolved))
    if not compatible:
        return None
    compatible.sort(key=lambda item: item[0], reverse=True)
    return compatible[0][1]


def _准备环境变量() -> dict[str, str]:
    """为 Gradle 构建准备环境变量。

    当前 JAVA_HOME 兼容时直接沿用（例如 JDK 25），仅在不兼容时切到本机其他兼容 JDK。
    """
    env = dict(os.environ)
    if _当前_JDK_兼容():
        return env
    jdk = _选择兼容的_JDK()
    if jdk is None:
        print(
            f"未找到兼容的 JDK（需要 JDK {_JDK_主版本下限}~{_JDK_主版本上限}）",
            flush=True,
        )
        return env
    env["JAVA_HOME"] = str(jdk)
    env["PATH"] = str(jdk / "bin") + os.pathsep + env.get("PATH", "")
    print(f"使用 JDK：{jdk}", flush=True)
    return env


def _解析版本号(名称: str) -> tuple[int, int, int] | None:
    match = re.fullmatch(r"(\d+)\.(\d+)\.(\d+)", 名称)
    return tuple(int(part) for part in match.groups()) if match else None


def _android_sdk目录() -> Path | None:
    """读取 Android SDK 目录。"""
    for 环境变量 in ("ANDROID_HOME", "ANDROID_SDK_ROOT"):
        值 = os.environ.get(环境变量)
        if 值 and Path(值).is_dir():
            return Path(值)
    return None


def _已安装的cmake版本(sdk: Path) -> list[tuple[tuple[int, int, int], str]]:
    """列出 Android SDK 中已安装且可用的 CMake 版本。"""
    目录 = sdk / "cmake"
    if not 目录.is_dir():
        return []
    可执行文件 = "cmake.exe" if os.name == "nt" else "cmake"
    结果: list[tuple[tuple[int, int, int], str]] = []
    for 子目录 in 目录.iterdir():
        版本 = _解析版本号(子目录.name)
        if not 版本 or not 子目录.is_dir():
            continue
        if 版本 < _CMAKE_最低版本 or 版本[0] > _CMAKE_最高主版本:
            continue
        if not (子目录 / "bin" / 可执行文件).exists():
            continue
        结果.append((版本, 子目录.name))
    结果.sort()
    return 结果


def _cmake下载平台() -> str:
    系统 = platform.system().lower()
    if 系统 == "windows":
        return "windows"
    if 系统 == "darwin":
        return "darwin"
    return "linux"


def _安装_cmake(sdk: Path) -> bool:
    """下载并安装 Android SDK 官方 CMake 包。"""
    平台 = _cmake下载平台()
    地址 = _CMAKE_下载地址.format(版本=_CMAKE_安装版本, 平台=平台)
    临时文件 = sdk / f"cmake-{_CMAKE_安装版本}-{平台}.zip"
    目标目录 = sdk / "cmake" / _CMAKE_安装版本
    print(f"安装 CMake {_CMAKE_安装版本}（首次构建需要）…", flush=True)
    try:
        目标目录.parent.mkdir(parents=True, exist_ok=True)
        urllib.request.urlretrieve(地址, 临时文件)
        with zipfile.ZipFile(临时文件) as 压缩包:
            压缩包.extractall(目标目录)
    except Exception as error:  # noqa: BLE001 下载/解压失败都提示用户手动安装
        print(f"安装 CMake 失败：{error}", flush=True)
        print(f"请手动安装 CMake {_CMAKE_安装版本} 或运行 Android SDK Manager 安装", flush=True)
        return False
    finally:
        if 临时文件.exists():
            临时文件.unlink()
    return (目标目录 / "bin" / ("cmake.exe" if os.name == "nt" else "cmake")).exists()


def _确保cmake可用() -> None:
    """确保 Android SDK 中有可用的 CMake，缺失时自动安装。"""
    sdk = _android_sdk目录()
    if sdk is None:
        return
    if _已安装的cmake版本(sdk):
        return
    if not _安装_cmake(sdk):
        return

def _找到adb() -> str | None:
    adb = shutil.which("adb")
    if adb:
        return adb
    sdk = _android_sdk目录()
    if sdk:
        候选 = sdk / "platform-tools" / ("adb.exe" if os.name == "nt" else "adb")
        if 候选.exists():
            return str(候选)
    return None


def _已连接Android设备(adb: str) -> list[str]:
    """读取当前已连接且已授权的 Android 设备列表。"""
    try:
        输出 = subprocess.run(
            [adb, "devices"], capture_output=True, text=True, timeout=15
        ).stdout
    except (OSError, subprocess.SubprocessError) as error:
        raise RuntimeError(f"读取 adb 设备失败：{error}") from error
    设备列表 = []
    for 行 in 输出.splitlines()[1:]:
        部分 = 行.split()
        if len(部分) >= 2 and 部分[1] == "device":
            设备列表.append(部分[0])
    return 设备列表


def _设置adb反向转发() -> None:
    """为已连接的 Android 设备转发本机后端和 Metro 端口，真机才能访问本机服务。"""
    adb = _找到adb()
    if adb is None:
        print("未找到 adb，真机调试需手动设置端口转发", flush=True)
        return
    try:
        设备列表 = _已连接Android设备(adb)
    except RuntimeError as error:
        print(str(error), flush=True)
        return
    if not 设备列表:
        print("未检测到已连接的 Android 设备，跳过端口转发", flush=True)
        return
    # 后端、站点静态资源和 Metro 都需要转发；真机重连后缺任何一个都会导致请求、
    # 默认头像或图标字体加载失败。
    for 端口 in ("8000", "5173", str(PHONE_DEV_PORT)):
        for 设备 in 设备列表:
            try:
                结果 = subprocess.run(
                    [adb, "-s", 设备, "reverse", f"tcp:{端口}", f"tcp:{端口}"],
                    capture_output=True,
                    text=True,
                    timeout=15,
                )
            except (OSError, subprocess.SubprocessError) as error:
                print(f"设备 {设备} 设置端口 {端口} 转发失败：{error}", flush=True)
                continue
            if 结果.returncode != 0:
                信息 = (结果.stderr or 结果.stdout).strip()
                print(f"设备 {设备} 设置端口 {端口} 转发失败：{信息}", flush=True)
    print(f"已设置 adb 端口转发（后端 8000、站点 5173、Metro {PHONE_DEV_PORT}），设备：{', '.join(设备列表)}", flush=True)


def _读取设备ABI(adb: str, 设备: str) -> str:
    """读取 Android 设备的主 ABI，读取不到时返回空字符串。"""
    try:
        return subprocess.run(
            [adb, "-s", 设备, "shell", "getprop", "ro.product.cpu.abi"],
            capture_output=True,
            text=True,
            timeout=15,
        ).stdout.strip()
    except (OSError, subprocess.SubprocessError) as error:
        raise RuntimeError(f"读取设备 {设备} 架构失败：{error}") from error


def _规范化设备ABI(设备ABI: str) -> str:
    """统一设备 ABI 写法；armeabi 老设备可运行 armeabi-v7a 产物。"""
    规范ABI = 设备ABI.strip().lower()
    return "armeabi-v7a" if 规范ABI == "armeabi" else 规范ABI


def _检测已连接设备架构() -> list[tuple[str, str]]:
    """读取已连接 Android 设备及其主 ABI。"""
    adb = _找到adb()
    if adb is None:
        raise RuntimeError("未找到 adb，无法读取设备架构")
    设备列表 = _已连接Android设备(adb)
    if not 设备列表:
        raise RuntimeError("未检测到已连接的 Android 设备，无法按设备架构选择安装包")
    return [(设备, _读取设备ABI(adb, 设备)) for 设备 in 设备列表]


def _设备匹配架构档位(设备ABI: str) -> str:
    """为设备 ABI 选择最匹配的构建档位，优先单架构包；未知架构回退合并包。"""
    规范ABI = _规范化设备ABI(设备ABI)
    if not 规范ABI:
        return "all"
    for profile_key, profile in APK_ARCH_CONFIG.items():
        if profile["architectures"] == (规范ABI,):
            return profile_key
    return "all"


def _选择设备匹配APK(设备ABI: str, 已构建: list[tuple[str, Path]]) -> Path | None:
    """在已构建的 APK 中为设备挑选最匹配的一个，优先单架构包。"""
    规范ABI = _规范化设备ABI(设备ABI)
    if not 规范ABI:
        # 设备架构未知时只能退回包含全部架构的合并包兜底。
        return next((apk for profile_key, apk in 已构建 if profile_key == "all"), None)
    匹配 = [
        (profile_key, apk)
        for profile_key, apk in 已构建
        if 规范ABI in APK_ARCH_CONFIG[profile_key]["architectures"]
    ]
    if not 匹配:
        return None
    # 架构列表越短越贴合设备（单架构包最优，合并包次之）。
    _, 目标APK = min(
        匹配,
        key=lambda item: len(APK_ARCH_CONFIG[item[0]]["architectures"]),
    )
    return 目标APK


def _安装已构建APK(已构建: list[tuple[str, Path]]) -> None:
    """把已构建的 APK 直接安装到已连接的 Android 设备。"""
    adb = _找到adb()
    if adb is None:
        raise RuntimeError("未找到 adb，无法安装 APK")
    try:
        设备列表 = _已连接Android设备(adb)
    except RuntimeError as error:
        raise RuntimeError(str(error)) from error
    if not 设备列表:
        raise RuntimeError("未检测到已连接的 Android 设备，无法安装 APK")

    for 设备 in 设备列表:
        设备ABI = _读取设备ABI(adb, 设备)
        目标APK = _选择设备匹配APK(设备ABI, 已构建)
        if 目标APK is None:
            raise RuntimeError(
                f"设备 {设备} 的架构 {设备ABI or '未知'} 不在已构建 APK 的架构范围内，"
                "请改用 --all 或匹配的架构参数重新构建"
            )
        print(f"正在向设备 {设备} 安装 {目标APK.name}（设备架构：{设备ABI or '未知'}）…", flush=True)
        try:
            result = subprocess.run(
                [adb, "-s", 设备, "install", "-r", str(目标APK)],
                capture_output=True,
                text=True,
                timeout=300,
            )
        except (OSError, subprocess.SubprocessError) as error:
            raise RuntimeError(f"设备 {设备} 安装 APK 失败：{error}") from error
        output = (result.stdout + result.stderr).strip()
        if result.returncode != 0 or "Success" not in output:
            raise RuntimeError(f"设备 {设备} 安装 APK 失败：{output or '未知错误'}")
        print(f"已安装到设备 {设备}：{目标APK}", flush=True)


def 获取AndroidAPK输出目录(build_variant: str) -> Path:
    return PHONE_DIR / "android" / "app" / "build" / "outputs" / "apk" / build_variant


def 查找最新AndroidAPK(build_variant: str) -> Path:
    output_dir = 获取AndroidAPK输出目录(build_variant)
    candidates = [path for path in output_dir.glob("*.apk") if path.is_file()]
    if not candidates:
        raise RuntimeError(f"未找到 {build_variant} 构建产物，请检查 Gradle 输出目录: {output_dir}")
    candidates.sort(key=lambda path: path.stat().st_mtime, reverse=True)
    return candidates[0]


def 获取AndroidAPK归档目录(build_variant: str) -> Path:
    return PHONE_DIR / ".cache" / "apk" / build_variant / "architectures"


def 选择APK架构配置(options: argparse.Namespace) -> list[str]:
    if options.all:
        return APK_FULL_BUILD_ORDER.copy()
    selected: list[str] = []
    for attr_name, profile_key in (
        ("x86_all", "x86-all"),
        ("arm64_all", "arm64-all"),
        ("x86", "x86"),
        ("x86_64", "x86_64"),
        ("arm_v8a", "arm-v8a"),
        ("arm_v7a", "arm-v7a"),
    ):
        if getattr(options, attr_name, False):
            selected.append(profile_key)
    # 未显式指定时返回空列表，由调用方决定默认档位（仅安装时按设备架构选择）。
    return selected


def 复制AndroidAPK到归档目录(*, build_variant: str, profile_key: str, source_apk: Path) -> Path:
    profile = APK_ARCH_CONFIG[profile_key]
    archive_dir = 获取AndroidAPK归档目录(build_variant)
    archive_dir.mkdir(parents=True, exist_ok=True)
    target_apk = archive_dir / f"{source_apk.stem}-{profile['suffix']}{source_apk.suffix}"
    shutil.copy2(source_apk, target_apk)
    return target_apk


def _找到npx() -> str:
    npx = shutil.which("npx.cmd") or shutil.which("npx")
    if not npx:
        raise RuntimeError("未找到 npx，请先安装 Node.js")
    return npx


def _同步Android工程(env: dict[str, str]) -> None:
    """用 Expo 按 app.json 与 plugins 同步 Android 工程，保留已有构建缓存。

    Expo prebuild 默认会清空 android 目录（等同于全量重编译所有原生代码），
    这里必须带 --no-clean，仅更新配置与插件注入内容。
    """
    print("正在用 Expo 同步 Android 工程…", flush=True)
    subprocess.run(
        [
            _找到npx(),
            "expo",
            "prebuild",
            "--platform",
            "android",
            "--no-install",
            "--no-clean",
        ],
        cwd=PHONE_DIR,
        env=env,
        check=True,
    )


def 构建安卓安装包(*, build_variant: str, profile_keys: list[str]) -> list[Path]:
    if build_variant not in {"debug", "release"}:
        raise RuntimeError(f"不支持的 Android 构建类型: {build_variant}")
    if not (PHONE_DIR / "package.json").exists():
        raise RuntimeError("未找到 apps/mobile 手机端工程")

    env = _准备环境变量()
    if build_variant == "release":
        signed = 合并Android签名配置(env)
        if signed:
            print("已启用 Android Release 签名构建", flush=True)
        else:
            print("未检测到 Android Release 签名配置，将输出未签名 Release 安装包", flush=True)
    env["NODE_ENV"] = "production" if build_variant == "release" else "development"

    _确保cmake可用()
    _同步Android工程(env)
    android_dir = PHONE_DIR / "android"
    gradlew = 解析Gradlew命令(android_dir)
    task = "assembleDebug" if build_variant == "debug" else "assembleRelease"
    variant_label = "Debug" if build_variant == "debug" else "Release"

    # prebuild 会重建 android 目录；这里再清一次旧 APK，避免拿错上一轮的产物。
    shutil.rmtree(获取AndroidAPK输出目录(build_variant), ignore_errors=True)

    outputs: list[Path] = []
    total = len(profile_keys)
    for index, profile_key in enumerate(profile_keys, start=1):
        profile = APK_ARCH_CONFIG[profile_key]
        architectures = ",".join(profile["architectures"])
        print(
            f"正在执行 Android 安装包构建 [{index}/{total}]: "
            f"{task}（{profile['label']}，架构: {architectures}）",
            flush=True,
        )
        gradle_args = [
            *gradlew,
            task,
            f"-PreactNativeArchitectures={architectures}",
            "--build-cache",
            # Release 的 lintVital 会在每次打包时重新分析依赖，构建耗时较高且与产物无关。
            "-x",
            "lint",
            "-x",
            "lintVitalRelease",
            "-x",
            "test",
        ]
        if build_variant == "debug":
            # Debug 包从 Metro 读取 JS，端口必须与脚本转发的 Metro 端口一致（Gradle 默认 8081）。
            gradle_args.append(f"-PreactNativeDevServerPort={PHONE_DEV_PORT}")
        subprocess.run(
            gradle_args,
            cwd=android_dir,
            env=env,
            check=True,
        )
        source_apk = 查找最新AndroidAPK(build_variant)
        archived_apk = 复制AndroidAPK到归档目录(
            build_variant=build_variant,
            profile_key=profile_key,
            source_apk=source_apk,
        )
        size_mb = round(archived_apk.stat().st_size / 1024 / 1024, 2)
        print(f"Android 安装包构建成功: {archived_apk} [{size_mb} MB]", flush=True)
        outputs.append(archived_apk)
    print(f"{variant_label} 安装包共构建 {len(outputs)} 个", flush=True)
    return outputs


def _运行手机端开发服务(npm: str, task: str, project: Path, env: dict[str, str]) -> int:
    """启动手机端开发服务；首次 Ctrl+C 只提示，第二次才停止进程树并退出。"""
    # 独立进程组避免第一次 Ctrl+C 直接杀掉 Metro；第二次确认后才停止进程树。
    if os.name == "nt":
        process = subprocess.Popen(
            [npm, "run", task],
            cwd=project,
            env=env,
            creationflags=subprocess.CREATE_NEW_PROCESS_GROUP,
        )
    else:
        process = subprocess.Popen(
            [npm, "run", task],
            cwd=project,
            env=env,
            start_new_session=True,
        )
    while True:
        try:
            return process.wait(timeout=0.5)
        except subprocess.TimeoutExpired:
            continue
        except KeyboardInterrupt:
            print("", flush=True)
            print("收到中断信号，再按一次 Ctrl+C 才会停止手机端开发环境", flush=True)
            while True:
                try:
                    time.sleep(1)
                except KeyboardInterrupt:
                    break
            print("检测到 Ctrl+C，正在停止手机端开发环境", flush=True)
            try:
                停止进程(process.pid)
            except KeyboardInterrupt:
                pass
            try:
                process.wait(timeout=5)
            except subprocess.TimeoutExpired:
                停止进程(process.pid)
            return 130


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--phone", action="store_true", help="启动手机端开发模式")
    parser.add_argument("--apk", action="store_true", help="构建 Android APK 安装包")
    parser.add_argument("--install", action="store_true", help="构建 APK 后直接安装到已连接的 Android 设备（仅 --apk）")
    parser.add_argument("--metro", action="store_true", help="只启动 Metro 服务")
    variant_group = parser.add_mutually_exclusive_group()
    variant_group.add_argument("--debug", action="store_true", help="构建 Debug APK")
    variant_group.add_argument("--release", action="store_true", help="构建 Release APK（默认）")
    parser.add_argument("--all", action="store_true", help="构建全部 7 个架构包")
    parser.add_argument("--x86-all", dest="x86_all", action="store_true", help="x86+x86_64")
    parser.add_argument("--arm64-all", dest="arm64_all", action="store_true", help="arm64-v8a+armeabi-v7a")
    parser.add_argument("--x86", action="store_true", help="仅构建 x86 APK")
    parser.add_argument("--x86_64", action="store_true", help="仅构建 x86_64 APK")
    parser.add_argument("--arm-v8a", dest="arm_v8a", action="store_true", help="仅构建 arm64-v8a APK")
    parser.add_argument("--arm-v7a", dest="arm_v7a", action="store_true", help="仅构建 armeabi-v7a APK")
    options = parser.parse_args()

    try:
        if options.apk:
            if options.metro:
                raise RuntimeError("--metro 仅用于 --phone 开发模式")
            build_variant = "debug" if options.debug else "release"
            profile_keys = 选择APK架构配置(options)
            if not profile_keys:
                if options.install:
                    # 默认安装时按已连接设备的架构构建匹配的单架构包，避免装多架构合并包。
                    for 设备, 设备ABI in _检测已连接设备架构():
                        profile_key = _设备匹配架构档位(设备ABI)
                        print(
                            f"设备 {设备} 架构为 {设备ABI or '未知'}，"
                            f"选用 {APK_ARCH_CONFIG[profile_key]['label']} 安装包",
                            flush=True,
                        )
                        if profile_key not in profile_keys:
                            profile_keys.append(profile_key)
                else:
                    # 仅构建、不安装时保持默认的 4 架构合并包。
                    profile_keys = ["all"]
                if not profile_keys:
                    profile_keys = ["all"]
            outputs = 构建安卓安装包(build_variant=build_variant, profile_keys=profile_keys)
            if options.install:
                _安装已构建APK(list(zip(profile_keys, outputs)))
                if build_variant == "debug":
                    print("Debug 版需要连接 Metro，请运行 python tools/1.启动项目.py --phone 启动开发服务", flush=True)
            return 0

        if options.install:
            raise RuntimeError("--install 仅可与 --apk 一起使用")
        if options.debug or options.release:
            raise RuntimeError("--debug、--release 仅可与 --apk 一起使用")
        if (
            options.all or options.x86_all or options.arm64_all
            or options.x86 or options.x86_64 or options.arm_v8a or options.arm_v7a
        ):
            raise RuntimeError("架构构建参数仅可与 --apk 一起使用")

        project = Path(__file__).resolve().parents[2] / "apps" / "mobile"
        npm = shutil.which("npm.cmd") or shutil.which("npm")
        if not npm:
            parser.error("未找到 npm，请先安装 Node.js")
        if not (project / "node_modules" / ".bin" / "expo").exists():
            print("安装手机端依赖…", flush=True)
            result = subprocess.run([npm, "install", "--workspaces=false"], cwd=project)
            if result.returncode:
                return result.returncode
        task = "start" if options.metro else "android"
        if not options.metro:
            _确保cmake可用()
        _设置adb反向转发()
        print("启动栖羽手机端，端口 5174", flush=True)
        print("按两次 Ctrl+C 可停止手机端开发环境并退出。", flush=True)
        return _运行手机端开发服务(npm, task, project, _准备环境变量())
    except subprocess.CalledProcessError as exc:
        print(f"命令执行失败，返回代码为: {exc.returncode}: {exc.cmd}", file=sys.stderr)
        return exc.returncode
    except KeyboardInterrupt:
        print("", file=sys.stderr)
        print("操作已取消", file=sys.stderr)
        return 130
    except Exception as exc:
        print(f"错误: {exc}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except KeyboardInterrupt:
        raise SystemExit(130)
