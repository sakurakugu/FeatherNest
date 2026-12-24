import { 获取待办列表 } from '@feathernest/domain/todos'
import { 全部文章筛选值, 获取我的文章列表, type ArticleRecord } from '@feathernest/module-articles'
import { 获取账单记录 } from '@feathernest/module-bills'
import { 获取博客管理列表, type BlogManageItem } from '@feathernest/module-blog/publication'
import { 获取我的动态 } from '@feathernest/module-moments'
import { 搜索文件 } from '@feathernest/module-files'
import { 获取资料列表 } from '@feathernest/module-materials'
import { 获取文娱列表 } from '@feathernest/module-media'
import { 生成摘要, type 搜索分组, type 搜索结果项, type 搜索响应 } from '../../../../blog/src/app/search/types'
export type { 搜索分组, 搜索结果项, 搜索响应 } from '../../../../blog/src/app/search/types'
import { 获取公告列表, 获取评论管理列表, 获取访客访问列表 } from '../../modules/管理/api'
import { 获取脚本任务 } from '../../modules/管理/scheduled-tasks'
import { 获取友链列表 } from '../../modules/友链/api'

type 搜索提供者 = (关键词: string, 数量: number) => Promise<搜索分组>

function 字符串匹配关键词(文本列表: Array<string | null | undefined>, 关键词: string): boolean {
  const 查询 = 关键词.toLowerCase()
  return 文本列表.join(' ').toLowerCase().includes(查询)
}

async function 搜索博客文章(关键词: string, 数量: number): Promise<搜索分组> {
  const data = await 获取博客管理列表({
    page: 1,
    pageSize: 数量,
    search: 关键词,
  })
  const items: 搜索结果项[] = data.items.slice(0, 数量).map((item: BlogManageItem) => {
    const publication = item.publication
    const 状态 = !publication
      ? '尚未发布'
      : !publication.is_published
        ? '已撤下'
        : item.has_unpublished_changes
          ? '有未发布修改'
          : '已发布'
    const 摘要 = publication
      ? `${状态} · ${publication.word_count} 字 · ${publication.view_count} 次浏览`
      : 状态
    return {
      id: `blog-${item.id}`,
      title: publication?.title || item.title,
      excerpt: 生成摘要(摘要, 100),
      badge: '博客',
      to: { path: '/admin/articles', query: { edit: item.id } },
    }
  })
  return { id: 'blog', label: '博客管理', total: data.total, items }
}

async function 搜索我的文章(关键词: string, 数量: number): Promise<搜索分组> {
  const data = await 获取我的文章列表(
    1,
    数量,
    false,
    全部文章筛选值,
    undefined,
    关键词,
  )
  const 状态文案: Record<string, string> = {
    private: '私密',
    login_required: '登录可见',
    public: '公开',
  }
  const items: 搜索结果项[] = data.items.slice(0, 数量).map((article: ArticleRecord) => ({
    id: `article-${article.id}`,
    title: article.title || '未命名文章',
    excerpt: 生成摘要(
      `${状态文案[article.status] ?? article.status} · ${article.excerpt || article.content}`,
      100,
    ),
    badge: '文章',
    to: { path: '/admin/articles', query: { edit: article.id } },
  }))
  return { id: 'articles', label: '文章管理', total: data.total, items }
}

async function 搜索待办(关键词: string, 数量: number): Promise<搜索分组> {
  const 待办列表 = await 获取待办列表({})
  const 匹配 = 待办列表.filter((todo) => (
    字符串匹配关键词([todo.title, todo.description, ...(todo.tags ?? [])], 关键词)
  ))
  const items: 搜索结果项[] = 匹配.slice(0, 数量).map((todo) => ({
    id: `todo-${todo.id}`,
    title: todo.title || '未命名待办',
    excerpt: 生成摘要(
      [todo.status === 'done' ? '已完成' : '未完成', todo.description, ...(todo.tags ?? [])]
        .filter(Boolean)
        .join(' · '),
      100,
    ),
    badge: '待办',
    to: { path: '/admin/todos', query: { open: todo.id } },
  }))
  return { id: 'todos', label: '待办事项', total: 匹配.length, items }
}

