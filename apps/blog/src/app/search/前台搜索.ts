import { 获取公开公告 } from '@feathernest/domain/system'
import { 获取分类列表, 获取所有文章元数据, 获取文章列表, 获取标签列表 } from '@feathernest/module-articles'
import { fetchFeedList } from '@feathernest/module-blog/feed'
import { 获取公开友链 } from '@feathernest/module-blog/friend-links/api'
import type { FriendLinkRecord } from '@feathernest/module-blog/friend-links/types'
import { 获取站点内容, 获取站点主人资料, type 站点内容 } from '@feathernest/module-blog'
import { 按系列分组文章 } from '@feathernest/module-blog/utils/系列'
import { 获取公开文娱列表 } from '@feathernest/module-media'
import {
  合并分组预览项,
  生成摘要,
  获取链接域名,
  type 搜索分组,
  type 搜索结果项,
  type 搜索响应,
} from './types'

type 搜索提供者 = (关键词: string, 数量: number) => Promise<搜索分组>

let 友链缓存: { 时间: number; 数据: Promise<FriendLinkRecord[]> } | null = null

function 加载公开友链(): Promise<FriendLinkRecord[]> {
  const now = Date.now()
  if (友链缓存 && now - 友链缓存.时间 < 60_000) {
    return 友链缓存.数据
  }
  const 数据 = 获取公开友链().catch((error) => {
    友链缓存 = null
    throw error
  })
  友链缓存 = { 时间: now, 数据 }
  return 数据
}

let 站点内容缓存: { 时间: number; 数据: Promise<站点内容> } | null = null

/** 站点运营内容短时缓存，避免搜索书签与项目时重复请求。 */
function 加载站点内容(): Promise<站点内容> {
  const now = Date.now()
  if (站点内容缓存 && now - 站点内容缓存.时间 < 60_000) {
    return 站点内容缓存.数据
  }
  const 数据 = 获取站点内容().catch((error) => {
    站点内容缓存 = null
    throw error
  })
  站点内容缓存 = { 时间: now, 数据 }
  return 数据
}

function 关键词匹配(文本列表: Array<string | null | undefined>, 查询: string): boolean {
  return 文本列表.join(' ').toLowerCase().includes(查询)
}

async function 搜索文章(关键词: string, 数量: number): Promise<搜索分组> {
  const data = await 获取文章列表(1, {
    search: 关键词,
    page_size: 数量,
  })
  const items: 搜索结果项[] = data.items.slice(0, 数量).map((article) => ({
    id: `article-${article.id}`,
    title: article.title,
    excerpt: 生成摘要(article.excerpt || article.content, 110),
    badge: '文章',
    to: { path: `/blog/${article.slug}` },
  }))
  return { id: 'articles', label: '文章', total: data.total, items }
}

async function 搜索动态(关键词: string, 数量: number): Promise<搜索分组> {
  const data = await fetchFeedList(1, {
    search: 关键词,
    type: 'moment',
    page_size: 数量,
  })
  const items: 搜索结果项[] = []
  for (const item of data.items) {
    if (item.type !== 'moment' || !item.moment) continue
    const 内容 = item.moment.content
    const 标题 = 生成摘要(内容, 40) || '动态'
    const 摘要 = 内容.length > 标题.length
      ? 生成摘要(内容, 120)
      : [item.moment.location, '动态'].filter(Boolean).join(' · ')
    items.push({
      id: `moment-${item.moment.id}`,
      title: 标题,
      excerpt: 摘要,
      badge: '动态',
      to: { path: `/moments/${item.moment.id}` },
    })
  }
  return { id: 'moments', label: '动态', total: data.total, items: items.slice(0, 数量) }
}

