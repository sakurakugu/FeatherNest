import type {
  ArticleOrganizationState,
  ArticleRecord,
  ArticleSortField,
  ArticleStatus,
} from '../../../../packages/modules/文章/src/types'

/** 文章列表接口返回的列表项（不含正文与更新时间）。 */
export type ArticleListItem = Omit<ArticleRecord, 'content' | 'updated_at'>

export interface ArticleListResponse {
  items: ArticleListItem[]
  total: number
  page: number
  page_size: number
  pages: number
}

export const ARTICLE_PAGE_SIZE = 10
export const BLOG_PAGE_SIZE = 20

export const ARTICLE_STATUS_FILTERS: [string, string][] = [
  ['', '全部'],
  ['public', '公开'],
  ['login_required', '登录'],
  ['private', '私有'],
  ['pending', '待更新发布'],
]

export const ARTICLE_ORG_FILTERS: [string, string][] = [
  ['', '全部'],
  ['inbox', '待整理'],
  ['organized', '已整理'],
  ['archived', '已归档'],
]

export const ARTICLE_SORT_OPTIONS: [string, string][] = [
  ['', '默认（最近编辑）'],
  ['title', '文章标题'],
  ['status', '发布状态'],
  ['organization_state', '整理状态'],
  ['category', '分类'],
  ['tags', '标签'],
  ['word_count', '字数'],
  ['last_edited_at', '最近编辑'],
  ['article_created_at', '文章创建时间'],
]

export const ARTICLE_VISIBILITY_OPTIONS: [string, string][] = [
  ['public', '公开'],
  ['login_required', '登录可见'],
  ['private', '私有'],
]

export const ARTICLE_ORG_OPTIONS: [string, string][] = [
  ['inbox', '待整理'],
  ['organized', '已整理'],
  ['archived', '已归档'],
]

export const ARTICLE_STATUS_LABEL: Record<string, string> = {
  private: '私有',
  login_required: '登录可见',
  public: '公开',
  pending: '待更新发布',
}

export const ORGANIZATION_LABEL: Record<string, string> = {
  inbox: '待整理',
  organized: '已整理',
  archived: '已归档',
}

export type ArticleStatusFilter = '' | ArticleStatus | 'pending'

export interface ArticleListParams {
  page: number
  trash: boolean
  search: string
  status: ArticleStatusFilter
  organizationState: '' | ArticleOrganizationState
  category: string
  tagIds: string[]
  sortBy: '' | ArticleSortField
  sortOrder: 'asc' | 'desc'
}

/** 构造我的文章列表请求路径。标签筛选会以重复参数传递，与后端多选语义一致。 */
export function articleListPath(p: ArticleListParams): string {
  const parts = [
    'page=' + p.page,
    'page_size=' + ARTICLE_PAGE_SIZE,
    'is_deleted=' + (p.trash ? 'true' : 'false'),
    'category=' + encodeURIComponent(p.category),
  ]
  if (p.search.trim()) parts.push('search=' + encodeURIComponent(p.search.trim()))
  if (p.organizationState) parts.push('organization_state=' + p.organizationState)
  if (p.status) parts.push('status=' + p.status)
  for (const id of p.tagIds) parts.push('tag_ids=' + encodeURIComponent(id))
  parts.push('sort_by=' + (p.sortBy || 'last_edited_at'))
  parts.push('sort_order=' + (p.sortBy ? p.sortOrder : 'desc'))
  return '/articles/my/list?' + parts.join('&')
}

export type BlogVisibility = 'public' | 'login_required'
export type BlogManageState = 'all' | 'published' | 'unpublished' | 'changed'
export type BlogManageSortField =
  | 'updated_at'
  | 'published_at'
  | 'title'
  | 'status'
  | 'visibility'
  | 'word_count'
  | 'version'
  | 'view_count'
  | 'like_count'

export interface BlogPublication {
  title: string
  word_count: number
  slug: string
  visibility: BlogVisibility
  is_published: boolean
  version: number
  published_at: string
  updated_at: string
  view_count: number
  like_count: number
}

export interface BlogManageItem {
  id: string
  title: string
  word_count: number
  revision: number
  has_unpublished_changes: boolean
  publication: BlogPublication | null
}

export interface BlogManageResponse {
  items: BlogManageItem[]
  total: number
  pages: number
}

export const BLOG_STATE_TABS: [BlogManageState, string][] = [
  ['all', '全部'],
  ['published', '已发布'],
  ['unpublished', '未发布／已撤下'],
  ['changed', '有未发布修改'],
]