async function 搜索文件资源(关键词: string, 数量: number): Promise<搜索分组> {
  const data = await 搜索文件(关键词)
  const 文件项: 搜索结果项[] = data.files.map((file) => ({
    id: `file-${file.id}`,
    title: file.original_name,
    excerpt: 生成摘要(
      [file.article_title, file.moment_title, file.media_title, file.path].filter(Boolean).join(' · '),
      100,
    ),
    badge: '文件',
    to: { path: '/admin/files', query: { search: 关键词 } },
  }))
  const 文件夹项: 搜索结果项[] = data.folders.map((folder) => ({
    id: `folder-${folder.id}`,
    title: folder.name,
    excerpt: 生成摘要(folder.path || '文件夹', 100),
    badge: '文件夹',
    to: { path: '/admin/files', query: { search: 关键词 } },
  }))
  const 全部 = [...文件项, ...文件夹项]
  return { id: 'files', label: '文件管理', total: 全部.length, items: 全部.slice(0, 数量) }
}

async function 搜索文娱作品(关键词: string, 数量: number): Promise<搜索分组> {
  const data = await 获取文娱列表({
    keyword: 关键词,
    page: 1,
    page_size: 数量,
  })
  const items: 搜索结果项[] = data.items.slice(0, 数量).map((media) => ({
    id: `media-${media.id}`,
    title: media.title,
    excerpt: 生成摘要(
      [media.creator, media.summary || media.description].filter(Boolean).join(' · '),
      100,
    ),
    badge: '文娱',
    to: { path: '/admin/media', query: { search: 关键词 } },
  }))
  return { id: 'media', label: '作品推荐', total: data.total, items }
}

async function 搜索动态(关键词: string, 数量: number): Promise<搜索分组> {
  const data = await 获取我的动态(1, 数量, false, { keyword: 关键词 })
  const items: 搜索结果项[] = data.items.slice(0, 数量).map((moment) => ({
    id: `moment-${moment.id}`,
    title: 生成摘要(moment.content, 40) || '动态',
    excerpt: 生成摘要(moment.content, 100),
    badge: '动态',
    to: { path: '/admin/moments', query: { search: 关键词 } },
  }))
  return { id: 'moments', label: '动态管理', total: data.total, items }
}

async function 搜索资料(关键词: string, 数量: number): Promise<搜索分组> {
  const data = await 获取资料列表({
    page: 1,
    page_size: 数量,
    keyword: 关键词,
  })
  const items: 搜索结果项[] = data.items.slice(0, 数量).map((material) => ({
    id: `material-${material.id}`,
    title: material.title || 生成摘要(material.content_text || material.note, 40) || '未命名资料',
    excerpt: 生成摘要(
      material.content_text || material.note || (material.tags ?? []).join(' '),
      100,
    ),
    badge: '资料',
    to: { path: '/admin/materials', query: { search: 关键词 } },
  }))
  return { id: 'materials', label: '资料库', total: data.total, items }
}

function 格式化金额(amountCent: number): string {
  return `¥${(Math.abs(amountCent) / 100).toFixed(2)}`
}

async function 搜索账单(关键词: string, 数量: number): Promise<搜索分组> {
  const data = await 获取账单记录({
    page: 1,
    page_size: 数量,
    keyword: 关键词,
  })
  const 类型文案: Record<string, string> = {
    expense: '支出',
    income: '收入',
    transfer: '转账',
  }
  const items: 搜索结果项[] = data.items.slice(0, 数量).map((record) => ({
    id: `bill-${record.id}`,
    title: record.merchant || record.note || record.category?.name || '账单记录',
    excerpt: 生成摘要(
      [
        类型文案[record.type] ?? record.type,
        格式化金额(record.amount_cent),
        record.occurred_at?.slice(0, 10),
        record.note,
      ]
        .filter(Boolean)
        .join(' · '),
      100,
    ),
    badge: '账单',
    to: { path: '/admin/bills', query: { search: 关键词 } },
  }))
  return { id: 'bills', label: '账单管理', total: data.total, items }
}

async function 搜索评论(关键词: string, 数量: number): Promise<搜索分组> {
  const data = await 获取评论管理列表({
    page: 1,
    pageSize: 数量,
    search: 关键词,
  })
  const items: 搜索结果项[] = data.items.slice(0, 数量).map((comment) => ({
    id: `comment-${comment.id}`,
    title: `${comment.nickname}：${生成摘要(comment.content, 36)}`,
    excerpt: 生成摘要(
      [comment.target_title || comment.target_path, comment.content].filter(Boolean).join(' · '),
      100,
    ),
    badge: '评论',
    to: { path: '/admin/comments', query: { search: 关键词 } },
  }))
  return { id: 'comments', label: '评论管理', total: data.total, items }
}

