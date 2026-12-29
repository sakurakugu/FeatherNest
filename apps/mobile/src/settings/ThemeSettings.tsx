import React, { useEffect, useRef, useState } from 'react'
import { PanResponder, Pressable, Text, View, type LayoutChangeEvent } from 'react-native'
import { useTheme } from '@react-navigation/native'
import {
  APPEARANCE_MODES,
  DEFAULT_HUE,
  normalizeHue,
  useAppearance,
  type AppearanceMode,
} from '../appearance'
import { Button } from '../ui'
import { SettingsCard, SettingsPage, SettingsTitle } from './ui'
import { SettingsAction } from './SettingsHeader'

/** 色相滑块：0~359 连续渐变，可拖动或点按。 */
function HueSlider({
  value,
  onChange,
}: {
  value: number
  onChange: (value: number) => void
}) {
  const { colors: c } = useTheme()
  const [width, setWidth] = useState(0)
  const widthRef = useRef(0)
  const onChangeRef = useRef(onChange)
  onChangeRef.current = onChange

  function valueFromX(x: number) {
    if (widthRef.current <= 0) return 0
    const ratio = Math.max(0, Math.min(1, x / widthRef.current))
    return normalizeHue(Math.round(ratio * 359))
  }

  const startX = useRef(0)
  const responder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderGrant: (evt) => {
        startX.current = evt.nativeEvent.locationX
        onChangeRef.current(valueFromX(startX.current))
      },
      onPanResponderMove: (_evt, gesture) => {
        onChangeRef.current(valueFromX(startX.current + gesture.dx))
      },
    }),
  ).current

  const count = Math.max(18, Math.round(width / 8))
  const thumbSize = 22
  const usable = Math.max(0, width - thumbSize)
  const thumbLeft = usable * (normalizeHue(value) / 359)

  return (
    <View
      style={{ height: 36, justifyContent: 'center' }}
      onLayout={(event: LayoutChangeEvent) => {
        const next = event.nativeEvent.layout.width
        widthRef.current = next
        setWidth(next)
      }}
      {...responder.panHandlers}
    >
      <View
        style={{
          flexDirection: 'row',
          height: 12,
          borderRadius: 6,
          overflow: 'hidden',
          marginHorizontal: thumbSize / 2,
        }}
      >
        {Array.from({ length: count }, (_, index) => (
          <View
            key={index}
            style={{
              flex: 1,
              backgroundColor: 'hsl(' + Math.round((index / Math.max(1, count - 1)) * 359) + ', 72%, 55%)',
            }}
          />
        ))}
      </View>
      <View
        pointerEvents="none"
        style={{
          position: 'absolute',
          left: thumbLeft,
          width: thumbSize,
          height: thumbSize,
          borderRadius: thumbSize / 2,
          backgroundColor: '#ffffff',
          borderWidth: 3,
          borderColor: 'hsl(' + normalizeHue(value) + ', 72%, 48%)',
          shadowColor: '#000',
          shadowOpacity: 0.2,
          shadowRadius: 2,
          shadowOffset: { width: 0, height: 1 },
          elevation: 3,
        }}
      />
    </View>
  )
}

export function ThemeSettings() {
  const { colors: c, dark } = useTheme()
  const { mode, hue, dark: isDark, setMode, setHue } = useAppearance()

  return (
    <SettingsPage>
      <View style={{ gap: 10 }}>
        <SettingsTitle>明暗模式</SettingsTitle>
        <SettingsCard padded={false}>
          {APPEARANCE_MODES.map((item, index) => {
            const active = mode === item
            return (
              <Pressable
                key={item}
                accessibilityRole="radio"
                accessibilityState={{ selected: active }}
                onPress={() => setMode(item as AppearanceMode)}
                style={({ pressed }) => ({
                  flexDirection: 'row',
                  alignItems: 'center',
                  paddingHorizontal: 16,
                  paddingVertical: 13,
                  borderBottomWidth: index === APPEARANCE_MODES.length - 1 ? 0 : 1,
                  borderBottomColor: dark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.07)',
                  backgroundColor: pressed
                    ? dark
                      ? 'rgba(255,255,255,0.05)'
                      : 'rgba(0,0,0,0.03)'
                    : 'transparent',
                })}
              >
                <Text style={{ flex: 1, color: c.text, fontSize: 16, fontWeight: '600' }}>
                  {item}
                </Text>
                <View
                  style={{
                    width: 20,
                    height: 20,
                    borderRadius: 10,
                    alignItems: 'center',
                    justifyContent: 'center',
                    borderWidth: 1.5,
                    borderColor: active ? c.primary : c.border,
                  }}
                >
                  {active && (
                    <View
                      style={{
                        width: 10,
                        height: 10,
                        borderRadius: 5,
                        backgroundColor: c.primary,
                      }}
                    />
                  )}
                </View>
              </Pressable>
            )
          })}
        </SettingsCard>
        <Text style={{ color: c.text, fontSize: 14, lineHeight: 21, opacity: 0.55 }}>
          {mode === '跟随系统'
            ? '跟随系统，会随设备的浅色或深色外观自动切换。'
            : '手动指定的外观，不随系统切换。'}
          {' 当前显示为' + (isDark ? '深色' : '浅色') + '。'}
        </Text>
      </View>

      <View style={{ gap: 10 }}>
        <SettingsTitle>主题色相</SettingsTitle>
        <SettingsCard>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <Text style={{ color: c.text, fontSize: 16, fontWeight: '600' }}>色相</Text>
            <Text style={{ color: c.primary, fontSize: 16, fontWeight: '700' }}>{hue}°</Text>
          </View>
          <HueSlider value={hue} onChange={(value) => setHue(value)} />
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <Text style={{ color: c.text, fontSize: 13, opacity: 0.55 }}>0°</Text>
            <SettingsAction label="减 5" onPress={() => setHue(hue - 5)} />
            <SettingsAction label="加 5" onPress={() => setHue(hue + 5)} />
            <SettingsAction label="恢复默认" onPress={() => setHue(DEFAULT_HUE)} />
            <Text style={{ color: c.text, fontSize: 13, opacity: 0.55 }}>359°</Text>
          </View>
        </SettingsCard>
      </View>
    </SettingsPage>
  )
}
