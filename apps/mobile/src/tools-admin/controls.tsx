import React, { useMemo, useRef, useState } from 'react'
import {
  AccessibilityActionEvent,
  ActivityIndicator,
  LayoutChangeEvent,
  PanResponder,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native'
import { useTheme } from '@react-navigation/native'
import { themeTint, useAppearance } from '../appearance'

export function ToolCard({
  title,
  subtitle,
  children,
}: {
  title?: string
  subtitle?: string
  children: React.ReactNode
}) {
  const { colors: c } = useTheme()
  return (
    <View style={{ backgroundColor: c.card, borderRadius: 22, padding: 16, gap: 12 }}>
      {!!title && (
        <View>
          <Text style={{ color: c.text, fontSize: 17, fontWeight: '700' }}>{title}</Text>
          {!!subtitle && (
            <Text style={{ color: c.text, opacity: 0.62, fontSize: 13, lineHeight: 19, marginTop: 4 }}>
              {subtitle}
            </Text>
          )}
        </View>
      )}
      {children}
    </View>
  )
}

export function ChipGroup<T extends string>({
  items,
  value,
  onChange,
  disabled = false,
}: {
  items: Array<[T, string]>
  value: T
  onChange: (value: T) => void
  disabled?: boolean
}) {
  const { colors: c } = useTheme()
  const { hue } = useAppearance()
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
      {items.map(([id, label]) => {
        const active = value === id
        return (
          <Pressable
            key={id}
            accessibilityRole="radio"
            accessibilityState={{ checked: active, disabled }}
            disabled={disabled}
            onPress={() => onChange(id)}
            style={{
              paddingHorizontal: 13,
              paddingVertical: 9,
              minHeight: 38,
              justifyContent: 'center',
              borderRadius: 14,
              borderWidth: 1,
              borderColor: active ? c.primary : c.border,
              backgroundColor: active ? themeTint(hue, 0.18) : 'transparent',
              opacity: disabled ? 0.45 : 1,
            }}
          >
            <Text style={{ color: active ? c.primary : c.text, fontWeight: active ? '700' : '500', fontSize: 14 }}>
              {label}
            </Text>
          </Pressable>
        )
      })}
    </View>
  )
}

export type ActionButtonTone = 'primary' | 'soft' | 'danger'

export function ActionButton({
  label,
  onPress,
  disabled = false,
  busy = false,
  tone = 'primary',
  compact = false,
  accessibilityLabel,
}: {
  label: string
  onPress: () => void
  disabled?: boolean
  busy?: boolean
  tone?: ActionButtonTone
  compact?: boolean
  accessibilityLabel?: string
}) {
  const { colors: c, dark } = useTheme()
  const blocked = disabled || busy
  // 禁用态统一改为边框色底和正文色字，保持可读，不再整体压低透明度。
  const background = blocked
    ? c.border
    : tone === 'primary'
      ? c.primary
      : tone === 'danger'
        ? '#c54343'
        : c.border
  const foreground = blocked
    ? c.text
    : tone === 'soft'
      ? c.text
      : tone === 'danger'
        ? '#fff'
        : dark
          ? '#10332c'
          : '#fff'
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled: blocked, busy }}
      disabled={blocked}
      onPress={onPress}
      style={({ pressed }) => ({
        minHeight: compact ? 38 : 48,
        paddingHorizontal: compact ? 12 : 16,
        paddingVertical: compact ? 7 : 10,
        alignItems: 'center',
        justifyContent: 'center',
        borderRadius: compact ? 13 : 16,
        backgroundColor: background,
        opacity: blocked ? 0.7 : pressed ? 0.72 : 1,
        flexDirection: 'row',
        gap: 7,
      })}
    >
      {busy && <ActivityIndicator size="small" color={foreground} />}
      <Text style={{ color: foreground, fontWeight: '700', fontSize: compact ? 13 : 15, textAlign: 'center' }}>
        {label}
      </Text>
    </Pressable>
  )
}

