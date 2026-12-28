/** 推送管理的纯筛选、排序、校验与展示辅助，供页面与测试复用。 */
import {
  CONFIG_EXAMPLES,
  CONTENT_TYPE_LABELS,
  HISTORY_PAGE_SIZE,
  INTERNAL_TOKEN_ID,
  INTERNAL_TOKEN_NAME,
  NTFY_PRIORITIES,
  PROVIDER_LABELS,
  RECORD_STATUS_LABELS,
  REQUIRED_CONFIG,
  SEND_ENDPOINT_PATH,
  WEBHOOK_METHODS,
} from './constants.ts'
import type {
  ChannelDraft,
  ChannelSortField,
  ExternalPushProvider,
  FriendLinkChannelsConfig,
  PhoneDeviceDraft,
  PhonePushConfig,
  PhonePushDraft,
  PushChannel,
  PushContentType,
  PushProvider,
  PushRecord,
  PushRecordDetail,
  PushRecordStatus,
  PushResult,
  PushToken,
  PushTokenRow,
  TokenDraft,
  TokenSortField,
} from './types'

function pad(value: number) {
  return String(value).padStart(2, '0')
}

/** 以设备本地时间格式化接口时间；为空或无法解析时回退为占位符。 */
export function formatDateTime(value: string | null | undefined): string {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return (
    date.getFullYear() +
    '-' +
    pad(date.getMonth() + 1) +
    '-' +
    pad(date.getDate()) +
    ' ' +
    pad(date.getHours()) +
    ':' +
    pad(date.getMinutes())
  )
}

export function lastUsedLabel(value: string | null | undefined): string {
  return value ? formatDateTime(value) : '从未调用'
}

export function providerLabel(provider: string): string {
  return PROVIDER_LABELS[provider as PushProvider] ?? provider
}

export function contentTypeLabel(value: string): string {
  return CONTENT_TYPE_LABELS[value as PushContentType] ?? value
}

let collator: Intl.Collator | null = null
try {
  collator = new Intl.Collator('zh-CN', { numeric: true, sensitivity: 'base' })
} catch {
  collator = null
}

/** 中文自然顺序比较；没有 Intl.Collator 时退化为普通字符串比较。 */
export function compareText(left: string, right: string): number {
  if (collator) return collator.compare(left, right)
  return left < right ? -1 : left > right ? 1 : 0
}

/** 按关键词、平台多选与启用状态筛选渠道。 */
export function filterChannels(
  channels: PushChannel[],
  keyword: string,
  platforms: PushProvider[],
  status: 'all' | 'enabled' | 'disabled',
): PushChannel[] {
  const needle = keyword.trim().toLowerCase()
  return channels.filter((channel) => {
    if (platforms.length && !platforms.includes(channel.provider)) return false
    if (status === 'enabled' && !channel.enabled) return false
    if (status === 'disabled' && channel.enabled) return false
    if (!needle) return true
    return [channel.name, channel.id, providerLabel(channel.provider)]
      .join(' ')
      .toLowerCase()
      .includes(needle)
  })
}

/** 渠道排序：空字段返回原顺序，同值时用 ID 保证稳定。 */
export function sortChannels(
  channels: PushChannel[],
  field: ChannelSortField | '',
  order: 'asc' | 'desc',
): PushChannel[] {
  if (!field) return channels
  const direction = order === 'asc' ? 1 : -1
  return [...channels].sort((left, right) => {
    let result: number
    switch (field) {
      case 'name':
        result = compareText(left.name, right.name)
        break
      case 'provider':
        result = compareText(providerLabel(left.provider), providerLabel(right.provider))
        break
      case 'id':
        result = left.id.localeCompare(right.id)
        break
      case 'status':
        result = Number(left.enabled) - Number(right.enabled)
        break
      case 'created_at':
        result = new Date(left.created_at).getTime() - new Date(right.created_at).getTime()
        break
    }
    return result === 0 ? left.id.localeCompare(right.id) : result * direction
  })
}

