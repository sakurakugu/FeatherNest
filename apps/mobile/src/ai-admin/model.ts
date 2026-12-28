import type {
  AICallLog,
  AIConfig,
  AIConfigDraft,
  AIConfigPayload,
  AIModel,
  MCPScope,
  MCPTokenCreatePayload,
} from './types'

export const PROTOCOL_OPTIONS: string[][] = [
  ['responses', 'Responses API'],
  ['chat_completions', 'Chat Completions API'],
]

export const TOOL_SCOPE_OPTIONS: string[][] = [
  ['off', '关闭工具'],
  ['readonly', '只读'],
  ['full', '读写'],
]

export const STATUS_OPTIONS: string[][] = [
  ['running', '进行中'],
  ['success', '成功'],
  ['error', '失败'],
  ['cancelled', '已取消'],
  ['incomplete', '未完成'],
]

export const STATUS_LABELS: Record<string, string> = {
  running: '进行中',
  success: '成功',
  error: '失败',
  cancelled: '已取消',
  incomplete: '未完成',
}

/** 云端页面提供的来源筛选项；来源字段由服务端按调用场景写入。 */
export const SOURCE_OPTIONS: string[][] = [
  ['聊天', '聊天'],
  ['配置测试', '配置测试'],
  ['article_metadata_suggest', '文章元信息'],
  ['article_content_polish', '文章润色'],
]

export const SORT_OPTIONS: string[][] = [
  ['created_at', '时间'],
  ['model', '模型'],
  ['status', '状态'],
  ['duration_ms', '耗时'],
  ['first_token_ms', '首字耗时'],
  ['total_tokens', '总 tokens'],
]

export const SORT_ORDER_OPTIONS: string[][] = [
  ['desc', '降序'],
  ['asc', '升序'],
]

export const REASONING_FALLBACK: string[] = [
  'none',
  'minimal',
  'low',
  'medium',
  'high',
  'xhigh',
  'max',
]

export const MCP_SCOPE_OPTIONS: string[][] = [
  ['mcp_readonly', '只读'],
  ['mcp_full', '读写'],
]

export const MCP_CLIENT_OPTIONS: string[][] = [
  ['magpie', 'Magpie'],
  ['ccswitch', 'CC Switch'],
  ['codex', 'Codex'],
  ['json', '通用 JSON'],
]

export const MCP_MAGPIE_AGENT_OPTIONS: string[] = [
  'claude',
  'codex',
  'gemini',
  'opencode',
  'mimocode',
  'deveco',
  'pi',
  'goose',
  'cursor',
  'zed',
  'copilot',
  'crush',
  'aside',
]

export const MCP_IMPORT_APP_OPTIONS: string[][] = [
  ['claude', 'Claude'],
  ['codex', 'Codex'],
  ['gemini', 'Gemini'],
  ['agy', 'Antigravity'],
  ['grokbuild', 'Grok Build'],
  ['opencode', 'OpenCode'],
  ['hermes', 'Hermes'],
  ['pi', 'Pi'],
  ['mcode', 'MCode'],
  ['kimi', 'Kimi'],
  ['dsh', 'DSH'],
  ['omp', 'Oh My Pi'],
  ['copilot', 'Copilot'],
  ['workbuddy', 'WorkBuddy'],
  ['codebuddy', 'CodeBuddy'],
  ['zcode', 'ZCode'],
  ['qoder', 'Qoder'],
]

export function protocolLabel(value: string): string {
  return value === 'responses' ? 'Responses' : 'Chat Completions'
}

export function statusLabel(value: string): string {
  return STATUS_LABELS[value] ?? value
}

export function sourceLabel(value: string): string {
  return SOURCE_OPTIONS.find(([id]) => id === value)?.[1] ?? value
}

function pad2(value: number): string {
  return String(value).padStart(2, '0')
}

/** 按本地时区展示时间，与手机端其余管理页的格式保持一致。 */
export function formatDateTime(value: string | null | undefined): string {
  if (!value) return '未记录'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return (
    date.getFullYear() +
    '-' +
    pad2(date.getMonth() + 1) +
    '-' +
    pad2(date.getDate()) +
    ' ' +
    pad2(date.getHours()) +
    ':' +
    pad2(date.getMinutes()) +
    ':' +
    pad2(date.getSeconds())
  )
}

export function formatNumber(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—'
  return Math.round(value)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, ',')
}

export function errorText(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback
}

export function draftFromConfig(config: AIConfig): AIConfigDraft {
  return {
    enabled: config.enabled,
    api_format: config.api_format,
    base_url: config.base_url,
    model: config.model,
    max_output_tokens: config.max_output_tokens === null ? '' : String(config.max_output_tokens),
    timeout_seconds: String(config.timeout_seconds),
    system_prompt: config.system_prompt,
    reasoning_effort: config.reasoning_effort,
    tool_scope: config.tool_scope,
    tool_modules: config.tool_modules ? [...config.tool_modules] : null,
    max_tool_rounds: String(config.max_tool_rounds),
  }
}

