import React, { useState } from 'react'
import { Alert } from 'react-native'
import type { components } from '../../../../packages/api/src/generated/todos'
import { Choices, Label, Sheet, useService } from '../parts'
import { SettingsMultiSelect, SettingsSwitchRow } from '../settings/ui'
import { Button, Field } from '../ui'
import type { PushChannel } from './types'
import { SendModeSetting } from './widgets'

type Settings = components['schemas']['ReminderSettings']
const path = '/todos/reminder-settings'

export function TodoReminderSettings({ channels }: { channels: PushChannel[] }) {
  const { api, act, busy } = useService()
  const [draft, set] = useState<Settings>()
  const [offset, setOffset] = useState('')
  const [grace, setGrace] = useState('')

  function open() {
    void act(async () => {
      const config = await api<Settings>(path)
      setOffset(String(config.default_offset_minutes))
      setGrace(String(config.grace_minutes))
      set({
        ...config,
        channel_ids: config.channel_ids.filter((id) => channels.some((item) => item.id === id)),
      })
    })
  }

  function save() {
    if (!draft) return
    void act(async () => {
      if (!/^[0-9]+$/.test(offset) || Number(offset) > 525600)
        throw Error('提前分钟数应为 0 到 525600 的整数')
      if (!/^[0-9]+$/.test(grace) || Number(grace) < 1 || Number(grace) > 1440)
        throw Error('补发有效期应为 1 到 1440 分钟')
      if (!/^([01][0-9]|2[0-3]):[0-5][0-9]$/.test(draft.date_only_time))
        throw Error('请按 HH:mm 填写提醒时间')
      await api<void>(path, 'PUT', {
        ...draft,
        default_offset_minutes: Number(offset),
        grace_minutes: Number(grace),
      })
      set(undefined)
      Alert.alert('待办提醒设置已保存')
    })
  }

  return (
    <>
      <Button outline label="待办提醒" disabled={busy || !channels.length} onPress={open} />
      {draft && (
        <Sheet
          title="待办提醒"
          busy={busy}
          close={() => set(undefined)}
          action={{ label: '保存', onPress: save, disabled: busy }}
        >
          <SettingsSwitchRow
            title="启用待办提醒"
            value={draft.enabled}
            onValueChange={(enabled) => set({ ...draft, enabled })}
          />
          <Label>默认提前分钟数（0 表示截止时）</Label>
          <Field keyboardType="numeric" value={offset} onChangeText={setOffset} />
          <Label>仅填日期时的提醒时间</Label>
          <Field
            placeholder="HH:mm"
            value={draft.date_only_time}
            onChangeText={(date_only_time) => set({ ...draft, date_only_time })}
          />
          <Label>默认推送渠道</Label>
          <SettingsMultiSelect
            items={channels.map((item) => [item.id, item.name])}
            values={draft.channel_ids}
            disabledValues={channels
              .filter((item) => !item.enabled && !draft.channel_ids.includes(item.id))
              .map((item) => item.id)}
            placeholder="未选择时只发送指定渠道的待办"
            onChange={(channel_ids) => set({ ...draft, channel_ids })}
          />
          <SendModeSetting
            mode={draft.send_mode}
            onChangeMode={(send_mode) => set({ ...draft, send_mode })}
            order={draft.channel_ids}
            onChangeOrder={(channel_ids) => set({ ...draft, channel_ids })}
            channels={channels}
            disabled={busy}
          />
          <Label>补发有效期（分钟）</Label>
          <Field keyboardType="numeric" value={grace} onChangeText={setGrace} />
          <Label>失败重试次数（依次等待 1、3、5 分钟）</Label>
          <Choices
            items={['0', '1', '2', '3'].map((n) => [n, n + ' 次'])}
            value={String(draft.max_retries)}
            onChange={(n) => set({ ...draft, max_retries: Number(n) })}
          />
        </Sheet>
      )}
    </>
  )
}
