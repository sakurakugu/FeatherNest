import { useTheme } from '@react-navigation/native'
import { Platform, Pressable, StyleSheet, Text, TextInput, type TextInputProps } from 'react-native'
import { useAppearance, withAlpha } from './appearance'

export function Button({
  label,
  onPress,
  disabled = false,
  plain = false,
  outline = false,
  compact = false,
  danger = false,
}: {
  label: string
  onPress: () => void
  disabled?: boolean
  plain?: boolean
  /** 仅描边的次级按钮，文字与边框使用主题色。 */
  outline?: boolean
  /** 紧凑尺寸，用于卡片操作行和分段切换器同一行。 */
  compact?: boolean
  danger?: boolean
}) {
  const { colors: c, dark } = useTheme()
  const solid = !plain && !outline
  // 实心按钮禁用时改用边框色底与正文色字，避免白字压在浅色底上看不清。
  const background = solid
    ? disabled
      ? c.border
      : danger
        ? c.notification
        : c.primary
    : 'transparent'
  const foreground = solid
    ? disabled
      ? c.text
      : danger
        ? '#ffffff'
        : dark
          ? '#10332c'
          : '#ffffff'
    : danger
      ? c.notification
      : disabled
        ? c.text
        : c.primary
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => ({
        minHeight: compact ? 36 : plain ? 40 : 48,
        paddingHorizontal: compact ? 10 : plain ? 10 : 16,
        justifyContent: 'center',
        alignItems: 'center',
        backgroundColor: background,
        borderWidth: outline ? 1 : 0,
        borderColor: outline ? (disabled ? c.border : c.primary) : 'transparent',
        borderRadius: compact ? 10 : plain ? 12 : 15,
        opacity: disabled ? (solid ? 0.78 : 0.45) : pressed ? 0.7 : 1,
        transform: [{ scale: pressed && !disabled ? 0.98 : 1 }],
      })}
    >
      <Text
        style={{
          fontWeight: '600',
          fontSize: compact ? 13 : plain ? 14 : 15,
          color: foreground,
        }}
      >
        {label}
      </Text>
    </Pressable>
  )
}
export function Field(props: TextInputProps) {
  const { colors: c, dark } = useTheme()
  const { hue } = useAppearance()
  const { style, multiline = false, textAlignVertical, scrollEnabled, ...rest } = props
  const align = multiline ? (textAlignVertical ?? 'top') : 'center'
  return (
    <TextInput
      placeholderTextColor={withAlpha(hue, dark ? 15 : 25, dark ? 92 : 12, 0.42)}
      selectionColor={c.primary}
      {...rest}
      multiline={multiline}
      scrollEnabled={multiline ? scrollEnabled : false}
      textAlignVertical={align}
      style={[
        {
          backgroundColor: c.card,
          color: c.text,
          borderWidth: 1,
          borderColor: c.border,
          borderRadius: 10,
          paddingHorizontal: 14,
          fontSize: 16,
          includeFontPadding: false,
          textAlignVertical: align,
        },
        multiline
          ? { minHeight: 46, paddingVertical: 10, lineHeight: 24 }
          : {
              height: 46,
              paddingTop: Platform.OS === 'android' ? 6 : 0,
              paddingBottom: 0,
            },
        style,
      ]}
    />
  )
}
export const styles = StyleSheet.create({
  // 页面统一 16 的左右边距，比旧版 20 多出一点内容宽度，卡片内信息也更紧凑。
  content: { padding: 16, gap: 12, flexGrow: 1 },
  heading: { fontSize: 28, fontWeight: '700', letterSpacing: -0.6 },
  section: { fontSize: 18, fontWeight: '600', marginTop: 4 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  // 列表卡片统一 18 圆角、14 内边距、8 行距，一屏能多看一条记录。
  card: { borderRadius: 18, padding: 14, gap: 8 },
  small: { fontSize: 13, lineHeight: 19, opacity: 0.68 },
})
