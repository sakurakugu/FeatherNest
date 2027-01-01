/**
 * 全站搜索提供者：聚合后台管理（云端全站搜索页面）与公开内容（云端前台搜索）两类来源。
 * 查询参数与响应字段均按 FastAPI 路由核对；任何单个来源失败都不影响其余结果。
 */
import { Unauthorized } from '../cloud.ts'
import type { client } from '../features'
import type { AnnouncementRecord } from '../../../../packages/domain/src/system/types'
import type {
  ArticleListResponse,
  ArticleMetaRecord,
  ArticleRecord,
  CategoryRecord,
  TagRecord,
} from '../../../../packages/modules/文章/src/types'
import type { Todo } from '../../../../packages/domain/src/todos/types'
import type { MediaListResponse, MediaRecord } from '../../../../packages/modules/文娱/src/types'
import type { MomentListResponse, UserMoment } from '../../../../packages/modules/动态/src/types'
import type { BillRecordListResponse } from '../../../../packages/modules/账单/src/types'
import type {
  FriendLinkListResponse,
  FriendLinkRecord,
} from '../../../../packages/modules/博客/src/friend-links/types'
import type { paths } from '../../../../packages/api/src/generated/system'
import type { ScriptTask } from '../scheduled-tasks/types'
import { getSiteAuthor } from '../siteProfile.ts'
import {
  digest,
  formatBillMoney,
  formatDateTime,
  formatDateOnly,
  formatFileSize,
  linkHost,
  queryString,
  textMatches,
} from './shared.ts'
import type {
  GlobalSearchResponse,
  SearchDetailRow,
  SearchFailure,
  SearchGroup,
  SearchResultItem,
  SearchScope,
} from './types'

export type SearchApi = ReturnType<typeof client>

type ProviderResult = { total: number; items: SearchResultItem[] }
type SearchProvider = {
  id: string
  label: string
  scope: SearchScope
  /** 云端后台对应页面的路径，用于在浏览器继续筛选。 */
  webPath?: string
  run: (api: SearchApi, keyword: string, limit: number) => Promise<ProviderResult>
}

type FileSearchData = paths['/files/search']['get']['responses'][200]['content']['application/json']
type CommentListResponse =
  paths['/comments/admin']['get']['responses'][200]['content']['application/json']
type VisitorListResponse =
  paths['/stats/visitors']['get']['responses'][200]['content']['application/json']
type VisitorRecord = NonNullable<VisitorListResponse['items']>[number]
type MaterialListResponse =
  paths['/materials']['get']['responses'][200]['content']['application/json']
type MaterialRecord = MaterialListResponse['items'][number]
type OwnerProfile = { id: string; about?: string | null; created_at?: string }

/** 公开站点内容中与全局搜索相关的部分（由后台维护）。 */
type PublicSiteContent = {
  bookmarks: {
    groups: {
      id: string
      name: string
      enabled: boolean
      items: {
        title: string
        url: string
        desc: string
        enabled: boolean
      }[]
    }[]
  }
  projects: {
    items: {
      id: string
      title: string
      description: string
      status: string
      tags: string[]
      published: string
      link: { label: string; icon: string; url: string }[]
    }[]
  }
}

let 公开站点内容请求: Promise<PublicSiteContent> | null = null

/** 公开站点内容按需加载一次；失败时清除缓存，便于下次重试。 */
function 读取公开站点内容(api: SearchApi): Promise<PublicSiteContent> {
  if (!公开站点内容请求) {
    公开站点内容请求 = api<PublicSiteContent>('/site/public').catch((error: unknown) => {
      公开站点内容请求 = null
      throw error
    })
  }
  return 公开站点内容请求
}

/** 项目状态的展示文案（低频固定定义）。 */
const 项目状态标签: Record<string, string> = {
  planning: '计划中',
  developing: '开发中',
  published: '已发布',
  archived: '已归档',
}

type BlogManageItem = {
  id: string
  title: string
  word_count: number
  revision: number
  has_unpublished_changes: boolean
  publication: {
    title: string
    word_count: number
    slug: string
    visibility: 'public' | 'login_required'
    is_published: boolean
    version: number
    published_at: string
    updated_at: string
    view_count: number
    like_count: number
  } | null
}
type BlogManageResponse = { items: BlogManageItem[]; total: number; pages: number }

