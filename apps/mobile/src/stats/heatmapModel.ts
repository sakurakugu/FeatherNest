import type { CompletionHistoryResponse } from '../../../../packages/domain/src/todos/types'

export type HeatmapHistoryItem = CompletionHistoryResponse['days'][number]['items'][number]
export type HeatmapHistoryDay = CompletionHistoryResponse['days'][number]

/** 与云端热力图相同的日期区间：上一年同月 1 日至下一年同月最后一天。 */
export interface HeatmapRange {
  start: Date
  end: Date
  startKey: string
  endKey: string
}

export interface HeatmapDay {
  date: Date
  dateKey: string
  completedCount: number
  score: number
  items: HeatmapHistoryItem[]
  isToday: boolean
  isFuture: boolean
}

export interface HeatmapLabel {
  key: string
  label: string
  /** 从 1 开始的周列下标。 */
  start: number
  span: number
  isEven?: boolean
}

export type HeatmapLevel = 0 | 1 | 2 | 3 | 4

export function pad2(value: number) {
  return String(value).padStart(2, '0')
}

/** 取本地时区的 YYYY-MM-DD 日期键。 */
export function formatLocalDate(value: Date) {
  return value.getFullYear() + '-' + pad2(value.getMonth() + 1) + '-' + pad2(value.getDate())
}

/** 与云端待办热力图一致：查询上一年同月到下一年的同月，按本地时区。 */
export function buildHeatmapRange(now: Date): HeatmapRange {
  const year = now.getFullYear()
  const month = now.getMonth()
  const start = new Date(year - 1, month, 1)
  const end = new Date(year + 1, month + 1, 0)
  return {
    start,
    end,
    startKey: formatLocalDate(start),
    endKey: formatLocalDate(end),
  }
}

/**
 * 生成热力图网格：区间第一天补齐到所在周的周一，逐日补零到区间最后一天。
 * 完成次数、热力得分与明细全部来自完成历史接口，保留已删除待办的历史记录。
 */
export function buildHeatmapDays(
  range: HeatmapRange,
  now: Date,
  history: CompletionHistoryResponse | null,
): HeatmapDay[] {
  const historyMap = new Map<string, HeatmapHistoryDay>()
  for (const day of history?.days ?? []) historyMap.set(day.date, day)
  const todayKey = formatLocalDate(now)
  const startWeekday = range.start.getDay()
  const offset = startWeekday === 0 ? 6 : startWeekday - 1
  const current = new Date(
    range.start.getFullYear(),
    range.start.getMonth(),
    range.start.getDate() - offset,
  )
  const days: HeatmapDay[] = []
  while (current.getTime() <= range.end.getTime()) {
    const dateKey = formatLocalDate(current)
    const historyDay = historyMap.get(dateKey)
    days.push({
      date: new Date(current.getFullYear(), current.getMonth(), current.getDate()),
      dateKey,
      completedCount: historyDay?.completed_count ?? 0,
      score: historyDay?.score ?? 0,
      items: historyDay?.items ?? [],
      isToday: dateKey === todayKey,
      isFuture: dateKey > todayKey,
    })
    current.setDate(current.getDate() + 1)
  }
  return days
}

/** 颜色分档与云端一致：按当日得分占全区间最高得分的比例划分 4 档。 */
export function getHeatmapLevel(
  day: Pick<HeatmapDay, 'completedCount' | 'score'>,
  maxScore: number,
): HeatmapLevel {
  if (day.completedCount <= 0) return 0
  const ratio = day.score / Math.max(1, maxScore)
  if (ratio >= 0.85) return 4
  if (ratio >= 0.6) return 3
  if (ratio >= 0.35) return 2
  return 1
}

/** 年份标签：与云端一样按周列分段，忽略没有宽度（前后落在同一周）的片段。 */
export function buildYearLabels(days: HeatmapDay[], weeksCount: number): HeatmapLabel[] {
  const labels: HeatmapLabel[] = []
  let currentYear = -1
  let startCol = 1
  days.forEach((day, index) => {
    const year = day.date.getFullYear()
    const colIndex = Math.floor(index / 7) + 1
    if (year !== currentYear) {
      if (currentYear !== -1 && colIndex - startCol > 0) {
        labels.push({
          key: 'year-' + currentYear,
          label: currentYear + '年',
          start: startCol,
          span: colIndex - startCol,
        })
      }
      currentYear = year
      startCol = colIndex
    }
  })
  if (currentYear !== -1 && weeksCount - startCol + 1 > 0) {
    labels.push({
      key: 'year-' + currentYear,
      label: currentYear + '年',
      start: startCol,
      span: weeksCount - startCol + 1,
    })
  }
  return labels
}

/** 月份标签：从查询区间第一天开始，不显示为对齐星期而补出的上月日期。 */
export function buildMonthLabels(
  days: HeatmapDay[],
  weeksCount: number,
  rawStart: Date,
): HeatmapLabel[] {
  const labels: HeatmapLabel[] = []
  let currentMonth = -1
  let currentYear = -1
  let startCol = 1
  days.forEach((day, index) => {
    if (day.date.getTime() < rawStart.getTime()) return
    const month = day.date.getMonth()
    const year = day.date.getFullYear()
    const colIndex = Math.floor(index / 7) + 1
    if (month !== currentMonth || year !== currentYear) {
      if (currentMonth !== -1 && colIndex - startCol > 0) {
        labels.push({
          key: currentYear + '-' + currentMonth,
          label: currentMonth + 1 + '月',
          start: startCol,
          span: colIndex - startCol,
          isEven: (currentMonth + 1) % 2 === 0,
        })
      }
      currentMonth = month
      currentYear = year
      startCol = colIndex
    }
  })
  if (currentMonth !== -1 && weeksCount - startCol + 1 > 0) {
    labels.push({
      key: currentYear + '-' + currentMonth,
      label: currentMonth + 1 + '月',
      start: startCol,
      span: weeksCount - startCol + 1,
      isEven: (currentMonth + 1) % 2 === 0,
    })
  }
  return labels
}

/** 今天所在的周列；找不到时与云端一样退回中间列。 */
export function findTodayColumn(days: HeatmapDay[], now: Date): number {
  const todayKey = formatLocalDate(now)
  const index = days.findIndex((day) => day.dateKey === todayKey)
  if (index >= 0) return Math.floor(index / 7)
  return Math.floor(days.length / 14)
}