export function ValueSlider({
  label,
  value,
  min,
  max,
  step = 1,
  onChange,
  disabled = false,
  formatValue,
}: {
  label: string
  value: number
  min: number
  max: number
  step?: number
  onChange: (value: number) => void
  disabled?: boolean
  formatValue?: (value: number) => string
}) {
  const { colors: c } = useTheme()
  const [trackWidth, setTrackWidth] = useState(0)
  const widthRef = useRef(0)
  const latest = useRef({ value, min, max, step, onChange, disabled })
  latest.current = { value, min, max, step, onChange, disabled }
  const safeMax = Math.max(min + step, max)
  const ratio = Math.max(0, Math.min(1, (value - min) / (safeMax - min)))
  const dragStartValue = useRef(value)

  function clampValue(next: number) {
    const { min: low, max: high, step: unit, onChange: change } = latest.current
    if (latest.current.disabled) return
    const stepped = Math.round((next - low) / unit) * unit + low
    const clamped = Math.max(low, Math.min(Math.max(low, high), stepped))
    if (Math.abs(clamped - latest.current.value) > Math.max(unit / 1000, 1e-9)) change(clamped)
  }

  const responder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => !latest.current.disabled,
        onMoveShouldSetPanResponder: () => !latest.current.disabled,
        onPanResponderGrant: (event) => {
          const width = widthRef.current
          if (!width) return
          const x = Math.max(0, Math.min(width, event.nativeEvent.locationX))
          const { min: low, max: high, step: unit, onChange: change, disabled: off } = latest.current
          if (off) return
          const top = Math.max(low + unit, high)
          const raw = low + (x / width) * (top - low)
          const stepped = Math.max(low, Math.min(top, Math.round((raw - low) / unit) * unit + low))
          dragStartValue.current = stepped
          change(stepped)
        },
        onPanResponderMove: (_event, gesture) => {
          const width = widthRef.current
          if (!width) return
          const { min: low, max: high, step: unit } = latest.current
          const delta = (gesture.dx / width) * (Math.max(low + unit, high) - low)
          clampValue(dragStartValue.current + delta)
        },
      }),
    [],
  )

  function onTrackLayout(event: LayoutChangeEvent) {
    const width = event.nativeEvent.layout.width
    widthRef.current = width
    setTrackWidth(width)
  }

  function onAccessibilityAction(event: AccessibilityActionEvent) {
    const { step: unit } = latest.current
    if (event.nativeEvent.actionName === 'increment') clampValue(latest.current.value + unit)
    else if (event.nativeEvent.actionName === 'decrement') clampValue(latest.current.value - unit)
  }

  function nudge(direction: -1 | 1) {
    const unit = latest.current.step
    clampValue(latest.current.value + direction * (unit >= 1 ? unit : Math.max(unit, 1)))
  }

  const display = formatValue ? formatValue(value) : String(Math.round(value * 100) / 100)
  return (
    <View style={{ gap: 6, opacity: disabled ? 0.45 : 1 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <Text style={{ color: c.text, opacity: 0.78, fontSize: 13 }}>{label}</Text>
        <Text style={{ color: c.text, fontSize: 13, fontWeight: '700' }}>{display}</Text>
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={label + ' 减少'}
          disabled={disabled}
          onPress={() => nudge(-1)}
          hitSlop={8}
          style={styles.nudge}
        >
          <Text style={{ color: c.text, fontSize: 18, fontWeight: '700' }}>−</Text>
        </Pressable>
        <View
          accessible
          accessibilityRole="adjustable"
          accessibilityLabel={label}
          accessibilityValue={{ min, max: safeMax, now: value, text: display }}
          accessibilityActions={[{ name: 'increment', label: '增加' }, { name: 'decrement', label: '减少' }]}
          onAccessibilityAction={onAccessibilityAction}
          onLayout={onTrackLayout}
          {...responder.panHandlers}
          style={{ flex: 1, height: 34, justifyContent: 'center' }}
        >
          <View style={{ height: 6, borderRadius: 3, backgroundColor: c.border, overflow: 'hidden' }}>
            <View style={{ width: (ratio * 100).toFixed(2) + '%', height: 6, backgroundColor: c.primary }} />
          </View>
          {trackWidth > 0 && (
            <View
              pointerEvents="none"
              style={{
                position: 'absolute',
                left: Math.max(0, Math.min(trackWidth - 18, ratio * trackWidth - 9)),
                width: 18,
                height: 18,
                borderRadius: 9,
                backgroundColor: c.primary,
                borderWidth: 2,
                borderColor: c.card,
              }}
            />
          )}
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={label + ' 增加'}
          disabled={disabled}
          onPress={() => nudge(1)}
          hitSlop={8}
          style={styles.nudge}
        >
          <Text style={{ color: c.text, fontSize: 18, fontWeight: '700' }}>+</Text>
        </Pressable>
      </View>
    </View>
  )
}

export function ProgressBar({ progress, tone = 'primary' }: { progress: number; tone?: 'primary' | 'danger' }) {
  const { colors: c } = useTheme()
  const value = Math.max(0, Math.min(100, progress))
  return (
    <View style={{ height: 8, borderRadius: 4, backgroundColor: c.border, overflow: 'hidden' }}>
      <View
        style={{
          width: value + '%',
          height: 8,
          backgroundColor: tone === 'danger' ? '#c54343' : c.primary,
        }}
      />
    </View>
  )
}

export function Notice({
  text,
  tone = 'info',
}: {
  text: string
  tone?: 'info' | 'warning' | 'error' | 'success'
}) {
  const { colors: c, dark } = useTheme()
  const background =
    tone === 'error'
      ? dark ? '#3a1717' : '#fdecec'
      : tone === 'warning'
        ? dark ? '#3a2c12' : '#fff4da'
        : tone === 'success'
          ? dark ? '#143326' : '#e7f6ed'
          : c.card
  const color = tone === 'error' ? '#e86a6a' : tone === 'warning' ? '#b0741a' : tone === 'success' ? '#2e9e6b' : c.text
  return (
    <View style={{ backgroundColor: background, borderRadius: 14, paddingHorizontal: 12, paddingVertical: 10 }}>
      <Text style={{ color, fontSize: 13, lineHeight: 20 }}>{text}</Text>
    </View>
  )
}

export function EmptyHint({ text }: { text: string }) {
  const { colors: c } = useTheme()
  return (
    <View style={{ paddingVertical: 18, alignItems: 'center' }}>
      <Text style={{ color: c.text, opacity: 0.5, fontSize: 14, textAlign: 'center' }}>{text}</Text>
    </View>
  )
}

export function KeyValueRows({ rows }: { rows: Array<[string, string]> }) {
  const { colors: c } = useTheme()
  return (
    <View style={{ gap: 7 }}>
      {rows.map(([key, value]) => (
        <View key={key} style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 10 }}>
          <Text style={{ color: c.text, opacity: 0.55, fontSize: 13, width: 78 }}>{key}</Text>
          <Text style={{ color: c.text, fontSize: 13, fontWeight: '600', flex: 1 }}>{value}</Text>
        </View>
      ))}
    </View>
  )
}

const styles = StyleSheet.create({
  nudge: {
    width: 34,
    height: 34,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
})