type FeedMoment = {
  id: string
  content: string
  location: string | null
  visibility: 'login_required' | 'public'
  pinned: boolean
  view_count: number
  like_count: number
  published_at: string
}
type FeedListResponse = {
  items: Array<{ type: string; moment?: FeedMoment }>
  total: number
}

function compact(rows: Array<SearchDetailRow | null | undefined>): SearchDetailRow[] {
  return rows.filter((item): item is SearchDetailRow => Boolean(item))
}

function row(label: string, value: string | number | null | undefined): SearchDetailRow | null {
  if (value === null || value === undefined) return null
  const text = String(value).trim()
  return text ? { label, value: text } : null
}

function safeUrl(value: string | null | undefined): string | undefined {
  const url = (value || '').trim()
  return /^https?:\/\/\S+$/i.test(url) ? url : undefined
}

const ARTICLE_STATUS: Record<ArticleRecord['status'], string> = {
  private: '私密',
  login_required: '登录可见',
  public: '公开',
}
const BILL_TYPE: Record<string, string> = { expense: '支出', income: '收入', transfer: '转账' }
const FRIEND_STATUS: Record<string, string> = {
  pending: '待审核',
  approved: '已通过',
  rejected: '已拒绝',
}
const COMMENT_STATUS: Record<string, string> = {
  pending: '待审核',
  approved: '已通过',
  rejected: '已拒绝',
}
const MEDIA_TYPE: Record<string, string> = {
  game: '游戏',
  novel: '小说',
  book: '书籍',
  anime: '动画',
  comic: '漫画',
  movie: '电影',
  tv: '剧集',
  music: '音乐',
  other: '其他',
}
const MEDIA_STATUS: Record<string, string> = {
  planned: '计划中',
  doing: '进行中',
  done: '已完成',
  paused: '已搁置',
  dropped: '已放弃',
}
const FILE_PURPOSE: Record<string, string> = {
  file: '文件',
  article_image: '文章图片',
  moment_image: '动态图片',
  media_asset: '文娱素材',
}
const MATERIAL_TYPE: Record<string, string> = {
  link: '网页链接',
  text: '文本',
  image: '图片',
  file: '文件',
}
const MATERIAL_STATUS: Record<string, string> = {
  pending: '待整理',
  active: '已整理',
  archived: '已归档',
}

async function searchBlogManage(
  api: SearchApi,
  keyword: string,
  limit: number,
): Promise<ProviderResult> {
  const data = await api<BlogManageResponse>(
    '/articles/blog/manage' +
      queryString({ page: 1, page_size: limit, state: 'all', search: keyword, sort_order: 'desc' }),
  )
  const items: SearchResultItem[] = (data.items ?? []).slice(0, limit).map((item) => {
    const publication = item.publication
    const status = !publication
      ? '尚未发布'
      : !publication.is_published
        ? '已撤下'
        : item.has_unpublished_changes
          ? '有未发布修改'
          : '已发布'
    const excerpt = publication
      ? digest(
          status + ' · ' + publication.word_count + ' 字 · ' + publication.view_count + ' 次浏览',
          100,
        )
      : status
    return {
      id: 'blog-' + item.id,
      title: publication?.title || item.title || '未命名文章',
      excerpt,
      badge: '博客',
      details: compact([
        row('状态', status),
        row('字数', publication?.word_count ?? item.word_count),
        row('浏览量', publication?.view_count),
        row(
          '可见性',
          publication ? (publication.visibility === 'public' ? '公开' : '登录可见') : null,
        ),
        row(
          '发布时间',
          publication?.published_at ? formatDateTime(publication.published_at) : null,
        ),
        row('最近更新', publication?.updated_at ? formatDateTime(publication.updated_at) : null),
        row('发布版本', publication?.version),
      ]),
      target:
        publication && publication.is_published && publication.slug
          ? { type: 'article' as const, slug: publication.slug }
          : undefined,
    }
  })
  return { total: data.total ?? items.length, items }
}

