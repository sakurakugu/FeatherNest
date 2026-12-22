/** 文章作者名、转载来源字段中的 Markdown 风格链接。 */
export interface 文章署名链接 {
  /** 展示文本，支持 `[展示文本](链接)`。 */
  text: string
  /** 链接地址；没有可识别链接时为 null。 */
  href: string | null
}

/** 匹配单行 Markdown 行内链接，括号内地址允许包含常见的括号字符。 */
const 署名链接语法 = /^\[([^\]\n]+)\]\(([^\n]+)\)$/
const 署名搜索地址前缀 = 'https://www.bing.com/search?q='

/**
 * 规范化署名链接地址。
 * - http/https 链接原样返回；
 * - `@用户名` 作为关键词进行网页搜索（不假设所属平台）；
 * - 站内相对路径（以 / 开头）保留。
 */
export function 规范化文章署名链接地址(原地址: string): string | null {
  const 地址 = 原地址.trim()
  if (!地址) return null
  if (地址.startsWith('<') && 地址.endsWith('>')) {
    return 规范化文章署名链接地址(地址.slice(1, -1))
  }
  if (地址.startsWith('@')) {
    const 用户名 = 地址.slice(1).trim()
    if (!用户名 || /[\s/?#]/.test(用户名)) return null
    return `${署名搜索地址前缀}${encodeURIComponent(`@${用户名}`)}`
  }
  if (地址.startsWith('/') && !地址.startsWith('//')) return 地址
  try {
    const 解析 = new URL(地址)
    if ((解析.protocol === 'http:' || 解析.protocol === 'https:') && 解析.hostname) return 地址
  } catch {
    // 不是绝对地址时按普通文本处理
  }
  return null
}

/** 解析作者名或来源字段：`[展示文字](https://...)` / `[展示文字](@用户名)`。 */
export function 解析文章署名链接(原值: string | null | undefined): 文章署名链接 {
  const 文本 = 原值?.trim() || ''
  if (!文本) return { text: '', href: null }
  const 匹配 = 署名链接语法.exec(文本)
  if (匹配) {
    const 展示文字 = 匹配[1].trim()
    return { text: 展示文字 || 文本, href: 规范化文章署名链接地址(匹配[2].trim()) }
  }
  return { text: 文本, href: 规范化文章署名链接地址(文本) }
}
