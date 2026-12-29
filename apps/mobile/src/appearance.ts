import { useSyncExternalStore } from 'react'
import { useColorScheme } from 'react-native'
import Storage from '@react-native-async-storage/async-storage'
import { DarkTheme, DefaultTheme, type Theme } from '@react-navigation/native'

export type AppearanceMode = '跟随系统' | '浅色' | '深色'

export const APPEARANCE_MODES: AppearanceMode[] = ['跟随系统', '浅色', '深色']
export const DEFAULT_HUE = 0

export type AppearanceState = { mode: AppearanceMode; hue: number }

let current: AppearanceState = { mode: '跟随系统', hue: DEFAULT_HUE }
let loaded = false
const listeners = new Set<() => void>()

function emit() {
  current = { ...current }
  for (const listener of listeners) listener()
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

function getSnapshot() {
  return current
}

export function normalizeHue(value: unknown): number {
  const n = typeof value === 'number' ? value : Number(value)
  if (!Number.isFinite(n)) return DEFAULT_HUE
  return ((Math.round(n) % 360) + 360) % 360
}

function parseMode(value: unknown): AppearanceMode {
  return APPEARANCE_MODES.includes(value as AppearanceMode)
    ? (value as AppearanceMode)
    : '跟随系统'
}

/** 启动时从本地读取明暗模式和主题色相，只执行一次。 */
export async function loadAppearance() {
  if (loaded) return
  loaded = true
  try {
    const values = await Storage.multiGet(['mode', 'hue'])
    current = {
      mode: parseMode(values[0]?.[1]),
      hue: normalizeHue(values[1]?.[1] ?? DEFAULT_HUE),
    }
    emit()
  } catch {
    console.warn('[栖羽] 外观设置读取失败')
  }
}

export function setThemeMode(mode: AppearanceMode) {
  if (current.mode === mode) return
  current = { ...current, mode }
  emit()
  void Storage.setItem('mode', mode).catch(() => console.warn('[栖羽] 主题模式保存失败'))
}

export function setThemeHue(value: number) {
  const hue = normalizeHue(value)
  if (current.hue === hue) return
  current = { ...current, hue }
  emit()
  void Storage.setItem('hue', String(hue)).catch(() => console.warn('[栖羽] 主题色保存失败'))
}

/** 读取外观设置与当前是否为暗色。setMode/setHue 会持久化并通知全部订阅者。 */
export function useAppearance() {
  const state = useSyncExternalStore(subscribe, getSnapshot, getSnapshot)
  const system = useColorScheme()
  const dark =
    state.mode === '深色' || (state.mode === '跟随系统' && system === 'dark')
  return { ...state, dark, setMode: setThemeMode, setHue: setThemeHue }
}

function hsl(hue: number, saturation: number, lightness: number) {
  return 'hsl(' + hue + ', ' + saturation + '%, ' + lightness + '%)'
}

/** 把主题色转成带透明度的 hsla，React Native 不支持在颜色字符串后直接拼接透明度。 */
export function withAlpha(hue: number, saturation: number, lightness: number, alpha: number) {
  return 'hsla(' + hue + ', ' + saturation + '%, ' + lightness + '%, ' + alpha + ')'
}

/** 由亮暗模式和 0~359 的色相生成导航主题，所有 useTheme() 的颜色都会跟着换。 */
export function makeNavigationTheme(dark: boolean, rawHue: number): Theme {
  const hue = normalizeHue(rawHue)
  const base = dark ? DarkTheme : DefaultTheme
  if (dark) {
    return {
      ...base,
      dark: true,
      colors: {
        ...base.colors,
        primary: hsl(hue, 45, 72),
        background: hsl(hue, 20, 9),
        card: hsl(hue, 18, 15),
        text: hsl(hue, 15, 92),
        border: hsl(hue, 16, 26),
        notification: '#ffa39b',
      },
    }
  }
  return {
    ...base,
    dark: false,
    colors: {
      ...base.colors,
      primary: hsl(hue, 50, 32),
      background: hsl(hue, 30, 97),
      card: hsl(hue, 25, 100),
      text: hsl(hue, 25, 12),
      border: hsl(hue, 20, 84),
      notification: '#b23731',
    },
  }
}
