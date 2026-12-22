export interface MomentImageRecord {
  id: string
  original_name: string
  url: string
  preview_url: string
  thumbnail_url: string | null
  size: number
  mime_type: string
  sort_order: number
  created_at: string
}

export interface MomentAuthor {
  id: string
  username: string
}

export type MomentVisibility = 'login_required' | 'public'

export interface MomentListItem {
  id: string
  content: string
  location: string | null
  visibility: MomentVisibility
  pinned: boolean
  images: MomentImageRecord[]
  view_count: number
  like_count: number
  liked: boolean
  published_at: string | null
  last_edited_at: string
  user?: MomentAuthor
}

export interface PublishedMoment extends MomentListItem {
  published_at: string
  user: MomentAuthor
}

export interface UserMoment extends MomentListItem {
  is_published: boolean
  is_deleted: boolean
  deleted_at: string | null
  created_at: string
  updated_at: string
}

export interface MomentDraft {
  id: string
  content: string
  location: string | null
  visibility: MomentVisibility
  pinned: boolean
  images: MomentImageRecord[]
  is_deleted: boolean
  deleted_at: string | null
  last_edited_at: string
  updated_at: string
}

export interface MomentListResponse<T extends MomentListItem> {
  items: T[]
  total: number
  page: number
  page_size: number
  pages: number
}

export interface MomentPayload {
  content: string
  location?: string | null
  pinned?: boolean
  visibility?: MomentVisibility
}

/** 动态管理页支持的排序字段。 */
export type MomentSortField =
  | 'published_at'
  | 'last_edited_at'
  | 'created_at'
  | 'view_count'
  | 'like_count'
  | 'pinned'
  | 'content'
  | 'word_count'
  | 'image_count'
  | 'deleted_at'
  | 'visibility'

/** 我的动态列表查询参数（管理页使用）。 */
export interface MyMomentQuery {
  keyword?: string
  hasImages?: boolean
  sortBy?: MomentSortField
  sortOrder?: 'asc' | 'desc'
}

export interface MomentLikeResult {
  like_count: number
  changed: boolean
  liked: boolean
}

export interface MomentViewResult {
  view_count: number
  changed: boolean
}
