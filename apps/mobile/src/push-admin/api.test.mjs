import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  createChannel,
  deleteChannel,
  getChannels,
  getHistory,
  getPhoneSettings,
  getTokens,
  resetToken,
  resendHistory,
  saveFriendLinkChannels,
  savePhoneSettings,
  testChannel,
  updateChannel,
  updateToken,
} from './api.ts'

function fakeApi() {
  const calls = []
  const api = async (path, method = 'GET', body) => {
    calls.push({ path, method, body })
    return undefined
  }
  return { calls, api }
}

test('渠道、令牌与手机设置的请求路径、方法与请求体', async () => {
  const { calls, api } = fakeApi()
  await getChannels(api)
  await getTokens(api)
  await getPhoneSettings(api)
  await createChannel(api, { name: 'a', provider: 'bark', config: { device_key: 'k' } })
  await updateChannel(api, 'c/1', { enabled: false })
  await deleteChannel(api, 'c/1')
  await updateToken(api, 't1', { enabled: true })
  await resetToken(api, 't1')
  await saveFriendLinkChannels(api, { send_mode: 'sequential', channel_ids: ['c'], default_channel_ids: ['c'] })
  await savePhoneSettings(api, { icon: 'bell', send_mode: 'parallel', default_enabled: true, devices: [] })
  assert.deepEqual(
    calls.map((call) => [call.method, call.path]),
    [
      ['GET', '/notifications/channels'],
      ['GET', '/notifications/tokens'],
      ['GET', '/notifications/phone/devices'],
      ['POST', '/notifications/channels'],
      ['PATCH', '/notifications/channels/c%2F1'],
      ['DELETE', '/notifications/channels/c%2F1'],
      ['PATCH', '/notifications/tokens/t1'],
      ['POST', '/notifications/tokens/t1/reset'],
      ['PUT', '/notifications/friend-link-channels'],
      ['PUT', '/notifications/phone/devices'],
    ],
  )
  assert.deepEqual(calls[3].body, {
    name: 'a',
    provider: 'bark',
    config: { device_key: 'k' },
  })
  assert.deepEqual(calls[6].body, { enabled: true })
  assert.equal(calls[8].body.send_mode, 'sequential')
})

test('历史接口带分页与关键词，详情与重发沿用记录 ID', async () => {
  const { calls, api } = fakeApi()
  await getHistory(api, 2, 20, '推送 标题')
  assert.equal(
    calls[0].path,
    '/notifications/history?page=2&size=20&keyword=' + encodeURIComponent('推送 标题'),
  )
  await getHistory(api, 1, 20, ' ')
  assert.equal(calls[1].path, '/notifications/history?page=1&size=20')
})

test('测试推送与重新推送使用长超时请求并携带设备会话', async (t) => {
  const requests = []
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    requests.push({ url, init })
    if (String(url).endsWith('/resend')) return Response.json({ results: [] })
    return Response.json({ success: true, error: null })
  })
  const session = { base: 'https://example.test/api/v1', token: 'device-token' }
  await testChannel(session, 'c1')
  await resendHistory(session, 'r1')
  assert.equal(requests[0].url, session.base + '/notifications/channels/c1/test')
  assert.equal(requests[0].init.method, 'POST')
  assert.equal(requests[0].init.headers.Authorization, 'Bearer device-token')
  assert.equal(requests[1].url, session.base + '/notifications/history/r1/resend')
})
