import type { ScreenEvent } from './features'

/** 一天的毫秒数。 */
export const DAY_MS = 24 * 60 * 60 * 1000
/** 旧版原始事件保留与汇总展示的历史范围（天）。 */
export const HISTORY_DAYS = 365

/** Android UsageEvents 的事件类型数值。 */
const SCREEN_INTERACTIVE = 15
const SCREEN_NON_INTERACTIVE = 16
const KEYGUARD_SHOWN = 17
const KEYGUARD_HIDDEN = 18
const USAGE_EVENT_TYPES = new Set([
  SCREEN_INTERACTIVE,
  SCREEN_NON_INTERACTIVE,
  KEYGUARD_SHOWN,
  KEYGUARD_HIDDEN,
])

export type UsageSummary = {
  /** 本地日期键，格式为 YYYY-MM-DD。 */
  key: string
  /** 当天本地零点的毫秒时间戳。 */
  start: number
  /** 当天最后一毫秒之后的时间戳。 */
  end: number
  screenCount: number
  unlockCount: number
  screenMs: number
  usageMs: number
  unlockTimes: number[]
}

export type UsagePeriod = { start: number; end: number; ms: number }

export type UsageState = { screen: boolean; unlocked: boolean; using: boolean }

export type UsageAnalysis = {
  days: UsageSummary[]
  periods: Map<string, UsagePeriod[]>
  current: UsageState
}

function pad(value: number) {
  return String(value).padStart(2, '0')
}

/** 按本地时区生成日期键。 */
export function localDateKey(time: number): string {
  const date = new Date(time)
  return date.getFullYear() + '-' + pad(date.getMonth() + 1) + '-' + pad(date.getDate())
}

/** 获取某个时间戳所在本地日期的零点时间戳。 */
export function startOfLocalDay(time: number): number {
  const date = new Date(time)
  date.setHours(0, 0, 0, 0)
  return date.getTime()
}

/** 由日期键还原当天本地零点时间戳。 */
export function dateKeyStart(key: string): number {
  const [year, month, day] = key.split('-').map(Number)
  return new Date(year, month - 1, day).getTime()
}

/** 旧版使用的最近 N 天日期键列表，按时间升序排列。 */
export function recentDateKeys(dayCount: number, endAt = Date.now()): string[] {
  const endStart = startOfLocalDay(endAt)
  return Array.from({ length: dayCount }, (_, index) =>
    localDateKey(endStart - (dayCount - 1 - index) * DAY_MS),
  )
}

/** 过滤无效事件，按时间与类型排序并按「时间 + 类型」去重。 */
export function normalizeEvents(input: unknown): ScreenEvent[] {
  if (!Array.isArray(input)) return []
  const seen = new Set<string>()
  return input
    .filter((item: unknown): item is ScreenEvent => {
      if (!item || typeof item !== 'object') return false
      const event = item as Partial<ScreenEvent>
      return (
        typeof event.type === 'number' &&
        typeof event.time === 'number' &&
        Number.isFinite(event.type) &&
        Number.isFinite(event.time) &&
        USAGE_EVENT_TYPES.has(event.type)
      )
    })
    .map((event) => ({ type: event.type, time: event.time }))
    .sort((left, right) => left.time - right.time || left.type - right.type)
    .filter((event) => {
      const key = event.time + ':' + event.type
      if (seen.has(key)) return false
      seen.add(key)
      return true
    })
}

type DraftSummary = {
  screenCount: number
  unlockCount: number
  screenMs: number
  usageMs: number
  unlockTimes: number[]
}

function createDraft(): DraftSummary {
  return { screenCount: 0, unlockCount: 0, screenMs: 0, usageMs: 0, unlockTimes: [] }
}

