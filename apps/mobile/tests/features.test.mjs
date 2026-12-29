import { test } from 'node:test'
import assert from 'node:assert/strict'
import { cents, qrToken, usageDays, client, modules, featureGroups } from '../src/features.ts'
test('账单按十进制换算为分，拒绝负数和多余小数', () => {
  assert.equal(cents('0.29'), 29)
  assert.equal(cents('10.1'), 1010)
  for (const value of ['0', '-1', '0.001', '1e3', '', 'abc']) assert.throws(() => cents(value))
})
test('仅解析当前服务器约定的扫码内容', () => {
  const prefix = 'feathernest://qr-login?token='
  assert.equal(qrToken(prefix + 'a%2Bb', prefix), 'a+b')
  for (const v of ['https://example.org', prefix, prefix + 'a&b'])
    assert.throws(() => qrToken(v, prefix))
})
test('亮屏时段跨天拆分，重复亮屏和解锁分开计数', () => {
  const midnight = new Date(2026, 9, 5).getTime()
  const [today, yesterday] = usageDays(
    [
      { type: 15, time: midnight - 1000 },
      { type: 15, time: midnight + 500 },
      { type: 18, time: midnight + 700 },
      { type: 16, time: midnight + 3000 },
      { type: 15, time: midnight + 4000 },
    ],
    midnight + 4500,
  )
  assert.equal(today.duration, 3500)
  assert.equal(yesterday.duration, 1000)
  assert.equal(today.unlocks, 1)
})
test('业务请求使用会话所属环境和设备认证', async (t) => {
  const send = t.mock.method(globalThis, 'fetch', async () => new Response(null, { status: 204 }))
  const api = client({ base: 'https://example.test/api/v1', token: 'device' })
  await api('/articles/a', 'PATCH', { content: '正文' })
  const [url, options] = send.mock.calls[0].arguments
  assert.equal(url, 'https://example.test/api/v1/articles/a')
  assert.equal(options.headers.Authorization, 'Bearer device')
  assert.equal(options.method, 'PATCH')
  assert.deepEqual(JSON.parse(options.body), { content: '正文' })
})
test('功能分组覆盖入口模块且没有重复，顶部快捷入口不再重复出现', () => {
  const grouped = featureGroups.flatMap((group) => group.items)
  assert.equal(new Set(grouped).size, grouped.length)
  // 扫码登录、消息推送、音乐播放器、推送管理、账号与安全及系统设置已移入顶部入口/设置页。
  const quickEntries = [
    '设置',
    '扫码登录',
    '系统设置',
    '音乐播放器',
    '推送管理',
    '账号与安全',
  ]
  assert.deepEqual(
    grouped.slice().sort(),
    modules.filter((name) => !quickEntries.includes(name)).slice().sort(),
  )
})
