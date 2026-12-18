import { slug as slugify } from 'github-slugger'

/** 渲染 Wiki Link 所需的最小文章信息，ArticleMetaRecord 可直接传入。 */
export interface WikiLink文章 {
  slug: string
  title: string
  excerpt?: string | null
  cover_url?: string | null
  published_at?: string | null
  category?: { name: string } | null
  tags?: readonly { name: string }[]
}

export interface WikiLink解析值 {
  destination: string
  alias: string
  slug: string
  heading: string
}

export interface WikiLink解析结果 extends WikiLink解析值 {
  text: string
  href: string
  article: WikiLink文章 | null
}

const Markdown扩展名正则 = /\.(?:md|markdown)$/i

/** 规范化 Obsidian 风格的链接目标：去掉首尾斜杠、`./` 前缀和 Markdown 扩展名。 */
export function 规范化WikiLink目标(value: string): string {
  const normalized = value.trim().replaceAll('\\', '/').replace(/^\.?\//, '')
  const withoutSuffix = normalized.replace(Markdown扩展名正则, '').replace(/\/+$/, '')
  if (!withoutSuffix) {
    return ''
  }
  const segments = withoutSuffix.split('/')
  if (segments.some((segment) => !segment || segment === '.' || segment === '..')) {
    return ''
  }
  return segments.join('/')
}

/** 拆分 `[[目标#标题|别名]]` 的值；无法识别时返回 null。 */
export function 解析WikiLink值(value: string): WikiLink解析值 | null {
  const aliasSeparator = value.indexOf('|')
  const destination = (aliasSeparator === -1 ? value : value.slice(0, aliasSeparator)).trim()
  const alias = aliasSeparator === -1 ? '' : value.slice(aliasSeparator + 1).trim()
  if (!destination) {
    return null
  }

  const headingSeparator = destination.indexOf('#')
  const pageName = headingSeparator === -1 ? destination : destination.slice(0, headingSeparator).trim()
  const heading = headingSeparator === -1 ? '' : destination.slice(headingSeparator + 1).trim()
  const slug = pageName ? 规范化WikiLink目标(pageName) : ''
  if ((pageName && !slug) || (!slug && !heading)) {
    return null
  }
  return { destination, alias, slug, heading }
}

function 取slugs末段(slug: string): string {
  return slug.split('/').filter(Boolean).at(-1) ?? ''
}

/**
 * 查找 Wiki Link 指向的文章。
 * 优先精确匹配文章 slug（不区分大小写），其次在未写目录时匹配唯一末段，
 * 以兼容 Obsidian「尽可能简短的形式」。末段重名时返回 null 并给出提示。
 */
export function 查找WikiLink文章(
  articles: readonly WikiLink文章[],
  target: string,
): WikiLink文章 | null {
  if (!target) {
    return null
  }
  const lowerTarget = target.toLowerCase()
  const exact =
    articles.find((article) => article.slug === target)
    ?? articles.find((article) => article.slug.toLowerCase() === lowerTarget)
  if (exact) {
    return exact
  }
  if (target.includes('/')) {
    return null
  }

  const matches = articles.filter((article) => 取slugs末段(article.slug).toLowerCase() === lowerTarget)
  if (matches.length > 1) {
    console.warn(
      `[Wiki Link] [[${target}]] 匹配到多篇同名文章，已跳过卡片解析：${matches.map((article) => article.slug).join('、')}`,
    )
    return null
  }
  return matches[0] ?? null
}

/** 解析链接显示文字；忽略 Obsidian 自动补上的、与链接目标相同的别名。 */
function 生成WikiLink显示文本(parsed: WikiLink解析值, article: WikiLink文章 | null): string {
  if (parsed.alias) {
    const 无意义别名集合 = new Set([
      parsed.destination,
      parsed.slug,
      取slugs末段(parsed.slug),
      article?.slug ?? '',
      article ? 取slugs末段(article.slug) : '',
    ])
    if (!无意义别名集合.has(parsed.alias)) {
      return parsed.alias
    }
  }

  if (parsed.slug) {
    const pageText =
      article?.title || parsed.slug.replace(Markdown扩展名正则, '') || parsed.destination.replace(Markdown扩展名正则, '')
    return parsed.heading ? `${pageText}#${parsed.heading}` : pageText
  }
  return parsed.heading
}

/** 解析 Wiki Link，生成链接文字、站内地址以及卡片所需的文章信息。 */
export function 解析WikiLink(
  value: string,
  articles: readonly WikiLink文章[],
): WikiLink解析结果 | null {
  const parsed = 解析WikiLink值(value)
  if (!parsed) {
    return null
  }
  const article = parsed.slug ? 查找WikiLink文章(articles, parsed.slug) : null
  const text = 生成WikiLink显示文本(parsed, article)
  const slugPart = parsed.slug ? `/blog/${encodeURIComponent(article?.slug ?? parsed.slug)}` : ''
  const headingId = parsed.heading ? slugify(parsed.heading) : ''
  return {
    ...parsed,
    article,
    text,
    href: `${slugPart}${headingId ? `#${headingId}` : ''}`,
  }
}
