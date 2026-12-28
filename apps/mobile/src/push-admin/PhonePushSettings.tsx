/** 手机推送设置：图标、发送模式、默认开关，以及设备开关、备注与顺序。 */
import React, { useEffect, useRef, useState } from 'react'
import { Switch, Text, View } from 'react-native'
import { useTheme } from '@react-navigation/native'
import { Button, Field, styles as s } from '../ui'
import { Choices, Label, Sheet, useData } from '../parts'
import { getPhoneSettings, savePhoneSettings } from './api'
import { PHONE_AUTO_REFRESH_MS, PHONE_ICON_OPTIONS } from './constants'
import {
  formatDateTime,
  mergePhoneDraft,
  moveInList,
  phoneDraftFromConfig,
  phoneUpdateFromDraft,
} from './helpers'
import type { PhonePushDraft, PhonePushIcon } from './types'
import { SendModeSetting, SwitchRow } from './widgets'

export function PhonePushSettings({
  close,
  onSaved,
}: {
  close: () => void
  onSaved?: () => void
}) {
  const { colors: c } = useTheme()
  const source = useData((api) => getPhoneSettings(api), 'push-phone-settings')
  const { data, loading, error, api, act, busy, reload } = source
  const [draft, setDraft] = useState<PhonePushDraft | null>(null)
  const serverRef = useRef<PhonePushDraft | null>(null)
  const busyRef = useRef(busy)
  const loadingRef = useRef(loading)
  const reloadRef = useRef(reload)
  busyRef.current = busy
  loadingRef.current = loading
  reloadRef.current = reload

  // 收到新的设备列表时保留未保存的开关、备注与当前排序，新登录设备排在末尾。
  useEffect(() => {
    if (!data) return
    const incoming = phoneDraftFromConfig(data)
    const previousServer = serverRef.current
    setDraft((previous) => mergePhoneDraft(previous, incoming, previousServer))
    serverRef.current = incoming
  }, [data])

  // 定时刷新在线状态与登录设备；与云端弹窗一致，但不打断正在进行的保存。
  useEffect(() => {
    const timer = setInterval(() => {
      if (!busyRef.current && !loadingRef.current) reloadRef.current()
    }, PHONE_AUTO_REFRESH_MS)
    return () => clearInterval(timer)
  }, [])

  function updateDevice(index: number, patch: Partial<PhonePushDraft['devices'][number]>) {
    setDraft((previous) => {
      if (!previous) return previous
      return {
        ...previous,
        devices: previous.devices.map((device, i) =>
          i === index ? { ...device, ...patch } : device,
        ),
      }
    })
  }

  function moveDevice(index: number, step: -1 | 1) {
    setDraft((previous) =>
      previous ? { ...previous, devices: moveInList(previous.devices, index, step) } : previous,
    )
  }

  function save() {
    if (!draft || busy) return
    const payload = phoneUpdateFromDraft(draft)
    void act(async () => {
      await savePhoneSettings(api, payload)
      close()
      onSaved?.()
    })
  }

  const enabledCount = draft ? draft.devices.filter((device) => device.enabled).length : 0

  return (
    <Sheet title="手机推送设置 · 栖羽手机端" busy={busy} close={close}>
      <Label>内部渠道。此处只设置云端手机渠道的接收设备；本机是否开启接收仍在“消息推送”。</Label>
      {!!error ? (
        <View style={{ gap: 8 }}>
          <Text accessibilityRole="alert" style={{ color: c.notification }}>
            {error}
          </Text>
          <Button plain label="重新读取设备" disabled={loading || busy} onPress={reload} />
        </View>
      ) : null}
      {!draft && loading ? <Label>正在读取接收设备…</Label> : null}
      {!draft && !loading && !error ? <Label>没有读取到手机推送设置。</Label> : null}
      {draft ? (
        <>
          <Label bold>默认通知图标</Label>
          <Choices
            items={PHONE_ICON_OPTIONS}
            value={draft.icon}
            onChange={(value) => setDraft({ ...draft, icon: value as PhonePushIcon })}
          />
          <SwitchRow
            title="新登录设备默认接收推送"
            description="仅对之后登录的手机生效"
            value={draft.default_enabled}
            onValueChange={(value) => setDraft({ ...draft, default_enabled: value })}
            disabled={busy}
          />
          <Label bold>发送模式</Label>
          <SendModeSetting
            mode={draft.send_mode}
            onChangeMode={(mode) => setDraft({ ...draft, send_mode: mode })}
            order={[]}
            channels={[]}
            phone
            disabled={busy}
          />
          <Label bold>
            {'接收设备 · 已开启 ' + enabledCount + ' / ' + draft.devices.length}
          </Label>
          {draft.devices.length === 0 ? <Label>暂无已登录的手机</Label> : null}
          {draft.devices.map((device, index) => (
            <View
              key={device.session_id}
              style={[s.card, { backgroundColor: c.card, gap: 10 }]}
            >
              <View style={[s.row, { justifyContent: 'space-between', alignItems: 'flex-start' }]}>
                <View style={{ flex: 1 }}>
                  <Text style={{ color: c.text, fontSize: 16, fontWeight: '600' }}>
                    {(draft.send_mode === 'sequential' ? index + 1 + '. ' : '') + device.device_name}
                  </Text>
                  <Text style={[s.small, { color: c.text }]}>
                    {formatDateTime(device.created_at) + ' 登录'}
                  </Text>
                </View>
                <Text
                  style={{
                    color: device.online ? c.primary : c.text,
                    opacity: device.online ? 1 : 0.6,
                  }}
                >
                  {device.online ? '在线' : '离线'}
                </Text>
              </View>
              <Field
                accessibilityLabel={device.device_name + ' 备注'}
                placeholder="设备备注"
                maxLength={60}
                value={device.note}
                editable={!busy}
                onChangeText={(note) => updateDevice(index, { note })}
              />
              <View style={[s.row, { justifyContent: 'space-between' }]}>
                <Label>接收推送</Label>
                <Switch
                  accessibilityLabel={device.device_name + ' 接收推送'}
                  value={device.enabled}
                  disabled={busy}
                  onValueChange={(enabled) => updateDevice(index, { enabled })}
                  trackColor={{ false: c.border, true: c.primary }}
                  thumbColor={device.enabled ? c.background : c.card}
                />
              </View>
              {draft.send_mode === 'sequential' ? (
                <View style={[s.row]}>
                  <Button
                    plain
                    label="上移"
                    disabled={busy || index === 0}
                    onPress={() => moveDevice(index, -1)}
                  />
                  <Button
                    plain
                    label="下移"
                    disabled={busy || index === draft.devices.length - 1}
                    onPress={() => moveDevice(index, 1)}
                  />
                </View>
              ) : null}
            </View>
          ))}
          <Label>在线表示手机已连接推送服务。设备顺序就是顺序发送时的尝试顺序。</Label>
          <View style={[s.row, { flexWrap: 'wrap' }]}>
            <Button
              plain
              label={loading ? '刷新中…' : '刷新设备'}
              disabled={loading || busy}
              onPress={reload}
            />
          </View>
          <Button
            label={busy ? '保存中…' : '保存手机推送设置'}
            disabled={busy || !!error}
            onPress={save}
          />
        </>
      ) : null}
    </Sheet>
  )
}
