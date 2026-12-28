import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  buildChannelPayload,
  buildCurlExample,
  buildHistoryPath,
  editChannelDraft,
  filterChannels,
  historyStatusFilter,
  historyTotalPages,
  moveInList,
  newChannelDraft,
  parseChannelConfigText,
  recordOutcomes,
  recordStatus,
  sortChannels,
  validateChannelConfig,
  validateTokenDraft,
  visibleTokenRows,
  mergePhoneDraft,
  phoneDraftFromConfig,
  pruneIds,
  recordStatusLabel,
} from './helpers.ts'

const channel = (over = {}) => ({
  id: 'c1',
  name: '我的推送',
  provider: 'bark',
  enabled: true,
  has_config: true,
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:00:00Z',
  ...over,
})

test('配置 JSON 必须是字符串键值对象', () => {
  assert.deepEqual(parseChannelConfigText('{"device_key":"k"}'), { device_key: 'k' })
  for (const text of ['{', '[]', '{"a":1}', 'null']) assert.throws(() => parseChannelConfigText(text))
})

test('渠道配置镜像后端必填、HTTPS、ntfy、webhook 与 WXPusher 校验', () => {
  assert.deepEqual(validateChannelConfig('bark', { device_key: 'k' }), [])
  assert.match(validateChannelConfig('bark', { device_key: ' ' }).join(), /device_key/)
  assert.ok(validateChannelConfig('feishu', { webhook_url: 'http://x.test' }).length)
  assert.ok(validateChannelConfig('feishu', { webhook_url: 'https://127.0.0.1/x' }).length)
  assert.ok(validateChannelConfig('webhook', { url: 'https://example.com/h', headers: '{bad' }).length)
  assert.ok(validateChannelConfig('webhook', { url: 'https://example.com/h', method: 'DELETE' }).length)
  assert.ok(validateChannelConfig('ntfy', { topic: '我的主题!' }).length)
  assert.ok(validateChannelConfig('ntfy', { topic: 'ok', priority: 'urgent' }).length === 0)
  assert.ok(validateChannelConfig('wxpusher', { app_token: 'a' }).length)
  assert.ok(validateChannelConfig('wxpusher', { app_token: 'a', topic_ids: '0' }).length)
  assert.ok(validateChannelConfig('resend', { api_key: 'a b', from_address: 'x', to: 'bad' }).length >= 2)
  // 编辑 wxpusher / resend 时允许只填写部分字段，留给云端与旧配置合并
  assert.deepEqual(validateChannelConfig('resend', { to: 'a@example.com' }, true), [])
  assert.deepEqual(validateChannelConfig('wxpusher', { topic_ids: '123' }, true), [])
})

test('新增渠道要求配置有效，编辑时留空表示保留原配置', () => {
  const draft = newChannelDraft('bark')
  draft.name = '手机备用'
  const created = buildChannelPayload(draft)
  assert.deepEqual(created.problems, [])
  assert.equal(created.config.device_key, '你的设备推送密钥')
  const editing = editChannelDraft(channel())
  editing.name = '手机备用'
  const saved = buildChannelPayload(editing)
  assert.deepEqual(saved.problems, [])
  assert.equal(saved.config, undefined)
  const broken = newChannelDraft('bark')
  broken.name = '坏配置'
  broken.configText = '{'
  assert.ok(buildChannelPayload(broken).problems.some((text) => text.includes('JSON')))
  const resend = newChannelDraft('resend')
  resend.name = '邮件'
  assert.ok(buildChannelPayload(resend).problems.includes('请填写 Resend 密钥、发件地址和收件地址'))
})

test('渠道筛选支持多平台与状态，排序在空字段时保持原顺序', () => {
  const rows = [
    channel({ id: 'c2', name: '乙渠道', provider: 'serverchan', enabled: false }),
    channel({ id: 'c1', name: '甲渠道', provider: 'bark' }),
  ]
  assert.equal(filterChannels(rows, '甲', [], 'all').length, 1)
  assert.deepEqual(
    filterChannels(rows, '', ['bark', 'serverchan'], 'all').map((row) => row.id),
    ['c2', 'c1'],
  )
  assert.deepEqual(filterChannels(rows, '', [], 'disabled').map((row) => row.id), ['c2'])
  assert.equal(sortChannels(rows, '', 'asc'), rows)
  assert.deepEqual(sortChannels(rows, 'name', 'asc').map((row) => row.id), ['c1', 'c2'])
})