export function visibleChannels(
  channels: PushChannel[],
  keyword: string,
  platforms: PushProvider[],
  status: 'all' | 'enabled' | 'disabled',
  field: ChannelSortField | '',
  order: 'asc' | 'desc',
): PushChannel[] {
  return sortChannels(filterChannels(channels, keyword, platforms, status), field, order)
}

/** 令牌筛选：关键词只匹配名称，与云端页面一致。 */
export function filterTokenRows(
  rows: PushTokenRow[],
  keyword: string,
  status: 'all' | 'enabled' | 'disabled',
): PushTokenRow[] {
  const needle = keyword.trim().toLowerCase()
  return rows.filter((row) => {
    if (status === 'enabled' && !row.enabled) return false
    if (status === 'disabled' && row.enabled) return false
    if (!needle) return true
    return row.name.toLowerCase().includes(needle)
  })
}

export function sortTokenRows(
  rows: PushTokenRow[],
  field: TokenSortField | '',
  order: 'asc' | 'desc',
): PushTokenRow[] {
  if (!field) return rows
  const direction = order === 'asc' ? 1 : -1
  return [...rows].sort((left, right) => {
    let result: number
    switch (field) {
      case 'name':
        result = compareText(left.name, right.name)
        break
      case 'channel_count':
        result = left.channel_ids.length - right.channel_ids.length
        break
      case 'default_channel_count':
        result = left.default_channel_ids.length - right.default_channel_ids.length
        break
      case 'default_content_type':
        result = left.default_content_type.localeCompare(right.default_content_type)
        break
      case 'last_used_at':
        result =
          (left.last_used_at ? new Date(left.last_used_at).getTime() : 0) -
          (right.last_used_at ? new Date(right.last_used_at).getTime() : 0)
        break
      case 'status':
        result = Number(left.enabled) - Number(right.enabled)
        break
    }
    return result === 0 ? left.id.localeCompare(right.id) : result * direction
  })
}

export function visibleTokenRows(
  rows: PushTokenRow[],
  keyword: string,
  status: 'all' | 'enabled' | 'disabled',
  field: TokenSortField | '',
  order: 'asc' | 'desc',
): PushTokenRow[] {
  return sortTokenRows(filterTokenRows(rows, keyword, status), field, order)
}

/** 推送结果状态，与云端 推送记录.vue 的判定顺序一致。 */
export function recordStatus(record: PushRecord): PushRecordStatus {
  if (record.interrupted) return 'unknown'
  if (!record.finished_at) return 'sending'
  const count = record.results.filter((result) => result.success).length
  if (!count) return 'failed'
  if (record.send_mode === 'parallel' && count < record.channels.length) return 'partial'
  return 'success'
}

export function recordStatusLabel(status: PushRecordStatus): string {
  return RECORD_STATUS_LABELS[status]
}

export function historyStatusFilter(
  rows: PushRecord[],
  status: PushRecordStatus | 'all',
): PushRecord[] {
  if (status === 'all') return rows
  return rows.filter((row) => recordStatus(row) === status)
}

export interface PushOutcome {
  channel_id: string
  name: string
  result: PushResult | undefined
  text: string
  tone: 'success' | 'danger' | 'warning' | 'muted'
}

/** 详情里每个渠道的结果文案：结果未知优先于未尝试与等待结果。 */
export function recordOutcomes(detail: PushRecordDetail): PushOutcome[] {
  return detail.channels.map((channel) => {
    const result = detail.results.find((item) => item.channel_id === channel.id)
    let text: string
    let tone: PushOutcome['tone']
    if (detail.interrupted) {
      text = '结果未知'
      tone = 'warning'
    } else if (!result) {
      text = detail.finished_at ? '未尝试' : '等待结果'
      tone = 'muted'
    } else if (result.success) {
      text = '成功'
      tone = 'success'
    } else {
      text = result.error || '发送失败'
      tone = 'danger'
    }
    return {
      channel_id: channel.id,
      name: channel.name || channel.id,
      result,
      text,
      tone,
    }
  })
}

