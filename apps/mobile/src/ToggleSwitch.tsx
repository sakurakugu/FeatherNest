import React, { useEffect, useRef } from 'react'
import { Animated, Pressable, View } from 'react-native'
import { useTheme } from '@react-navigation/native'

/** 与旧版网页端一致的主题色胶囊开关：开启时主题色背景、滑块在右侧，关闭时灰色背景、滑块在左。 */
export function ToggleSwitch({
  value,
  onValueChange,
  disabled = false,
  label,
}: {
  value: boolean
  onValueChange: (value: boolean) => void
  disabled?: boolean
  label?: string
}) {
  const { colors: c, dark } = useTheme()
  const track = value
    ? c.primary
    : dark
      ? 'rgba(255,255,255,0.22)'
      : 'rgba(0,0,0,0.18)'
  const thumb = value ? (dark ? '#10332c' : '#ffffff') : '#ffffff'
  const shift = useRef(new Animated.Value(value ? 1 : 0)).current
  useEffect(() => {
    Animated.timing(shift, {
      toValue: value ? 1 : 0,
      duration: 150,
      useNativeDriver: true,
    }).start()
  }, [value, shift])
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityState={{ checked: value, disabled }}
      disabled={disabled}
      hitSlop={8}
      onPress={() => onValueChange(!value)}
      style={{
        width: 40,
        height: 20,
        borderRadius: 10,
        padding: 2,
        justifyContent: 'center',
        backgroundColor: track,
        opacity: disabled ? 0.45 : 1,
      }}
    >
      <Animated.View
        style={{
          width: 16,
          height: 16,
          borderRadius: 8,
          backgroundColor: thumb,
          transform: [
            {
              translateX: shift.interpolate({
                inputRange: [0, 1],
                outputRange: [0, 20],
              }),
            },
          ],
        }}
      />
    </Pressable>
  )
}
