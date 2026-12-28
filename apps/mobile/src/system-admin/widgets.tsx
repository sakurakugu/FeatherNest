import React from 'react'
import { Pressable, Switch, Text, View } from 'react-native'
import { useTheme } from '@react-navigation/native'
import Ionicons from '@expo/vector-icons/Ionicons'
import { Field, styles as s } from '../ui'
import { Label } from '../parts'
import type { SSGTone } from './ssg'

/** 一行开关：左侧标题与说明，右侧开关；用于全站展示开关。 */
export function SwitchRow({
  title,
  description,
  value,
  onValueChange,
  disabled = false,
}: {
  title: string
  description: string
  value: boolean
  onValueChange: (value: boolean) => void
  disabled?: boolean
}) {
  const { colors: c } = useTheme()
  return (
    <View style={[s.row, { alignItems: 'flex-start' }]}>
      <View style={{ flex: 1, gap: 3 }}>
        <Text style={{ color: c.text, fontSize: 16, fontWeight: '600' }}>{title}</Text>
        <Text style={{ color: c.text, fontSize: 13, lineHeight: 19, opacity: 0.68 }}>
          {description}
        </Text>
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

/** 密钥输入：只显示本次输入；已保存的密钥可选择清除。 */
export function SecretField({
  label,
  value,
  onChangeText,
  hasSecret,
  clear,
  onClearChange,
  placeholder,
  disabled = false,
}: {
  label: string
  value: string
  onChangeText: (value: string) => void
  hasSecret: boolean
  clear: boolean
  onClearChange: (clear: boolean) => void
  placeholder: string
  disabled?: boolean
}) {
  const { colors: c } = useTheme()
  return (
    <View style={{ gap: 6 }}>
      <Label>{label}</Label>
      <Field
        accessibilityLabel={label}
        secureTextEntry
        autoCapitalize="none"
        autoCorrect={false}
        editable={!disabled && !clear}
        maxLength={10000}
        value={value}
        onChangeText={onChangeText}
        placeholder={
          hasSecret ? (clear ? '保存后将清除已保存密钥' : '已保存密钥，留空沿用') : placeholder
        }
      />
      {hasSecret && (
        <Pressable
          accessibilityRole="checkbox"
          accessibilityState={{ checked: clear }}
          disabled={disabled}
          onPress={() => onClearChange(!clear)}
          style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 4 }}
        >
          <Ionicons
            name={clear ? 'checkbox' : 'square-outline'}
            size={20}
            color={disabled ? c.border : c.primary}
          />
          <Text style={{ color: disabled ? c.text : c.primary, fontSize: 14 }}>
            清除已保存密钥
          </Text>
        </Pressable>
      )}
    </View>
  )
}

/** 在加载或保存期间屏蔽内部交互的容器。 */
export function Lockable({
  locked,
  children,
}: {
  locked: boolean
  children: React.ReactNode
}) {
  return (
    <View pointerEvents={locked ? 'none' : 'auto'} style={{ opacity: locked ? 0.55 : 1 }}>
      {children}
    </View>
  )
}

/** 带色调的状态标签。 */
export function StatusTag({ text, tone }: { text: string; tone: SSGTone }) {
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

/** 操作反馈文案。 */
export function Notice({ text, tone = 'success' }: { text: string; tone?: 'success' | 'error' }) {
  const { colors: c } = useTheme()
  return (
    <Text
      accessibilityLiveRegion="polite"
      style={{ color: tone === 'error' ? c.notification : c.primary, fontSize: 14 }}
    >
      {text}
    </Text>
  )
}

/** 校验错误列表，用于提交失败后就地提示。 */
export function ErrorList({ items }: { items: string[] }) {
  const { colors: c } = useTheme()
  if (items.length === 0) return null
  return (
    <View accessibilityRole="alert" style={{ gap: 4 }}>
      {items.map((item, index) => (
        <Text key={index} style={{ color: c.notification, fontSize: 14, lineHeight: 20 }}>
          {'• ' + item}
        </Text>
      ))}
    </View>
  )
}
