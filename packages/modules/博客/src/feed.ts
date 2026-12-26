import api from '@feathernest/api'
import type { MomentImageRecord } from '@feathernest/module-moments'
import type { ArticleAuthor, CategoryRecord, TagRecord } from '@feathernest/module-articles'

const DEFAULT_PAGE_SIZE = 10

export interface FeedArticleRecord {
  id: string
  title: string
  slug: string
  excerpt: string | null
  cover_url: string | null
  status: 'private' | 'login_required' | 'public'
  view_count: number
  like_count: number
  liked?: boolean
  word_count: number
  author: ArticleAuthor
  category: CategoryRecord | null
  tags: TagRecord[]
  published_at: string | null
  created_at: string
  article_created_at?: string | null
  last_edited_at: string
  pinned?: boolean
  author_name?: string | null
  source_url?: string | null
}

export interface FeedMomentAuthor {
  id: string
  username: string
}

export interface FeedMomentRecord {
  id: string
  content: string
  location: string | null
  visibility: 'login_required' | 'public'
  pinned: boolean
  images: MomentImageRecord[]
  view_count: number
  like_count: number
  liked: boolean
  published_at: string
  last_edited_at: string
  user: FeedMomentAuthor
}

export type FeedItemRecord =
  | {
    type: 'article'
    source_id: string
    published_at: string
    article: FeedArticleRecord
    moment?: never
  }
  | {
    type: 'moment'
    source_id: string
    published_at: string
    article?: never
    moment: FeedMomentRecord
  }

export interface FeedQuery {
  search?: string
  category?: string
  tag?: string
  type?: 'article' | 'moment'
  page_size?: number
}

export interface FeedListResponse {
  items: FeedItemRecord[]
  total: number
  page: number
  page_size: number
  pages: number
}

export async function fetchFeedList(page = 1, query: FeedQuery = {}): Promise<FeedListResponse> {
  const { data } = await api.get<FeedListResponse>('/feed', {
    params: {
      page,
      page_size: query.page_size ?? DEFAULT_PAGE_SIZE,
      ...query,
    },
  })
  return data
}

export async function 获取全部公开动态列表(): Promise<FeedMomentRecord[]> {
  const 全部: FeedMomentRecord[] = []
  let page = 1
  while (true) {
    const response = await fetchFeedList(page, { type: 'moment' })
    for (const item of response.items) {
      if (item.type === 'moment' && item.moment) {
        全部.push(item.moment)
      }
    }
    if (page >= response.pages || response.items.length === 0) break
    page += 1
  }
  return 全部
}
