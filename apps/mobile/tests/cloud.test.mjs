import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  cacheKey,
  change,
  list,
  login,
  logout,
  readCache,
  reconcile,
  server,
  Unauthorized,
} from '../src/cloud.ts'

const base = 'https://example.test/api/v1'
const session = {
  base,
  id: 'session',
  user: { id: 'user', username: '测试' },
  token: 'test',
  expires: '2099-01-01',
}
const item = { id: '1', title: '买菜', status: 'todo' }
function mock(t, reply) {
  const calls = []
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    calls.push({
      url,
      method: init.method,
      auth: init.headers.Authorization,
      data: init.body && JSON.parse(init.body),
    })
    return reply()
  })
  return calls
}
test('地址规范化，正式包拒绝明文传输', () => {
  assert.equal(server('https://example.test/', false), base)
  assert.equal(server(base + '/', false), base)
  assert.throws(() => server('http://10.0.2.2:8000', false))
  assert.throws(() => server('http://example.test', true))
  assert.equal(server('http://10.0.2.2:8000', true), 'http://10.0.2.2:8000/api/v1')
})
test('设备登录沿用手机类型与固定设备标识，退出携带设备令牌', async (t) => {
  const calls = mock(t, () =>
    Response.json({
      token: 'test',
      user: session.user,
      session: { id: session.id },
      expires_at: session.expires,
    }),
  )
  const s = await login(base, 'device', 'android', { username: '测试', password: '示例' })
  assert.deepEqual(s, session)
  await logout(s)
  assert.equal(calls[0].url, base + '/auth/device/login')
  assert.equal(calls[0].data.device_type, 'phone')
  assert.equal(calls[0].data.client_device_id, 'device')
  assert.equal(calls[1].auth, 'Bearer test')
  assert.equal(calls[1].url, base + '/auth/device/logout')
})
test('不展示其他环境、用户、会话的缓存，忽略损坏数据', () => {
  for (const patch of [{ base: 'other' }, { user: { id: 'other' } }, { id: 'other' }])
    assert.notEqual(cacheKey(session), cacheKey({ ...session, ...patch }))
  for (const invalid of [null, '{', '[{}]', 'null']) assert.equal(readCache(invalid), null)
  assert.deepEqual(readCache(JSON.stringify([item])), [item])
})
test('列表排除已删除数据，失效令牌触发退出', async (t) => {
  const calls = mock(t, () => new Response(null, { status: 401 }))
  await assert.rejects(list(session), Unauthorized)
  assert.equal(calls[0].url, base + '/todos?is_deleted=false')
})
test('创建、编辑、完成、撤销和回收站使用后端路径', async (t) => {
  const calls = mock(t, () => Response.json(item))
  for (const action of [
    { kind: 'create', data: { title: '买菜' } },
    { kind: 'edit', id: '1', data: { title: '买菜' } },
    { kind: 'toggle', item },
    { kind: 'toggle', item: { ...item, status: 'done' } },
    { kind: 'delete', id: '1' },
  ])
    await change(session, action)
  assert.deepEqual(
    calls.map((c) => c.method + ' ' + c.url.slice(base.length)),
    [
      'POST /todos',
      'PATCH /todos/1',
      'POST /todos/1/complete',
      'POST /todos/1/uncomplete',
      'DELETE /todos/1?permanent=false',
    ],
  )
})
test('重复任务保留服务端状态，软删除成功后移出列表', () => {
  const result = { ...item, interval_progress: 1 }
  assert.deepEqual(reconcile([item], { kind: 'toggle', item }, result), [result])
  assert.deepEqual(reconcile([result], { kind: 'delete', id: '1' }, undefined), [])
})
test('写入失败时不修改旧数据，不自动重试', async (t) => {
  const calls = mock(t, () => new Response(null, { status: 503 }))
  await assert.rejects(change(session, { kind: 'toggle', item }), /503/)
  assert.equal(calls.length, 1)
  assert.equal(item.status, 'todo')
})