async function 搜索公告(关键词: string, 数量: number): Promise<搜索分组> {
  const data = await 获取公告列表({
    page: 1,
    pageSize: 数量,
    search: 关键词,
  })
  const items: 搜索结果项[] = data.items.slice(0, 数量).map((item) => ({
    id: `announcement-${item.id}`,
    title: item.title || '未命名公告',
    excerpt: 生成摘要(item.content, 100),
    badge: '公告',
    to: { path: '/admin/announcements', query: { search: 关键词 } },
  }))
  return { id: 'announcements', label: '公告管理', total: data.total, items }
}

async function 搜索友链(关键词: string, 数量: number): Promise<搜索分组> {
  const data = await 获取友链列表(1, 数量, { search: 关键词 })
  const items: 搜索结果项[] = data.items.slice(0, 数量).map((link) => ({
    id: `friend-link-${link.id}`,
    title: link.name,
    excerpt: 生成摘要([link.description, link.url].filter(Boolean).join(' · '), 100),
    badge: '友链',
    to: { path: '/admin/friend-links', query: { search: 关键词 } },
  }))
  return { id: 'friends', label: '友链管理', total: data.total, items }
}

async function 搜索定时任务(关键词: string, 数量: number): Promise<搜索分组> {
  const 任务列表 = await 获取脚本任务()
  const 匹配 = 任务列表.filter((task) => (
    字符串匹配关键词([task.name, task.script, task.cron], 关键词)
  ))
  const items: 搜索结果项[] = 匹配.slice(0, 数量).map((task) => ({
    id: `task-${task.id}`,
    title: task.name || '未命名任务',
    excerpt: 生成摘要([`Cron ${task.cron}`, task.script].join(' · '), 100),
    badge: '定时任务',
    to: { path: '/admin/scheduled-tasks', query: { search: 关键词 } },
  }))
  return { id: 'scheduled-tasks', label: '定时任务', total: 匹配.length, items }
}

async function 搜索访问记录(关键词: string, 数量: number): Promise<搜索分组> {
  const data = await 获取访客访问列表({
    page: 1,
    pageSize: 数量,
    keyword: 关键词,
  })
  const items: 搜索结果项[] = data.items.slice(0, 数量).map((record) => ({
    id: `visitor-${record.id}`,
    title: record.ip,
    excerpt: 生成摘要(
      [record.path, record.user_agent || '未知设备', `${record.visit_count} 次访问`].join(' · '),
      100,
    ),
    badge: '访客',
    to: { path: '/admin/stats/visitors', query: { search: 关键词 } },
  }))
  return { id: 'visitors', label: '访问记录', total: data.total, items }
}

const 搜索提供者列表: 搜索提供者[] = [
  搜索博客文章,
  搜索我的文章,
  搜索待办,
  搜索文件资源,
  搜索文娱作品,
  搜索动态,
  搜索资料,
  搜索账单,
  搜索评论,
  搜索公告,
  搜索友链,
  搜索定时任务,
  搜索访问记录,
]

/** 后台全局搜索：同时查询所有后台模块，单个模块失败不影响其他结果 */
export async function 执行后台搜索(关键词: string, 每组数量 = 5): Promise<搜索响应> {
  const 词 = 关键词.trim()
  if (!词) {
    return { groups: [], items: [], total: 0, moreTo: { path: '/admin/search' } }
  }
  const 结果列表 = await Promise.allSettled(
    搜索提供者列表.map((提供者) => 提供者(词, 每组数量)),
  )
  const groups: 搜索分组[] = []
  结果列表.forEach((结果, index) => {
    if (结果.status === 'fulfilled') {
      if (结果.value.total > 0) groups.push(结果.value)
      return
    }
    console.warn('[后台搜索] 模块搜索失败', 搜索提供者列表[index]?.name, 结果.reason)
  })
  const items = groups.flatMap((group) => group.items.slice(0, 每组数量)).slice(0, 每组数量)
  const total = groups.reduce((sum, group) => sum + group.total, 0)
  return {
    groups,
    items,
    total,
    moreTo: { path: '/admin/search', query: { search: 词 } },
  }
}
