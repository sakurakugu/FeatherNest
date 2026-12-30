/** 全站搜索的共享类型：分组、结果详情与失败信息。 */

export type SearchScope = 'admin' | 'public'

/** 可复用的手机端详情页目标。 */
export type SearchResultTarget = { type: 'article'; slug: string } | { type: 'moment'; id: string }

export type SearchResultLink = { label: string; url: string }

export type SearchDetailRow = { label: string; value: string }

export type SearchResultItem = {
  /** 在所属来源内唯一，用于列表 key。 */
  id: string
  title: string
  excerpt?: string
  badge?: string
  /** 点击后在详情摘要中补充展示的字段。 */
  details?: SearchDetailRow[]
  /** 点击结果时直接交给系统浏览器打开的外部链接。 */
  href?: string
  /** 详情摘要里可以打开的外链。 */
  links?: SearchResultLink[]
  /** 可复用的手机端详情页。 */
  target?: SearchResultTarget
}

export type SearchGroup = {
  id: string
  label: string
  scope: SearchScope
  total: number
  items: SearchResultItem[]
  /** 云端后台对应页面的路由路径，用于在浏览器继续筛选。 */
  webPath?: string
}

export type SearchFailure = { id: string; label: string; message: string }

export type GlobalSearchResponse = {
  groups: SearchGroup[]
  total: number
  failures: SearchFailure[]
}

export type GlobalSearchProps = {
  /** 初次打开时带入的关键词。 */
  initialKeyword?: string
  /** 初次打开时的范围筛选，默认全部。 */
  initialScope?: SearchScope | 'all'
  /** 嵌入首页时不再渲染外层滚动容器与搜索框。 */
  embedded?: boolean
  /** 由外层控制的搜索范围筛选。 */
  scope?: SearchScope | 'all'
  onScopeChange?: (scope: SearchScope | 'all') => void
  /** 复用首页的文章与动态详情跳转。 */
  onArticle?: (slug: string) => void
  onMoment?: (id: string) => void
}
