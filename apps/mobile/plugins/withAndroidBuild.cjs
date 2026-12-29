const { withAppBuildGradle, withGradleProperties } = require('expo/config-plugins')

// 由 plugins/withAndroidBuild.cjs 注入到生成的 android/app/build.gradle。
// 从 ANDROID_SIGNING_* 环境变量（由 tools/commands/启动手机端.py 从 apps/mobile/.env 读取）
// 或 Gradle -P 属性读取 Release 签名配置；没有配置时输出未签名 Release 包。
const SIGNING_PRELUDE = [
  '// ---- 栖羽：Android Release 签名配置（plugins/withAndroidBuild.cjs 注入） ----',
  'String feathernestReadBuildConfig(String key) {',
  '    def envValue = System.getenv(key)',
  '    if (envValue != null && envValue.toString().trim()) return envValue.toString().trim()',
  '    def projectValue = project.findProperty(key)',
  '    if (projectValue != null && projectValue.toString().trim()) return projectValue.toString().trim()',
  '    return null',
  '}',
  "def feathernestReleaseStoreFile = feathernestReadBuildConfig('ANDROID_SIGNING_STORE_FILE')",
  "def feathernestReleaseStorePassword = feathernestReadBuildConfig('ANDROID_SIGNING_STORE_PASSWORD')",
  "def feathernestReleaseKeyAlias = feathernestReadBuildConfig('ANDROID_SIGNING_KEY_ALIAS')",
  "def feathernestReleaseKeyPassword = feathernestReadBuildConfig('ANDROID_SIGNING_KEY_PASSWORD')",
  "def feathernestReleaseStoreType = feathernestReadBuildConfig('ANDROID_SIGNING_STORE_TYPE')",
  'def feathernestReleaseSigningValues = [feathernestReleaseStoreFile, feathernestReleaseStorePassword, feathernestReleaseKeyAlias, feathernestReleaseKeyPassword]',
  'def feathernestHasAnyReleaseSigning = feathernestReleaseSigningValues.any { it != null && it.toString().trim() }',
  'def feathernestHasReleaseSigning = feathernestReleaseSigningValues.every { it != null && it.toString().trim() }',
  "if (feathernestHasAnyReleaseSigning && !feathernestHasReleaseSigning) {",
  "    throw new GradleException('Android Release 签名配置不完整，请检查 ANDROID_SIGNING_* 环境变量')",
  '}',
  '',
].join('\n')

// 持久化到 android/gradle.properties 的构建性能配置，避免 prebuild 覆盖后丢失。
// - 提高 Gradle 守护进程堆上限，避免大工程 R8/资源合并阶段频繁 GC；
// - 开启构建缓存，配合启动脚本的 --no-clean 让重复构建复用任务输出。
const GRADLE_PROPERTIES = {
  'org.gradle.jvmargs': '-Xmx4096m -XX:MaxMetaspaceSize=1024m -Dfile.encoding=UTF-8',
  'org.gradle.caching': 'true',
}

function 写入Gradle属性(cfg, key, value) {
  cfg.modResults = cfg.modResults.filter(
    (item) => !(item.type === 'property' && item.key === key),
  )
  cfg.modResults.push({ type: 'property', key, value })
}

module.exports = function withAndroidBuild(config) {
  config = withGradleProperties(config, (cfg) => {
    for (const [key, value] of Object.entries(GRADLE_PROPERTIES)) {
      写入Gradle属性(cfg, key, value)
    }
    return cfg
  })
  return withAppBuildGradle(config, (c) => {
    let contents = c.modResults.contents
    if (!contents.includes('feathernestHasReleaseSigning')) {
      // 1) 在 android { 之前插入读取签名配置的 Groovy 辅助代码。
      const androidStart = contents.search(/^android\s*\{/m)
      if (androidStart < 0) throw Error('未找到 android {} 配置块')
      contents = contents.slice(0, androidStart) + SIGNING_PRELUDE + '\n' + contents.slice(androidStart)

      // 2) 往 signingConfigs {} 中加入 release 签名配置。
      const signingMarker = '    signingConfigs {'
      const signingIndex = contents.indexOf(signingMarker)
      if (signingIndex < 0) throw Error('未找到 signingConfigs {} 配置块')
      const releaseSigning = [
        '    signingConfigs {',
        '        release {',
        '            if (feathernestHasReleaseSigning) {',
        '                storeFile file(feathernestReleaseStoreFile)',
        '                storePassword feathernestReleaseStorePassword',
        '                keyAlias feathernestReleaseKeyAlias',
        '                keyPassword feathernestReleaseKeyPassword',
        '                if (feathernestReleaseStoreType != null && feathernestReleaseStoreType.toString().trim()) {',
        '                    storeType feathernestReleaseStoreType',
        '                }',
        '            }',
        '        }',
      ].join('\n')
      contents = contents.slice(0, signingIndex) + releaseSigning + contents.slice(signingIndex + signingMarker.length)

      // 3) release 构建类型只在有签名配置时使用 signingConfigs.release，否则保持未签名。
      // 必须先定位到 buildTypes 块，不然会撞到上面新插入的 signingConfigs.release。
      const buildTypesIndex = contents.indexOf('buildTypes {')
      const releaseIndex = contents.indexOf('\n        release {', buildTypesIndex)
      if (releaseIndex < 0) throw Error('未找到 buildTypes 里的 release 块')
      const debugSigning = 'signingConfig signingConfigs.debug'
      const debugSigningIndex = contents.indexOf(debugSigning, releaseIndex)
      if (debugSigningIndex < 0) throw Error('未找到 release 构建类型的签名配置')
      const releaseSigningBlock = [
        'if (feathernestHasReleaseSigning) {',
        '                signingConfig signingConfigs.release',
        '            }',
      ].join('\n')
      contents =
        contents.slice(0, debugSigningIndex) +
        releaseSigningBlock +
        contents.slice(debugSigningIndex + debugSigning.length)

      // 4) 恢复旧版约定：Debug 包使用 .dev 后缀，可与 Release 包同时安装。
      const debugBlockIndex = contents.indexOf('        debug {', buildTypesIndex)
      if (debugBlockIndex >= 0 && !contents.slice(debugBlockIndex, debugBlockIndex + 300).includes('applicationIdSuffix')) {
        const newlineAfterDebug = contents.indexOf('\n', debugBlockIndex) + 1
        contents =
          contents.slice(0, newlineAfterDebug) +
          "            applicationIdSuffix '.dev'\n" +
          contents.slice(newlineAfterDebug)
      }
    }
    c.modResults.contents = contents
    return c
  })
}
