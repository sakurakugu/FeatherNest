import Storage from '@react-native-async-storage/async-storage'
import { useEffect } from 'react'
import { Alert, AppState, Linking, NativeModules, PermissionsAndroid, Platform, ToastAndroid } from 'react-native'
import type {
  AuthCapabilities,
  QrLoginTicketInfo,
} from '../../../packages/domain/src/auth/types'
import type { Session } from './cloud'
import { qrToken } from './features'
import { useAppearance } from './appearance'
import { confirm, useService } from './parts'
const phone = NativeModules.NestPhone
const key = (s: Session) => 'push:' + s.base + ':' + s.user.id
export async function push(s: Session, enabled: boolean) {
  if (!phone) {
    if (enabled) throw Error('需要安装 Android 原生版本')
    return
  }
  await phone.push(s.base + '/notifications/phone/stream', enabled ? s.token : '', s.id)
}
export function usePush(s: Session | null) {
  useEffect(() => {
    if (!phone || !s) return
    const current = s
    let active = true
    async function sync() {
      const value = await Storage.getItem(key(current))
      if (active) await push(current, value === '1')
    }
    function refresh() {
      void sync().catch(() => console.warn('[栖羽] 推送状态同步失败'))
    }
    refresh()
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') refresh()
    })
    return () => {
      active = false
      subscription.remove()
      void push(current, false).catch(() => console.warn('[栖羽] 停止推送失败'))
    }
  }, [s])
}
/** 读取「后台提醒」开关在本机的状态。 */
export async function readPushEnabled(s: Session) {
  const value = await Storage.getItem(key(s)).catch(() => null)
  return value === '1'
}

/** 切换后台提醒：开启前检查系统通知权限，未开启时跳转系统通知设置并返回 false。 */
export async function setPushEnabled(s: Session, enabled: boolean) {
  if (enabled) {
    if (Platform.OS === 'android' && Platform.Version >= 33) {
      const result = await PermissionsAndroid.request(
        PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS,
      )
      if (result !== PermissionsAndroid.RESULTS.GRANTED) return false
    }
    const granted = phone?.notificationPermission
      ? await phone.notificationPermission()
      : true
    if (!granted) {
      if (phone?.notificationSettings) await phone.notificationSettings()
      else await Linking.openSettings()
      return false
    }
    await push(s, true)
    await Storage.setItem(key(s), '1')
    return true
  }
  await push(s, false)
  await Storage.setItem(key(s), '0')
  return true
}

/** 扫码登录：直接打开原生扫码界面，确认后完成登录 */
export function useScanLogin() {
  const { busy, api, act, session } = useService()
  const { dark } = useAppearance()
  function scan() {
    if (!phone) return
    void act(async () => {
      const result = (await phone.scan(dark)) as
        | { value?: string | null; source?: string }
        | string
        | null
      const value = typeof result === 'string' ? result : result?.value
      const source = typeof result === 'string' ? 'camera' : result?.source ?? 'camera'
      if (!value) return
      if (source !== 'camera') {
        Alert.alert('扫描结果', value)
        return
      }
      const cap = await api<AuthCapabilities>('/auth/capabilities')
      if (!value.startsWith(cap.qr_login.scheme_prefix)) {
        Alert.alert('扫描结果', value)
        return
      }
      const token = qrToken(value, cap.qr_login.scheme_prefix)
      const info = await api<QrLoginTicketInfo>('/auth/qr/inspect', 'POST', { token })
      if (info.status !== 'pending') throw Error('此登录已确认')
      confirm(
        '允许此设备登录？',
        [
          session.base,
          info.requester_device,
          info.requester_platform,
          info.requester_ip,
          '请仅确认本人发起的登录',
        ]
          .filter(Boolean)
          .join('\n'),
        () =>
          void act(async () => {
            await api('/auth/qr/approve', 'POST', { token })
            ToastAndroid.show('登录已确认', ToastAndroid.SHORT)
          }),
      )
    })
  }
  return { busy, scan }
}
