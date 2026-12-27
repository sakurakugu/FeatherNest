import { Capacitor, registerPlugin } from '@capacitor/core'
import { 解析当前API基地址 } from '@feathernest/api'
import { ref } from 'vue'
import { 获取存储的手机令牌 } from '../shared/auth/device-token'

interface PhonePushPlugin {
  getDeviceName(): Promise<{ name: string }>
  checkAccess(options: { request: boolean }): Promise<{ granted: boolean }>
  configure(options: { token?: string; url?: string; key?: string }): Promise<void>
  openSettings(): Promise<void>
}

const plugin = registerPlugin<PhonePushPlugin>('PhonePush')
const enabledKey = 'feathernest:push-enabled'
const permissionKey = 'feathernest:push-requested'
const cursorKey = 'feathernest:push-subscription'
export const 支持手机推送 = Capacitor.getPlatform() === 'android'
export const 手机推送开启 = ref(localStorage.getItem(enabledKey) !== 'false')
export const 推送提示 = ref('')
let version = 0
let requesting = false

export async function 获取手机设备名称() {
  if (支持手机推送) {
    try {
      const { name } = await plugin.getDeviceName()
      if (name.trim()) return name.trim().slice(0, 100)
    } catch {
      console.warn('读取手机品牌和型号失败')
    }
  }
  return '栖羽手机端'
}

export async function 同步手机推送() {
  if (!支持手机推送) return
  const token = 获取存储的手机令牌()
  const current = ++version
  推送提示.value = ''
  try {
    if (!token || !手机推送开启.value) {
      localStorage.removeItem(cursorKey)
      await plugin.configure({})
      return
    }
    const request = !localStorage.getItem(permissionKey)
    if (request) {
      localStorage.setItem(permissionKey, 'true')
      requesting = true
    }
    const { granted } = await plugin.checkAccess({ request })
    if (current !== version) return
    if (!granted) {
      await plugin.configure({})
      推送提示.value = '请在系统设置中允许通知'
      return
    }
    const url = 解析当前API基地址().replace(/\/+$/, '') + '/notifications/phone/stream'
    const key = localStorage.getItem(cursorKey) || crypto.randomUUID()
    localStorage.setItem(cursorKey, key)
    await plugin.configure({ token, url, key })
  } catch {
    推送提示.value = '启动失败，请重新开启推送'
    console.warn('同步手机推送失败')
  } finally {
    requesting = false
  }
}

export function 手机推送回到前台() {
  if (!requesting) void 同步手机推送()
}

export function 切换手机推送(enabled: boolean) {
  手机推送开启.value = enabled
  localStorage.setItem(enabledKey, String(enabled))
  void 同步手机推送()
}

export function 打开通知设置() {
  void plugin.openSettings()
}
