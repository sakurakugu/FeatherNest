import React from 'react'
import { Alert, Clipboard, Platform, Text, View } from 'react-native'
import { useTheme } from '@react-navigation/native'

type NoticeTone = 'info' | 'warn' | 'danger' | 'success'

/** 只读提示块，颜色随主题变化。 */
export function Notice({ children, tone = 'info' }: { children: React.ReactNode; tone?: NoticeTone }) {
  const { colors: c } = useTheme()
  const bar =
    tone === 'danger' ? '#dc2626' : tone === 'warn' ? '#d97706' : tone === 'success' ? '#16a34a' : c.primary
  return (
    <View
      style={{
        borderLeftWidth: 3,
        borderLeftColor: bar,
        borderRadius: 14,
        paddingVertical: 10,
        paddingHorizontal: 12,
        backgroundColor: c.card,
      }}
    >
      {typeof children === 'string' ? (
        <Text selectable style={{ color: c.text, fontSize: 14, lineHeight: 22 }}>
          {children}
        </Text>
      ) : (
        children
      )}
    </View>
  )
}

/** 等宽、可选中的只读文本（地址、Access Key ID、差异内容等）。 */
export function MonoText({ value, small = false }: { value: string; small?: boolean }) {
  const { colors: c } = useTheme()
  return (
    <View
      style={{
        backgroundColor: c.background,
        borderRadius: 14,
        paddingHorizontal: 12,
        paddingVertical: 10,
      }}
    >
      <Text
        selectable
        style={{
          color: c.text,
          fontSize: small ? 12 : 14,
          lineHeight: small ? 18 : 22,
          fontFamily: Platform.select({ android: 'monospace', ios: 'Menlo', default: 'monospace' }),
        }}
      >
        {value}
      </Text>
    </View>
  )
}

/** 复制到系统剪贴板，失败时提示手动长按文本复制。 */
export function copyText(value: string, success: string) {
  try {
    Clipboard.setString(value)
    Alert.alert(success)
  } catch {
    Alert.alert('复制失败', '请长按文本手动选择复制')
  }
}
