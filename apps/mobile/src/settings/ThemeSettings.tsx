import Ionicons from '@expo/vector-icons/Ionicons'
import { useTheme } from '@react-navigation/native'
import { useRef, useState } from 'react'
import { PanResponder, Pressable, Text, View, type LayoutChangeEvent } from 'react-native'
import {
  APPEARANCE_MODES,
  DEFAULT_HUE,
  normalizeHue,
  oklchToRgb,
  oklchToRgba,
  useAppearance,
  type AppearanceMode,
} from '../appearance'
import { SettingsCard, SettingsPage, SettingsTitle } from './ui'

const TRACK_SEGMENTS = 72
const TRACK_COLORS_LIGHT = Array.from({ length: TRACK_SEGMENTS }, (_, index) =>
  oklchToRgb(0.8, 0.1, (index / (TRACK_SEGMENTS - 1)) * 360),
)
const TRACK_COLORS_DARK = Array.from({ length: TRACK_SEGMENTS }, (_, index) =>
  oklchToRgb(0.7, 0.1, (index / (TRACK_SEGMENTS - 1)) * 360),
)
/** 色相滑块：与原手机端一致，浅色渐变轨道配半透明竖向白色滑块。 */
function HueSlider({
  value,
  onChange,
}: {
  value: number
  onChange: (value: number) => void
}) {
  const { dark } = useTheme()
  const [width, setWidth] = useState(0)
  const widthRef = useRef(0)
  const onChangeRef = useRef(onChange)
  onChangeRef.current = onChange

  function valueFromX(x: number) {
    const usable = widthRef.current - 14
    if (usable <= 0) return 0
    const ratio = Math.max(0, Math.min(1, (x - 7) / usable))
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

  const trackColors = dark ? TRACK_COLORS_DARK : TRACK_COLORS_LIGHT
  const step = width / TRACK_SEGMENTS
  const thumbWidth = 8
  const thumbHeight = 16
  const thumbLeft = 3 + Math.max(0, width - 14) * (normalizeHue(value) / 359)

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
          height: 24,
          borderRadius: 4,
          overflow: 'hidden',
          backgroundColor: trackColors[0],
        }}
      >
        {width > 0 &&
          trackColors.map((color, index) => (
            <View
              key={index}
              style={{
                position: 'absolute',
                top: 0,
                bottom: 0,
                left: index * step,
                // 多重叠 1px，避免相邻色块因小数像素取整出现白色断痕。
                width: step + 1,
                backgroundColor: color,
              }}
            />
          ))}
      </View>
      <View
        pointerEvents="none"
        style={{
          position: 'absolute',
          left: thumbLeft,
          top: (36 - thumbHeight) / 2,
          width: thumbWidth,
          height: thumbHeight,
          borderRadius: 2,
          backgroundColor: 'rgba(255,255,255,0.7)',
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
      </View>

      <View style={{ gap: 10 }}>
        <SettingsTitle>主题色相</SettingsTitle>
        <SettingsCard>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Text style={{ color: c.text, fontSize: 16, fontWeight: '600' }}>色相</Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="恢复默认色相"
                disabled={hue === DEFAULT_HUE}
                hitSlop={8}
                onPress={() => setHue(DEFAULT_HUE)}
                style={({ pressed }) => ({
                  width: 28,
                  height: 28,
                  borderRadius: 6,
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: dark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.05)',
                  opacity: hue === DEFAULT_HUE ? 0 : pressed ? 0.6 : 1,
                })}
              >
                <Ionicons name="refresh" size={16} color={c.primary} />
              </Pressable>
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <View
                  style={{
                    width: 16,
                    height: 16,
                    borderRadius: 8,
                    borderWidth: 1,
                    borderColor: c.border,
                    backgroundColor: c.primary,
                  }}
                />
                <View
                  style={{
                    width: 16,
                    height: 16,
                    borderRadius: 8,
                    borderWidth: 1,
                    borderColor: c.border,
                    backgroundColor: c.card,
                    overflow: 'hidden',
                  }}
                >
                  <View
                    style={{
                      flex: 1,
                      backgroundColor: dark
                        ? oklchToRgba(0.84, 0.1, hue, 0.2)
                        : oklchToRgba(0.7, 0.14, hue, 0.14),
                    }}
                  />
                </View>
                <View
                  style={{
                    width: 16,
                    height: 16,
                    borderRadius: 8,
                    borderWidth: 1,
                    borderColor: c.border,
                    backgroundColor: c.card,
                  }}
                />
              </View>
              <Text style={{ color: c.primary, fontSize: 16, fontWeight: '700' }}>{hue}°</Text>
            </View>
          </View>
          <HueSlider value={hue} onChange={(value) => setHue(value)} />
        </SettingsCard>
      </View>
    </SettingsPage>
  )
}
