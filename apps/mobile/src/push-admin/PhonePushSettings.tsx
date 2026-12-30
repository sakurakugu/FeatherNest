/** 手机推送设置：图标、发送模式、默认开关，以及设备开关、备注与顺序。 */
import React, { useEffect, useRef, useState } from 'react'
import { Text, View } from 'react-native'
import { useTheme } from '@react-navigation/native'
import { Button, Field } from '../ui'
import { Choices, Sheet, useData } from '../parts'
import {
  SettingsCard,
  SettingsFieldRow,
  SettingsHint,
  SettingsRow,
  SettingsSection,
  SettingsSwitchRow,
  SettingsTitle,
} from '../settings/ui'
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
    <Sheet
      title="手机推送设置 · 栖羽手机端"
      busy={busy}
      action={{
        label: busy ? '保存中…' : '保存',
        onPress: save,
        disabled: busy || !!error,
      }}
      close={close}
    >
      <SettingsHint>内部渠道。此处只设置云端手机渠道的接收设备；本机是否开启接收仍在“消息推送”。</SettingsHint>
      {!!error ? (
        <View style={{ gap: 8 }}>
          <Text accessibilityRole="alert" style={{ color: c.notification }}>
            {error}
          </Text>
          <Button plain label="重新读取设备" disabled={loading || busy} onPress={reload} />
        </View>
      ) : null}
      {!draft && loading ? <SettingsHint>正在读取接收设备…</SettingsHint> : null}
      {!draft && !loading && !error ? <SettingsHint>没有读取到手机推送设置。</SettingsHint> : null}
      {draft ? (
        <>
          <SettingsSection title="基础设置" padded={false}>
            <SettingsFieldRow title="默认通知图标">
              <Choices
                items={PHONE_ICON_OPTIONS}
                value={draft.icon}
                onChange={(value) => setDraft({ ...draft, icon: value as PhonePushIcon })}
              />
            </SettingsFieldRow>
            <SettingsSwitchRow
              title="新登录设备默认接收推送"
              description="仅对之后登录的手机生效"
              value={draft.default_enabled}
              onValueChange={(value) => setDraft({ ...draft, default_enabled: value })}
              disabled={busy}
              last
            />
          </SettingsSection>
          <SettingsSection title="发送模式" padded={false}>
            <SettingsFieldRow title="模式与顺序" last>
              <SendModeSetting
                mode={draft.send_mode}
                onChangeMode={(mode) => setDraft({ ...draft, send_mode: mode })}
                order={[]}
                channels={[]}
                phone
                disabled={busy}
              />
            </SettingsFieldRow>
          </SettingsSection>
          <View style={{ gap: 10 }}>
            <SettingsTitle>
              {'接收设备 · 已开启 ' + enabledCount + ' / ' + draft.devices.length}
            </SettingsTitle>
            <View style={{ gap: 12 }}>
            {draft.devices.length === 0 ? (
              <SettingsCard padded={false}>
                <SettingsRow title="暂无已登录的手机" last />
              </SettingsCard>
            ) : null}
            {draft.devices.map((device, index) => (
              <SettingsCard key={device.session_id} padded={false}>
                <SettingsRow
                  title={
                    (draft.send_mode === 'sequential' ? index + 1 + '. ' : '') +
                    device.device_name
                  }
                  description={formatDateTime(device.created_at) + ' 登录'}
                  right={
                    <Text
                      style={{
                        color: device.online ? c.primary : c.text,
                        fontSize: 14,
                        opacity: device.online ? 1 : 0.6,
                      }}
                    >
                      {device.online ? '在线' : '离线'}
                    </Text>
                  }
                />
                <SettingsFieldRow title="设备备注">
                  <Field
                    accessibilityLabel={device.device_name + ' 备注'}
                    placeholder="设备备注"
                    maxLength={60}
                    value={device.note}
                    editable={!busy}
                    onChangeText={(note) => updateDevice(index, { note })}
                  />
                </SettingsFieldRow>
                <SettingsSwitchRow
                  title="接收推送"
                  value={device.enabled}
                  onValueChange={(enabled) => updateDevice(index, { enabled })}
                  disabled={busy}
                  last={draft.send_mode !== 'sequential'}
                />
                {draft.send_mode === 'sequential' ? (
                  <View
                    style={{
                      flexDirection: 'row',
                      gap: 8,
                      paddingHorizontal: 16,
                      paddingVertical: 8,
                    }}
                  >
                    <View style={{ flex: 1 }}>
                      <Button
                        plain
                        label="上移"
                        disabled={busy || index === 0}
                        onPress={() => moveDevice(index, -1)}
                      />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Button
                        plain
                        label="下移"
                        disabled={busy || index === draft.devices.length - 1}
                        onPress={() => moveDevice(index, 1)}
                      />
                    </View>
                  </View>
                ) : null}
              </SettingsCard>
            ))}
            </View>
          </View>
          <SettingsHint>在线表示手机已连接推送服务。设备顺序就是顺序发送时的尝试顺序。</SettingsHint>
          <Button
            plain
            label={loading ? '刷新中…' : '刷新设备'}
            disabled={loading || busy}
            onPress={reload}
          />
        </>
      ) : null}
    </Sheet>
  )
}