async function searchMyArticles(
  api: SearchApi,
  keyword: string,
  limit: number,
): Promise<ProviderResult> {
  const data = await api<ArticleListResponse>(
    '/articles/my/list' +
      queryString({
        page: 1,
        page_size: limit,
        is_deleted: 'false',
        category: 'all',
        search: keyword,
      }),
  )
  const items: SearchResultItem[] = (data.items ?? []).slice(0, limit).map((article) => ({
    id: 'article-' + article.id,
    title: article.title || '未命名文章',
    excerpt: digest(
      (ARTICLE_STATUS[article.status] ?? article.status) +
        ' · ' +
        (article.excerpt || article.content),
      100,
    ),
    badge: '文章',
    details: compact([
      row('状态', ARTICLE_STATUS[article.status] ?? article.status),
      row('分类', article.category?.name),
      row('标签', (article.tags ?? []).map((tag) => tag.name).join('、')),
      row('字数', article.word_count),
      row('更新时间', formatDateTime(article.updated_at)),
      row('发布日期', article.published_at ? formatDateTime(article.published_at) : null),
    ]),
    target: article.slug ? { type: 'article' as const, slug: article.slug } : undefined,
  }))
  return { total: data.total ?? items.length, items }
}

async function searchTodos(
  api: SearchApi,
  keyword: string,
  limit: number,
): Promise<ProviderResult> {
  const list = await api<Todo[]>('/todos?is_deleted=false')
  const matched = list.filter((todo) =>
    textMatches([todo.title, todo.description, ...(todo.tags ?? [])], keyword),
  )
  const items: SearchResultItem[] = matched.slice(0, limit).map((todo) => ({
    id: 'todo-' + todo.id,
    title: todo.title || '未命名待办',
    excerpt: digest(
      [todo.status === 'done' ? '已完成' : '未完成', todo.description, ...(todo.tags ?? [])]
        .filter(Boolean)
        .join(' · '),
      100,
    ),
    badge: '待办',
    details: compact([
      row('状态', todo.status === 'done' ? '已完成' : '未完成'),
      todo.is_pinned ? row('置顶', '是') : null,
      row('截止日期', todo.end_date ? formatDateOnly(todo.end_date) : null),
      (todo.tags ?? []).length ? row('标签', (todo.tags ?? []).join('、')) : null,
      row('重要程度', todo.importance),
      row('紧急程度', todo.urgency),
    ]),
  }))
  return { total: matched.length, items }
}

async function searchFiles(
  api: SearchApi,
  keyword: string,
  limit: number,
): Promise<ProviderResult> {
  const data = await api<FileSearchData>('/files/search' + queryString({ keyword }))
  const files = data.files ?? []
  const folders = data.folders ?? []
  // 先按上限截断再构造详情，宽泛关键词命中大量文件时避免多余的对象分配。
  const fileItems: SearchResultItem[] = files.slice(0, limit).map((file) => ({
    id: 'file-' + file.id,
    title: file.original_name,
    excerpt: digest(
      [file.article_title, file.moment_title, file.media_title, file.path]
        .filter(Boolean)
        .join(' · '),
      100,
    ),
    badge: '文件',
    details: compact([
      row('路径', file.path),
      row('用途', FILE_PURPOSE[file.purpose] ?? file.purpose),
      row('所属文章', file.article_title),
      row('所属动态', file.moment_title),
      row('所属文娱', file.media_title),
      row('大小', formatFileSize(file.size)),
      row('类型', file.mime_type),
      row('上传时间', formatDateTime(file.created_at)),
    ]),
  }))
  const folderItems: SearchResultItem[] = folders
    .slice(0, Math.max(0, limit - fileItems.length))
    .map((folder) => ({
      id: 'folder-' + folder.id,
      title: folder.name,
      excerpt: digest(folder.path || '文件夹', 100),
      badge: '文件夹',
      details: compact([
        row('路径', folder.path),
        row('更新时间', formatDateTime(folder.updated_at)),
      ]),
    }))
  return { total: files.length + folders.length, items: [...fileItems, ...folderItems] }
}

function mediaResult(media: MediaRecord, prefix: string, badge: string): SearchResultItem {
  return {
    id: prefix + media.id,
    title: media.title || '未命名作品',
    excerpt: digest(
      [media.creator, media.summary || media.description].filter(Boolean).join(' · '),
      100,
    ),
    badge,
    details: compact([
      row('类型', MEDIA_TYPE[media.media_type] ?? media.media_type),
      row('状态', MEDIA_STATUS[media.status] ?? media.status),
      row('创作者', media.creator),
      row('评分', media.rating ?? null),
      row('发行日期', media.release_date ? formatDateOnly(media.release_date) : null),
      row('分类', (media.genres ?? []).join('、')),
      row('标签', [...(media.tags ?? []), ...(media.personal_tags ?? [])].join('、')),
    ]),
  }
}

