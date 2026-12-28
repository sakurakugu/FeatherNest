import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  buildHeatmapDays,
  buildHeatmapRange,
  buildMonthLabels,
  buildYearLabels,
  findTodayColumn,
  getHeatmapLevel,
  formatLocalDate,
} from './heatmapModel.ts'

function historyDay(date, completedCount, score, items = []) {
  return { date, completed_count: completedCount, score, items }
}

test('日期区间与云端一致：上一年同月 1 日到下一年同月最后一天', () => {
  const now = new Date(2026, 11, 28, 12)
  const range = buildHeatmapRange(now)
  assert.equal(range.startKey, '2025-12-01')
  assert.equal(range.endKey, '2027-12-31')
  const days = buildHeatmapDays(range, now, null)
  assert.equal(days.length, 761)
  assert.equal(days[0].dateKey, '2025-12-01')
  assert.equal(days[days.length - 1].dateKey, '2027-12-31')
  assert.equal(days.filter((day) => day.isToday).length, 1)
  assert.equal(days.find((day) => day.isToday)?.dateKey, '2026-12-28')
  assert.equal(days.find((day) => day.dateKey === '2026-12-29')?.isFuture, true)
  assert.equal(days.find((day) => day.dateKey === '2026-12-27')?.isFuture, false)
})

test('网格从周一开始补齐，并应用完成历史的次数、得分与明细', () => {
  const now = new Date(2026, 0, 15, 9)
  const range = buildHeatmapRange(now)
  const items = [{ todo_id: 'todo-1', title: '写周报', completed_count: 2, normalized_score: 0.5 }]
  const history = {
    start_date: '2025-01-01',
    end_date: '2027-01-31',
    max_completed_count: 2,
    total_completed_count: 2,
    max_score: 0.5,
    total_score: 0.5,
    days: [historyDay('2026-01-15', 2, 0.5, items)],
  }
  const days = buildHeatmapDays(range, now, history)
  assert.equal(days[0].dateKey, '2024-12-30')
  assert.equal(days[0].date.getDay(), 1)
  assert.equal(days.length, 763)
  assert.equal(days.length % 7, 0)
  assert.equal(days[days.length - 1].dateKey, '2027-01-31')
  const today = days.find((day) => day.dateKey === '2026-01-15')
  assert.deepEqual(
    { count: today.completedCount, score: today.score, items: today.items, isToday: today.isToday },
    { count: 2, score: 0.5, items, isToday: true },
  )
  assert.equal(findTodayColumn(days, now), 54)
})

test('颜色按最高得分比例分 4 档，无完成记录不分档', () => {
  const day = (score, completedCount = 1) => ({ score, completedCount })
  assert.equal(getHeatmapLevel(day(0, 0), 4), 0)
  assert.equal(getHeatmapLevel(day(3.4), 4), 4)
  assert.equal(getHeatmapLevel(day(2.4), 4), 3)
  assert.equal(getHeatmapLevel(day(1.4), 4), 2)
  assert.equal(getHeatmapLevel(day(1.2), 4), 1)
  assert.equal(getHeatmapLevel(day(0.9), 0), 4)
  assert.equal(getHeatmapLevel(day(-1), 4), 1)
})

test('年份与月份标签按周列覆盖完整区间，且不产生 0 宽标签', () => {
  const now = new Date(2026, 11, 28)
  const range = buildHeatmapRange(now)
  const days = buildHeatmapDays(range, now, null)
  const weeks = Math.ceil(days.length / 7)
  const years = buildYearLabels(days, weeks)
  assert.equal(years.length, 3)
  assert.equal(years[0].label, '2025年')
  assert.equal(years[0].start, 1)
  assert.equal(years[years.length - 1].start + years[years.length - 1].span - 1, weeks)
  for (const label of years) assert.ok(label.span > 0)
  const months = buildMonthLabels(days, weeks, range.start)
  assert.equal(months[0].key, '2025-11')
  assert.equal(months[0].label, '12月')
  assert.equal(months[0].start, 1)
  assert.equal(months[months.length - 1].start + months[months.length - 1].span - 1, weeks)
  for (const label of months) assert.ok(label.span > 0)
  assert.equal(months.length, 25)
})

test('本地日期键不随 UTC 偏移变化', () => {
  assert.equal(formatLocalDate(new Date(2026, 0, 1, 0, 5)), '2026-01-01')
  assert.equal(formatLocalDate(new Date(2026, 11, 31, 23, 55)), '2026-12-31')
})