export const BLOG_VISIBILITY_TABS: [string, string][] = [
  ['', '全部'],
  ['public', '公开'],
  ['login_required', '登录可见'],
  ['none', '未发布'],
]

export const BLOG_SORT_OPTIONS: [string, string][] = [
  ['', '默认（最近编辑）'],
  ['updated_at', '最近编辑'],
  ['published_at', '发布更新'],
  ['title', '标题'],
  ['status', '发布状态'],
  ['visibility', '可见性'],
  ['word_count', '字数'],
  ['version', '版本'],
  ['view_count', '阅读量'],
  ['like_count', '点赞数'],
]

export interface BlogListParams {
  page: number
  state: BlogManageState
  search: string
  visibility: '' | BlogVisibility | 'none'
  cover: '' | 'has' | 'none'
  sortBy: '' | BlogManageSortField
  sortOrder: 'asc' | 'desc'
}

/** 构造博客管理列表请求路径。 */
export function blogListPath(p: BlogListParams): string {
  const parts = [
    'page=' + p.page,
    'page_size=' + BLOG_PAGE_SIZE,
    'state=' + p.state,
    'search=' + encodeURIComponent(p.search.trim()),
    'sort_order=' + p.sortOrder,
  ]
  if (p.visibility) parts.push('visibility=' + p.visibility)
  if (p.cover) parts.push('has_cover=' + (p.cover === 'has' ? 'true' : 'false'))
  if (p.sortBy) parts.push('sort_by=' + p.sortBy)
  return '/articles/blog/manage?' + parts.join('&')
}

export interface BlogStats {
  state: Record<BlogManageState, number>
  visibility: Record<'all' | BlogVisibility | 'none', number>
}

/** 读取博客状态页签与可见性页签的全局统计（与旧版一致，各查一次总数）。 */
export async function loadBlogStats(api: <T = void>(path: string, method?: string, body?: unknown) => Promise<T>): Promise<BlogStats> {
  const get = (extra: string) => api<BlogManageResponse>('/articles/blog/manage?page=1&page_size=1&' + extra)
  const [all, published, unpublished, changed, pub, login] = await Promise.all([
    get('state=all'),
    get('state=published'),
    get('state=unpublished'),
    get('state=changed'),
    get('state=all&visibility=public'),
    get('state=all&visibility=login_required'),
  ])
  return {
    state: {
      all: all.total,
      published: published.total,
      unpublished: unpublished.total,
      changed: changed.total,
    },
    visibility: {
      all: all.total,
      public: pub.total,
      login_required: login.total,
      none: Math.max(0, all.total - pub.total - login.total),
    },
  }
}

