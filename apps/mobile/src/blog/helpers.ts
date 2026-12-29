// 公开博客的共用类型与纯函数工具。
import type { ImageSourcePropType } from 'react-native'
import type { Session } from '../cloud'
import type { ArticleMetaRecord } from '../../../../packages/modules/文章/src/types'

export type Api = <T = void>(path: string, method?: string, body?: unknown) => Promise<T>
export type FeedType = 'all' | 'article' | 'moment'
export type SortMode = 'comprehensive' | 'latest' | 'hot'
export type CommentVisibilityMode = 'enabled' | 'closed' | 'hidden'
export type TocItem = { id: string; text: string; level: number }
export type LoadSource = { loading: boolean; error: string; reload: () => void }
export type FeedFilters = {
  search: string
  category: string | null
  sort: SortMode
  feedType: FeedType
}

// 拼接查询串，跳过空值。
export function qs(params: Record<string, string | number | boolean | undefined | null>) {
  const parts: string[] = []
  for (const key of Object.keys(params)) {
    const value = params[key]
    if (value === undefined || value === null || value === '') continue
    parts.push(encodeURIComponent(key) + '=' + encodeURIComponent(String(value)))
  }
  return parts.length ? '?' + parts.join('&') : ''
}

function pad(value: number) {
  return String(value).padStart(2, '0')
}

// 把接口返回的时间转为本地日期文本。
export function formatDate(value?: string | null) {
  if (!value) return ''
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return String(value).slice(0, 10)
  return date.getFullYear() + '-' + pad(date.getMonth() + 1) + '-' + pad(date.getDate())
}

export function formatDateTime(value?: string | null) {
  if (!value) return ''
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return String(value)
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

// 评论区使用的相对时间。
export function relativeTime(value?: string | null) {
  if (!value) return ''
  const time = Date.parse(value)
  if (Number.isNaN(time)) return String(value)
  const diff = Date.now() - time
  if (diff < 0) return formatDate(value)
  if (diff < 60 * 1000) return '刚刚'
  if (diff < 60 * 60 * 1000) return Math.floor(diff / 60000) + ' 分钟前'
  if (diff < 24 * 60 * 60 * 1000) return Math.floor(diff / 3600000) + ' 小时前'
  if (diff < 30 * 24 * 60 * 60 * 1000) return Math.floor(diff / 86400000) + ' 天前'
  return formatDate(value)
}

// 文章展示日期：优先文章创建时间，其次发布时间，最后记录创建时间。
export function articleDate(article: {
  article_created_at?: string | null
  published_at?: string | null
  created_at?: string | null
}) {
  return article.article_created_at || article.published_at || article.created_at || null
}

export function timestamp(value?: string | null) {
  if (!value) return 0
  const time = Date.parse(value)
  return Number.isNaN(time) ? 0 : time
}

// 解析作者名、转载来源中的 Markdown 风格链接。
export function parseCredit(value?: string | null): { text: string; href: string | null } {
  const text = (value ?? '').trim()
  if (!text) return { text: '', href: null }
  const match = /^\[([^\]\n]+)\]\(([^\n]+)\)$/.exec(text)
  if (match) {
    return { text: match[1].trim() || text, href: normalizeCreditUrl(match[2].trim()) }
  }
  return { text, href: normalizeCreditUrl(text) }
}

function normalizeCreditUrl(raw: string): string | null {
  let value = raw.trim()
  if (!value) return null
  if (value.startsWith('<') && value.endsWith('>')) value = value.slice(1, -1).trim()
  if (value.startsWith('@')) {
    const name = value.slice(1).trim()
    if (!name || /[\s/?#]/.test(name)) return null
    return 'https://www.bing.com/search?q=' + encodeURIComponent('@' + name)
  }
  if (value.startsWith('/') && !value.startsWith('//')) return value
  try {
    const url = new URL(value)
    if ((url.protocol === 'http:' || url.protocol === 'https:') && url.hostname) return value
  } catch {
    // 不是绝对地址时按普通文本处理。
  }
  return null
}

// 估算文章阅读时间与字数。
export function readingTime(content: string, wordCount?: number | null) {
  const plain = content
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`[^`\n]+`/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/[#>*_\-[\]()]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  const words = wordCount || plain.replace(/\s/g, '').length
  return { minutes: Math.max(1, Math.ceil(words / 320)), words }
}

export function formatReadingTime(minutes: number) {
  const total = Math.max(0, Math.round(minutes))
  if (total < 60) return total + ' 分钟'
  const hours = Math.floor(total / 60)
  const rest = total % 60
  return rest > 0 ? hours + ' 小时 ' + rest + ' 分钟' : hours + ' 小时'
}

// 系列文章排序：序号升序，未设置序号排最后，再按日期降序。
export function compareSeries(a: ArticleMetaRecord, b: ArticleMetaRecord) {
  const ao = a.series_order
  const bo = b.series_order
  const aSet = typeof ao === 'number' && Number.isFinite(ao)
  const bSet = typeof bo === 'number' && Number.isFinite(bo)
  if (aSet && bSet) {
    if (ao !== bo) return ao - bo
  } else if (aSet !== bSet) {
    return aSet ? -1 : 1
  }
  return (
    timestamp(articleDate(b)) - timestamp(articleDate(a)) ||
    a.title.localeCompare(b.title, 'zh-CN')
  )
}

export function seriesPosts(all: ArticleMetaRecord[], name?: string | null) {
  const normalized = (name || '').trim()
  if (!normalized) return null
  const posts = all.filter((article) => (article.series || '').trim() === normalized)
  if (!posts.length) return null
  posts.sort(compareSeries)
  return posts
}

// 把后端返回的相对文件地址转成移动端可访问的接口地址。
export function resolveFileUrl(url: string | null | undefined, base: string) {
  const raw = (url ?? '').trim()
  if (!raw) return ''
  if (/^https?:\/\//i.test(raw)) return raw
  if (raw.startsWith('//')) return 'https:' + raw
  // 后端返回的 /files/... 挂在站点根路径，不是 /api/v1 之下。
  let root = base.replace(/\/+$/, '')
  try {
    root = new URL(base).origin
  } catch {}
  return raw.startsWith('/') ? root + raw : root + '/' + raw
}

export function imageSource(
  url: string,
  session: Pick<Session, 'base' | 'token'>,
): ImageSourcePropType | undefined {
  const uri = resolveFileUrl(url, session.base)
  if (!uri) return undefined
  try {
    if (session.token && new URL(uri).origin === new URL(session.base).origin) {
      return { uri, headers: { Authorization: 'Bearer ' + session.token } }
    }
  } catch {
    // 地址不合法时直接交给图片组件处理。
  }
  return { uri }
}

export function errorText(error: unknown, fallback = '操作未完成') {
  return error instanceof Error && error.message ? error.message : fallback
}

export function truncate(text: string, max = 60) {
  return text.length > max ? text.slice(0, max) + '…' : text
}
