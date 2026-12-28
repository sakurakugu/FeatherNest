/**
 * 全站搜索纯函数：摘要、高亮、查询串与显示格式化。
 * 不依赖 React Native，便于在 Node 测试中直接验证。
 */

/** 每个来源最多取回的条数，与云端全站搜索页保持一致。 */
export const SEARCH_PAGE_SIZE = 20
/** 后端最严格的搜索词上限是 100（访问记录与文件搜索），手机端统一限制。 */
export const MAX_KEYWORD_LENGTH = 100

export type HighlightSegment = { text: string; match: boolean }

/** 与云端搜索一致的摘要压缩：去除 Markdown 标记并合并空白。 */
export function digest(text: string | null | undefined, maxLength = 100): string {
  const normalized = (text || '')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/[#>*`~]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  if (!normalized) return ''
  if (normalized.length <= maxLength) return normalized
  return normalized.slice(0, maxLength) + '…'
}

/** 转义正则表达式中的特殊字符，避免关键词影响高亮匹配。 */
export function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/** 按关键词切分文本（忽略大小写），供 React Native 的嵌套 Text 高亮。 */
export function highlightSegments(text: string, keyword: string): HighlightSegment[] {
  const source = text || ''
  const term = keyword.trim()
  if (!source) return []
  if (!term) return [{ text: source, match: false }]
  const pattern = new RegExp(escapeRegExp(term), 'gi')
  const parts: HighlightSegment[] = []
  let lastIndex = 0
  let found: RegExpExecArray | null
  while ((found = pattern.exec(source)) !== null) {
    const index = found.index
    if (index > lastIndex) parts.push({ text: source.slice(lastIndex, index), match: false })
    parts.push({ text: found[0], match: true })
    lastIndex = index + found[0].length
    if (found[0].length === 0) pattern.lastIndex += 1
  }
  if (lastIndex < source.length) parts.push({ text: source.slice(lastIndex), match: false })
  return parts.length ? parts : [{ text: source, match: false }]
}

/** 任何一段文本包含关键词（忽略大小写）。 */
export function textMatches(parts: Array<string | null | undefined>, keyword: string): boolean {
  const query = keyword.trim().toLowerCase()
  if (!query) return false
  return parts.filter(Boolean).join(' ').toLowerCase().includes(query)
}

/** 生成查询串，空值不发送。 */
export function queryString(
  params: Record<string, string | number | boolean | null | undefined>,
): string {
  const parts: string[] = []
  for (const key of Object.keys(params)) {
    const value = params[key]
    if (value === undefined || value === null || value === '') continue
    parts.push(encodeURIComponent(key) + '=' + encodeURIComponent(String(value)))
  }
  return parts.length ? '?' + parts.join('&') : ''
}

/** 去掉 /api/v1 的接口前缀得到站点根地址。 */
export function siteRoot(apiBase: string): string {
  return apiBase.replace(/\/api\/v1\/?$/i, '').replace(/\/+$/, '')
}

/**
 * 用接口地址与页面路径拼出浏览器地址。
 * 正式环境的 API 子域不提供页面，按云端规则换成网页主域。
 */
export function siteLink(apiBase: string, path: string): string {
  if (/^https?:\/\//i.test(path)) return path
  let root = siteRoot(apiBase)
  try {
    const url = new URL(apiBase)
    if (url.hostname === 'api.sakurakugu.com' || url.hostname === 'api.sakurakugu.top') {
      url.hostname = 'www.sakurakugu.com'
      root = url.origin
    }
  } catch {
    // 解析失败时保留原来的根地址。
  }
  return root + (path.startsWith('/') ? path : '/' + path)
}

/** 从完整链接提取域名，解析失败时原样返回。 */
export function linkHost(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return url
  }
}

/** 账单金额按分换算为两位小数的展示文案（与云端搜索一致忽略正负号）。 */
export function formatBillMoney(amountCent: number): string {
  return '¥' + (Math.abs(amountCent) / 100).toFixed(2)
}

function pad(value: number) {
  return String(value).padStart(2, '0')
}

/** 本地时间展示到分钟，无法解析时返回占位符。 */
export function formatDateTime(value: string | null | undefined): string {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '—'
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

/** 本地日期展示（YYYY-MM-DD），无法解析时返回占位符。 */
export function formatDateOnly(value: string | null | undefined): string {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '—'
  return date.getFullYear() + '-' + pad(date.getMonth() + 1) + '-' + pad(date.getDate())
}

/** 文件大小展示。 */
export function formatFileSize(size: number | null | undefined): string {
  if (typeof size !== 'number' || !Number.isFinite(size) || size < 0) return '—'
  if (size < 1024) return size + ' B'
  if (size < 1024 * 1024) return (size / 1024).toFixed(1) + ' KB'
  return (size / 1024 / 1024).toFixed(1) + ' MB'
}

/** 搜索词归一化：去掉首尾空白并截到后端允许的最大长度。 */
export function normalizeKeyword(value: string): string {
  return (value || '').trim().slice(0, MAX_KEYWORD_LENGTH)
}