async function searchMedia(
  api: SearchApi,
  keyword: string,
  limit: number,
): Promise<ProviderResult> {
  const data = await api<MediaListResponse>(
    '/media' + queryString({ page: 1, page_size: limit, keyword }),
  )
  return {
    total: data.total ?? 0,
    items: (data.items ?? []).slice(0, limit).map((media) => mediaResult(media, 'media-', '文娱')),
  }
}

type MomentLite = {
  id: string
  content: string
  location?: string | null
  visibility?: 'login_required' | 'public'
  pinned?: boolean
  view_count?: number
  like_count?: number
  published_at?: string | null
  is_published?: boolean
}

function momentResult(
  moment: MomentLite,
  prefix: string,
  badge: string,
  target?: SearchResultItem['target'],
): SearchResultItem {
  const title = digest(moment.content, 40) || '动态'
  const excerpt =
    moment.content.length > title.length
      ? digest(moment.content, 120)
      : [moment.location, '动态'].filter(Boolean).join(' · ')
  return {
    id: prefix + moment.id,
    title,
    excerpt,
    badge,
    details: compact([
      row(
        '可见性',
        moment.visibility === 'login_required' ? '登录可见' : moment.visibility ? '公开' : null,
      ),
      moment.pinned ? row('置顶', '是') : null,
      moment.is_published === undefined
        ? null
        : row('发布状态', moment.is_published ? '已发布' : '未发布'),
      row('位置', moment.location),
      row('发布时间', moment.published_at ? formatDateTime(moment.published_at) : null),
      row('浏览量', moment.view_count),
      row('点赞数', moment.like_count),
    ]),
    target,
  }
}

async function searchMyMoments(
  api: SearchApi,
  keyword: string,
  limit: number,
): Promise<ProviderResult> {
  const data = await api<MomentListResponse<UserMoment>>(
    '/moments/my/list' + queryString({ page: 1, page_size: limit, is_deleted: 'false', keyword }),
  )
  const items = (data.items ?? [])
    .slice(0, limit)
    .map((moment) =>
      momentResult(
        moment,
        'moment-',
        '动态',
        moment.is_published ? { type: 'moment' as const, id: moment.id } : undefined,
      ),
    )
  return { total: data.total ?? items.length, items }
}

async function searchMaterials(
  api: SearchApi,
  keyword: string,
  limit: number,
): Promise<ProviderResult> {
  const data = await api<MaterialListResponse>(
    '/materials' + queryString({ page: 1, page_size: limit, keyword, is_deleted: 'false' }),
  )
  const items: SearchResultItem[] = (data.items ?? []).slice(0, limit).map((material) => ({
    id: 'material-' + material.id,
    title: material.title || digest(material.content_text || material.note, 40) || '未命名资料',
    excerpt: digest(material.content_text || material.note || (material.tags ?? []).join(' '), 100),
    badge: '资料',
    details: compact([
      row('类型', MATERIAL_TYPE[material.type] ?? material.type),
      row('状态', MATERIAL_STATUS[material.status] ?? material.status),
      row('标签', (material.tags ?? []).join('、')),
      row('更新时间', formatDateTime(material.updated_at)),
    ]),
  }))
  return { total: data.total ?? items.length, items }
}

async function searchBills(
  api: SearchApi,
  keyword: string,
  limit: number,
): Promise<ProviderResult> {
  const data = await api<BillRecordListResponse>(
    '/bills/records' + queryString({ page: 1, page_size: limit, keyword }),
  )
  const items: SearchResultItem[] = (data.items ?? []).slice(0, limit).map((record) => ({
    id: 'bill-' + record.id,
    title: record.merchant || record.note || record.category?.name || '账单记录',
    excerpt: digest(
      [
        BILL_TYPE[record.type] ?? record.type,
        formatBillMoney(record.amount_cent),
        record.occurred_at?.slice(0, 10),
        record.note,
      ]
        .filter(Boolean)
        .join(' · '),
      100,
    ),
    badge: '账单',
    details: compact([
      row('类型', BILL_TYPE[record.type] ?? record.type),
      row('金额', formatBillMoney(record.amount_cent)),
      row('发生时间', formatDateTime(record.occurred_at)),
      row('账户', record.account?.name),
      row('分类', record.category?.name),
      row('商户', record.merchant),
      row('备注', record.note),
    ]),
  }))
  return { total: data.total ?? items.length, items }
}

