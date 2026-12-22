import type { RouteLocationNormalizedLoaded } from 'vue-router'

export const BLOG_VIEW_MODES = [
  'feed',
  'archive',
  'announcements',
  'friends',
  'about',
  'guestbook',
  'sponsor',
  'media',
  'gallery',
  'rss',
  'dynamic',
  'categories',
  'tags',
  'series',
  'booknav',
  'projects',
] as const

export type BlogViewMode = typeof BLOG_VIEW_MODES[number]
export type BlogSortMode = 'comprehensive' | 'latest' | 'hot'
export type BlogFeedType = 'all' | 'article' | 'moment'

const BLOG_ROUTE_NAME_BY_VIEW: Record<BlogViewMode, string> = {
  feed: 'BlogHome',
  archive: 'BlogArchive',
  announcements: 'BlogAnnouncements',
  friends: 'BlogFriends',
  about: 'BlogAbout',
  guestbook: 'BlogGuestbook',
  sponsor: 'BlogSponsor',
  media: 'BlogMedia',
  gallery: 'BlogGallery',
  rss: 'BlogRss',
  dynamic: 'BlogDynamic',
  categories: 'BlogCategories',
  tags: 'BlogTags',
  series: 'BlogSeries',
  booknav: 'BlogBooknav',
  projects: 'BlogProjects',
}

export interface BlogFeedQueryState {
  search: string
  category: string | null
  sort: BlogSortMode
  feedType: BlogFeedType
}

export function 是否为博客视图模式(value: unknown): value is BlogViewMode {
  return typeof value === 'string' && (BLOG_VIEW_MODES as readonly string[]).includes(value)
}

export function 解析博客视图模式(route: RouteLocationNormalizedLoaded): BlogViewMode {
  const routeView = route.meta.blogView
  if (是否为博客视图模式(routeView)) {
    return routeView
  }
  return 'feed'
}

export function 获取博客路由名称(view: BlogViewMode): string {
  return BLOG_ROUTE_NAME_BY_VIEW[view]
}

export function 构建博客Feed查询(state: BlogFeedQueryState): Record<string, string> | undefined {
  const query: Record<string, string> = {}

  if (state.search) {
    query.search = state.search
  }
  if (state.category) {
    query.category = state.category
  }
  if (state.sort !== 'comprehensive') {
    query.sort = state.sort
  }
  if (state.feedType !== 'all') {
    query.type = state.feedType
  }

  return Object.keys(query).length > 0 ? query : undefined
}

export function 解析博客Feed查询(route: RouteLocationNormalizedLoaded): BlogFeedQueryState {
  const search = typeof route.query.search === 'string' ? route.query.search : ''
  const category = typeof route.query.category === 'string' ? route.query.category : null
  const sort = route.query.sort === 'latest' || route.query.sort === 'hot'
    ? route.query.sort
    : 'comprehensive'
  const feedType: BlogFeedType = route.query.type === 'article' || route.query.type === 'moment'
    ? route.query.type
    : 'all'

  return {
    search,
    category,
    sort,
    feedType,
  }
}

export { 格式化阅读时间, 计算阅读时间 } from './utils/阅读时间'