function normalizeBaseUrl(input: string): string {
  const value = input.trim()
  if (!value) throw Error('请输入接口根地址')
  let parsed: URL
  try {
    parsed = new URL(value)
  } catch {
    throw Error('请输入完整的 HTTP 或 HTTPS 接口根地址')
  }
  if (
    (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') ||
    !parsed.hostname ||
    parsed.username ||
    parsed.password ||
    parsed.search ||
    parsed.hash
  ) {
    throw Error('请输入完整的 HTTP 或 HTTPS 接口根地址，不含账号、查询参数或片段')
  }
  return value.replace(/\/+$/, '')
}

function parseMaxOutputTokens(text: string): number | null {
  const value = text.trim()
  if (!value) return null
  if (!/^\d+$/.test(value)) throw Error('最大输出 tokens 应为 1 到 1048576 的整数')
  const count = Number(value)
  if (!Number.isSafeInteger(count) || count < 1 || count > 1048576)
    throw Error('最大输出 tokens 应为 1 到 1048576 的整数')
  return count
}

function parseTimeoutSeconds(text: string): number {
  const value = text.trim()
  const seconds = Number(value)
  if (!value || !Number.isFinite(seconds) || seconds < 1 || seconds > 600)
    throw Error('总超时应为 1 到 600 秒')
  return seconds
}

function parseMaxToolRounds(text: string): number {
  const value = text.trim()
  if (!/^\d+$/.test(value)) throw Error('工具调用轮数应为 1 到 32 的整数')
  const rounds = Number(value)
  if (!Number.isSafeInteger(rounds) || rounds < 1 || rounds > 32)
    throw Error('工具调用轮数应为 1 到 32 的整数')
  return rounds
}

/** 把表单草稿转换为 PUT /ai/settings 的完整配置，顺便做与云端一致的本地校验。 */
export function parseDraft(draft: AIConfigDraft): AIConfig {
  const base_url = normalizeBaseUrl(draft.base_url)
  const model = draft.model.trim()
  if (draft.enabled && !model) throw Error('启用 AI 前请选择模型')
  if (model.length > 200) throw Error('模型 ID 不能超过 200 个字符')
  const system_prompt = draft.system_prompt.trim()
  if (system_prompt.length > 20000) throw Error('系统提示词不能超过 20000 个字符')
  const reasoning_effort = draft.reasoning_effort.trim()
  if (!/^[a-z0-9_]*$/.test(reasoning_effort) || reasoning_effort.length > 32)
    throw Error('推理等级只能由小写字母、数字和下划线组成，且不超过 32 个字符')
  return {
    enabled: draft.enabled,
    api_format: draft.api_format,
    base_url,
    model,
    max_output_tokens: parseMaxOutputTokens(draft.max_output_tokens),
    timeout_seconds: parseTimeoutSeconds(draft.timeout_seconds),
    system_prompt,
    reasoning_effort,
    tool_scope: draft.tool_scope,
    tool_modules: draft.tool_modules?.length ? Array.from(new Set(draft.tool_modules)) : null,
    max_tool_rounds: parseMaxToolRounds(draft.max_tool_rounds),
  }
}

/**
 * 生成配置载荷。云端约定：
 * - 未填写新密钥时不传 secret，沿用已保存密钥；
 * - 打开清除开关时传空字符串，清空已保存密钥。
 */
export function buildConfigPayload(
  draft: AIConfigDraft,
  secretInput: string,
  clearSecret: boolean,
): AIConfigPayload {
  const config = parseDraft(draft)
  if (clearSecret) return { ...config, secret: '' }
  const secret = secretInput.trim()
  return secret ? { ...config, secret } : config
}

export function reasoningLevels(model: AIModel | undefined | null): string[] {
  return model?.reasoning_levels?.length ? model.reasoning_levels : REASONING_FALLBACK
}

export function modelWarning(draft: AIConfigDraft, model: AIModel | undefined): string {
  if (!model) return ''
  const maxText = draft.max_output_tokens.trim()
  const max = /^\d+$/.test(maxText) ? Number(maxText) : 0
  if (model.max_output_tokens && max && max > model.max_output_tokens)
    return '该模型的输出上限为 ' + formatNumber(model.max_output_tokens) + ' tokens'
  const endpoint = draft.api_format === 'responses' ? '/v1/responses' : '/v1/chat/completions'
  const native = model.native_endpoints ?? []
  if (native.length && !native.includes(endpoint))
    return '所选协议未列入该模型的原生接口，请通过连接测试确认网关是否支持转换。'
  return ''
}

/**
 * 调用日志接口不支持关键词搜索，这里仅对当前页已加载的记录做本地筛选。
 * 状态与来源筛选仍由服务端执行。
 */
export function filterLogs(items: AICallLog[], keyword: string): AICallLog[] {
  const query = keyword.trim().toLowerCase()
  if (!query) return items
  return items.filter((item) => {
    const text = [
      item.id,
      item.model,
      item.source,
      sourceLabel(item.source),
      item.api_format,
      protocolLabel(item.api_format),
      item.status,
      statusLabel(item.status),
      item.finish_reason ?? '',
      item.error_type ?? '',
      item.error_message ?? '',
    ]
      .join('\n')
      .toLowerCase()
    return text.includes(query)
  })
}

/** 由 API 根地址推导 MCP 入口：/api/v1 替换为 /mcp，其余回退到站点根。 */
export function mcpEndpoint(apiBase: string): string {
  const normalized = apiBase.replace(/\/+$/, '')
  if (/\/api\/v1$/.test(normalized)) return normalized.replace(/\/api\/v1$/, '/mcp')
  const origin = /^https?:\/\/[^/]+/i.exec(normalized)?.[0]
  return origin ? origin + '/mcp' : '/mcp'
}

export function mcpConfigJson(endpoint: string, token: string | null | undefined): string {
  return JSON.stringify(
    {
      mcpServers: {
        'feathernest-cloud': {
          type: 'http',
          url: endpoint,
          headers: {
            Authorization: 'Bearer ' + (token ?? '<token>'),
          },
        },
      },
    },
    null,
    2,
  )
}

export function mcpCodexConfig(endpoint: string, token: string | null | undefined): string {
  return [
    '[mcp_servers.feathernest-cloud]',
    'url = ' + JSON.stringify(endpoint),
    'http_headers = { Authorization = ' + JSON.stringify('Bearer ' + (token ?? '<token>')) + ' }',
  ].join('\n')
}

function quotePowerShell(value: string): string {
  return "'" + value.replace(/'/g, "''") + "'"
}

export function mcpMagpieCommand(
  endpoint: string,
  token: string | null | undefined,
  agents: string[],
): string {
  return [
    'magpie library mcp add feathernest-cloud',
    quotePowerShell(endpoint),
    quotePowerShell('header=Authorization=Bearer ' + (token ?? '<token>')),
    quotePowerShell('agents=' + (agents.join(',') || 'none')),
  ].join(' ')
}

export function mcpMagpieUpdateCommand(token: string | null | undefined): string {
  return (
    'magpie library mcp set feathernest-cloud ' +
    quotePowerShell('header=Authorization=Bearer ' + (token ?? '<token>'))
  )
}

function utf8Bytes(value: string): number[] {
  const bytes: number[] = []
  for (const character of value) {
    const point = character.codePointAt(0) as number
    if (point <= 0x7f) {
      bytes.push(point)
    } else if (point <= 0x7ff) {
      bytes.push(0xc0 | (point >> 6), 0x80 | (point & 0x3f))
    } else if (point <= 0xffff) {
      bytes.push(0xe0 | (point >> 12), 0x80 | ((point >> 6) & 0x3f), 0x80 | (point & 0x3f))
    } else {
      bytes.push(
        0xf0 | (point >> 18),
        0x80 | ((point >> 12) & 0x3f),
        0x80 | ((point >> 6) & 0x3f),
        0x80 | (point & 0x3f),
      )
    }
  }
  return bytes
}

/** 浏览器端没有 btoa 时也要能生成 CC Switch 深链，故手动实现无填充的 base64url。 */
export function base64UrlEncode(value: string): string {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'
  const bytes = utf8Bytes(value)
  let result = ''
  for (let index = 0; index < bytes.length; index += 3) {
    const first = bytes[index]
    const second = bytes[index + 1]
    const third = bytes[index + 2]
    result += alphabet[first >> 2]
    result += alphabet[((first & 3) << 4) | ((second ?? 0) >> 4)]
    if (second !== undefined) {
      result += alphabet[((second & 15) << 2) | ((third ?? 0) >> 6)]
      if (third !== undefined) result += alphabet[third & 63]
    }
  }
  return result
}

export function mcpCCSwitchDeepLink(
  endpoint: string,
  token: string | null | undefined,
  apps: string[],
): string {
  return (
    'ccswitch://v1/import?resource=mcp&apps=' +
    encodeURIComponent(apps.join(',')) +
    '&config=' +
    base64UrlEncode(mcpConfigJson(endpoint, token))
  )
}

export function mcpTokenPayload(
  deviceName: string,
  scope: MCPScope,
  modules: string[],
  platform: string,
  clientVersion: string,
): MCPTokenCreatePayload {
  return {
    device_name: deviceName.trim(),
    scope,
    mcp_modules: modules.length ? [...modules] : null,
    platform,
    client_version: clientVersion,
  }
}