async function searchComments(
  api: SearchApi,
  keyword: string,
  limit: number,
): Promise<ProviderResult> {
  const data = await api<CommentListResponse>(
    '/comments/admin' +
      queryString({
        page: 1,
        page_size: limit,
        search: keyword,
        sort_by: 'created_at',
        sort_order: 'desc',
      }),
  )
  const items: SearchResultItem[] = (data.items ?? []).slice(0, limit).map((comment) => ({
    id: 'comment-' + comment.id,
    title: (comment.nickname || '匿名') + '：' + (digest(comment.content, 36) || '空评论'),
    excerpt: digest(
      [comment.target_title || comment.target_path, comment.content].filter(Boolean).join(' · '),
      100,
    ),
    badge: '评论',
    details: compact([
      row('状态', COMMENT_STATUS[comment.status] ?? comment.status),
      comment.is_admin ? row('身份', '站长') : null,
      row('目标标题', comment.target_title),
      row('目标路径', comment.target_path),
      row('评论时间', formatDateTime(comment.created_at)),
    ]),
  }))
  return { total: data.total ?? items.length, items }
}

type AdminAnnouncement = AnnouncementRecord & { is_active?: boolean; updated_at?: string }
type AdminAnnouncementList = { items: AdminAnnouncement[]; total: number }

async function searchAnnouncements(
  api: SearchApi,
  keyword: string,
  limit: number,
): Promise<ProviderResult> {
  const data = await api<AdminAnnouncementList>(
    '/announcements' +
      queryString({
        page: 1,
        page_size: limit,
        is_deleted: 'false',
        search: keyword,
        sort_by: 'created_at',
        sort_order: 'desc',
      }),
  )
  const items: SearchResultItem[] = (data.items ?? []).slice(0, limit).map((item) => ({
    id: 'announcement-' + item.id,
    title: item.title || '未命名公告',
    excerpt: digest(item.content, 100),
    badge: '公告',
    details: compact([
      row('状态', item.is_active === false ? '未生效' : '生效中'),
      row('创建时间', formatDateTime(item.created_at)),
      row('更新时间', item.updated_at ? formatDateTime(item.updated_at) : null),
    ]),
  }))
  return { total: data.total ?? items.length, items }
}

async function searchFriendLinks(
  api: SearchApi,
  keyword: string,
  limit: number,
): Promise<ProviderResult> {
  const data = await api<FriendLinkListResponse>(
    '/friend-links' +
      queryString({ page: 1, page_size: limit, is_deleted: 'false', search: keyword }),
  )
  const items: SearchResultItem[] = (data.items ?? []).slice(0, limit).map((link) => {
    const url = safeUrl(link.url)
    return {
      id: 'friend-link-' + link.id,
      title: link.name,
      excerpt: digest([link.description, link.url].filter(Boolean).join(' · '), 100),
      badge: '友链',
      details: compact([
        row('状态', FRIEND_STATUS[link.status] ?? link.status),
        row('分类', link.category || '未分类'),
        row('链接', link.url),
        row('描述', link.description),
      ]),
      links: url ? [{ label: '打开友链', url }] : undefined,
    }
  })
  return { total: data.total ?? items.length, items }
}

async function searchScheduledTasks(
  api: SearchApi,
  keyword: string,
  limit: number,
): Promise<ProviderResult> {
  const list = await api<ScriptTask[]>('/scheduled-tasks')
  const matched = list.filter((task) => textMatches([task.name, task.script, task.cron], keyword))
  const items: SearchResultItem[] = matched.slice(0, limit).map((task) => ({
    id: 'task-' + task.id,
    title: task.name || '未命名任务',
    excerpt: digest(['Cron ' + task.cron, task.script].join(' · '), 100),
    badge: '定时任务',
    details: compact([
      row('状态', task.enabled ? '已启用' : '已停用'),
      row('运行时', task.runtime),
      row('Cron', task.cron),
      row('时区', task.timezone),
      row('下次运行', task.next_run_at ? formatDateTime(task.next_run_at) : null),
      row('环境变量', (task.environment_keys ?? []).join('、')),
    ]),
  }))
  return { total: matched.length, items }
}

