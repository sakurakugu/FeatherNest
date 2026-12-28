/** 公告管理页与云端接口字段对齐的类型和查询参数构造。 */

export type AnnouncementRecord = {
  id: string
  title: string
  content: string
  is_active: boolean
  is_deleted: boolean
  deleted_at: string | null
  created_at: string
  updated_at: string
}

export type AnnouncementListResponse = {
  items: AnnouncementRecord[]
  total: number
  page: number
  page_size: number
  pages: number
  active_total: number
  inactive_total: number
  trash_total: number
}

export type AnnouncementTab = 'all' | 'active' | 'inactive'
export type AnnouncementContentState = 'all' | 'has' | 'empty'
export type AnnouncementSortField = 'created_at' | 'updated_at' | 'title' | 'deleted_at'

export const ANNOUNCEMENT_PAGE_SIZE = 20

/** 与云端「获取公告列表」保持相同的参数名与默认值。 */
export function announcementListPath(query: {
  page: number
  trash: boolean
  tab: AnnouncementTab
  search: string
  contentState: AnnouncementContentState
  sortBy: '' | AnnouncementSortField
  sortOrder: 'asc' | 'desc'
}): string {
  const parts = [
    'page=' + query.page,
    'page_size=' + ANNOUNCEMENT_PAGE_SIZE,
    'is_deleted=' + (query.trash ? 'true' : 'false'),
  ]
  if (!query.trash && query.tab !== 'all') {
    parts.push('is_active=' + (query.tab === 'active' ? 'true' : 'false'))
  }
  if (query.search) parts.push('search=' + encodeURIComponent(query.search))
  parts.push('content_state=' + query.contentState)
  parts.push('sort_by=' + (query.sortBy || (query.trash ? 'deleted_at' : 'created_at')))
  parts.push('sort_order=' + (query.sortBy ? query.sortOrder : 'desc'))
  return '/announcements?' + parts.join('&')
}

export function announcementSortOptions(trash: boolean): [AnnouncementSortField, string][] {
  return trash
    ? [
        ['deleted_at', '删除时间'],
        ['title', '公告标题'],
      ]
    : [
        ['created_at', '创建时间'],
        ['updated_at', '更新时间'],
        ['title', '公告标题'],
      ]
}
