import React, { useState, useEffect } from 'react'
import { Alert, AppState, Linking, NativeModules, PermissionsAndroid, Platform } from 'react-native'
import Storage from '@react-native-async-storage/async-storage'
import { Button, Field } from './ui'
import { Page, Card, Label, useService, confirm } from './parts'
import { qrToken } from './features'
import type { Session } from './cloud'
import type {
  QrLoginTicketInfo,
  AuthCapabilities,
} from '../../../packages/domain/src/auth/types'
const phone = NativeModules.NestPhone
const key = (s: Session) => 'push:' + s.base + ':' + s.user.id
export async function push(s: Session, enabled: boolean) {
  if (!phone) {
    if (enabled) throw Error('需要安装 Android 原生版本')
    return
  }
  await phone.push(s.base + '/notifications/phone/stream', enabled ? s.token : '', s.id)
}
export function usePush(s: Session) {
  useEffect(() => {
    if (!phone) return
    let active = true
    async function sync() {
      const value = await Storage.getItem(key(s))
      if (active) await push(s, value === '1')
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
      void push(s, false).catch(() => console.warn('[栖羽] 停止推送失败'))
    }
  }, [s])
}
export function Notifications() {
  const { act, busy, session } = useService()
  const [enabled, set] = useState(false)
  useEffect(() => {
    void Storage.getItem(key(session))
      .then((v) => set(v === '1'))
      .catch(() => console.warn('[栖羽] 推送设置读取失败'))
  }, [session])
  return (
    <Page>
      <Card>
        <Label bold>后台提醒</Label>
        <Label>开启后使用 Android 前台服务保持与栖羽服务器的连接，系统会显示常驻通知。</Label>
        <Button
          disabled={busy}
          label={enabled ? '关闭推送' : '开启推送'}
          onPress={() =>
            void act(async () => {
              if (!enabled && Platform.OS === 'android' && Platform.Version >= 33)
                await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS)
              await push(session, !enabled)
              await Storage.setItem(key(session), enabled ? '0' : '1')
              set(!enabled)
            })
          }
        />
        <Button plain label="系统权限设置" onPress={() => void Linking.openSettings()} />
      </Card>
    </Page>
  )
}
export function Scan() {
  const { busy, api, act, session } = useService()
  const [text, set] = useState('')
  function inspect(mode: string) {
    void act(async () => {
      const value =
        mode === 'paste'
          ? text.trim()
          : mode === 'scan'
            ? await phone.scan()
            : await phone.pick('qr')
      if (!value) return
      const cap = await api<AuthCapabilities>('/auth/capabilities')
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
            set('')
            Alert.alert('登录已确认')
          }),
      )
    })
  }
  return (
    <Page>
      {!!phone && (
        <>
          <Button label="扫描登录二维码" disabled={busy} onPress={() => inspect('scan')} />
          <Button label="从图片识别" plain disabled={busy} onPress={() => inspect('file')} />
        </>
      )}
      <Field
        placeholder="粘贴栖羽登录二维码内容"
        autoCapitalize="none"
        autoCorrect={false}
        value={text}
        onChangeText={set}
      />
      <Button label="查看登录请求" disabled={busy || !text} onPress={() => inspect('paste')} />
    </Page>
  )
}
