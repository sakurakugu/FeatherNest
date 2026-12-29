const {
  withAndroidManifest,
  withAppBuildGradle,
  withMainApplication,
  withDangerousMod,
} = require('expo/config-plugins')
const fs = require('node:fs'),
  path = require('node:path')
module.exports = (config) => {
  const pkg = config.android.package
  config.android.permissions = [
    ...new Set([
      ...(config.android.permissions || []),
      ...[
        'POST_NOTIFICATIONS',
        'CAMERA',
        'ACCESS_NETWORK_STATE',
        'PACKAGE_USAGE_STATS',
        'FOREGROUND_SERVICE',
        'FOREGROUND_SERVICE_SPECIAL_USE',
      ].map((x) => 'android.permission.' + x),
    ]),
  ]
  withAndroidManifest(config, (c) => {
    const app = c.modResults.manifest.application[0]
    const name = pkg + '.push.PhonePushService'
    app.service = (app.service || []).filter((x) => x.$['android:name'] !== name)
    app.service.push({
      $: {
        'android:name': name,
        'android:exported': 'false',
        'android:foregroundServiceType': 'specialUse',
      },
      property: [
        {
          $: {
            'android:name': 'android.app.PROPERTY_SPECIAL_USE_FGS_SUBTYPE',
            'android:value': '按用户设置保持自建通知连接，接收个人提醒和服务器告警',
          },
        },
      ],
    })
    const scanName = pkg + '.ScanActivity'
    app.activity = (app.activity || []).filter((x) => x.$['android:name'] !== scanName)
    app.activity.push({
      $: {
        'android:name': scanName,
        'android:exported': 'false',
        'android:theme': '@style/AppTheme',
        'android:screenOrientation': 'portrait',
      },
    })
    return c
  })
  withAppBuildGradle(config, (c) => {
    const deps = [
      "implementation 'com.google.mlkit:barcode-scanning:17.3.0'",
      "implementation 'androidx.camera:camera-core:1.5.2'",
      "implementation 'androidx.camera:camera-camera2:1.5.2'",
      "implementation 'androidx.camera:camera-lifecycle:1.5.2'",
      "implementation 'androidx.camera:camera-view:1.5.2'",
    ]
    for (const dep of deps) {
      if (!c.modResults.contents.includes(dep))
        c.modResults.contents += `\ndependencies { ${dep} }\n`
    }
    return c
  })
  withMainApplication(config, (c) => {
    const code = c.modResults.contents
    if (!code.includes('add(PhonePackage())')) {
      const marker = 'PackageList(this).packages.apply {'
      if (!code.includes(marker)) throw Error('未找到原生包注册位置')
      c.modResults.contents = code.replace(marker, marker + '\n          add(PhonePackage())')
    }
    return c
  })
  return withDangerousMod(config, [
    'android',
    async (c) => {
      const base = path.join(c.modRequest.platformProjectRoot, 'app/src/main')
      const native = path.join(__dirname, 'android')
      const out = path.join(base, 'java', ...pkg.split('.'))
      fs.mkdirSync(path.join(out, 'push'), { recursive: true })
      fs.copyFileSync(path.join(__dirname, 'PhonePackage.kt'), path.join(out, 'PhonePackage.kt'))
      fs.copyFileSync(path.join(__dirname, 'ScanActivity.kt'), path.join(out, 'ScanActivity.kt'))
      for (const file of ['PhoneNotifications.java', 'PhonePushService.java']) {
        const src = fs.readFileSync(
          path.join(native, 'push', file),
          'utf8',
        )
        fs.writeFileSync(
          path.join(out, 'push', file),
          src.replaceAll('com.sakurakugu.feathernest.', pkg + '.'),
        )
      }
      for (const icon of fs
        .readdirSync(path.join(native, 'drawable'))
        .filter((x) => x.startsWith('ic_push_') || x.startsWith('ic_scan_')))
        fs.copyFileSync(
          path.join(native, 'drawable', icon),
          path.join(base, 'res/drawable', icon),
        )
      // ML Kit 通过反射加载 AndroidManifest 里的 ComponentRegistrar，R8 必须保留其成员。
      const proguardFile = path.join(c.modRequest.platformProjectRoot, 'app/proguard-rules.pro')
      const proguardMarker = '# ---- 栖羽：ML Kit 组件注册保留规则 ----'
      const proguardRule = [
        proguardMarker,
        '-keep class * implements com.google.firebase.components.ComponentRegistrar { *; }',
      ].join('\n')
      const proguardContent = fs.existsSync(proguardFile) ? fs.readFileSync(proguardFile, 'utf8') : ''
      if (!proguardContent.includes(proguardMarker)) {
        fs.writeFileSync(
          proguardFile,
          (proguardContent.trimEnd() ? proguardContent.trimEnd() + '\n\n' : '') + proguardRule + '\n',
        )
      }
      // Debug 包在应用名后追加 dev，便于与 Release 包区分
      const debugValues = path.join(base, '..', 'debug', 'res', 'values')
      fs.mkdirSync(debugValues, { recursive: true })
      fs.writeFileSync(
        path.join(debugValues, 'strings.xml'),
        '<resources>\n  <string name="app_name">栖羽 dev</string>\n</resources>\n',
      )
      return c
    },
  ])
}