async function searchVisitors(
  api: SearchApi,
  keyword: string,
  limit: number,
): Promise<ProviderResult> {
  const data = await api<VisitorListResponse>(
    '/stats/visitors' +
      queryString({
        page: 1,
        page_size: limit,
        keyword,
        sort_by: 'last_visited_at',
        sort_order: 'desc',
      }),
  )
  const records: VisitorRecord[] = data.items ?? []
  const items: SearchResultItem[] = records.slice(0, limit).map((record) => ({
    id: 'visitor-' + record.id,
    title: record.ip || '未知 IP',
    excerpt: digest(
      [record.path, record.user_agent || '未知设备', record.visit_count + ' 次访问'].join(' · '),
      100,
    ),
    badge: '访客',
    details: compact([
      row('访问路径', record.path),
      row('浏览器标识', record.user_agent),
      row('访问次数', record.visit_count),
      row('首次访问', formatDateTime(record.first_visited_at)),
      row('最近访问', formatDateTime(record.last_visited_at)),
    ]),
  }))
  return { total: data.total ?? items.length, items }
}

async function searchPublicArticles(
  api: SearchApi,
  keyword: string,
  limit: number,
): Promise<ProviderResult> {
  const data = await api<ArticleListResponse>(
    '/articles' + queryString({ page: 1, page_size: limit, search: keyword }),
  )
  const items: SearchResultItem[] = (data.items ?? []).slice(0, limit).map((article) => ({
    id: 'public-article-' + article.id,
    title: article.title || '未命名文章',
    excerpt: digest(article.excerpt || article.content, 110),
    badge: '文章',
    details: compact([
      row('分类', article.category?.name),
      row('标签', (article.tags ?? []).map((tag) => tag.name).join('、')),
      row('发布日期', article.published_at ? formatDateTime(article.published_at) : null),
      row('浏览量', article.view_count),
    ]),
    target: article.slug ? { type: 'article' as const, slug: article.slug } : undefined,
  }))
  return { total: data.total ?? items.length, items }
}

async function searchPublicMoments(
  api: SearchApi,
  keyword: string,
  limit: number,
): Promise<ProviderResult> {
  const data = await api<FeedListResponse>(
    '/feed' + queryString({ page: 1, page_size: limit, search: keyword, type: 'moment' }),
  )
  const items: SearchResultItem[] = []
  for (const item of data.items ?? []) {
    if (item.type !== 'moment' || !item.moment) continue
    items.push(
      momentResult(item.moment, 'public-moment-', '动态', {
        type: 'moment',
        id: item.moment.id,
      }),
    )
  }
  return { total: data.total ?? items.length, items: items.slice(0, limit) }
}

async function searchPublicMedia(
  api: SearchApi,
  keyword: string,
  limit: number,
): Promise<ProviderResult> {
  const data = await api<MediaListResponse>(
    '/media/public' + queryString({ page: 1, page_size: limit, keyword }),
  )
  return {
    total: data.total ?? 0,
    items: (data.items ?? [])
      .slice(0, limit)
      .map((media) => mediaResult(media, 'public-media-', '已阅')),
  }
}

async function searchCategories(
  api: SearchApi,
  keyword: string,
  limit: number,
): Promise<ProviderResult> {
  const list = await api<CategoryRecord[]>('/categories')
  const matched = list.filter((category) => textMatches([category.name, category.slug], keyword))
  const items: SearchResultItem[] = matched.slice(0, limit).map((category) => ({
    id: 'category-' + category.id,
    title: category.name,
    excerpt: (category.article_count ?? 0) + ' 篇文章 · 分类',
    badge: '分类',
    details: compact([row('标识', category.slug), row('文章数', category.article_count)]),
  }))
  return { total: matched.length, items }
}

async function searchTags(api: SearchApi, keyword: string, limit: number): Promise<ProviderResult> {
  const list = await api<TagRecord[]>('/tags')
  const matched = list.filter((tag) => textMatches([tag.name, tag.slug], keyword))
  const items: SearchResultItem[] = matched.slice(0, limit).map((tag) => ({
    id: 'tag-' + tag.id,
    title: '#' + tag.name,
    excerpt: '标签',
    badge: '标签',
    details: compact([row('标识', tag.slug)]),
  }))
  return { total: matched.length, items }
}

async function searchSeries(
  api: SearchApi,
  keyword: string,
  limit: number,
): Promise<ProviderResult> {
  const list = await api<ArticleMetaRecord[]>('/articles/all-meta')
  const counts = new Map<string, number>()
  const titles = new Map<string, string[]>()
  for (const article of list) {
    const name = (article.series || '').trim()
    if (!name) continue
    counts.set(name, (counts.get(name) ?? 0) + 1)
    const bucket = titles.get(name)
    if (bucket) bucket.push(article.title)
    else titles.set(name, [article.title])
  }
  const matched = Array.from(counts.entries())
    .filter(([name]) => textMatches([name], keyword))
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'zh-CN'))
  const items: SearchResultItem[] = matched.slice(0, limit).map((series) => ({
    id: 'series-' + series.name,
    title: series.name,
    excerpt: series.count + ' 篇文章 · 系列',
    badge: '系列',
    details: compact([
      row('文章数', series.count),
      row('包含文章', (titles.get(series.name) ?? []).slice(0, 8).join('、')),
    ]),
  }))
  return { total: matched.length, items }
}

