import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import {
  ActivityIndicator,
  Alert,
  AppState,
  FlatList,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  NativeModules,
  Platform,
  Pressable,
  Text,
  ToastAndroid,
  View,
  useWindowDimensions,
} from 'react-native'
import Storage from '@react-native-async-storage/async-storage'
import { useNavigation, useTheme } from '@react-navigation/native'
import Ionicons from '@expo/vector-icons/Ionicons'
import { Card, Label, Page } from './parts'
import { SettingsSegmented } from './settings/ui'
import type { ScreenEvent } from './features'
import {
  DAY_MS,
  HISTORY_DAYS,
  analyzeUsage,
  dateKeyStart,
  localDateKey,
  normalizeEvents,
  unusedPeriods,
  usageRatio,
  usedMs,
  usedRanges,
  type UsagePeriod,
  type UsageSummary,
} from './phoneUsage'

const phone = NativeModules.NestPhone
const STORAGE_KEY = 'feathernest.phone-usage.v1'
const TREND_GAP = 8
const TREND_VISIBLE = 7
/** 补采时向前重叠的时间范围，避免系统使用统计延迟写入导致漏掉刚发生的事件。 */
const COLLECT_OVERLAP = 5 * 60 * 1000
/** 解锁时间点网格的间距与单格最小宽度，列数按可用宽度自适应。 */
const UNLOCK_GAP = 8
const UNLOCK_MIN_CHIP_WIDTH = 56
type PeriodMode = '使用' | '未用' | '占比'

type StoredUsage = { events: ScreenEvent[]; lastCollected: number }

/** 读取本地保存的事件缓存，结构异常时按空数据处理。 */
function parseStored(raw: string | null): StoredUsage {
  if (!raw) return { events: [], lastCollected: 0 }
  try {
    const value = JSON.parse(raw) as { events?: unknown; lastCollected?: unknown }
    return {
      events: normalizeEvents(value?.events),
      lastCollected:
        typeof value?.lastCollected === 'number' && Number.isFinite(value.lastCollected)
          ? value.lastCollected
          : 0,
    }
  } catch {
    console.warn('[栖羽] 手机使用缓存解析失败')
    return { events: [], lastCollected: 0 }
  }
}

function pad(value: number) {
  return String(value).padStart(2, '0')
}

function formatTimePoint(timestamp: number) {
  const date = new Date(timestamp)
  return pad(date.getHours()) + ':' + pad(date.getMinutes())
}

/** 与旧版一致的时长格式：四舍五入到分钟，超过一小时显示小时与分钟。 */
function formatDuration(milliseconds: number) {
  const totalMinutes = Math.max(0, Math.round(milliseconds / 60000))
  const hours = Math.floor(totalMinutes / 60)
  const minutes = totalMinutes % 60
  if (hours <= 0) return minutes + ' 分钟'
  return hours + ' 小时 ' + minutes + ' 分钟'
}

/** 与旧版一致的采集时间格式：月-日 时:分。 */
function formatCollected(timestamp: number) {
  if (!timestamp) return '尚未采集'
  const date = new Date(timestamp)
  return (
    pad(date.getMonth() + 1) +
    '-' +
    pad(date.getDate()) +
    ' ' +
    pad(date.getHours()) +
    ':' +
    pad(date.getMinutes())
  )
}

function formatRange(start: number, end: number) {
  return formatTimePoint(start) + ' - ' + formatTimePoint(end)
}

function errorText(cause: unknown, fallback: string) {
  return cause instanceof Error && cause.message ? cause.message : fallback
}

/** 刷新结果使用安卓底部原生提示，不弹出对话框。 */
function notify(message: string) {
  if (Platform.OS === 'android') ToastAndroid.show(message, ToastAndroid.SHORT)
  else Alert.alert('提示', message)
}

/** 给主题 rgb 颜色补充透明度，用于还原旧版的浅色底与分隔线。 */
function withOpacity(color: string, alpha: number) {
  if (color.startsWith('rgb(')) {
    return color.replace('rgb(', 'rgba(').replace(')', ', ' + alpha + ')')
  }
  if (color.startsWith('rgba(')) {
    return color.replace(/,\s*[\d.]+\)$/, ', ' + alpha + ')')
  }
  return color
}

/** 调整 rgb 颜色明暗，得到类似旧版强调色的高亮颜色。 */
function adjustRgb(color: string, factor: number) {
  const match = color.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/)
  if (!match) return color
  const channels = [match[1], match[2], match[3]].map((value) =>
    Math.max(0, Math.min(255, Math.round(Number(value) * factor))),
  )
  return 'rgb(' + channels.join(', ') + ')'
}

