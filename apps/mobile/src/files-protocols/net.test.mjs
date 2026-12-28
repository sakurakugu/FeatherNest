import { test } from 'node:test'
import assert from 'node:assert/strict'
import { requestRaw } from './net.ts'
import { Unauthorized } from '../cloud.ts'

const session = { base: 'https://example.test/api/v1', token: 'device-token' }

test('纯文本令牌响应与长耗时 Git 请求仍携带设备会话', async (t) => {
  const send = t.mock.method(globalThis, 'fetch', async () =>
    new Response('fng_token', { status: 201, headers: { 'Content-Type': 'text/plain' } }),
  )
  const token = await requestRaw(session, '/files/protocols/git/r/tokens', 'text', {
    method: 'POST',
    body: { label: 'Obsidian', read_only: true },
    timeoutMs: 180000,
  })
  assert.equal(token, 'fng_token')
  const [url, init] = send.mock.calls[0].arguments
  assert.equal(url, session.base + '/files/protocols/git/r/tokens')
  assert.equal(init.method, 'POST')
  assert.equal(init.headers.Authorization, 'Bearer device-token')
  assert.equal(init.headers['Content-Type'], 'application/json')
  assert.deepEqual(JSON.parse(init.body), { label: 'Obsidian', read_only: true })
})

test('JSON 字符串与 204 空响应解析', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => Response.json('repo-id'))
  assert.equal(
    await requestRaw(session, '/files/protocols/git', 'json', { method: 'POST', body: {} }),
    'repo-id',
  )
  t.mock.method(globalThis, 'fetch', async () => new Response(null, { status: 204 }))
  assert.equal(
    await requestRaw(session, '/files/protocols/git/r/restore', 'json', { method: 'POST' }),
    undefined,
  )
})

test('401 继续使用 Unauthorized，422 校验详情转为可读提示', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => new Response(null, { status: 401 }))
  await assert.rejects(requestRaw(session, '/files/protocols/git', 'json'), Unauthorized)
  t.mock.method(globalThis, 'fetch', async () =>
    Response.json({ detail: [{ msg: '存储桶名称需要使用 3 至 63 位小写字母' }] }, { status: 422 }),
  )
  await assert.rejects(
    requestRaw(session, '/files/protocols/spaces', 'json', { method: 'POST', body: {} }),
    /3 至 63 位/,
  )
})