type PublicFriendLink = {
  id: string
  name: string
  url: string
  description?: string | null
  category?: string | null
}

async function searchPublicFriends(
  api: SearchApi,
  keyword: string,
  limit: number,
): Promise<ProviderResult> {
  const list = await api<PublicFriendLink[]>('/friend-links/public')
  const matched = list.filter((link) =>
    textMatches([link.name, link.url, link.description || '', link.category || ''], keyword),
  )
  const items: SearchResultItem[] = matched.slice(0, limit).map((link) => ({
    id: 'public-friend-' + link.id,
    title: link.name,
    excerpt: link.description || link.url,
    badge: '友链',
    details: compact([
      row('分类', link.category),
      row('链接', link.url),
      row('描述', link.description),
    ]),
    href: safeUrl(link.url),
  }))
  return { total: matched.length, items }
}

async function searchPublicAnnouncements(
  api: SearchApi,
  keyword: string,
  limit: number,
): Promise<ProviderResult> {
  const list = await api<AnnouncementRecord[]>('/announcements/public' + queryString({ limit: 50 }))
  const matched = list.filter((item) => textMatches([item.title, item.content], keyword))
  const items: SearchResultItem[] = matched.slice(0, limit).map((item) => ({
    id: 'public-announcement-' + item.id,
    title: item.title,
    excerpt: digest(item.content, 110),
    badge: '公告',
    details: compact([row('发布时间', formatDateTime(item.created_at))]),
  }))
  return { total: matched.length, items }
}

async function searchProjects(
  api: SearchApi,
  keyword: string,
  limit: number,
): Promise<ProviderResult> {
  const { projects } = await 读取公开站点内容(api)
  const matched = projects.items.filter((project) =>
    textMatches([project.title, project.description, ...project.tags], keyword),
  )
  const items: SearchResultItem[] = matched.slice(0, limit).map((project) => ({
    id: 'project-' + project.id,
    title: project.title,
    excerpt: digest(project.description, 110),
    badge: '项目',
    details: compact([
      row(
        '状态',
        project.status ? (项目状态标签[project.status] ?? project.status) : null,
      ),
      row('发布日期', project.published),
      row('标签', (project.tags ?? []).join('、')),
    ]),
    links: (project.link ?? []).map((link) => ({ label: link.label, url: link.url })),
  }))
  return { total: matched.length, items }
}

async function searchBookmarks(
  api: SearchApi,
  keyword: string,
  limit: number,
): Promise<ProviderResult> {
  const { bookmarks } = await 读取公开站点内容(api)
  const entries = bookmarks.groups
    .filter((group) => group.enabled !== false)
    .flatMap((group) =>
      group.items
        .filter((item) => item.enabled !== false)
        .map((item) => ({ ...item, groupName: group.name })),
    )
  const matched = entries.filter((item) =>
    textMatches([item.title, item.desc || '', item.url, linkHost(item.url)], keyword),
  )
  const items: SearchResultItem[] = matched.slice(0, limit).map((item) => ({
    id: 'booknav-' + item.url,
    title: item.title,
    excerpt: [item.groupName, item.desc || linkHost(item.url)].filter(Boolean).join(' · '),
    badge: '书签',
    details: compact([row('分组', item.groupName), row('链接', item.url), row('描述', item.desc)]),
    href: safeUrl(item.url),
  }))
  return { total: matched.length, items }
}

async function searchAbout(
  api: SearchApi,
  keyword: string,
  limit: number,
): Promise<ProviderResult> {
  const profile = await api<OwnerProfile | null>('/users/owner')
  if (!profile) return { total: 0, items: [] }
  // 登录用户名不参与前台展示与搜索，只匹配站点的“关于我”内容。
  const matched = textMatches(['关于我', profile.about || ''], keyword)
  if (!matched) return { total: 0, items: [] }
  const items: SearchResultItem[] = [
    {
      id: 'about-me',
      title: '关于我',
      excerpt: digest(profile.about, 110) || '关于我',
      badge: '页面',
      details: compact([
        row('作者', getSiteAuthor()),
        row('创建时间', profile.created_at ? formatDateTime(profile.created_at) : null),
      ]),
    },
  ].slice(0, limit)
  return { total: 1, items }
}