function StatCard({ label, value, hint }: { label: string; value: string; hint: string }) {
  const { colors: c, dark } = useTheme()
  return (
    <View
      style={{
        flex: 1,
        gap: 5,
        paddingVertical: 14,
        paddingHorizontal: 12,
        borderRadius: 18,
        borderWidth: 1,
        borderColor: dark ? c.border : 'rgba(0,0,0,0.05)',
        backgroundColor: c.card,
      }}
    >
      <Text style={{ color: c.text, fontSize: 12, opacity: 0.62 }}>{label}</Text>
      <Text style={{ color: c.text, fontSize: 22, fontWeight: '700' }}>{value}</Text>
      <Text style={{ color: c.text, fontSize: 12, opacity: 0.62 }}>{hint}</Text>
    </View>
  )
}

type HighlightPeriod = { start: number; end: number; type: '使用' | '未用' }

type CirclePiece = { angle: number; width: number; color: string }

/** 旧版 24 小时圆环图的切片数据：按使用/未用/高亮着色。 */
function buildCirclePieces(
  dayKey: string,
  periods: UsagePeriod[],
  highlight: HighlightPeriod | null,
  radius: number,
  usedColor: string,
  unusedColor: string,
  highlightColor: string,
): CirclePiece[] {
  const dayStart = dateKeyStart(dayKey)
  const dayEnd = dayStart + DAY_MS
  const ranges = usedRanges(dayKey, periods)
  const clippedHighlight = highlight
    ? {
        start: Math.max(dayStart, highlight.start),
        end: Math.min(dayEnd, highlight.end),
      }
    : null
  const boundaries = new Set<number>([dayStart, dayEnd])
  ranges.forEach((range) => {
    boundaries.add(range.start)
    boundaries.add(range.end)
  })
  if (clippedHighlight && clippedHighlight.end > clippedHighlight.start) {
    boundaries.add(clippedHighlight.start)
    boundaries.add(clippedHighlight.end)
  }
  const sorted = [...boundaries].sort((left, right) => left - right)
  const pieces: CirclePiece[] = []
  sorted.slice(0, -1).forEach((start, index) => {
    const end = sorted[index + 1]
    if (end <= start) return
    const midpoint = start + (end - start) / 2
    const isHighlight =
      !!clippedHighlight && midpoint >= clippedHighlight.start && midpoint <= clippedHighlight.end
    const isUsed = ranges.some((range) => midpoint >= range.start && midpoint <= range.end)
    const color = isHighlight ? highlightColor : isUsed ? usedColor : unusedColor
    const totalAngle = ((end - start) / DAY_MS) * 360
    const pieceCount = Math.max(1, Math.ceil(totalAngle / 3))
    const pieceAngle = totalAngle / pieceCount
    const stepRad = (pieceAngle * Math.PI) / 180
    const width = Math.max(2, radius * stepRad * 1.3)
    for (let i = 0; i < pieceCount; i += 1) {
      const angle = ((start + ((end - start) * (i + 0.5)) / pieceCount - dayStart) / DAY_MS) * 360
      pieces.push({ angle, width, color })
    }
  })
  return pieces
}

