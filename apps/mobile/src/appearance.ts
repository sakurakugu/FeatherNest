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

/** 把 OKLCH 颜色转成 sRGB 通道，色相角度与站点主题保持一致。 */
function oklchChannels(lightness: number, chroma: number, rawHue: number) {
  const hue = normalizeHue(rawHue)
  const angle = (hue * Math.PI) / 180
  const a = chroma * Math.cos(angle)
  const b = chroma * Math.sin(angle)
  const l_ = lightness + 0.3963377774 * a + 0.2158037573 * b
  const m_ = lightness - 0.1055613458 * a - 0.0638541728 * b
  const s_ = lightness - 0.0894841775 * a - 1.291485548 * b
  const l = l_ * l_ * l_
  const m = m_ * m_ * m_
  const s = s_ * s_ * s_
  const linear = [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ]
  const channel = (value: number) => {
    const v = Math.max(0, Math.min(1, value))
    return Math.round(255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055))
  }
  const values = linear.map(channel)
  return [values[0], values[1], values[2]] as const
}

export function oklchToRgb(lightness: number, chroma: number, hue: number) {
  const [r, g, b] = oklchChannels(lightness, chroma, hue)
  return `rgb(${r}, ${g}, ${b})`
}

export function oklchToRgba(lightness: number, chroma: number, hue: number, alpha: number) {
  const [r, g, b] = oklchChannels(lightness, chroma, hue)
  return `rgba(${r}, ${g}, ${b}, ${alpha})`
}

/** 当前主题色的半透明版本，用于图标底板和选中项的浅色高亮，避免直接拼接颜色字符串。 */
export function themeTint(hue: number, alpha: number) {
  return oklchToRgba(0.7, 0.14, hue, alpha)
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
        primary: oklchToRgb(0.7, 0.14, hue),
        background: oklchToRgb(0.16, 0.015, hue),
        card: oklchToRgb(0.21, 0.02, hue),
        text: oklchToRgb(0.93, 0.015, hue),
        border: oklchToRgb(0.31, 0.03, hue),
        notification: '#ffa39b',
      },
    }
  }
  return {
    ...base,
    dark: false,
    colors: {
      ...base.colors,
      primary: oklchToRgb(0.7, 0.14, hue),
      background: oklchToRgb(0.975, 0.015, hue),
      card: oklchToRgb(1, 0, hue),
      text: oklchToRgb(0.15, 0.02, hue),
      border: oklchToRgb(0.85, 0.025, hue),
      notification: '#b23731',
    },
  }
}