export function historyTotalPages(total: number, size = HISTORY_PAGE_SIZE): number {
  return Math.max(1, Math.ceil(total / size))
}

export function buildHistoryPath(page: number, size: number, keyword: string): string {
  const parts = ['page=' + page, 'size=' + size]
  const word = keyword.trim()
  if (word) parts.push('keyword=' + encodeURIComponent(word))
  return '/notifications/history?' + parts.join('&')
}

/** 移动数组中的一项；越界时返回原数组，便于按钮禁用与安全调用。 */
export function moveInList<T>(list: T[], index: number, step: -1 | 1): T[] {
  const target = index + step
  if (index < 0 || index >= list.length || target < 0 || target >= list.length) return list
  const next = [...list]
  const item = next[index]
  if (item === undefined) return list
  next.splice(index, 1)
  next.splice(target, 0, item)
  return next
}

export function toggleId(list: string[], id: string): string[] {
  return list.includes(id) ? list.filter((item) => item !== id) : [...list, id]
}

/** 只保留仍在允许列表里的默认渠道，并保持原来的优先级顺序。 */
export function pruneIds(ids: string[], allowed: string[]): string[] {
  return ids.filter((id) => allowed.includes(id))
}

export function newChannelDraft(provider: ExternalPushProvider = 'bark'): ChannelDraft {
  return {
    id: '',
    name: '',
    provider,
    configText: CONFIG_EXAMPLES[provider],
    apiKey: '',
    fromAddress: '',
    to: '',
    replyTo: '',
    appToken: '',
    uids: '',
    topicIds: '',
  }
}

/** 编辑外部渠道时配置默认留空，表示保留云端已保存的配置。 */
export function editChannelDraft(channel: PushChannel): ChannelDraft {
  return {
    id: channel.id,
    name: channel.name,
    provider: channel.provider as ExternalPushProvider,
    configText: '',
    apiKey: '',
    fromAddress: '',
    to: '',
    replyTo: '',
    appToken: '',
    uids: '',
    topicIds: '',
  }
}

export function changeChannelProvider(
  draft: ChannelDraft,
  provider: ExternalPushProvider,
): ChannelDraft {
  return {
    ...draft,
    provider,
    configText: CONFIG_EXAMPLES[provider],
    apiKey: '',
    fromAddress: '',
    to: '',
    replyTo: '',
    appToken: '',
    uids: '',
    topicIds: '',
  }
}

/** 解析配置 JSON，必须是字符串键值组成的对象。 */
export function parseChannelConfigText(text: string): Record<string, string> {
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch {
    throw Error('配置必须是有效的 JSON 对象')
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed))
    throw Error('配置必须是字符串键值组成的 JSON 对象')
  const config: Record<string, string> = {}
  for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
    if (typeof value !== 'string') throw Error('配置必须是字符串键值组成的 JSON 对象')
    config[key] = value
  }
  return config
}

function isEmail(value: string): boolean {
  return /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(value.trim())
}

/** 发件地址支持 “名称 <邮箱>” 或纯邮箱。 */
function isMailbox(value: string): boolean {
  const text = value.trim()
  const named = /<([^<>]+)>$/.exec(text)
  if (named) return isEmail(named[1])
  return isEmail(text)
}

/** 客户端无法做 DNS 解析，这里先拦截明显的本机与内网地址，最终由云端再校验。 */
function isPrivateHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, '')
  if (!host) return true
  if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local')) return true
  if (host.includes(':')) {
    if (host === '::1' || host === '::') return true
    if (host.startsWith('fe80:') || host.startsWith('fc') || host.startsWith('fd')) return true
  }
  const ipv4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host)
  if (ipv4) {
    const parts = ipv4.slice(1).map(Number)
    if (parts.some((part) => part < 0 || part > 255)) return true
    const [a, b] = parts
    return (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 100 && b >= 64 && b <= 127) ||
      a >= 224
    )
  }
  return false
}

