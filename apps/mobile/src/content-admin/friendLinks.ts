/** 友链管理页的图标生成与查询参数辅助，图标规则与云端 friend-links/icon.ts 保持一致。 */

export function nameInitial(name: string): string {
  const words = name.trim().split(/\s+/)
  if (words.length > 1 && words.every((word) => /^[a-z]/i.test(word))) {
    return words
      .slice(0, 2)
      .map((word) => word[0])
      .join('')
      .toUpperCase()
  }
  return (Array.from(name.trim())[0] || '链').toUpperCase()
}

export function createCharacterIcon(character: string): string {
  const text = character.replace(/[&<>"']/g, (value) => `&#${value.charCodeAt(0)};`)
  const fontSize = Array.from(character).length > 1 ? 26 : 36
  const svg =
    '<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" viewBox="0 0 64 64" data-character="' +
    encodeURIComponent(character) +
    '"><rect width="64" height="64" rx="14" fill="#f0f2f5"/><text x="32" y="34" text-anchor="middle" dominant-baseline="middle" font-size="' +
    fontSize +
    '" fill="#777">' +
    text +
    '</text></svg>'
  return 'data:image/svg+xml,' + encodeURIComponent(svg)
}

/** 读取字符图标里保存的字符；不是字符图标时返回空字符串。 */
export function readCharacterIcon(url: string): string {
  if (!url.startsWith('data:image/svg+xml,')) return ''
  try {
    const svg = decodeURIComponent(url.slice('data:image/svg+xml,'.length))
    const match = svg.match(/data-character="([^"]*)"/)
    return match ? decodeURIComponent(match[1]!) : ''
  } catch {
    return ''
  }
}

export function faviconUrl(url: string): string {
  try {
    const website = new URL(url)
    return ['http:', 'https:'].includes(website.protocol)
      ? new URL('/favicon.ico', website.origin).href
      : ''
  } catch {
    return ''
  }
}

export const FRIEND_LINK_PAGE_SIZE = 30

/** 分类筛选中「全部」为空字符串，「未分类」用固定前缀表示。 */
export const UNCATEGORIZED_CATEGORY = 'none'
export function categoryFilterChoice(name: string): string {
  return 'c:' + name
}

export function friendLinkListPath(query: {
  page: number
  status: string
  trash: boolean
  search: string
  category: string
  exchange: string
  sortBy: string
  sortOrder: 'asc' | 'desc'
}): string {
  const parts = [
    'page=' + query.page,
    'page_size=' + FRIEND_LINK_PAGE_SIZE,
    'is_deleted=' + (query.trash ? 'true' : 'false'),
  ]
  if (query.status) parts.push('status=' + encodeURIComponent(query.status))
  if (query.search) parts.push('search=' + encodeURIComponent(query.search))
  if (query.category === UNCATEGORIZED_CATEGORY) parts.push('uncategorized=true')
  else if (query.category) parts.push('category=' + encodeURIComponent(query.category.slice(2)))
  if (query.exchange) {
    parts.push('is_auto_exchange=' + (query.exchange === 'auto' ? 'true' : 'false'))
  }
  if (query.sortBy) {
    parts.push('sort_by=' + query.sortBy, 'sort_order=' + query.sortOrder)
  }
  return '/friend-links?' + parts.join('&')
}
