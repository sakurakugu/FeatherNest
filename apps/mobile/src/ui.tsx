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
  /** 紧凑尺寸，用于和分段切换器放在同一行。 */
  compact?: boolean
  danger?: boolean
}) {
  const { colors: c, dark } = useTheme()
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => ({
        minHeight: compact ? 38 : 50,
        paddingHorizontal: compact ? 10 : 16,
        justifyContent: 'center',
        alignItems: 'center',
        backgroundColor:
          plain || outline ? 'transparent' : danger ? c.notification : c.primary,
        borderWidth: outline ? 1 : 0,
        borderColor: outline ? c.primary : 'transparent',
        borderRadius: compact ? 10 : 17,
        opacity: disabled ? 0.45 : pressed ? 0.7 : 1,
        transform: [{ scale: pressed ? 0.98 : 1 }],
      })}
    >
      <Text
        style={{
          fontWeight: '600',
          fontSize: compact ? 13 : 16,
          color: plain || outline
            ? danger
              ? c.notification
              : c.primary
            : danger
              ? '#fff'
              : dark
                ? '#10332c'
                : '#fff',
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
  content: { padding: 20, gap: 14, flexGrow: 1 },
  heading: { fontSize: 32, fontWeight: '700', letterSpacing: -0.8 },
  section: { fontSize: 19, fontWeight: '600', marginTop: 8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  card: { borderRadius: 22, padding: 18, gap: 12 },
  small: { fontSize: 14, lineHeight: 21, opacity: 0.72 },
})
