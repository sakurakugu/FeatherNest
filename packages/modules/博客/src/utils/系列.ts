import { 获取文章显示日期, type ArticleMetaRecord } from '@feathernest/module-articles'

export interface 系列分组 {
  name: string
  count: number
  posts: ArticleMetaRecord[]
}

function 获取系列名称(article: ArticleMetaRecord): string {
  return (article.series || '').trim()
}

function 发布时间戳(article: ArticleMetaRecord): number {
  const 日期 = 获取文章显示日期(article)
  if (!日期) return 0
  const timestamp = Date.parse(日期)
  return Number.isNaN(timestamp) ? 0 : timestamp
}

/**
 * 系列内排序：按系列序号升序，未设置序号者排最后；再按发布日期降序、标题兜底。
 * 序号 0 是有效值，必须用 null / undefined 判断是否设置。
 */
export function 比较系列文章(a: ArticleMetaRecord, b: ArticleMetaRecord): number {
  const ao = a.series_order
  const bo = b.series_order
  const aSet = typeof ao === 'number' && Number.isFinite(ao)
  const bSet = typeof bo === 'number' && Number.isFinite(bo)
  if (aSet && bSet) {
    if (ao !== bo) return ao - bo
  } else if (aSet !== bSet) {
    return aSet ? -1 : 1
  }
  return (
    发布时间戳(b) - 发布时间戳(a) ||
    a.title.localeCompare(b.title, 'zh-CN')
  )
}

/** 按所属系列分组并按系列规模排序，供系列索引页和文章系列导航复用。 */
export function 按系列分组文章(articles: ArticleMetaRecord[]): 系列分组[] {
  const groupMap = new Map<string, ArticleMetaRecord[]>()
  for (const article of articles) {
    const name = 获取系列名称(article)
    if (!name) continue
    const posts = groupMap.get(name)
    if (posts) {
      posts.push(article)
    } else {
      groupMap.set(name, [article])
    }
  }

  const groups: 系列分组[] = []
  for (const [name, posts] of groupMap) {
    posts.sort(比较系列文章)
    groups.push({ name, count: posts.length, posts })
  }
  groups.sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'zh-CN'))
  return groups
}

/** 获取指定系列的文章列表，当前文章未设置系列时返回 null。 */
export function 获取系列文章列表(
  articles: ArticleMetaRecord[],
  seriesName: string | null | undefined,
): ArticleMetaRecord[] | null {
  const normalized = (seriesName || '').trim()
  if (!normalized) return null
  const posts = articles.filter((article) => 获取系列名称(article) === normalized)
  posts.sort(比较系列文章)
  return posts
}
