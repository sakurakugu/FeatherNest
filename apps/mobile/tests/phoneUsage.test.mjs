import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  DAY_MS,
  analyzeUsage,
  dateKeyStart,
  localDateKey,
  normalizeEvents,
  unusedPeriods,
  usageRatio,
  usedMs,
  usedRanges,
} from '../src/phoneUsage.ts'

const midnight = new Date(2026, 9, 5).getTime()
const at = (offset) => midnight + offset
const event = (type, offset) => ({ type, time: at(offset) })

test('亮屏跨天拆分、解锁次数与旧版领域算法一致', () => {
  const analysis = analyzeUsage(
    [event(15, -1000), event(15, 500), event(18, 700), event(16, 3000), event(15, 4000)],
    at(4500),
  )
  const today = analysis.days.at(-1)
  const yesterday = analysis.days.at(-2)
  assert.equal(analysis.days.length, 365)
  assert.equal(today.key, '2026-10-05')
  assert.equal(yesterday.key, '2026-10-04')
  assert.equal(today.screenCount, 2)
  assert.equal(yesterday.screenCount, 1)
  assert.equal(today.unlockCount, 1)
  assert.equal(today.screenMs, 3000)
  assert.equal(today.usageMs, 2300)
  assert.deepEqual(today.unlockTimes, [at(700)])
  assert.equal(analysis.current.using, false)
  const periods = analysis.periods.get('2026-10-05')
  assert.equal(periods.length, 1)
  assert.equal(periods[0].start, at(700))
  assert.equal(periods[0].end, at(3000))
})

test('keyguard_shown 与 screen_non_interactive 都能结束解锁使用时段', () => {
  const withGuard = analyzeUsage(
    [event(15, 0), event(18, 1000), event(17, 4000), event(16, 5000)],
    at(5000),
  )
  assert.equal(withGuard.days.at(-1).usageMs, 3000)
  assert.equal(withGuard.days.at(-1).screenMs, 5000)
  assert.equal(withGuard.periods.get('2026-10-05')[0].end, at(4000))
  const cross = analyzeUsage([event(18, -1000), event(16, 2000)], at(2000))
  assert.equal(cross.days.at(-2).usageMs, 1000)
  assert.equal(cross.days.at(-1).usageMs, 2000)
  assert.equal(cross.periods.get('2026-10-04').length, 1)
  assert.equal(cross.periods.get('2026-10-05').length, 1)
})

test('未用时段与占比按整天补齐计算', () => {
  const analysis = analyzeUsage([event(18, 0), event(16, 12 * 3600000)], at(12 * 3600000))
  const periods = analysis.periods.get('2026-10-05')
  assert.equal(usedMs('2026-10-05', periods), 12 * 3600000)
  assert.equal(usageRatio('2026-10-05', periods), 50)
  assert.deepEqual(usedRanges('2026-10-05', periods), [
    { start: dateKeyStart('2026-10-05'), end: at(12 * 3600000) },
  ])
  const unused = unusedPeriods('2026-10-05', periods)
  assert.equal(unused.length, 1)
  assert.equal(unused[0].start, at(12 * 3600000))
  assert.equal(unused[0].end, dateKeyStart('2026-10-05') + DAY_MS)
  assert.equal(unused[0].ms, 12 * 3600000)
})

test('规范化事件过滤未知类型并按时间与类型去重', () => {
  const normalized = normalizeEvents([
    event(16, 5),
    event(15, 0),
    event(15, 0),
    { type: 99, time: 1 },
    null,
    { type: 15, time: 'bad' },
  ])
  assert.equal(normalized.length, 2)
  assert.equal(normalized[0].type, 15)
  assert.equal(localDateKey(at(0)), '2026-10-05')
})