export function formatDateTime(value?: string | null): string {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  const pad = (n: number) => String(n).padStart(2, '0')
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

export function formatWordCount(count: number | null | undefined): string {
  return Math.max(0, count ?? 0).toLocaleString() + ' 字'
}

/** 把服务端时间转成本地“YYYY-MM-DD HH:mm”输入框文本。 */
export function articleDateInput(value?: string | null): string {
  if (!value) return ''
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  return formatDateTime(value)
}

/** 把输入框中的文章创建时间解析为 ISO 时间；留空返回 null。 */
export function parseArticleDateText(text: string): string | null {
  const t = text.trim()
  if (!t) return null
  const m = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?$/.exec(t)
  if (m) {
    const y = Number(m[1])
    const mo = Number(m[2])
    const da = Number(m[3])
    const hh = Number(m[4] ?? 0)
    const mi = Number(m[5] ?? 0)
    const ss = Number(m[6] ?? 0)
    const date = new Date(y, mo - 1, da, hh, mi, ss)
    if (
      date.getFullYear() !== y ||
      date.getMonth() !== mo - 1 ||
      date.getDate() !== da ||
      hh > 23 ||
      mi > 59 ||
      ss > 59
    )
      throw Error('文章创建时间无效')
    return date.toISOString()
  }
  const ms = Date.parse(t)
  if (Number.isNaN(ms)) throw Error('文章创建时间格式应为 YYYY-MM-DD HH:mm')
  return new Date(ms).toISOString()
}

/** 解析系列序号输入；留空返回 null，非法时抛出中文错误。 */
export function parseSeriesOrder(text: string): number | null {
  const t = text.trim()
  if (!t) return null
  if (!/^\d+$/.test(t)) throw Error('系列序号必须是非负整数')
  const n = Number(t)
  if (!Number.isSafeInteger(n)) throw Error('系列序号过大')
  return n
}

export function articleDisplayTitle(value: string | null | undefined): string {
  return value?.trim() || '未命名文章'
}

export type ArticleImportItem = { title: string; content: string; [key: string]: unknown }

/** 按旧版约定解析 Markdown 或版本 2 的 JSON 文章备份。 */
export function parseArticleTransferText(text: string, filename: string): ArticleImportItem[] {
  const clean = text.replace(/^\uFEFF/, '')
  if (/\.json$/i.test(filename)) {
    let payload: unknown
    try {
      payload = JSON.parse(clean)
    } catch {
      throw Error('文件“' + filename + '”不是有效的 JSON')
    }
    const data = payload as { version?: unknown; articles?: unknown } | null
    if (
      typeof payload !== 'object' ||
      payload === null ||
      data?.version !== 2 ||
      !Array.isArray(data?.articles) ||
      data.articles.length === 0 ||
      !data.articles.every(
        (item) =>
          typeof item === 'object' &&
          item !== null &&
          typeof (item as { title?: unknown }).title === 'string' &&
          typeof (item as { content?: unknown }).content === 'string',
      )
    ) {
      throw Error('文件“' + filename + '”不是有效的文章备份（版本 2）')
    }
    return data.articles as ArticleImportItem[]
  }
  if (/\.(md|markdown)$/i.test(filename)) {
    if (!clean.trim()) throw Error('文件“' + filename + '”内容为空')
    const heading = /^#\s+(.+?)\s*#*\s*$/m.exec(clean)
    return [
      {
        title: heading?.[1] || filename.replace(/\.(md|markdown)$/i, ''),
        content: clean,
        organization_state: 'inbox',
      },
    ]
  }
  throw Error('文件“' + filename + '”格式不支持，请选择 Markdown 或 JSON')
}

/** 按旧版传输结构构造版本 2 的 JSON 导出负载。 */
export function buildArticleTransferPayload(articles: ArticleRecord[]) {
  return {
    version: 2,
    exported_at: new Date().toISOString(),
    total: articles.length,
    articles: articles.map((article) => ({
      source_article_id: article.id,
      title: article.title,
      slug: article.slug,
      content: article.content,
      excerpt: article.excerpt ?? undefined,
      cover_url: article.cover_url ?? undefined,
      status: article.status,
      organization_state: article.organization_state,
      archived_at: article.archived_at,
      converted_items: article.converted_items,
      view_count: article.view_count,
      like_count: article.like_count,
      author: article.author,
      category: article.category
        ? { name: article.category.name, slug: article.category.slug }
        : null,
      tags: article.tags.map((tag) => ({ name: tag.name, slug: tag.slug })),
      series: article.series ?? null,
      series_order: article.series_order ?? null,
      author_name: article.author_name ?? null,
      source_url: article.source_url ?? null,
      published_at: article.published_at ?? undefined,
      created_at: article.created_at,
      article_created_at: article.article_created_at ?? null,
      last_edited_at: article.last_edited_at,
      updated_at: article.updated_at,
    })),
  }
}

/** 服务端返回的相对资源地址转成可直接请求的绝对地址。 */
export function resolveAssetUrl(url: string | null | undefined, base: string): string | null {
  const raw = (url ?? '').trim()
  if (!raw) return null
  try {
    return new URL(raw, base).href
  } catch {
    return null
  }
}

/** 图片请求头：与接口同源时附带登录令牌。 */
export function imageSource(url: string, base: string, token: string) {
  try {
    const target = new URL(url, base)
    const origin = new URL(base)
    if (target.origin === origin.origin)
      return { uri: target.href, headers: { Authorization: 'Bearer ' + token } }
    return { uri: target.href }
  } catch {
    return { uri: url }
  }
}

export function blogStatusLabel(item: BlogManageItem): string {
  if (!item.publication) return '未发布'
  if (!item.publication.is_published) return '已撤下'
  return item.has_unpublished_changes ? '有未发布修改' : '已发布'
}

export function blogCanPublish(item: BlogManageItem): boolean {
  return !item.publication?.is_published || item.has_unpublished_changes
}

export function blogPublishLabel(item: BlogManageItem): string {
  if (item.publication?.is_published) return '更新发布'
  return item.publication ? '重新发布' : '发布'
}

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : '操作失败'
}