/** 旧版占比圆环图：0 点在顶部，顺时针 6/12/18 点刻度。 */
function UsageCircle({
  dayKey,
  periods,
  highlight,
  ratio,
  size,
  showOnlyRatio = false,
}: {
  dayKey: string
  periods: UsagePeriod[]
  highlight: HighlightPeriod | null
  ratio: number
  size: number
  showOnlyRatio?: boolean
}) {
  const { colors: c, dark } = useTheme()
  const radius = size / 2
  const highlightColor = adjustRgb(c.primary, dark ? 1.16 : 0.8)
  const pieces = useMemo(() => {
    const dayStart = dateKeyStart(dayKey)
    const usedEnd = dayStart + DAY_MS * Math.min(1, Math.max(0, ratio / 100))
    const drawPeriods = showOnlyRatio
      ? [{ start: dayStart, end: usedEnd, ms: Math.max(0, usedEnd - dayStart) }]
      : periods
    return buildCirclePieces(
      dayKey,
      drawPeriods,
      showOnlyRatio ? null : highlight,
      radius,
      c.primary,
      withOpacity(c.border, 0.55),
      highlightColor,
    )
  }, [
    dayKey,
    periods,
    highlight,
    radius,
    c.primary,
    c.border,
    highlightColor,
    showOnlyRatio,
    ratio,
  ])
  const innerSize = size * 0.74
  const markWidth = 36
  const markHeight = 24
  const markerLabels = showOnlyRatio ? ['0%', '25%', '50%', '75%'] : ['0', '6', '12', '18']
  const markers = [
    { label: markerLabels[0], style: { top: 4, left: radius - markWidth / 2 } },
    { label: markerLabels[1], style: { top: radius - markHeight / 2, right: 2 } },
    { label: markerLabels[2], style: { bottom: 4, left: radius - markWidth / 2 } },
    { label: markerLabels[3], style: { top: radius - markHeight / 2, left: 2 } },
  ] as const
  return (
    <View style={{ width: size, height: size }}>
      <View
        style={{
          width: size,
          height: size,
          borderRadius: radius,
          overflow: 'hidden',
          backgroundColor: withOpacity(c.border, 0.55),
          borderWidth: 1,
          borderColor: withOpacity(c.border, 0.9),
        }}
      >
        {pieces.map((piece, index) => (
          <View
            key={index}
            style={{
              position: 'absolute',
              top: 0,
              left: radius - piece.width / 2,
              width: piece.width,
              height: radius,
              backgroundColor: piece.color,
              transformOrigin: [piece.width / 2, radius, 0],
              transform: [{ rotate: piece.angle + 'deg' }],
            }}
          />
        ))}
      </View>
      <View
        style={{
          position: 'absolute',
          top: (size - innerSize) / 2,
          left: (size - innerSize) / 2,
          width: innerSize,
          height: innerSize,
          borderRadius: innerSize / 2,
          backgroundColor: c.card,
          borderWidth: 1,
          borderColor: withOpacity(c.border, 0.68),
          alignItems: 'center',
          justifyContent: 'center',
          gap: 4,
        }}
      >
        <Text style={{ color: c.text, fontSize: 23, fontWeight: '700' }}>{ratio}%</Text>
        <Text style={{ color: c.text, fontSize: 13, opacity: 0.62 }}>已使用</Text>
      </View>
      {markers.map((marker) => (
        <View
          key={marker.label}
          style={[
            {
              position: 'absolute',
              width: markWidth,
              height: markHeight,
              alignItems: 'center',
              justifyContent: 'center',
            },
            marker.style,
          ]}
        >
          <Text
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.85}
            style={{
              color: c.text,
              fontSize: 11,
              fontWeight: '700',
              opacity: 0.62,
              textAlign: 'center',
            }}
          >
            {marker.label}
          </Text>
        </View>
      ))}
    </View>
  )
}

/** 横向 24 小时时间轴，用于展示每段使用/未用区间。 */
function UsageTimelineBar({
  dayKey,
  periods,
  highlight,
}: {
  dayKey: string
  periods: UsagePeriod[]
  highlight: HighlightPeriod | null
}) {
  const { colors: c, dark } = useTheme()
  const highlightColor = adjustRgb(c.primary, dark ? 1.16 : 0.8)
  const segments = useMemo(() => {
    const dayStart = dateKeyStart(dayKey)
    const dayEnd = dayStart + DAY_MS
    const ranges = usedRanges(dayKey, periods)
    const clippedHighlight = highlight
      ? {
          start: Math.max(dayStart, highlight.start),
          end: Math.min(dayEnd, highlight.end),
        }
      : null
    const boundaries = new Set<number>([dayStart, dayEnd])
    ranges.forEach((range) => {
      boundaries.add(range.start)
      boundaries.add(range.end)
    })
    if (clippedHighlight && clippedHighlight.end > clippedHighlight.start) {
      boundaries.add(clippedHighlight.start)
      boundaries.add(clippedHighlight.end)
    }
    const sorted = [...boundaries].sort((left, right) => left - right)
    return sorted.slice(0, -1).map((start, index) => {
      const end = sorted[index + 1]
      const midpoint = start + (end - start) / 2
      const isHighlight =
        !!clippedHighlight && midpoint >= clippedHighlight.start && midpoint <= clippedHighlight.end
      const isUsed = ranges.some((range) => midpoint >= range.start && midpoint <= range.end)
      return {
        left: ((start - dayStart) / DAY_MS) * 100,
        width: ((end - start) / DAY_MS) * 100,
        color: isHighlight ? highlightColor : isUsed ? c.primary : withOpacity(c.border, 0.55),
      }
    })
  }, [dayKey, periods, highlight, c.primary, c.border, highlightColor])
  const labels = ['0', '6', '12', '18', '24']
  return (
    <View style={{ gap: 4 }}>
      <View
        style={{
          height: 12,
          borderRadius: 6,
          overflow: 'hidden',
          backgroundColor: withOpacity(c.border, 0.55),
        }}
      >
        {segments.map((segment, index) => (
          <View
            key={index}
            style={{
              position: 'absolute',
              top: 0,
              bottom: 0,
              left: segment.left + '%',
              width: segment.width + '%',
              backgroundColor: segment.color,
            }}
          />
        ))}
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        {labels.map((label, index) => (
          <Text
            key={label}
            style={{
              color: c.text,
              fontSize: 11,
              opacity: 0.62,
              textAlign: index === 0 ? 'left' : index === labels.length - 1 ? 'right' : 'center',
            }}
          >
            {label}
          </Text>
        ))}
      </View>
    </View>
  )
}

