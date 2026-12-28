/** 推送管理共用的多选标签、开关行、状态标签与发送模式组件。 */
import React from 'react'
import { Pressable, Switch, Text, View } from 'react-native'
import { useTheme } from '@react-navigation/native'
import { Button, styles as s } from '../ui'
import { Choices, Label } from '../parts'
import { SEND_MODE_OPTIONS } from './constants'
import { channelName, moveInList } from './helpers'
import type { PushChannel, PushSendMode } from './types'

/** 支持多选的标签组；也可逐个禁用不可选的项目。 */
export function ToggleChips({
  items,
  values,
  onChange,
  disabled = false,
  disabledValues = [],
}: {
  items: string[][]
  values: string[]
  onChange: (next: string[]) => void
  disabled?: boolean
  disabledValues?: string[]
}) {
  const { colors: c } = useTheme()
  return (
    <View style={[s.row, { flexWrap: 'wrap' }]}>
      {items.map(([id, label]) => {
        const active = values.includes(id)
        const off = disabled || disabledValues.includes(id)
        return (
          <Pressable
            key={id}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: active, disabled: off }}
            disabled={off}
            onPress={() =>
              onChange(active ? values.filter((value) => value !== id) : [...values, id])
            }
            style={{
              maxWidth: '100%',
              paddingHorizontal: 14,
              paddingVertical: 10,
              borderRadius: 22,
              backgroundColor: active ? c.primary : c.card,
              opacity: off ? 0.45 : 1,
            }}
          >
            <Text style={{ color: active ? c.background : c.text }}>{label}</Text>
          </Pressable>
        )
      })}
    </View>
  )
}

export function SwitchRow({
  title,
  description,
  value,
  onValueChange,
  disabled = false,
}: {
  title: string
  description?: string
  value: boolean
  onValueChange: (value: boolean) => void
  disabled?: boolean
}) {
  const { colors: c } = useTheme()
  return (
    <View style={[s.row, { alignItems: 'flex-start' }]}>
      <View style={{ flex: 1, gap: 3 }}>
        <Text style={{ color: c.text, fontSize: 16, fontWeight: '600' }}>{title}</Text>
        {description ? (
          <Text style={{ color: c.text, fontSize: 13, lineHeight: 19, opacity: 0.68 }}>
            {description}
          </Text>
        ) : null}
      </View>
      <Switch
        accessibilityLabel={title}
        value={value}
        disabled={disabled}
        onValueChange={onValueChange}
        trackColor={{ false: c.border, true: c.primary }}
        thumbColor={value ? c.background : c.card}
      />
    </View>
  )
}

export type BadgeTone = 'success' | 'warning' | 'danger' | 'muted'

export function StatusTag({ text, tone }: { text: string; tone: BadgeTone }) {
  const { colors: c, dark } = useTheme()
  const color =
    tone === 'success'
      ? c.primary
      : tone === 'warning'
        ? dark
          ? '#fbbf24'
          : '#b45309'
        : tone === 'danger'
          ? c.notification
          : c.text
  return (
    <Text
      style={{
        alignSelf: 'flex-start',
        fontSize: 12,
        fontWeight: '600',
        paddingHorizontal: 8,
        paddingVertical: 3,
        borderWidth: 1,
        borderColor: color,
        borderRadius: 8,
        color,
        overflow: 'hidden',
      }}
    >
      {text}
    </Text>
  )
}

/** 发送模式与顺序渠道优先级排序；手机模式由设备设置页单独维护设备顺序。 */
export function SendModeSetting({
  mode,
  onChangeMode,
  order,
  onChangeOrder,
  channels,
  phone = false,
  disabled = false,
}: {
  mode: PushSendMode
  onChangeMode: (mode: PushSendMode) => void
  order: string[]
  onChangeOrder?: (order: string[]) => void
  channels: PushChannel[]
  phone?: boolean
  disabled?: boolean
}) {
  const { colors: c } = useTheme()
  const hint = phone
    ? mode === 'parallel'
      ? '同时推送给所有已开启接收的手机，断线后可续收。'
      : '按顺序尝试已开启接收的在线手机。每台最多等待 5 秒，首台确认后停止。需要支持接收确认的客户端。'
    : mode === 'parallel'
      ? '同时发送到所有选中的可用渠道。'
      : '从上到下依次尝试，失败或不可用时切换到下一项，首次成功后停止。'
  return (
    <View style={{ gap: 8 }}>
      <View pointerEvents={disabled ? 'none' : 'auto'} style={{ opacity: disabled ? 0.55 : 1 }}>
        <Choices
          items={SEND_MODE_OPTIONS}
          value={mode}
          onChange={(value) => onChangeMode(value as PushSendMode)}
        />
      </View>
      <Label>{hint}</Label>
      {!phone && mode === 'sequential' && order.length > 1 && onChangeOrder ? (
        <View style={{ gap: 4 }}>
          {order.map((id, index) => {
            const channel = channels.find((item) => item.id === id)
            return (
              <View
                key={id}
                style={[s.row, { justifyContent: 'space-between', flexWrap: 'wrap' }]}
              >
                <Text style={{ color: c.text, flexShrink: 1 }}>
                  {index + 1 + '. ' + channelName(id, channels)}
                  {channel && channel.enabled === false ? '（已停用）' : ''}
                </Text>
                <View style={[s.row]}>
                  <Button
                    plain
                    label="上移"
                    disabled={disabled || index === 0}
                    onPress={() => onChangeOrder(moveInList(order, index, -1))}
                  />
                  <Button
                    plain
                    label="下移"
                    disabled={disabled || index === order.length - 1}
                    onPress={() => onChangeOrder(moveInList(order, index, 1))}
                  />
                </View>
              </View>
            )
          })}
        </View>
      ) : null}
    </View>
  )
}
