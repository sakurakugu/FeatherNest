// 公开博客信息流使用的本地类型，避免经由共享博客入口引入浏览器端依赖。
import type { ArticleAuthor, CategoryRecord, TagRecord } from '../../../../packages/modules/文章/src/types'
import type { MomentImageRecord } from '../../../../packages/modules/动态/src/types'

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