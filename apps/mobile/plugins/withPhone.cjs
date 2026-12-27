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
    return c
  })
  withAppBuildGradle(config, (c) => {
    if (!c.modResults.contents.includes('play-services-code-scanner'))
      c.modResults.contents +=
        "\ndependencies { implementation 'com.google.android.gms:play-services-code-scanner:16.1.0'; implementation 'com.google.mlkit:barcode-scanning:17.3.0' }\n"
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
      const legacy = path.join(c.modRequest.projectRoot, '../phone/android/app/src/main')
      const out = path.join(base, 'java', ...pkg.split('.'))
      fs.mkdirSync(path.join(out, 'push'), { recursive: true })
      fs.copyFileSync(path.join(__dirname, 'PhonePackage.kt'), path.join(out, 'PhonePackage.kt'))
      for (const file of ['PhoneNotifications.java', 'PhonePushService.java']) {
        const src = fs.readFileSync(
          path.join(legacy, 'java/com/sakurakugu/feathernest/push', file),
          'utf8',
        )
        fs.writeFileSync(
          path.join(out, 'push', file),
          src.replaceAll('com.sakurakugu.feathernest.', pkg + '.'),
        )
      }
      for (const icon of fs
        .readdirSync(path.join(legacy, 'res/drawable'))
        .filter((x) => x.startsWith('ic_push_')))
        fs.copyFileSync(
          path.join(legacy, 'res/drawable', icon),
          path.join(base, 'res/drawable', icon),
        )
      return c
    },
  ])
}
