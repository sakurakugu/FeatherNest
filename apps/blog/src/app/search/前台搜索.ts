import { 获取公开公告 } from '@feathernest/domain/system'
import { 获取文章列表 } from '@feathernest/module-articles'
import { fetchFeedList } from '@feathernest/module-blog/feed'
import { 获取公开友链 } from '@feathernest/module-blog/friend-links/api'
import type { FriendLinkRecord } from '@feathernest/module-blog/friend-links/types'
import { 获取公开文娱列表 } from '@feathernest/module-media'
import type { RouteLocationNormalizedLoaded } from 'vue-router'
import { 书签导航配置 } from '../../modules/博客/data/booknavConfig'
import { 项目列表 } from '../../modules/博客/data/projectsConfig'
import { 生成摘要, 获取链接域名, type 搜索分组, type 搜索结果项, type 搜索响应 } from './types'

export type 博客搜索上下文 =
  | 'articles'
  | 'moments'
  | 'media'
  | 'booknav'
  | 'projects'
  | 'friends'
  | 'announcements'

/** 根据当前博客页面判断搜索范围：只搜索当前页面所属的内容类型 */
export function 解析博客搜索上下文(route: RouteLocationNormalizedLoaded): 博客搜索上下文 {
  const view = route.meta.blogView
  if (view === 'dynamic') return 'moments'
  if (view === 'media') return 'media'
  if (view === 'booknav') return 'booknav'
  if (view === 'projects') return 'projects'
  if (view === 'friends') return 'friends'
  if (view === 'announcements') return 'announcements'
  return 'articles'
}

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

async function 搜索文章(关键词: string, 数量: number): Promise<搜索分组> {
  const data = await 获取文章列表(1, {
    search: 关键词,
    page_size: 数量,
  })
  const items: 搜索结果项[] = data.items.slice(0, 数量).map((article) => ({
    id: `article-${article.id}`,
    title: article.title,
    excerpt: 生成摘要(article.excerpt || article.content, 110),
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
      to: { path: `/moments/${item.moment.id}` },
    })
  }
  return { id: 'moments', label: '动态', total: data.total, items }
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
    to: { path: '/media', query: { search: 关键词, item: media.id } },
  }))
  return { id: 'media', label: '文娱', total: data.total, items }
}

function 搜索书签(关键词: string, 数量: number): 搜索分组 {
  const 查询 = 关键词.toLowerCase()
  const 匹配 = 书签导航配置
    .flatMap((group) => group.items)
    .filter((item) => (
      [item.title, item.desc || '', item.url, 获取链接域名(item.url)]
        .join(' ')
        .toLowerCase()
        .includes(查询)
    ))
  const items: 搜索结果项[] = 匹配.slice(0, 数量).map((item) => ({
    id: `booknav-${item.url}`,
    title: item.title,
    excerpt: item.desc || 获取链接域名(item.url),
    href: item.url,
  }))
  return { id: 'booknav', label: '书签', total: 匹配.length, items }
}

function 搜索项目(关键词: string, 数量: number): 搜索分组 {
  const 查询 = 关键词.toLowerCase()
  const 匹配 = 项目列表.filter((项目) => (
    [项目.title, 项目.description, ...项目.tags]
      .join(' ')
      .toLowerCase()
      .includes(查询)
  ))
  const items: 搜索结果项[] = 匹配.slice(0, 数量).map((项目) => ({
    id: `project-${项目.id}`,
    title: 项目.title,
    excerpt: 生成摘要(项目.description, 110),
    to: { path: '/projects', query: { search: 关键词 }, hash: `#project-${项目.id}` },
  }))
  return { id: 'projects', label: '项目', total: 匹配.length, items }
}

async function 搜索友链(关键词: string, 数量: number): Promise<搜索分组> {
  const 友链列表 = await 加载公开友链()
  const 查询 = 关键词.toLowerCase()
  const 匹配 = 友链列表.filter((link) => (
    [link.name, link.url, link.description || '']
      .join(' ')
      .toLowerCase()
      .includes(查询)
  ))
  const items: 搜索结果项[] = 匹配.slice(0, 数量).map((link) => ({
    id: `friend-${link.id}`,
    title: link.name,
    excerpt: link.description || link.url,
    href: link.url,
  }))
  return { id: 'friends', label: '友链', total: 匹配.length, items }
}

async function 搜索公告(关键词: string, 数量: number): Promise<搜索分组> {
  const 公告列表 = await 获取公开公告(50)
  const 查询 = 关键词.toLowerCase()
  const 匹配 = 公告列表.filter((item) => (
    `${item.title} ${item.content}`.toLowerCase().includes(查询)
  ))
  const items: 搜索结果项[] = 匹配.slice(0, 数量).map((item) => ({
    id: `announcement-${item.id}`,
    title: item.title,
    excerpt: 生成摘要(item.content, 110),
    to: {
      path: '/announcements',
      query: { search: 关键词 },
      hash: `#announcement-${item.id}`,
    },
  }))
  return { id: 'announcements', label: '公告', total: 匹配.length, items }
}

export function 获取博客搜索更多目标(上下文: 博客搜索上下文, 关键词: string) {
  switch (上下文) {
    case 'moments':
      return { path: '/dynamic', query: { search: 关键词 } }
    case 'media':
      return { path: '/media', query: { search: 关键词 } }
    case 'booknav':
      return { path: '/booknav', query: { search: 关键词 } }
    case 'projects':
      return { path: '/projects', query: { search: 关键词 } }
    case 'friends':
      return { path: '/friends', query: { search: 关键词 } }
    case 'announcements':
      return { path: '/announcements', query: { search: 关键词 } }
    default:
      return { path: '/blog', query: { search: 关键词 } }
  }
}

/** 按当前博客页面范围搜索，返回预览结果与“查看更多”跳转目标 */
export async function 执行前台搜索(
  上下文: 博客搜索上下文,
  关键词: string,
  数量 = 5,
): Promise<搜索响应> {
  const 词 = 关键词.trim()
  let 分组: 搜索分组
  switch (上下文) {
    case 'moments':
      分组 = await 搜索动态(词, 数量)
      break
    case 'media':
      分组 = await 搜索文娱(词, 数量)
      break
    case 'booknav':
      分组 = 搜索书签(词, 数量)
      break
    case 'projects':
      分组 = 搜索项目(词, 数量)
      break
    case 'friends':
      分组 = await 搜索友链(词, 数量)
      break
    case 'announcements':
      分组 = await 搜索公告(词, 数量)
      break
    default:
      分组 = await 搜索文章(词, 数量)
      break
  }
  return {
    groups: [分组],
    items: 分组.items.slice(0, 数量),
    total: 分组.total,
    moreTo: 获取博客搜索更多目标(上下文, 词),
  }
}
