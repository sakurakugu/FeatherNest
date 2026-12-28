import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Alert, AppState, NativeModules, Platform, Pressable, Text, View } from 'react-native'
import Storage from '@react-native-async-storage/async-storage'
import { useTheme } from '@react-navigation/native'
import { Card, Choices, Label, Page, Pager } from './parts'
import { Button } from './ui'
import type { ScreenEvent } from './features'
import {
  DAY_MS,
  HISTORY_DAYS,
  analyzeUsage,
  localDateKey,
  normalizeEvents,
  unusedPeriods,
  usageRatio,
  usedMs,
  type UsagePeriod,
  type UsageSummary,
} from './phoneUsage'

const phone = NativeModules.NestPhone
const STORAGE_KEY = 'feathernest.phone-usage.v1'
const PAGE_SIZE = 7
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

function formatCollected(timestamp: number) {
  if (!timestamp) return '尚未采集'
  const date = new Date(timestamp)
  return (
    date.getFullYear() +
    '-' +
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

function StatCard({ label, value, hint }: { label: string; value: string; hint: string }) {
  const { colors: c } = useTheme()
  return (
    <View
      style={{
        flex: 1,
        gap: 4,
        padding: 12,
        borderRadius: 18,
        borderWidth: 1,
        borderColor: c.border,
        backgroundColor: c.card,
      }}
    >
      <Text style={{ color: c.text, fontSize: 12, opacity: 0.65 }}>{label}</Text>
      <Text style={{ color: c.text, fontSize: 24, fontWeight: '700' }}>{value}</Text>
      <Text style={{ color: c.text, fontSize: 12, opacity: 0.65 }}>{hint}</Text>
    </View>
  )
}

export function Usage() {
  const { colors: c } = useTheme()
  const supported = Platform.OS === 'android' && Number(Platform.Version) >= 28 && !!phone
  const [events, setEvents] = useState<ScreenEvent[]>([])
  const [lastCollected, setLastCollected] = useState(0)
  const [granted, setGranted] = useState(false)
  const [busy, setBusy] = useState(true)
  const [error, setError] = useState('')
  const [now, setNow] = useState(() => Date.now())
  const [selectedKey, setSelectedKey] = useState(() => localDateKey(Date.now()))
  const [mode, setMode] = useState<PeriodMode>('使用')
  const [page, setPage] = useState(Math.ceil(HISTORY_DAYS / PAGE_SIZE))
  const [highlightPeriod, setHighlightPeriod] = useState<{
    start: number
    end: number
    type: '使用' | '未用'
  } | null>(null)
  const [highlightUnlock, setHighlightUnlock] = useState<number | null>(null)

  const mountedRef = useRef(false)
  const taskRef = useRef<Promise<boolean> | null>(null)
  const stateRef = useRef<StoredUsage>({ events: [], lastCollected: 0 })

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
          const start = Math.max(previous.lastCollected || cutoff, cutoff)
          let result: unknown
          try {
            result = await phone.usage(start)
          } catch (cause) {
            const message = errorText(cause, '读取屏幕使用事件失败')
            if (mountedRef.current) setError(message)
            if (manual) Alert.alert('刷新手机使用统计失败', message)
            return false
          }
          if (!mountedRef.current) return false
          if (result === null || result === undefined) {
            setGranted(false)
            setError('')
            if (manual) Alert.alert('请先在系统设置中开启使用情况访问')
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
          if (manual) Alert.alert('手机使用统计已刷新')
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

  const analysis = useMemo(() => analyzeUsage(events, now), [events, now])
  const days = analysis.days
  const today = days[days.length - 1]
  const selected: UsageSummary = days.find((day) => day.key === selectedKey) ?? today
  const periods = analysis.periods.get(selected.key) ?? []
  const unused = useMemo(() => unusedPeriods(selected.key, periods), [selected.key, periods])
  const used = usedMs(selected.key, periods)
  const ratio = usageRatio(selected.key, periods)
  const isToday = selected.key === today.key
  const totalPages = Math.max(1, Math.ceil(days.length / PAGE_SIZE))
  const currentPage = Math.min(totalPages, Math.max(1, page))
  const remainder = days.length % PAGE_SIZE
  const visibleDays =
    remainder > 0
      ? currentPage === 1
        ? days.slice(0, remainder)
        : days.slice(
            remainder + (currentPage - 1) * PAGE_SIZE - PAGE_SIZE,
            remainder + (currentPage - 1) * PAGE_SIZE,
          )
      : days.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE)
  const maxUnlock = Math.max(1, ...days.map((day) => day.unlockCount))
  const trendTitle =
    currentPage === totalPages
      ? '最近 7 天解锁次数'
      : visibleDays[0].key.slice(5) +
        ' ~ ' +
        visibleDays[visibleDays.length - 1].key.slice(5) +
        ' 解锁次数'
  const periodTitle = (isToday ? '今天' : selected.key.slice(5)) + (mode === '未用' ? '未使用时段' : '使用时段')
  const periodMeta =
    mode === '未用'
      ? '共 ' + unused.length + ' 段，' + formatDuration(Math.max(0, DAY_MS - used))
      : '共 ' + periods.length + ' 段，' + formatDuration(selected.usageMs)
  const unlockTitle = (isToday ? '今天' : selected.key.slice(5)) + ' 解锁时间点'
  const periodType: '使用' | '未用' = mode === '未用' ? '未用' : '使用'
  const list = mode === '未用' ? unused : periods

  function reload() {
    void collect(true)
  }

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

  return (
    <Page source={{ loading: busy, error, reload }}>
      {!supported && (
        <Card>
          <Label bold>当前设备暂不支持手机使用统计</Label>
          <Label>手机使用统计需要 Android 9 或更新的原生版本。</Label>
        </Card>
      )}
      {supported && (
        <>
          <Card>
            <Label bold>使用情况访问</Label>
            <Label>
              权限：{busy && !granted ? '检查中…' : granted ? '已授权' : '未授权'}
            </Label>
            <Label>最后采集：{formatCollected(lastCollected)}</Label>
            {!granted && <Label>开启后才能读取系统记录的亮屏和解锁事件。</Label>}
            <Button label={granted ? '去设置' : '去开启权限'} onPress={openSettings} />
            <Button
              plain
              label={busy ? '刷新中…' : '刷新并补采'}
              disabled={busy}
              onPress={reload}
            />
          </Card>

          <Label bold>今日手机使用</Label>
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
            <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 4 }}>
              {visibleDays.map((day) => {
                const active = day.key === selected.key
                const barHeight = Math.max(
                  8,
                  Math.round((day.unlockCount / maxUnlock) * 72),
                )
                return (
                  <Pressable
                    key={day.key}
                    accessibilityRole="button"
                    onPress={() => selectDate(day.key)}
                    style={{ flex: 1, alignItems: 'center', gap: 4, paddingVertical: 4 }}
                  >
                    <Text
                      style={{
                        color: c.text,
                        fontSize: 12,
                        fontWeight: active ? '700' : '400',
                      }}
                    >
                      {day.unlockCount}
                    </Text>
                    <View
                      style={{
                        width: 18,
                        height: barHeight,
                        borderRadius: 6,
                        backgroundColor: active ? c.primary : c.border,
                      }}
                    />
                    <Text style={{ color: c.text, fontSize: 12, opacity: active ? 1 : 0.65 }}>
                      {day.key.slice(5)}
                    </Text>
                  </Pressable>
                )
              })}
            </View>
            <Pager page={currentPage} total={totalPages} set={setPage} />
            {currentPage !== totalPages && (
              <Button plain label="回到最近 7 天" onPress={() => setPage(totalPages)} />
            )}
            <Label>可回看最近 365 天的解锁次数，点选日期查看当天时段与解锁时间点。</Label>
          </Card>

          <Card>
            <Label bold>{periodTitle}</Label>
            <Label>{periodMeta}</Label>
            <Choices
              value={mode}
              items={[
                ['使用', '使用'],
                ['未用', '未用'],
                ['占比', '占比'],
              ]}
              onChange={chooseMode}
            />
            {mode === '占比' ? (
              <View style={{ gap: 8 }}>
                <Text style={{ color: c.text, fontSize: 28, fontWeight: '700' }}>
                  {ratio}% <Text style={{ fontSize: 14, fontWeight: '400' }}>已使用</Text>
                </Text>
                <View
                  style={{
                    height: 12,
                    borderRadius: 6,
                    overflow: 'hidden',
                    backgroundColor: c.border,
                  }}
                >
                  <View style={{ height: 12, width: ratio + '%', backgroundColor: c.primary }} />
                </View>
                <Label>使用 {formatDuration(used)}　未使用 {formatDuration(Math.max(0, DAY_MS - used))}</Label>
              </View>
            ) : list.length > 0 ? (
              list.map((period, index) => {
                const active = periodHighlighted(period)
                return (
                  <Pressable
                    key={period.start + '-' + period.end}
                    accessibilityRole="button"
                    onPress={() => selectPeriod(period)}
                    style={{
                      gap: 2,
                      padding: 12,
                      borderRadius: 16,
                      borderWidth: 1,
                      borderColor: active ? c.primary : c.border,
                      backgroundColor: active ? c.primary : c.card,
                    }}
                  >
                    <Text
                      style={{
                        color: active ? c.background : c.text,
                        fontSize: 13,
                        opacity: active ? 1 : 0.65,
                      }}
                    >
                      第 {index + 1} 段
                    </Text>
                    <Text
                      style={{
                        color: active ? c.background : c.text,
                        fontSize: 16,
                        fontWeight: '600',
                      }}
                    >
                      {formatRange(period.start, period.end)}
                    </Text>
                    <Text
                      style={{
                        color: active ? c.background : c.text,
                        fontSize: 13,
                        opacity: active ? 0.9 : 0.65,
                      }}
                    >
                      {formatDuration(period.ms)}
                    </Text>
                  </Pressable>
                )
              })
            ) : (
              <Label>{mode === '未用' ? '这天没有未使用时段' : '这天还没有采集到使用时段'}</Label>
            )}
          </Card>

          <Card>
            <Label bold>{unlockTitle}</Label>
            <Label>{selected.unlockTimes.length} 次</Label>
            {selected.unlockTimes.length > 0 ? (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                {selected.unlockTimes.map((timestamp) => {
                  const active = unlockHighlighted(timestamp)
                  return (
                    <Pressable
                      key={timestamp}
                      accessibilityRole="button"
                      onPress={() => selectUnlock(timestamp)}
                      style={{
                        paddingHorizontal: 12,
                        paddingVertical: 8,
                        borderRadius: 18,
                        borderWidth: 1,
                        borderColor: active ? c.primary : c.border,
                        backgroundColor: active ? c.primary : c.card,
                      }}
                    >
                      <Text style={{ color: active ? c.background : c.text }}>
                        {formatTimePoint(timestamp)}
                      </Text>
                    </Pressable>
                  )
                })}
              </View>
            ) : (
              <Label>这天还没有采集到解锁事件</Label>
            )}
          </Card>

          {!isToday && <Button plain label="回到今天" onPress={() => { selectDate(today.key); setPage(totalPages) }} />}
        </>
      )}
    </Page>
  )
}
