// 让生成的 Android 工程使用可用的 CMake 版本。
// AGP 默认的 CMake 3.22.1 内置 Ninja 1.10 不支持 Windows 长路径，构建原生模块时会报
// “Filename longer than 260 characters”，所以要求使用 Android SDK 中已安装的 CMake 3.31.6 及以上版本。
// 版本来源优先级：
//   1. 环境变量 EXPO_ANDROID_CMAKE_VERSION（手动强制指定）
//   2. 当前电脑 Android SDK 里已安装的最高可用版本（≥ 3.31.6 且主版本 ≤ 4）
//   3. 兜底写入 4.4.5（启动脚本会在此之前自动安装缺失的版本）
const fs = require('fs')
const path = require('path')
const { withGradleProperties } = require('expo/config-plugins')

const 最低版本 = [3, 31, 6]
const 最高主版本 = 4
const 兜底版本 = '4.4.5'
const 属性名 = 'android.cmakeVersion'

function 解析版本号(名称) {
  const match = /^(\d+)\.(\d+)\.(\d+)$/.exec(名称)
  return match ? match.slice(1).map(Number) : null
}

function 比较版本(a, b) {
  for (let i = 0; i < 3; i += 1) {
    if (a[i] !== b[i]) return a[i] - b[i]
  }
  return 0
}

function 读取已安装版本() {
  const sdk = process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT
  if (!sdk) return []
  const 目录 = path.join(sdk, 'cmake')
  let 名称列表
  try {
    名称列表 = fs.readdirSync(目录)
  } catch {
    return []
  }
  return 名称列表
    .map((名称) => ({ 名称, 版本: 解析版本号(名称) }))
    .filter(
      (项) =>
        项.版本 &&
        比较版本(项.版本, 最低版本) >= 0 &&
        项.版本[0] <= 最高主版本 &&
        fs.existsSync(path.join(目录, 项.名称, 'bin', process.platform === 'win32' ? 'cmake.exe' : 'cmake')),
    )
    .sort((a, b) => 比较版本(b.版本, a.版本))
}

function 选择版本() {
  const 指定 = (process.env.EXPO_ANDROID_CMAKE_VERSION || '').trim()
  if (指定) return 指定
  const 已安装 = 读取已安装版本()
  if (已安装.length > 0) return 已安装[0].名称
  console.warn(
    `[withCmakeVersion] 未在 Android SDK 中找到 CMake ${最低版本.join('.')} 及以上版本，先写入 ${兜底版本}。` +
      `请通过 Android SDK Manager 安装，或直接运行启动脚本自动安装。`,
  )
  return 兜底版本
}

module.exports = function withCmakeVersion(config) {
  return withGradleProperties(config, (cfg) => {
    const 版本 = 选择版本()
    cfg.modResults = cfg.modResults.filter(
      (item) => !(item.type === 'property' && item.key === 属性名),
    )
    cfg.modResults.push({ type: 'property', key: 属性名, value: 版本 })
    return cfg
  })
}