test('令牌校验包含默认渠道子集与数量限制', () => {
  const base = {
    id: '',
    name: '脚本',
    channel_ids: ['c1'],
    default_channel_ids: ['c1'],
    send_mode: 'parallel',
    default_content_type: 'text',
  }
  assert.deepEqual(validateTokenDraft(base), [])
  assert.ok(validateTokenDraft({ ...base, name: ' ' }).length)
  assert.ok(validateTokenDraft({ ...base, default_channel_ids: ['c2'] }).length)
  assert.ok(validateTokenDraft({ ...base, channel_ids: [], default_channel_ids: [] }).length >= 2)
  assert.deepEqual(pruneIds(['a', 'b', 'c'], ['c', 'a']), ['a', 'c'])
})

test('令牌行筛选与排序按云端字段计算', () => {
  const row = (id, over = {}) => ({
    id,
    name: id,
    channel_ids: ['a'],
    default_channel_ids: ['a'],
    send_mode: 'parallel',
    default_content_type: 'text',
    enabled: true,
    last_used_at: null,
    created_at: '',
    internal: false,
    ...over,
  })
  const rows = [row('a', { channel_ids: ['a', 'b'] }), row('b', { enabled: false })]
  assert.deepEqual(visibleTokenRows(rows, '', 'disabled', '', 'desc').map((r) => r.id), ['b'])
  assert.deepEqual(visibleTokenRows(rows, '', 'all', 'channel_count', 'desc').map((r) => r.id), ['a', 'b'])
})

test('推送记录状态与渠道结果文案按云端规则判定', () => {
  const record = {
    id: 'r1',
    created_at: '2026-01-01T00:00:00Z',
    finished_at: '2026-01-01T00:00:01Z',
    interrupted: false,
    source: '调用令牌',
    token_id: null,
    token_name: null,
    resend_of: null,
    title: '标题',
    content_type: 'text',
    send_mode: 'parallel',
    channels: [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }],
    results: [{ channel_id: 'a', name: 'A', success: true, error: null }],
  }
  assert.equal(recordStatus(record), 'partial')
  assert.equal(recordStatusLabel('partial'), '部分成功')
  assert.equal(recordStatus({ ...record, interrupted: true }), 'unknown')
  assert.equal(recordStatus({ ...record, finished_at: null }), 'sending')
  assert.equal(recordStatus({ ...record, results: [] }), 'failed')
  assert.equal(recordStatus({ ...record, send_mode: 'sequential' }), 'success')
  const detail = { ...record, content: '正文' }
  const outcomes = recordOutcomes(detail)
  assert.equal(outcomes[0].text, '成功')
  assert.equal(outcomes[1].text, '未尝试')
  assert.equal(recordOutcomes({ ...detail, finished_at: null })[1].text, '等待结果')
  assert.equal(recordOutcomes({ ...detail, interrupted: true })[0].text, '结果未知')
  assert.equal(historyStatusFilter([record], 'partial').length, 1)
  assert.equal(historyStatusFilter([record], 'failed').length, 0)
  assert.equal(historyTotalPages(0), 1)
  assert.equal(historyTotalPages(41), 3)
})

test('列表移动越界安全，历史查询与 cURL 示例正确转义', () => {
  assert.deepEqual(moveInList(['a', 'b', 'c'], 1, -1), ['b', 'a', 'c'])
  assert.deepEqual(moveInList(['a', 'b'], 0, -1), ['a', 'b'])
  assert.equal(
    buildHistoryPath(2, 20, '  token name  '),
    '/notifications/history?page=2&size=20&keyword=token%20name',
  )
  const curl = buildCurlExample('https://api.example.com/api/v1/')
  assert.match(curl, /https:\/\/api\.example\.com\/api\/v1\/notifications\/send/)
  assert.match(curl, /Bearer <推送令牌>/)
  assert.ok(!curl.includes('fn_push_'))
})

test('手机设备刷新保留未保存编辑与当前排序，新设备追加末尾', () => {
  const config = (devices) => ({
    icon: 'bell',
    send_mode: 'sequential',
    default_enabled: true,
    devices,
  })
  const device = (id, over = {}) => ({
    session_id: id,
    enabled: true,
    note: '',
    device_name: id,
    online: true,
    created_at: '2026-01-01T00:00:00Z',
    ...over,
  })
  const server = phoneDraftFromConfig(config([device('a'), device('b')]))
  const previous = { ...server, devices: [server.devices[1], { ...server.devices[0], note: '保留', enabled: false }] }
  const incoming = phoneDraftFromConfig(config([device('a', { online: false }), device('b'), device('c')]))
  const merged = mergePhoneDraft(previous, incoming, server)
  assert.deepEqual(merged.devices.map((item) => item.session_id), ['b', 'a', 'c'])
  assert.equal(merged.devices[1].note, '保留')
  assert.equal(merged.devices[1].enabled, false)
  assert.equal(merged.devices[1].online, false)
})
