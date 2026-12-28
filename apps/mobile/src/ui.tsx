import React from 'react'
import { Pressable, Text, TextInput, StyleSheet, type TextInputProps } from 'react-native'
import { useTheme } from '@react-navigation/native'

export function Button({
  label,
  onPress,
  disabled = false,
  plain = false,
}: {
  label: string
  onPress: () => void
  disabled?: boolean
  plain?: boolean
}) {
  const { colors: c, dark } = useTheme()
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => ({
        minHeight: 50,
        paddingHorizontal: 16,
        justifyContent: 'center',
        alignItems: 'center',
        backgroundColor: plain ? 'transparent' : c.primary,
        borderRadius: 17,
        opacity: disabled ? 0.45 : pressed ? 0.7 : 1,
        transform: [{ scale: pressed ? 0.98 : 1 }],
      })}
    >
      <Text
        style={{
          fontWeight: '600',
          fontSize: 16,
          color: plain ? c.primary : dark ? '#10332c' : '#fff',
        }}
      >
        {label}
      </Text>
    </Pressable>
  )
}
export function Field(props: TextInputProps) {
  const { colors: c } = useTheme()
  return (
    <TextInput
      placeholderTextColor={c.text + '99'}
      selectionColor={c.primary}
      {...props}
      style={[
        {
          backgroundColor: c.card,
          color: c.text,
          borderRadius: 16,
          paddingHorizontal: 16,
          paddingVertical: 12,
          minHeight: 54,
          fontSize: 16,
          lineHeight: 24,
        },
        props.style,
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
