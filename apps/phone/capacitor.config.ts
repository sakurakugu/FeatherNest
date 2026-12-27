import type { CapacitorConfig } from '@capacitor/cli'

const config: CapacitorConfig = {
  appId: 'com.sakurakugu.feathernest',
  appName: '栖羽',
  webDir: 'dist',
  // 发布版的内置页面使用 Turnstile 和线上 API 均允许的来源。
  server: process.env.FEATHERNEST_ANDROID_BUILD_TYPE === 'release'
    ? { hostname: 'sakurakugu.com', androidScheme: 'https' }
    : undefined,
  bundledWebRuntime: false,
}

export default config