function httpsUrlProblem(label: string, value: string): string | null {
  let url: URL
  try {
    url = new URL(value.trim())
  } catch {
    return label + ' 必须是有效的 HTTPS URL'
  }
  if (url.protocol !== 'https:' || !url.hostname || url.username || url.password)
    return label + ' 必须是有效的 HTTPS URL'
  if (isPrivateHost(url.hostname)) return label + ' 不能指向内网或本机'
  return null
}

/** 镜像后端渠道配置校验；partial 用于编辑 wxpusher/resend 时仅校验填写的字段。 */
export function validateChannelConfig(
  provider: ExternalPushProvider,
  config: Record<string, string>,
  partial = false,
): string[] {
  const problems: string[] = []
  const value = (key: string) => (typeof config[key] === 'string' ? config[key].trim() : '')
  if (!partial) {
    const missing = REQUIRED_CONFIG[provider].filter((key) => !value(key))
    if (missing.length) problems.push('渠道配置缺少必填项：' + missing.join('、'))
  }
  if (provider === 'resend') {
    const apiKey = value('api_key')
    if (apiKey && (!/^[\x21-\x7e]+$/.test(apiKey) || /\s/.test(apiKey)))
      problems.push('Resend API Key 格式不正确')
    const from = value('from_address')
    if (from && !isMailbox(from)) problems.push('发件地址格式不正确')
    const toText = value('to')
    if (toText) {
      const recipients = toText
        .split(',')
        .map((item) => item.trim())
        .filter(Boolean)
      if (!recipients.length) problems.push('请填写收件地址')
      else if (recipients.length > 50) problems.push('最多 50 个收件地址')
      else if (recipients.some((item) => !isEmail(item)))
        problems.push('收件地址格式不正确，多个邮箱请用英文逗号分隔')
    }
    const replyTo = value('reply_to')
    if (replyTo && !isEmail(replyTo)) problems.push('回复地址格式不正确')
  }
  if (provider === 'wxpusher') {
    const uids = value('uids')
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean)
    const topics = value('topic_ids')
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean)
    if (!partial && !uids.length && !topics.length)
      problems.push('WXPusher 至少需要填写 UID 或 Topic ID')
    if (uids.length > 2000) problems.push('WXPusher 单次最多支持 2000 个 UID 或 5 个 Topic ID')
    if (topics.length > 5) problems.push('WXPusher 单次最多支持 2000 个 UID 或 5 个 Topic ID')
    if (topics.some((item) => !/^\d+$/.test(item) || Number(item) <= 0))
      problems.push('WXPusher Topic ID 必须是正整数')
  }
  if (provider === 'ntfy') {
    const base = value('server_url') || 'https://ntfy.sh'
    const urlProblem = httpsUrlProblem('ntfy 服务地址', base)
    if (urlProblem) problems.push(urlProblem)
    const topic = value('topic')
    if (topic && !/^[-_A-Za-z0-9]{1,64}$/.test(topic))
      problems.push('ntfy 主题名称无效，仅支持 1-64 位字母、数字、- 和 _')
    const priority = value('priority').toLowerCase()
    if (priority && !NTFY_PRIORITIES.has(priority))
      problems.push('ntfy 优先级仅支持 1-5 或 min/low/default/high/max')
  }
  if (provider === 'feishu' || provider === 'dingtalk') {
    const url = value('webhook_url')
    if (url) {
      const urlProblem = httpsUrlProblem('Webhook 地址', url)
      if (urlProblem) problems.push(urlProblem)
    }
  }
  if (provider === 'webhook') {
    const url = value('url')
    if (url) {
      const urlProblem = httpsUrlProblem('Webhook 地址', url)
      if (urlProblem) problems.push(urlProblem)
    }
    const method = (value('method') || 'POST').toUpperCase()
    if (!WEBHOOK_METHODS.has(method))
      problems.push('通用 Webhook 仅支持 POST、PUT、PATCH 或 GET')
    const headersText = (config.headers ?? '').trim() || '{}'
    let headersOk = true
    try {
      const headers: unknown = JSON.parse(headersText)
      if (
        !headers ||
        typeof headers !== 'object' ||
        Array.isArray(headers) ||
        Object.values(headers).some((item) => typeof item !== 'string')
      )
        headersOk = false
    } catch {
      headersOk = false
    }
    if (!headersOk) problems.push('Webhook 请求头必须是字符串键值组成的 JSON 对象')
  }
  return problems
}

