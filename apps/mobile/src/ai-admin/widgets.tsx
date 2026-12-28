import React from 'react'
import { Pressable, Text, View } from 'react-native'
import { useTheme } from '@react-navigation/native'
import { styles as s } from '../ui'

/** 多选标签；选中结果按点选顺序回传。 */
export function MultiChoices({
  items,
  value,
  onChange,
}: {
  items: string[][]
  value: string[]
  onChange: (next: string[]) => void
}) {
  const { colors: c } = useTheme()
  return (
    <View style={[s.row, { flexWrap: 'wrap' }]}>
      {items.map(([id, label]) => {
        const active = value.includes(id)
        return (
          <Pressable
            key={id}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: active }}
            onPress={() => onChange(active ? value.filter((item) => item !== id) : [...value, id])}
            style={{
              padding: 14,
              borderRadius: 24,
              backgroundColor: active ? c.primary : c.card,
            }}
          >
            <Text style={{ color: active ? c.background : c.text }}>{label}</Text>
          </Pressable>
        )
      })}
    </View>
  )
}

/** 与数据统计页一致的小指标卡片。 */
export function Metrics({ items }: { items: Array<[string, string]> }) {
  const { colors: c } = useTheme()
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
      {items.map(([label, value], index) => (
        <View
          key={label + index}
          style={{
            flexGrow: 1,
            flexBasis: 130,
            backgroundColor: c.background,
            borderRadius: 14,
            padding: 12,
            gap: 3,
          }}
        >
          <Text style={{ fontSize: 12, color: c.text, opacity: 0.65 }}>{label}</Text>
          <Text style={{ fontSize: 18, fontWeight: '700', color: c.text }}>{value}</Text>
        </View>
      ))}
    </View>
  )
}

/** 错误与警告提示，使用主题的通知色。 */
export function ErrorNote({ children }: { children: React.ReactNode }) {
  const { colors: c } = useTheme()
  return (
    <Text accessibilityRole="alert" style={{ color: c.notification, fontSize: 14, lineHeight: 21 }}>
      {children}
    </Text>
  )
}
