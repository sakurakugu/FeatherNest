import assert from 'node:assert/strict'
import test from 'node:test'
import { 分类访问列表, 整理登录会话, 整理访问凭证, 访问状态 } from '../src/auth/access.ts'

const now = Date.parse('2026-12-01T00:00:00Z')
const login = 整理登录会话({
  kind: 'browser',
  id: '1',
  device_type: 'browser',
  is_current: true,
  expires_at: '2026-12-02T00:00:00Z',
})
const key = 整理访问凭证({
  protocol: 's3',
  id: '1',
  name: '图床',
  target: '图片',
  resource_name: 'images',
  read_only: true,
  last_used_at: null,
  expires_at: null,
})
const old = 整理访问凭证({
  protocol: 'webdav',
  id: '2',
  expires_at: '2026-12-01T00:00:00Z',
})
const revoked = 整理登录会话({
  kind: 'device',
  device_type: 'desktop',
  id: '3',
  revoked_at: '2026-11-01T00:00:00Z',
})
const items = [login, key, old, revoked]

test('全部视图合并有效登录和凭证，凭证不计入设备数', () => {
  const view = 分类访问列表(items, 'all', false, now)
  assert.deepEqual(view.rows, [login, key])
  assert.deepEqual(
    view.tabs.map((tab) => tab.count),
    [2, 1, 1],
  )
  assert.equal(view.historicalCount, 2)
  assert.deepEqual(view.activeLogins, [login])
  assert.notEqual(key.key, login.key)
  assert.equal(key.type, 'S3 · images')
  assert.equal(key.scope, '只读 · 图片')
})

test('历史记录跟随分类，长期密钥不会因缺少过期时间被隐藏', () => {
  assert.equal(访问状态(key, now), '有效')
  assert.equal(访问状态(old, now), '已过期')
  assert.equal(访问状态(revoked, now), '已吊销')
  assert.deepEqual(分类访问列表(items, 'login', true, now).rows, [login, revoked])
  const view = 分类访问列表(items, 'credential', true, now)
  assert.deepEqual(view.rows, [key, old])
  assert.deepEqual(
    view.tabs.map((tab) => tab.count),
    [4, 2, 2],
  )
  assert.equal(view.historicalCount, 1)
})