/** 生成渠道保存载荷：编辑时只返回填写的非空配置项，未填写表示保留原配置。 */
export function buildChannelPayload(draft: ChannelDraft): {
  name: string
  config?: Record<string, string>
  problems: string[]
} {
  const problems: string[] = []
  const name = draft.name.trim()
  if (!name) problems.push('请填写渠道名称')
  else if (name.length > 100) problems.push('渠道名称不能超过 100 个字符')
  const editing = Boolean(draft.id)
  let config: Record<string, string> | undefined
  if (draft.provider === 'resend') {
    const cfg: Record<string, string> = {}
    if (draft.apiKey.trim()) cfg.api_key = draft.apiKey.trim()
    if (draft.fromAddress.trim()) cfg.from_address = draft.fromAddress.trim()
    if (draft.to.trim()) cfg.to = draft.to.trim()
    if (draft.replyTo.trim()) cfg.reply_to = draft.replyTo.trim()
    if (!editing && (!cfg.api_key || !cfg.from_address || !cfg.to)) {
      problems.push('请填写 Resend 密钥、发件地址和收件地址')
    } else {
      problems.push(...validateChannelConfig('resend', cfg, editing))
    }
    if (Object.keys(cfg).length) config = cfg
  } else if (draft.provider === 'wxpusher') {
    const cfg: Record<string, string> = {}
    if (draft.appToken.trim()) cfg.app_token = draft.appToken.trim()
    if (draft.uids.trim()) cfg.uids = draft.uids.trim()
    if (draft.topicIds.trim()) cfg.topic_ids = draft.topicIds.trim()
    if (!editing && !cfg.app_token) {
      problems.push('请填写 WXPusher AppToken')
    } else {
      problems.push(...validateChannelConfig('wxpusher', cfg, editing))
    }
    if (Object.keys(cfg).length) config = cfg
  } else {
    const text = draft.configText.trim()
    if (!text) {
      if (!editing) problems.push('请填写渠道配置')
    } else {
      try {
        const parsed = parseChannelConfigText(text)
        config = parsed
        problems.push(...validateChannelConfig(draft.provider, parsed))
      } catch (error) {
        problems.push(error instanceof Error ? error.message : '配置必须是有效的 JSON 对象')
      }
    }
  }
  return config ? { name, config, problems } : { name, problems }
}

export function newTokenDraft(): TokenDraft {
  return {
    id: '',
    name: '',
    channel_ids: [],
    default_channel_ids: [],
    send_mode: 'parallel',
    default_content_type: 'text',
  }
}

export function tokenDraftFromRow(row: PushTokenRow): TokenDraft {
  return {
    id: row.id,
    name: row.name,
    channel_ids: [...row.channel_ids],
    default_channel_ids: [...row.default_channel_ids],
    send_mode: row.send_mode,
    default_content_type: row.default_content_type,
  }
}

export function toggleAllowedChannel(draft: TokenDraft, id: string): TokenDraft {
  const channel_ids = toggleId(draft.channel_ids, id)
  return {
    ...draft,
    channel_ids,
    default_channel_ids: pruneIds(draft.default_channel_ids, channel_ids),
  }
}

export function toggleDefaultChannel(draft: TokenDraft, id: string): TokenDraft {
  if (!draft.channel_ids.includes(id)) return draft
  return { ...draft, default_channel_ids: toggleId(draft.default_channel_ids, id) }
}