const providers: SearchProvider[] = [
  {
    id: 'blog',
    label: '博客管理',
    scope: 'admin',
    webPath: '/admin/articles',
    run: searchBlogManage,
  },
  {
    id: 'articles',
    label: '文章管理',
    scope: 'admin',
    webPath: '/admin/articles',
    run: searchMyArticles,
  },
  { id: 'todos', label: '待办事项', scope: 'admin', webPath: '/admin/todos', run: searchTodos },
  { id: 'files', label: '文件管理', scope: 'admin', webPath: '/admin/files', run: searchFiles },
  { id: 'media', label: '作品推荐', scope: 'admin', webPath: '/admin/media', run: searchMedia },
  {
    id: 'moments',
    label: '动态管理',
    scope: 'admin',
    webPath: '/admin/moments',
    run: searchMyMoments,
  },
  {
    id: 'materials',
    label: '资料库',
    scope: 'admin',
    webPath: '/admin/materials',
    run: searchMaterials,
  },
  { id: 'bills', label: '账单管理', scope: 'admin', webPath: '/admin/bills', run: searchBills },
  {
    id: 'comments',
    label: '评论管理',
    scope: 'admin',
    webPath: '/admin/comments',
    run: searchComments,
  },
  {
    id: 'announcements',
    label: '公告管理',
    scope: 'admin',
    webPath: '/admin/announcements',
    run: searchAnnouncements,
  },
  {
    id: 'friends',
    label: '友链管理',
    scope: 'admin',
    webPath: '/admin/friend-links',
    run: searchFriendLinks,
  },
  {
    id: 'scheduled-tasks',
    label: '定时任务',
    scope: 'admin',
    webPath: '/admin/scheduled-tasks',
    run: searchScheduledTasks,
  },
  {
    id: 'visitors',
    label: '访问记录',
    scope: 'admin',
    webPath: '/admin/stats/visitors',
    run: searchVisitors,
  },
  { id: 'public-articles', label: '文章', scope: 'public', run: searchPublicArticles },
  { id: 'public-moments', label: '动态', scope: 'public', run: searchPublicMoments },
  { id: 'public-media', label: '已阅', scope: 'public', run: searchPublicMedia },
  { id: 'categories', label: '分类', scope: 'public', run: searchCategories },
  { id: 'tags', label: '标签', scope: 'public', run: searchTags },
  { id: 'series', label: '系列', scope: 'public', run: searchSeries },
  { id: 'public-friends', label: '友链', scope: 'public', run: searchPublicFriends },
  { id: 'public-announcements', label: '公告', scope: 'public', run: searchPublicAnnouncements },
  { id: 'projects', label: '项目', scope: 'public', run: searchProjects },
  { id: 'bookmarks', label: '书签', scope: 'public', run: searchBookmarks },
  { id: 'about', label: '关于我', scope: 'public', run: searchAbout },
]

export const SEARCH_SOURCE_COUNT = providers.length

/** 并行执行全部来源；单个来源失败只记录下来，未登录则向上抛出由 useData 处理。 */
export async function runGlobalSearch(
  api: SearchApi,
  keyword: string,
  limit = 20,
): Promise<GlobalSearchResponse> {
  const term = keyword.trim()
  if (!term) return { groups: [], total: 0, failures: [] }
  const settled = await Promise.allSettled(
    providers.map((provider) => provider.run(api, term, limit)),
  )
  const groups: SearchGroup[] = []
  const failures: SearchFailure[] = []
  settled.forEach((result, index) => {
    const provider = providers[index]
    if (!provider) return
    if (result.status === 'rejected') {
      if (result.reason instanceof Unauthorized) throw result.reason
      failures.push({
        id: provider.id,
        label: provider.label,
        message: result.reason instanceof Error ? result.reason.message : '搜索失败',
      })
      return
    }
    if (result.value.total <= 0) return
    groups.push({
      id: provider.id,
      label: provider.label,
      scope: provider.scope,
      total: result.value.total,
      items: result.value.items.slice(0, limit),
      webPath: provider.webPath,
    })
  })
  return {
    groups,
    total: groups.reduce((sum, group) => sum + group.total, 0),
    failures,
  }
}
