import React, { useState, useEffect } from 'react'
import { Alert, AppState, Linking, NativeModules, PermissionsAndroid, Platform } from 'react-native'
import Storage from '@react-native-async-storage/async-storage'
import { Button, Field } from './ui'
import { Page, Card, Label, useData, useService, confirm } from './parts'
import { usageDays, qrToken, type ScreenEvent } from './features'
import type { Session } from './cloud'
import type {
  LoginSessionInfo,
  QrLoginTicketInfo,
  AuthCapabilities,
} from '../../../packages/domain/src/auth/types'
import type { DashboardStats, BlogStats } from '../../../packages/domain/src/system/types'
import { money } from './Bills'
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
export function Usage() {
  const source = useData(async () => {
    if (!phone || Number(Platform.Version) < 28) throw Error('需要 Android 9 或更新的原生版本')
    const now = Date.now()
    const events: ScreenEvent[] | null = await phone.usage(now - 8 * 86400000)
    return events ? usageDays(events, now) : null
  })
  const reload = source.reload
  useEffect(() => {
    const sub = AppState.addEventListener('change', (v) => {
      if (v === 'active') reload()
    })
    return () => sub.remove()
  }, [])
  return (
    <Page source={source}>
      <Label>近七天 · 仅在本机统计，记录范围取决于系统保留的事件。</Label>
      {source.data === null && (
        <Button label="授权使用情况访问" onPress={() => void source.act(() => phone.settings())} />
      )}
      {source.data?.map((day) => (
        <Card key={day.start}>
          <Label bold>{day.label}</Label>
          <Label>
            亮屏 {Math.floor(day.duration / 3600000)} 小时 {Math.floor(day.duration / 60000) % 60}{' '}
            分钟　解锁 {day.unlocks} 次
          </Label>
        </Card>
      ))}
    </Page>
  )
}
export function Accounts() {
  const source = useData(async (api) =>
    (
      await Promise.all(
        ['device', 'browser'].map((v) => api<LoginSessionInfo[]>('/auth/' + v + '/sessions')),
      )
    ).flat(),
  )
  const [old, previous] = useState(''),
    [next, change] = useState('')
  const { api, busy, act, reload } = source
  return (
    <Page source={source}>
      <Label bold>修改密码</Label>
      <Field secureTextEntry value={old} onChangeText={previous} placeholder="当前密码" />
      <Field secureTextEntry value={next} onChangeText={change} placeholder="新密码" />
      <Button
        label="确认修改"
        disabled={busy || !old || !next}
        onPress={() =>
          void act(async () => {
            await api('/users/me/password', 'PATCH', { current_password: old, new_password: next })
            previous('')
            change('')
            Alert.alert('密码已更新')
          })
        }
      />
      <Label bold>登录会话</Label>
      {source.data?.map((x) => (
        <Card key={x.id}>
          <Label bold>{x.device_name}</Label>
          <Label>
            {x.last_ip} · {new Date(x.last_used_at).toLocaleString()}
          </Label>
          {x.is_current ? (
            <Label>当前设备</Label>
          ) : (
            <Button
              plain
              label="撤销登录"
              onPress={() =>
                confirm(
                  '撤销该设备登录？',
                  x.device_name,
                  () =>
                    void act(async () => {
                      await api('/auth/' + x.kind + '/sessions/' + x.id, 'DELETE')
                      reload()
                    }),
                )
              }
            />
          )}
        </Card>
      ))}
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
export function Stats() {
  const source = useData(async (api) =>
    Promise.all([api<DashboardStats>('/stats/dashboard'), api<BlogStats>('/stats/blog')]),
  )
  const [d, b] = source.data ?? []
  return (
    <Page source={source}>
      {d && b && (
        <>
          <Card>
            <Label>本月结余 · {d.current_month_bill_record_count} 笔</Label>
            <Label bold>{money(d.current_month_bill_net_cent)}</Label>
            <Label>
              收入 {money(d.current_month_bill_income_cent)}　支出{' '}
              {money(d.current_month_bill_expense_cent)}
            </Label>
          </Card>
          <Card>
            <Label bold>{d.total_todos} 项待办</Label>
            <Label>
              文章 {d.total_articles} 篇　浏览 {d.total_views} 次
            </Label>
          </Card>
          <Card>
            <Label bold>博客 · {b.total_words} 字</Label>
            <Label>
              {b.total_articles} 篇文章　{b.total_categories} 个分类　{b.total_tags} 个标签
            </Label>
          </Card>
        </>
      )}
    </Page>
  )
}
