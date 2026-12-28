import React from 'react'
import { Pressable, Text, View } from 'react-native'
import { useTheme } from '@react-navigation/native'
import { styles as s } from '../ui'

/** 设置子页顶部的返回栏。 */
export function SettingsHeader({ title, onBack }: { title: string; onBack: () => void }) {
  const { colors: c } = useTheme()
  return (
    <View style={[s.row, { justifyContent: 'space-between' }]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="返回设置"
        hitSlop={8}
        onPress={onBack}
        style={({ pressed }) => ({
          opacity: pressed ? 0.55 : 1,
          paddingVertical: 12,
          paddingRight: 16,
        })}
      >
        <Text style={{ color: c.primary, fontSize: 16, fontWeight: '600' }}>‹ 返回</Text>
      </Pressable>
      <Text style={{ color: c.text, fontSize: 19, fontWeight: '600' }}>{title}</Text>
    </View>
  )
}

/** 设置页内的小型操作按钮。 */
export function SettingsAction({
  label,
  onPress,
  disabled = false,
  danger = false,
}: {
  label: string
  onPress: () => void
  disabled?: boolean
  danger?: boolean
}) {
  const { colors: c } = useTheme()
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => ({
        paddingHorizontal: 14,
        paddingVertical: 9,
        borderRadius: 18,
        borderWidth: 1,
        borderColor: c.border,
        backgroundColor: c.background,
        opacity: disabled ? 0.35 : pressed ? 0.6 : 1,
      })}
    >
      <Text style={{ color: danger ? c.notification : c.primary, fontSize: 14, fontWeight: '600' }}>
        {label}
      </Text>
    </Pressable>
  )
}