export function validateTokenDraft(draft: TokenDraft): string[] {
  const problems: string[] = []
  const name = draft.name.trim()
  if (!name) problems.push('请填写令牌名称')
  else if (name.length > 100) problems.push('令牌名称不能超过 100 个字符')
  if (!draft.channel_ids.length) problems.push('请至少选择一个允许渠道')
  if (!draft.default_channel_ids.length) problems.push('请至少选择一个默认渠道')
  if (draft.channel_ids.length > 20) problems.push('允许渠道最多选择 20 个')
  if (draft.default_channel_ids.length > 20) problems.push('默认渠道最多选择 20 个')
  if (draft.default_channel_ids.some((id) => !draft.channel_ids.includes(id)))
    problems.push('默认渠道必须包含在允许渠道中')
  if (new Set(draft.channel_ids).size !== draft.channel_ids.length)
    problems.push('推送渠道不能重复')
  if (new Set(draft.default_channel_ids).size !== draft.default_channel_ids.length)
    problems.push('默认渠道不能重复')
  return problems
}

export function validateFriendLinkDraft(draft: TokenDraft): string[] {
  const problems: string[] = []
  if (draft.default_channel_ids.some((id) => !draft.channel_ids.includes(id)))
    problems.push('默认渠道必须属于允许渠道')
  return problems
}

export function toTokenRow(token: PushToken): PushTokenRow {
  return { ...token, internal: false }
}

export function internalTokenRow(config: FriendLinkChannelsConfig): PushTokenRow {
  return {
    id: INTERNAL_TOKEN_ID,
    name: INTERNAL_TOKEN_NAME,
    channel_ids: config.channel_ids ?? [],
    default_channel_ids: config.default_channel_ids ?? [],
    send_mode: config.send_mode ?? 'parallel',
    default_content_type: 'text',
    enabled: true,
    last_used_at: null,
    created_at: '',
    internal: true,
  }
}

export function channelName(id: string, channels: PushChannel[]): string {
  return channels.find((channel) => channel.id === id)?.name ?? '已删除渠道'
}

export function phoneDraftFromConfig(config: PhonePushConfig): PhonePushDraft {
  return {
    icon: config.icon,
    send_mode: config.send_mode,
    default_enabled: config.default_enabled,
    devices: config.devices.map((device) => ({ ...device, note: device.note ?? '' })),
  }
}

export function phoneUpdateFromDraft(draft: PhonePushDraft) {
  return {
    icon: draft.icon,
    send_mode: draft.send_mode,
    default_enabled: draft.default_enabled,
    devices: draft.devices.map(({ session_id, enabled, note }) => ({
      session_id,
      enabled,
      note: note.trim(),
    })),
  }
}

/** 刷新设备列表时保留尚未保存的开关与备注，并保持用户当前的设备顺序。 */
export function mergePhoneDraft(
  previous: PhonePushDraft | null,
  incoming: PhonePushDraft,
  previousServer: PhonePushDraft | null,
): PhonePushDraft {
  if (!previous) return incoming
  const edits = new Map<string, { enabled: boolean; note: string }>()
  for (const device of previous.devices) {
    const base = previousServer?.devices.find((item) => item.session_id === device.session_id)
    if (!base || base.enabled !== device.enabled || base.note !== device.note)
      edits.set(device.session_id, { enabled: device.enabled, note: device.note })
  }
  const devices: PhoneDeviceDraft[] = incoming.devices.map((device) => {
    const edit = edits.get(device.session_id)
    return edit ? { ...device, enabled: edit.enabled, note: edit.note } : { ...device }
  })
  const positions = new Map(previous.devices.map((device, index) => [device.session_id, index]))
  devices.sort(
    (left, right) =>
      (positions.get(left.session_id) ?? Number.MAX_SAFE_INTEGER) -
      (positions.get(right.session_id) ?? Number.MAX_SAFE_INTEGER),
  )
  return { ...previous, devices }
}

export function sendEndpoint(base: string): string {
  return base.replace(/\/+$/, '') + SEND_ENDPOINT_PATH
}

export function buildCurlExample(base: string): string {
  return [
    "curl -X POST '" + sendEndpoint(base) + "'",
    "  -H 'Authorization: Bearer <推送令牌>'",
    "  -H 'Content-Type: application/json'",
    '  -d \'{"title":"任务完成","content":"脚本已执行完成"}\'',
  ].join(' \\\n')
}