/** 按旧版领域算法重算每日汇总、使用时段与当前状态。 */
export function analyzeUsage(input: unknown, endAt = Date.now()): UsageAnalysis {
  const cutoff = endAt - HISTORY_DAYS * DAY_MS
  const events = normalizeEvents(input).filter(
    (event) => event.time >= cutoff && event.time <= endAt,
  )
  const drafts = new Map<string, DraftSummary>()
  function draftAt(time: number): DraftSummary {
    const key = localDateKey(time)
    let draft = drafts.get(key)
    if (!draft) {
      draft = createDraft()
      drafts.set(key, draft)
    }
    return draft
  }

  /** 将一段时长按本地日期边界拆开，累加到对应日期的汇总字段。 */
  function addSpan(start: number, end: number, field: 'screenMs' | 'usageMs') {
    if (end <= start) return
    let cursor = start
    while (cursor < end) {
      const nextDayStart = startOfLocalDay(cursor) + DAY_MS
      const segmentEnd = Math.min(end, nextDayStart)
      if (segmentEnd <= cursor) break
      draftAt(cursor)[field] += segmentEnd - cursor
      cursor = segmentEnd
    }
  }

  let screenStart: number | null = null
  let usageStart: number | null = null

  for (const event of events) {
    const summary = draftAt(event.time)
    if (event.type === SCREEN_INTERACTIVE) {
      summary.screenCount += 1
      screenStart = event.time
      continue
    }
    if (event.type === SCREEN_NON_INTERACTIVE) {
      if (screenStart !== null) {
        addSpan(screenStart, event.time, 'screenMs')
        screenStart = null
      }
      if (usageStart !== null) {
        addSpan(usageStart, event.time, 'usageMs')
        usageStart = null
      }
      continue
    }
    if (event.type === KEYGUARD_HIDDEN) {
      summary.unlockCount += 1
      summary.unlockTimes.push(event.time)
      usageStart = event.time
      continue
    }
    if (event.type === KEYGUARD_SHOWN && usageStart !== null) {
      addSpan(usageStart, event.time, 'usageMs')
      usageStart = null
    }
  }
  if (screenStart !== null) addSpan(screenStart, endAt, 'screenMs')
  if (usageStart !== null) addSpan(usageStart, endAt, 'usageMs')

  const days: UsageSummary[] = recentDateKeys(HISTORY_DAYS, endAt).map((key) => {
    const draft = drafts.get(key)
    const start = dateKeyStart(key)
    return {
      key,
      start,
      end: start + DAY_MS,
      screenCount: draft?.screenCount ?? 0,
      unlockCount: draft?.unlockCount ?? 0,
      screenMs: draft?.screenMs ?? 0,
      usageMs: draft?.usageMs ?? 0,
      unlockTimes: [...(draft?.unlockTimes ?? [])].sort((left, right) => left - right),
    }
  })

  const periods = new Map<string, UsagePeriod[]>()
  function appendPeriods(start: number, end: number) {
    if (end <= start) return
    let cursor = start
    while (cursor < end) {
      const key = localDateKey(cursor)
      const nextDayStart = startOfLocalDay(cursor) + DAY_MS
      const segmentEnd = Math.min(end, nextDayStart)
      if (segmentEnd <= cursor) break
      const list = periods.get(key) ?? []
      list.push({ start: cursor, end: segmentEnd, ms: segmentEnd - cursor })
      periods.set(key, list)
      cursor = segmentEnd
    }
  }

  let periodStart: number | null = null
  for (const event of events) {
    if (event.type === KEYGUARD_HIDDEN) {
      periodStart = event.time
      continue
    }
    if (
      periodStart !== null &&
      (event.type === KEYGUARD_SHOWN || event.type === SCREEN_NON_INTERACTIVE)
    ) {
      appendPeriods(periodStart, event.time)
      periodStart = null
    }
  }
  if (periodStart !== null) appendPeriods(periodStart, endAt)
  for (const [key, list] of periods) {
    periods.set(
      key,
      [...list].sort((left, right) => left.start - right.start),
    )
  }

  const current: UsageState = { screen: false, unlocked: false, using: false }
  for (const event of events) {
    if (event.type === SCREEN_INTERACTIVE) current.screen = true
    else if (event.type === SCREEN_NON_INTERACTIVE) {
      current.screen = false
      current.unlocked = false
    } else if (event.type === KEYGUARD_HIDDEN) current.unlocked = true
    else if (event.type === KEYGUARD_SHOWN) current.unlocked = false
  }
  current.using = current.screen && current.unlocked

  return { days, periods, current }
}

/** 把使用时段裁剪到指定日期并合并重叠区间。 */
export function usedRanges(
  dayKey: string,
  periods: UsagePeriod[],
): Array<{ start: number; end: number }> {
  const dayStart = dateKeyStart(dayKey)
  const dayEnd = dayStart + DAY_MS
  const ranges = periods
    .map((period) => ({
      start: Math.max(dayStart, period.start),
      end: Math.min(dayEnd, period.end),
    }))
    .filter((range) => range.end > range.start)
    .sort((left, right) => left.start - right.start)
  const merged: Array<{ start: number; end: number }> = []
  for (const range of ranges) {
    const previous = merged[merged.length - 1]
    if (!previous || range.start > previous.end) {
      merged.push({ ...range })
      continue
    }
    previous.end = Math.max(previous.end, range.end)
  }
  return merged
}

/** 指定日期内合并后的使用总时长（毫秒）。 */
export function usedMs(dayKey: string, periods: UsagePeriod[]): number {
  return usedRanges(dayKey, periods).reduce(
    (total, range) => total + range.end - range.start,
    0,
  )
}

/** 指定日期内未被使用的时段（当天整天减去使用区间）。 */
export function unusedPeriods(dayKey: string, periods: UsagePeriod[]): UsagePeriod[] {
  const dayStart = dateKeyStart(dayKey)
  const dayEnd = dayStart + DAY_MS
  const ranges = usedRanges(dayKey, periods)
  const result: UsagePeriod[] = []
  let cursor = dayStart
  for (const range of ranges) {
    if (range.start > cursor) {
      result.push({ start: cursor, end: range.start, ms: range.start - cursor })
    }
    cursor = Math.max(cursor, range.end)
  }
  if (cursor < dayEnd) result.push({ start: cursor, end: dayEnd, ms: dayEnd - cursor })
  return result
}

/** 指定日期使用时长占全天的百分比，保留一位小数并封顶 100。 */
export function usageRatio(dayKey: string, periods: UsagePeriod[]): number {
  return Math.min(100, Math.round((usedMs(dayKey, periods) / DAY_MS) * 1000) / 10)
}