async function 搜索文娱(关键词: string, 数量: number): Promise<搜索分组> {
  const data = await 获取公开文娱列表({
    keyword: 关键词,
    page: 1,
    page_size: 数量,
  })
  const items: 搜索结果项[] = data.items.slice(0, 数量).map((media) => ({
    id: `media-${media.id}`,
    title: media.title,
    excerpt: 生成摘要(
      [media.creator, media.summary || media.description].filter(Boolean).join(' · '),
      110,
    ),
    badge: '已阅',
    to: { path: '/media', query: { search: 关键词, item: media.id } },
  }))
  return { id: 'media', label: '已阅', total: data.total, items }
}

async function 搜索分类(关键词: string, 数量: number): Promise<搜索分组> {
  const 查询 = 关键词.toLowerCase()
  const 分类列表 = await 获取分类列表()
  const 匹配 = 分类列表.filter((category) => (
    关键词匹配([category.name, category.slug], 查询)
  ))
  const items: 搜索结果项[] = 匹配.slice(0, 数量).map((category) => ({
    id: `category-${category.id}`,
    title: category.name,
    excerpt: `${category.article_count || 0} 篇文章 · 分类`,
    badge: '分类',
    to: { path: '/categories', query: { search: 关键词 } },
  }))
  return { id: 'categories', label: '分类', total: 匹配.length, items }
}

async function 搜索标签(关键词: string, 数量: number): Promise<搜索分组> {
  const 查询 = 关键词.toLowerCase()
  const 标签列表 = await 获取标签列表()
  const 匹配 = 标签列表.filter((tag) => (
    关键词匹配([tag.name, tag.slug], 查询)
  ))
  const items: 搜索结果项[] = 匹配.slice(0, 数量).map((tag) => ({
    id: `tag-${tag.id}`,
    title: `#${tag.name}`,
    excerpt: '标签',
    badge: '标签',
    to: { path: '/tags', query: { search: 关键词 } },
  }))
  return { id: 'tags', label: '标签', total: 匹配.length, items }
}

async function 搜索系列(关键词: string, 数量: number): Promise<搜索分组> {
  const 查询 = 关键词.toLowerCase()
  const 文章列表 = await 获取所有文章元数据()
  const 系列列表 = 按系列分组文章(文章列表).filter((series) => (
    关键词匹配([series.name], 查询)
  ))
  const items: 搜索结果项[] = 系列列表.slice(0, 数量).map((series) => ({
    id: `series-${series.name}`,
    title: series.name,
    excerpt: `${series.count} 篇文章 · 系列`,
    badge: '系列',
    to: { path: '/series', query: { search: 关键词 } },
  }))
  return { id: 'series', label: '系列', total: 系列列表.length, items }
}

async function 搜索书签(关键词: string, 数量: number): Promise<搜索分组> {
  const 查询 = 关键词.toLowerCase()
  const 站点 = await 加载站点内容()
  const 匹配 = 站点.bookmarks.groups
    .filter((group) => group.enabled !== false)
    .flatMap((group) =>
      group.items
        .filter((item) => item.enabled !== false)
        .map((item) => ({ ...item, groupName: group.name })),
    )
    .filter((item) => (
      关键词匹配([item.title, item.desc || '', item.url, 获取链接域名(item.url)], 查询)
    ))
  const items: 搜索结果项[] = 匹配.slice(0, 数量).map((item) => ({
    id: `booknav-${item.url}`,
    title: item.title,
    excerpt: [item.groupName, item.desc || 获取链接域名(item.url)].filter(Boolean).join(' · '),
    badge: '书签',
    href: item.url,
  }))
  return { id: 'booknav', label: '书签', total: 匹配.length, items }
}

async function 搜索项目(关键词: string, 数量: number): Promise<搜索分组> {
  const 查询 = 关键词.toLowerCase()
  const 站点 = await 加载站点内容()
  const 匹配 = 站点.projects.items.filter((项目) => (
    关键词匹配([项目.title, 项目.description, ...项目.tags], 查询)
  ))
  const items: 搜索结果项[] = 匹配.slice(0, 数量).map((项目) => ({
    id: `project-${项目.id}`,
    title: 项目.title,
    excerpt: 生成摘要(项目.description, 110),
    badge: '项目',
    to: { path: '/projects', query: { search: 关键词 }, hash: `#project-${项目.id}` },
  }))
  return { id: 'projects', label: '项目', total: 匹配.length, items }
}

