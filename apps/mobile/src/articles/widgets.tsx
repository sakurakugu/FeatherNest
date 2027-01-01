import React from 'react'
import { Pressable, Text } from 'react-native'
import { useTheme } from '@react-navigation/native'

/** 可选中的标签样式按钮（单选与多选筛选共用）。 */
export function Chip({
  label,
  active = false,
  onPress,
  disabled = false,
}: {
  label: string
  active?: boolean
  onPress: () => void
  disabled?: boolean
}) {
  const { colors: c } = useTheme()
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: active, disabled }}
      disabled={disabled}
      onPress={onPress}
      style={{
        paddingHorizontal: 12,
        paddingVertical: 8,
        borderRadius: 16,
        borderWidth: 1,
        borderColor: active ? c.primary : c.border,
        backgroundColor: active ? c.primary : c.card,
        opacity: disabled ? 0.5 : 1,
      }}
    >
      <Text style={{ color: active ? c.background : c.text, fontSize: 14 }}>{label}</Text>
    </Pressable>
  )
}

/** 小号状态徽标（置顶、转载、可见性等）。 */
export function Badge({ label }: { label: string }) {
  const { colors: c } = useTheme()
  return (
    <Text
      style={{
        color: c.primary,
        borderColor: c.primary,
        borderWidth: 1,
        borderRadius: 6,
        paddingHorizontal: 5,
        paddingVertical: 1,
        fontSize: 11,
        overflow: 'hidden',
      }}
    >
      {label}
    </Text>
  )
}
