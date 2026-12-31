import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  格式化站点中文日期时间,
  格式化站点中文日期时间带秒,
  格式化站点日期,
  格式化站点短日期,
  格式化站点日期时间,
  格式化版权年份,
  获取站点日期时间部件,
} from '../src/site-config/index.ts'

test('跨 UTC 日期的时间按站点时区折算到东八区日期', () => {
  const 时间 = '2026-11-10T17:30:05Z'
  assert.equal(格式化站点日期(时间), '2026-11-11')
  assert.equal(格式化站点短日期(时间), '2026/11/11')
  assert.equal(格式化站点日期时间(时间), '2026-11-11 01:30')
  assert.equal(格式化站点中文日期时间(时间), '2026/11/11 01:30')
  assert.equal(格式化站点中文日期时间带秒(时间), '2026年11月11日 01:30:05')
  assert.deepEqual(获取站点日期时间部件(时间), {
    year: 2026,
    month: 11,
    day: 11,
    hour: 1,
    minute: 30,
    second: 5,
  })
})

test('纯日期字符串保留原日历日期，不发生时区偏移', () => {
  assert.equal(格式化站点日期('2026-03-08'), '2026-03-08')
  assert.equal(格式化站点短日期('2026-03-08'), '2026/3/8')
  assert.deepEqual(获取站点日期时间部件('2026-03-08'), {
    year: 2026,
    month: 3,
    day: 8,
    hour: 0,
    minute: 0,
    second: 0,
  })
})

test('空值与非法时间返回空字符串', () => {
  assert.equal(格式化站点日期(null), '')
  assert.equal(格式化站点日期(''), '')
  assert.equal(格式化站点日期('不是时间'), '')
  assert.equal(格式化站点日期时间('不是时间'), '')
  assert.equal(获取站点日期时间部件(undefined), null)
})

test('版权年份同年只显示单年，跨年显示起止范围', () => {
  assert.equal(格式化版权年份(2026, 2026), '2026')
  assert.equal(格式化版权年份(2026, 2027), '2026-2027')
  assert.equal(格式化版权年份(2026, 2030), '2026-2030')
  // 当前年早于起始年时避免出现倒序区间
  assert.equal(格式化版权年份(2026, 2025), '2025')
})