async function 搜索友链(关键词: string, 数量: number): Promise<搜索分组> {
  const 友链列表 = await 加载公开友链()
  const 查询 = 关键词.toLowerCase()
  const 匹配 = 友链列表.filter((link) => (
    关键词匹配([link.name, link.url, link.description || '', link.category || ''], 查询)
  ))
  const items: 搜索结果项[] = 匹配.slice(0, 数量).map((link) => ({
    id: `friend-${link.id}`,
    title: link.name,
    excerpt: link.description || link.url,
    badge: '友链',
    href: link.url,
  }))
  return { id: 'friends', label: '友链', total: 匹配.length, items }
}

async function 搜索公告(关键词: string, 数量: number): Promise<搜索分组> {
  const 公告列表 = await 获取公开公告(50)
  const 查询 = 关键词.toLowerCase()
  const 匹配 = 公告列表.filter((item) => (
    关键词匹配([item.title, item.content], 查询)
  ))
  const items: 搜索结果项[] = 匹配.slice(0, 数量).map((item) => ({
    id: `announcement-${item.id}`,
    title: item.title,
    excerpt: 生成摘要(item.content, 110),
    badge: '公告',
    to: {
      path: '/announcements',
      query: { search: 关键词 },
      hash: `#announcement-${item.id}`,
    },
  }))
  return { id: 'announcements', label: '公告', total: 匹配.length, items }
}

async function 搜索关于我(关键词: string, 数量: number): Promise<搜索分组> {
  if (数量 <= 0) {
    return { id: 'about', label: '关于我', total: 0, items: [] }
  }
  const profile = await 获取站点主人资料()
  const 关于内容 = profile?.about || ''
  const 查询 = 关键词.toLowerCase()
  // 登录用户名不参与前台展示与搜索，这里只匹配页面标题和“关于我”正文。
  const 匹配 = 关键词匹配(['关于我', 关于内容], 查询)
  const items: 搜索结果项[] = 匹配
    ? [{
        id: 'about-me',
        title: '关于我',
        excerpt: 生成摘要(关于内容, 110) || '关于我',
        badge: '页面',
        to: { path: '/about' },
      }]
    : []
  return { id: 'about', label: '关于我', total: 匹配 ? 1 : 0, items }
}

const 搜索提供者列表: 搜索提供者[] = [
  搜索文章,
  搜索动态,
  搜索文娱,
  搜索分类,
  搜索标签,
  搜索系列,
  搜索友链,
  搜索公告,
  搜索项目,
  搜索书签,
  搜索关于我,
]

/**
 * 前台全局搜索：同时查询所有公开内容类型。
 * 未登录只返回公开内容；已登录时后端会按当前会话额外返回仅登录可见的文章和动态。
 */
export async function 执行前台搜索(关键词: string, 每组数量 = 5): Promise<搜索响应> {
  const 词 = 关键词.trim()
  if (!词) {
    return { groups: [], items: [], total: 0, moreTo: { path: '/search' } }
  }
  const 结果列表 = await Promise.allSettled(
    搜索提供者列表.map((提供者) => 提供者(词, 每组数量)),
  )
  const groups: 搜索分组[] = []
  结果列表.forEach((结果, index) => {
    if (结果.status === 'fulfilled') {
      if (结果.value.total > 0 && 结果.value.items.length > 0) groups.push(结果.value)
      return
    }
    console.warn('[前台搜索] 模块搜索失败', 搜索提供者列表[index]?.name, 结果.reason)
  })
  const total = groups.reduce((sum, group) => sum + group.total, 0)
  return {
    groups,
    items: 合并分组预览项(groups, 每组数量),
    total,
    moreTo: { path: '/search', query: { search: 词 } },
  }
}
