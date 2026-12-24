import type { RouteLocationRaw } from 'vue-router'

/** 搜索结果项：可跳转到站内路由，或打开外部链接 */
export interface 搜索结果项 {
  id: string
  title: string
  excerpt?: string
  badge?: string
  to?: RouteLocationRaw
  href?: string
}

/** 同一来源的分组结果 */
export interface 搜索分组 {
  id: string
  label: string
  total: number
  items: 搜索结果项[]
}

/** 一次搜索的完整返回 */
export interface 搜索响应 {
  groups: 搜索分组[]
  items: 搜索结果项[]
  total: number
  /** 点击“查看更多结果”后跳转的目标 */
  moreTo: RouteLocationRaw
}

/** 将任意文本压缩成适合展示的单行摘要 */
export function 生成摘要(text: string | null | undefined, maxLength = 100): string {
  const normalized = (text || '')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/[#>*`~]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  if (!normalized) return ''
  if (normalized.length <= maxLength) return normalized
  return `${normalized.slice(0, maxLength)}…`
}

/** 从多个分组中轮流取结果，生成顶栏下拉预览，避免只展示第一个分组 */
export function 合并分组预览项(groups: 搜索分组[], 数量: number): 搜索结果项[] {
  const 结果: 搜索结果项[] = []
  let 索引 = 0
  while (结果.length < 数量) {
    let 本轮有新增 = false
    for (const group of groups) {
      const item = group.items[索引]
      if (!item) continue
      结果.push(item)
      本轮有新增 = true
      if (结果.length >= 数量) break
    }
    if (!本轮有新增) break
    索引 += 1
  }
  return 结果
}

/** 获取链接域名，用于书签等只展示域名摘要的场景 */
export function 获取链接域名(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return url
  }
}
