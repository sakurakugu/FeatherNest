import React from 'react'
import { View } from 'react-native'
import type { components } from '../../../../packages/api/src/generated/todos'
import { Choices, Label, useData } from '../parts'
import { getChannels } from '../push-admin/api'
import { SettingsMultiSelect } from '../settings/ui'
import { Button, Field, styles as s } from '../ui'
import type { ReminderDraft, TodoFormState } from './helpers'

export function ReminderEditor({
  form,
  set,
}: {
  form: TodoFormState
  set: (patch: Partial<TodoFormState>) => void
}) {
  const { data, error } = useData(async (api) => {
    const [settings, channels] = await Promise.all([
      api<components['schemas']['ReminderSettings']>('/todos/reminder-settings'),
      getChannels(api),
    ])
    return { settings, channels }
  })
  const rules = form.reminders ?? []
  const mode = form.reminders === null ? 'default' : rules.length ? 'custom' : 'off'
  const preset: ReminderDraft = {
    type: form.endDate ? 'end' : form.startDate ? 'start' : 'custom',
    minutes: '10',
    date: '',
    time: '',
  }
  const choices = [['custom', '指定时间']]
  if (form.endDate) choices.unshift(['end', '截止前'])
  if (form.startDate) choices.unshift(['start', '开始前'])
  function change(index: number, patch: Partial<ReminderDraft>) {
    set({ reminders: rules.map((rule, i) => (i === index ? { ...rule, ...patch } : rule)) })
  }
  function hint() {
    if (error) return '读取推送设置失败'
    if (!data || mode === 'off') return ''
    if (!data.settings.enabled) return '全局待办提醒已关闭'
    if (mode === 'custom') return '填 0 到点提醒，指定时间只提醒一次'
    if (!form.endDate) return '填写截止日期后生效'
    if (!form.endTime) return '截止当天 ' + data.settings.date_only_time
    const offset = data.settings.default_offset_minutes
    return offset ? '截止前 ' + offset + ' 分钟' : '截止时'
  }
  return (
    <>
      <Label>消息提醒</Label>
      <Choices
        items={[
          ['default', '跟随默认'],
          ['custom', '自定义'],
          ['off', '关闭'],
        ]}
        value={mode}
        onChange={(value) =>
          set({ reminders: value === 'default' ? null : value === 'custom' ? [preset] : [] })
        }
      />
      {!!hint() && <Label>{hint()}</Label>}
      {rules.map((rule, index) => (
        <React.Fragment key={index}>
          <Choices
            items={choices}
            value={rule.type}
            onChange={(type) => change(index, { type: type as ReminderDraft['type'] })}
          />
          {rule.type !== 'custom' && (
            <Choices
              items={[
                ['0', '到点'],
                ['5', '5 分钟'],
                ['10', '10 分钟'],
                ['30', '30 分钟'],
                ['60', '1 小时'],
                ['1440', '1 天'],
              ]}
              value={rule.minutes}
              onChange={(minutes) => change(index, { minutes })}
            />
          )}
          <View style={s.row}>
            {rule.type === 'custom' ? (
              <>
                <Field
                  style={{ flex: 2 }}
                  placeholder="YYYY-MM-DD"
                  value={rule.date}
                  onChangeText={(date) => change(index, { date })}
                />
                <Field
                  style={{ flex: 1 }}
                  placeholder="HH:mm"
                  value={rule.time}
                  onChangeText={(time) => change(index, { time })}
                />
              </>
            ) : (
              <>
                <Field
                  style={{ flex: 1 }}
                  keyboardType="numeric"
                  value={rule.minutes}
                  onChangeText={(minutes) => change(index, { minutes })}
                />
                <Label>分钟</Label>
              </>
            )}
            <Button
              compact
              plain
              label="移除"
              onPress={() => set({ reminders: rules.filter((_, i) => i !== index) })}
            />
          </View>
        </React.Fragment>
      ))}
      {mode === 'custom' && rules.length < 20 && (
        <Button plain label="＋ 添加提醒" onPress={() => set({ reminders: [...rules, preset] })} />
      )}
      {mode !== 'off' && data && (
        <SettingsMultiSelect
          accessibilityLabel="提醒渠道"
          placeholder="使用默认推送渠道"
          values={form.channelIds}
          items={data.channels.map((item) => [item.id, item.name])}
          disabledValues={data.channels
            .filter((item) => !item.enabled && !form.channelIds.includes(item.id))
            .map((item) => item.id)}
          onChange={(channelIds) => set({ channelIds })}
        />
      )}
    </>
  )
}