export function Usage() {
  const { colors: c, dark } = useTheme()
  const navigation = useNavigation()
  const { width: windowWidth } = useWindowDimensions()
  const supported = Platform.OS === 'android' && Number(Platform.Version) >= 28 && !!phone
  const [events, setEvents] = useState<ScreenEvent[]>([])
  const [lastCollected, setLastCollected] = useState(0)
  const [granted, setGranted] = useState<boolean | null>(null)
  const [busy, setBusy] = useState(true)
  const [error, setError] = useState('')
  const [now, setNow] = useState(() => Date.now())
  const [selectedKey, setSelectedKey] = useState(() => localDateKey(Date.now()))
  const [mode, setMode] = useState<PeriodMode>('使用')
  const [highlightPeriod, setHighlightPeriod] = useState<HighlightPeriod | null>(null)
  const [highlightUnlock, setHighlightUnlock] = useState<number | null>(null)
  const [swapCircleBar, setSwapCircleBar] = useState(false)
  const [chartWidth, setChartWidth] = useState(0)
  const [unlockGridWidth, setUnlockGridWidth] = useState(0)
  const [visibleStart, setVisibleStart] = useState(HISTORY_DAYS - TREND_VISIBLE)
  const [scrolledAway, setScrolledAway] = useState(false)

  const mountedRef = useRef(false)
  const taskRef = useRef<Promise<boolean> | null>(null)
  const stateRef = useRef<StoredUsage>({ events: [], lastCollected: 0 })
  const trendRef = useRef<FlatList<UsageSummary>>(null)
  const didInitialScroll = useRef(false)

  /** 从上次采集时间起补采；没有授权时 usage() 返回 null。 */
  const collect = useCallback(
    (manual = false): Promise<boolean> => {
      if (taskRef.current) return taskRef.current
      const task = (async (): Promise<boolean> => {
        if (!supported) {
          if (mountedRef.current) setBusy(false)
          return false
        }
        if (mountedRef.current) setBusy(true)
        try {
          const at = Date.now()
          const cutoff = at - HISTORY_DAYS * DAY_MS
          const previous = stateRef.current
          // 重叠回采一段已采集过的范围，重复事件会在规范化阶段按时间 + 类型去重。
          const base = previous.lastCollected || cutoff
          const start = Math.max(base - COLLECT_OVERLAP, cutoff)
          let result: unknown
          try {
            result = await phone.usage(start)
          } catch (cause) {
            const message = errorText(cause, '读取屏幕使用事件失败')
            if (mountedRef.current) {
              setGranted(null)
              setError(message)
            }
            if (manual) notify('刷新手机使用统计失败：' + message)
            return false
          }
          if (!mountedRef.current) return false
          if (result === null || result === undefined) {
            setGranted(false)
            setError('')
            if (manual) notify('请先在系统设置中开启使用情况访问')
            return false
          }
          const merged = normalizeEvents([...previous.events, ...normalizeEvents(result)]).filter(
            (event) => event.time >= cutoff,
          )
          stateRef.current = { events: merged, lastCollected: at }
          setEvents(merged)
          setLastCollected(at)
          setGranted(true)
          setError('')
          setNow(at)
          try {
            await Storage.setItem(
              STORAGE_KEY,
              JSON.stringify({ events: merged, lastCollected: at }),
            )
          } catch {
            console.warn('[栖羽] 手机使用缓存写入失败')
          }
          if (manual) notify('手机使用统计已刷新')
          return true
        } finally {
          if (mountedRef.current) setBusy(false)
        }
      })()
      const guarded = task.finally(() => {
        taskRef.current = null
      })
      taskRef.current = guarded
      return guarded
    },
    [supported],
  )

  useEffect(() => {
    mountedRef.current = true
    void (async () => {
      let raw: string | null = null
      try {
        raw = await Storage.getItem(STORAGE_KEY)
      } catch {
        console.warn('[栖羽] 手机使用缓存读取失败')
      }
      if (!mountedRef.current) return
      const stored = parseStored(raw)
      stateRef.current = { events: stored.events, lastCollected: stored.lastCollected }
      setEvents(stored.events)
      setLastCollected(stored.lastCollected)
      await collect(false)
    })()
    const subscription = AppState.addEventListener('change', (value) => {
      if (value === 'active') void collect(false)
    })
    return () => {
      mountedRef.current = false
      subscription.remove()
    }
  }, [collect])

  /** 刷新按钮放在页面标题栏右侧，与旧版保持一致。 */
  useLayoutEffect(() => {
    navigation.setOptions({
      headerRight: () => (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={busy ? '刷新中' : '刷新'}
          disabled={busy}
          onPress={() => void collect(true)}
          hitSlop={10}
          style={{ paddingHorizontal: 6, paddingVertical: 4, opacity: busy ? 0.6 : 1 }}
        >
          {busy ? (
            <ActivityIndicator size="small" color={c.text} />
          ) : (
            <Ionicons name="refresh-outline" size={22} color={c.text} />
          )}
        </Pressable>
      ),
    })
  }, [navigation, busy, c.text, collect])

  const analysis = useMemo(() => analyzeUsage(events, now), [events, now])
  const days = analysis.days
  const today = days[days.length - 1]
  const selected: UsageSummary = days.find((day) => day.key === selectedKey) ?? today
  const periods = analysis.periods.get(selected.key) ?? []
  const unused = useMemo(() => unusedPeriods(selected.key, periods), [selected.key, periods])
  const used = usedMs(selected.key, periods)
  const ratio = usageRatio(selected.key, periods)
  const isToday = selected.key === today.key
  const maxUnlock = Math.max(1, ...days.map((day) => day.unlockCount))
  const trendTitle = scrolledAway
    ? days[Math.min(visibleStart, Math.max(0, days.length - TREND_VISIBLE))].key.slice(5) +
      ' ~ ' +
      days[Math.min(visibleStart + TREND_VISIBLE - 1, days.length - 1)].key.slice(5) +
      ' 解锁次数'
    : '最近 7 天解锁次数'
  const periodTitle = (isToday ? '今天' : selected.key.slice(5)) + (mode === '未用' ? '未使用时段' : '使用时段')
  const periodMeta =
    mode === '未用'
      ? '共 ' + unused.length + ' 段，' + formatDuration(Math.max(0, DAY_MS - used))
      : '共 ' + periods.length + ' 段，' + formatDuration(selected.usageMs)
  const unlockTitle = (isToday ? '今天' : selected.key.slice(5)) + ' 解锁时间点'
  const unlockColumns = Math.max(
    2,
    unlockGridWidth > 0
      ? Math.floor((unlockGridWidth + UNLOCK_GAP) / (UNLOCK_MIN_CHIP_WIDTH + UNLOCK_GAP))
      : 4,
  )
  const unlockCellWidth =
    unlockGridWidth > 0
      ? (unlockGridWidth - UNLOCK_GAP * (unlockColumns - 1)) / unlockColumns
      : null
  const periodType: '使用' | '未用' = mode === '未用' ? '未用' : '使用'
  const list = mode === '未用' ? unused : periods
  const highlightColor = adjustRgb(c.primary, dark ? 1.16 : 0.8)
  const itemWidth = Math.max(
    32,
    chartWidth > 0
      ? (chartWidth - TREND_GAP * (TREND_VISIBLE - 1)) / TREND_VISIBLE
      : (windowWidth - 76 - TREND_GAP * (TREND_VISIBLE - 1)) / TREND_VISIBLE,
  )
  const itemStride = itemWidth + TREND_GAP
  const circleSize = Math.min(248, windowWidth * 0.68)

  /** 页面首次布局后把趋势图定位到最近 7 天。 */
  useEffect(() => {
    if (didInitialScroll.current || chartWidth <= 0) return
    const frame = requestAnimationFrame(() => {
      if (didInitialScroll.current) return
      didInitialScroll.current = true
      const maxStart = Math.max(0, days.length - TREND_VISIBLE)
      trendRef.current?.scrollToOffset({ offset: maxStart * itemStride, animated: false })
      setVisibleStart(maxStart)
      setScrolledAway(false)
    })
    return () => cancelAnimationFrame(frame)
  }, [chartWidth, days.length, itemStride])


  function openSettings() {
    void (async () => {
      try {
        await phone.settings()
      } catch (cause) {
        Alert.alert('无法打开设置', errorText(cause, '请手动前往系统的使用情况访问设置'))
      }
    })()
  }

  function selectDate(key: string) {
    setSelectedKey(key)
    setHighlightPeriod(null)
    setHighlightUnlock(null)
  }

  function chooseMode(value: string) {
    if (value === '使用' || value === '未用' || value === '占比') {
      setMode(value)
      setHighlightPeriod(null)
      setHighlightUnlock(null)
    }
  }

  function selectPeriod(period: UsagePeriod) {
    setHighlightPeriod({ start: period.start, end: period.end, type: periodType })
    setHighlightUnlock(null)
  }

  function selectUnlock(timestamp: number) {
    setHighlightUnlock(timestamp)
    const matched = periods.find(
      (period) => timestamp >= period.start && timestamp <= period.end,
    )
    if (matched) {
      setHighlightPeriod({ start: matched.start, end: matched.end, type: '使用' })
      setMode('使用')
    } else setHighlightPeriod(null)
  }

  function periodHighlighted(period: UsagePeriod) {
    return (
      highlightPeriod?.type === periodType &&
      highlightPeriod.start === period.start &&
      highlightPeriod.end === period.end
    )
  }

  function unlockHighlighted(timestamp: number) {
    if (highlightUnlock === timestamp) return true
    return (
      highlightPeriod?.type === '使用' &&
      timestamp >= highlightPeriod.start &&
      timestamp <= highlightPeriod.end
    )
  }

  /** 同步横向趋势图当前可见的日期范围，并更新标题。 */
  function handleTrendScroll(event: NativeSyntheticEvent<NativeScrollEvent>) {
    const offsetX = event.nativeEvent.contentOffset.x
    const maxStart = Math.max(0, days.length - TREND_VISIBLE)
    const start = Math.min(maxStart, Math.max(0, Math.round(offsetX / itemStride)))
    setVisibleStart((previous) => (previous === start ? previous : start))
    setScrolledAway((previous) => (previous === (start < maxStart) ? previous : start < maxStart))
  }

  return (
    <Page source={{ loading: busy, error, reload: () => void collect(true) }}>
      {!supported && (
        <Card>
          <Label bold>当前设备暂不支持手机使用统计</Label>
          <Label>手机使用统计需要 Android 9 或更新的原生版本。</Label>
        </Card>
      )}
      {supported && (
        <>
          {granted === false && !busy && (
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 10,
                paddingVertical: 10,
                paddingHorizontal: 12,
                borderWidth: 1,
                borderColor: c.primary,
                borderRadius: 12,
                backgroundColor: withOpacity(c.primary, 0.06),
              }}
            >
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={{ color: c.text, fontSize: 14, fontWeight: '700' }}>
                  需要使用情况访问权限
                </Text>
                <Text style={{ color: c.text, fontSize: 12, lineHeight: 17, opacity: 0.62 }}>
                  开启后才能读取系统记录的亮屏和解锁事件。
                </Text>
              </View>
              <Pressable
                accessibilityRole="button"
                onPress={openSettings}
                style={{
                  minHeight: 30,
                  paddingHorizontal: 10,
                  borderRadius: 10,
                  justifyContent: 'center',
                  backgroundColor: c.primary,
                }}
              >
                <Text style={{ color: dark ? '#10332c' : '#fff', fontSize: 13, fontWeight: '600' }}>
                  去设置
                </Text>
              </Pressable>
            </View>
          )}

          <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: 10, rowGap: 4, paddingLeft: 4 }}>
            <Text style={{ color: c.text, fontSize: 12, opacity: 0.62 }}>
              权限：{busy ? '检查中…' : granted === null ? '未知' : granted ? '已授权' : '未授权'}
            </Text>
            <Text style={{ color: c.text, fontSize: 12, opacity: 0.62 }}>
              最后采集：{formatCollected(lastCollected)}
            </Text>
          </View>

          <View style={{ flexDirection: 'row', gap: 10 }}>
            <StatCard
              label="亮屏"
              value={String(today.screenCount)}
              hint={formatDuration(today.screenMs)}
            />
            <StatCard
              label="解锁"
              value={String(today.unlockCount)}
              hint={formatDuration(today.usageMs)}
            />
            <StatCard
              label="使用中"
              value={analysis.current.using ? '是' : '否'}
              hint={analysis.current.screen ? '当前亮屏' : '当前未亮屏'}
            />
          </View>

          <Card>
            <Label bold>{trendTitle}</Label>
            <View style={{ minHeight: 112 }} onLayout={(event) => setChartWidth(event.nativeEvent.layout.width)}>
              {chartWidth > 0 && (
                <FlatList
                  ref={trendRef}
                  data={days}
                  horizontal
                  nestedScrollEnabled
                  showsHorizontalScrollIndicator={false}
                  decelerationRate="normal"
                  scrollEventThrottle={16}
                  onScroll={handleTrendScroll}
                  keyExtractor={(item) => item.key}
                  initialScrollIndex={Math.max(0, days.length - TREND_VISIBLE)}
                  initialNumToRender={TREND_VISIBLE + 2}
                  maxToRenderPerBatch={TREND_VISIBLE + 2}
                  windowSize={5}
                  getItemLayout={(_, index) => ({
                    length: itemStride,
                    offset: itemStride * index,
                    index,
                  })}
                  contentContainerStyle={{ alignItems: 'flex-end' }}
                  renderItem={({ item: day, index }) => {
                    const active = day.key === selected.key
                    const barHeight = Math.max(8, Math.round((day.unlockCount / maxUnlock) * 72))
                    return (
                      <Pressable
                        accessibilityRole="button"
                        onPress={() => selectDate(day.key)}
                        style={{
                          width: itemWidth,
                          marginRight: index === days.length - 1 ? 0 : TREND_GAP,
                          alignItems: 'center',
                          gap: 6,
                          paddingVertical: 4,
                        }}
                      >
                        <Text
                          style={{
                            color: active ? c.primary : c.text,
                            fontSize: 11,
                            fontWeight: active ? '700' : '400',
                            opacity: active ? 1 : 0.58,
                          }}
                        >
                          {day.unlockCount}
                        </Text>
                        <View
                          style={{
                            width: '100%',
                            maxWidth: 24,
                            height: barHeight,
                            borderRadius: 8,
                            borderBottomLeftRadius: 3,
                            borderBottomRightRadius: 3,
                            backgroundColor: c.primary,
                            opacity: active ? 1 : 0.68,
                            transform: [{ scaleX: active ? 1.14 : 1 }],
                          }}
                        />
                        <Text
                          style={{
                            color: active ? c.primary : c.text,
                            fontSize: 11,
                            fontWeight: active ? '700' : '400',
                            opacity: active ? 1 : 0.58,
                          }}
                        >
                          {day.key.slice(5)}
                        </Text>
                      </Pressable>
                    )
                  }}
                />
              )}
            </View>
          </Card>

          <Card>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <View style={{ flex: 1, gap: 4 }}>
                <Label bold>{periodTitle}</Label>
                <Text style={{ color: c.text, fontSize: 13, opacity: 0.62 }}>{periodMeta}</Text>
              </View>
              <SettingsSegmented
                value={mode}
                items={[
                  ['使用', '使用'],
                  ['未用', '未用'],
                  ['占比', '占比'],
                ]}
                onChange={chooseMode}
                accessibilityLabel="使用时段展示方式"
              />
            </View>
            {mode === '占比' ? (
              <View style={{ gap: 14 }}>
                <View style={{ alignItems: 'center', gap: 14, paddingVertical: 4 }}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="点击切换圆形和条形的显示内容"
                    onPress={() => setSwapCircleBar((value) => !value)}
                  >
                    <UsageCircle
                      dayKey={selected.key}
                      periods={periods}
                      highlight={highlightPeriod}
                      ratio={ratio}
                      size={circleSize}
                      showOnlyRatio={swapCircleBar}
                    />
                  </Pressable>
                  <View
                    style={{
                      flexDirection: 'row',
                      flexWrap: 'wrap',
                      justifyContent: 'center',
                      columnGap: 14,
                      rowGap: 8,
                    }}
                  >
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                      <View
                        style={{
                          width: 8,
                          height: 8,
                          borderRadius: 4,
                          backgroundColor: c.primary,
                        }}
                      />
                      <Text style={{ color: c.text, fontSize: 13, opacity: 0.62 }}>
                        使用 {formatDuration(used)}
                      </Text>
                    </View>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                      <View
                        style={{
                          width: 8,
                          height: 8,
                          borderRadius: 4,
                          backgroundColor: withOpacity(c.border, 0.55),
                          borderWidth: 1,
                          borderColor: c.border,
                        }}
                      />
                      <Text style={{ color: c.text, fontSize: 13, opacity: 0.62 }}>
                        未使用 {formatDuration(Math.max(0, DAY_MS - used))}
                      </Text>
                    </View>
                  </View>
                </View>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="点击切换圆形和条形的显示内容"
                  onPress={() => setSwapCircleBar((value) => !value)}
                  style={{ paddingVertical: 8, marginVertical: -8 }}
                >
                  {swapCircleBar ? (
                    <UsageTimelineBar
                      dayKey={selected.key}
                      periods={periods}
                      highlight={highlightPeriod}
                    />
                  ) : (
                    <View style={{ gap: 4 }}>
                      <View
                        style={{
                          height: 12,
                          borderRadius: 6,
                          overflow: 'hidden',
                          backgroundColor: c.border,
                        }}
                      >
                        <View
                          style={{ height: 12, width: ratio + '%', backgroundColor: c.primary }}
                        />
                      </View>
                      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                        {['0%', '25%', '50%', '75%', '100%'].map((label, index) => (
                          <Text
                            key={label}
                            style={{
                              color: c.text,
                              fontSize: 11,
                              opacity: 0.62,
                              textAlign:
                                index === 0 ? 'left' : index === 4 ? 'right' : 'center',
                            }}
                          >
                            {label}
                          </Text>
                        ))}
                      </View>
                    </View>
                  )}
                </Pressable>
              </View>
            ) : list.length > 0 ? (
              <View
                style={{
                  borderTopWidth: 1,
                  borderBottomWidth: 1,
                  borderColor: withOpacity(c.border, 0.72),
                }}
              >
                {list.map((period, index) => {
                  const active = periodHighlighted(period)
                  return (
                    <Pressable
                      key={period.start + '-' + period.end}
                      accessibilityRole="button"
                      onPress={() => selectPeriod(period)}
                      style={{
                        flexDirection: 'row',
                        alignItems: 'center',
                        paddingVertical: 8,
                        paddingLeft: active ? 5 : 8,
                        paddingRight: 8,
                        borderTopWidth: index > 0 ? 1 : 0,
                        borderTopColor: withOpacity(c.border, 0.64),
                        borderLeftWidth: 3,
                        borderLeftColor: active ? highlightColor : 'transparent',
                        backgroundColor: active ? withOpacity(c.primary, 0.12) : 'transparent',
                      }}
                    >
                      <Text
                        style={{
                          width: 58,
                          color: active ? highlightColor : c.text,
                          fontSize: 12,
                          opacity: active ? 1 : 0.62,
                        }}
                      >
                        第 {index + 1} 段
                      </Text>
                      <View
                        style={{
                          flex: 1,
                          flexDirection: 'row',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 10,
                        }}
                      >
                        <Text
                          numberOfLines={1}
                          style={{
                            flex: 1,
                            color: c.text,
                            fontSize: 16,
                            fontWeight: active ? '800' : '600',
                          }}
                        >
                          {formatRange(period.start, period.end)}
                        </Text>
                        <Text
                          style={{
                            color: active ? highlightColor : c.primary,
                            fontSize: 13,
                            fontWeight: '700',
                          }}
                        >
                          {formatDuration(period.ms)}
                        </Text>
                      </View>
                    </Pressable>
                  )
                })}
              </View>
            ) : (
              <Label>{mode === '未用' ? '这天没有未使用时段' : '这天还没有采集到使用时段'}</Label>
            )}
          </Card>

          <Card>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <Label bold>{unlockTitle}</Label>
              <Text style={{ color: c.text, fontSize: 13, opacity: 0.62 }}>
                {selected.unlockTimes.length} 次
              </Text>
            </View>
            {selected.unlockTimes.length > 0 ? (
              <View
                style={{ gap: UNLOCK_GAP }}
                onLayout={(event) => setUnlockGridWidth(event.nativeEvent.layout.width)}
              >
                {Array.from(
                  { length: Math.ceil(selected.unlockTimes.length / unlockColumns) },
                  (_, rowIndex) => (
                    <View key={rowIndex} style={{ flexDirection: 'row', gap: UNLOCK_GAP }}>
                      {Array.from({ length: unlockColumns }, (__, colIndex) => {
                        const timestamp = selected.unlockTimes[rowIndex * unlockColumns + colIndex]
                        if (timestamp === undefined) {
                          return (
                            <View
                              key={colIndex}
                              style={
                                unlockCellWidth !== null
                                  ? { width: unlockCellWidth }
                                  : { flex: 1 }
                              }
                            />
                          )
                        }
                        const active = unlockHighlighted(timestamp)
                        return (
                          <Pressable
                            key={timestamp}
                            accessibilityRole="button"
                            onPress={() => selectUnlock(timestamp)}
                            style={{
                              ...(unlockCellWidth !== null
                                ? { width: unlockCellWidth }
                                : { flex: 1 }),
                              minHeight: 30,
                              paddingHorizontal: 4,
                              alignItems: 'center',
                              justifyContent: 'center',
                              borderRadius: 10,
                              borderWidth: 1,
                              borderColor: active ? withOpacity(c.primary, 0.58) : 'transparent',
                              backgroundColor: withOpacity(c.primary, active ? 0.16 : 0.12),
                              transform: [{ translateY: active ? -1 : 0 }],
                            }}
                          >
                            <Text
                              numberOfLines={1}
                              adjustsFontSizeToFit
                              minimumFontScale={0.8}
                              style={{
                                color: active ? highlightColor : c.primary,
                                fontSize: 15,
                                fontWeight: '600',
                                textAlign: 'center',
                              }}
                            >
                              {formatTimePoint(timestamp)}
                            </Text>
                          </Pressable>
                        )
                      })}
                    </View>
                  ),
                )}
              </View>
            ) : (
              <Label>这天还没有采集到解锁事件</Label>
            )}
          </Card>

          {!isToday && (
            <Pressable
              accessibilityRole="button"
              onPress={() => selectDate(today.key)}
              style={{ alignSelf: 'center', paddingVertical: 6, paddingHorizontal: 10 }}
            >
              <Text style={{ color: c.primary, fontSize: 14, fontWeight: '600' }}>回到今天</Text>
            </Pressable>
          )}
        </>
      )}
    </Page>
  )
}
