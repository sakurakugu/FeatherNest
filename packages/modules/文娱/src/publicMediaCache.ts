import type { MediaListQuery, MediaListResponse } from './types'

/** 开发模式不读写任何缓存；只在 Vite 生产构建中启用。 */
const 生产环境启用缓存 = import.meta.env.PROD

/** 缓存在 30 秒内直接命中，不发起请求；过期后先显示缓存，再在后台刷新。 */
export const 公开文娱缓存新鲜时长 = 30_000
const 缓存最长保留时长 = 30 * 60_000
const 最多缓存条目 = 10
const 缓存前缀 = 'feathernest.media-public-cache.v1:'
const 缓存版本键 = 'feathernest.media-public-cache.version'

export interface 公开文娱列表缓存项 {
  保存时间: number
  数据版本: string
  数据: MediaListResponse
}

const 内存缓存 = new Map<string, 公开文娱列表缓存项>()

function 读取缓存版本(): string {
  if (typeof localStorage === 'undefined') {
    return ''
  }
  try {
    return localStorage.getItem(缓存版本键) ?? ''
  } catch {
    return ''
  }
}

/** 文娱写操作完成后调用，使生产环境中所有标签页里的公开列表缓存失效。 */
export function 标记公开文娱缓存失效(): void {
  if (!生产环境启用缓存) {
    return
  }
  内存缓存.clear()
  if (typeof localStorage === 'undefined') {
    return
  }
  try {
    localStorage.setItem(缓存版本键, String(Date.now()))
    if (typeof sessionStorage !== 'undefined') {
      for (const 键 of Object.keys(sessionStorage)) {
        if (键.startsWith(缓存前缀)) {
          sessionStorage.removeItem(键)
        }
      }
    }
  } catch {
    // 隐私模式或存储受限时，仅保留当前页面内存缓存失效。
  }
}

/** 只取会影响公开列表结果的筛选字段，字段顺序固定以避免缓存键抖动。 */
export function 构建公开文娱缓存键(query: MediaListQuery): string {
  const 条目 = Object.entries(query)
    .filter(([, value]) => value !== undefined && value !== null && value !== '')
    .map(([key, value]) => [
      key,
      key === 'keyword' && typeof value === 'string' ? value.trim().toLocaleLowerCase() : value,
    ])
    .sort(([left], [right]) => String(left).localeCompare(String(right)))
  return JSON.stringify(条目)
}

function 读取会话项(存储键: string): 公开文娱列表缓存项 | null {
  if (typeof sessionStorage === 'undefined') {
    return null
  }
  try {
    const raw = sessionStorage.getItem(存储键)
    if (!raw) {
      return null
    }
    const parsed: unknown = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object') {
      return null
    }
    const item = parsed as Partial<公开文娱列表缓存项>
    if (
      typeof item.保存时间 !== 'number' ||
      typeof item.数据版本 !== 'string' ||
      !item.数据 ||
      !Array.isArray(item.数据.items)
    ) {
      return null
    }
    return item as 公开文娱列表缓存项
  } catch {
    return null
  }
}

function 限制内存缓存数量(): void {
  while (内存缓存.size > 最多缓存条目) {
    const oldestKey = 内存缓存.keys().next().value
    if (oldestKey === undefined) {
      break
    }
    内存缓存.delete(oldestKey)
  }
}

export function 读取公开文娱列表缓存(缓存键: string): 公开文娱列表缓存项 | null {
  if (!生产环境启用缓存) {
    return null
  }
  const now = Date.now()
  const 版本 = 读取缓存版本()
  const 内存项 = 内存缓存.get(缓存键)
  if (内存项) {
    if (内存项.数据版本 !== 版本 || now - 内存项.保存时间 > 缓存最长保留时长) {
      内存缓存.delete(缓存键)
    } else {
      // 最近访问的条目移到末尾，淘汰时优先删除最久未访问的缓存。
      内存缓存.delete(缓存键)
      内存缓存.set(缓存键, 内存项)
      return 内存项
    }
  }

  const 存储键 = 缓存前缀 + encodeURIComponent(缓存键)
  const 会话项 = 读取会话项(存储键)
  if (!会话项) {
    return null
  }
  if (会话项.数据版本 !== 版本 || now - 会话项.保存时间 > 缓存最长保留时长) {
    try {
      sessionStorage.removeItem(存储键)
    } catch {
      // 忽略清理失败。
    }
    return null
  }
  内存缓存.set(缓存键, 会话项)
  限制内存缓存数量()
  return 会话项
}

export function 写入公开文娱列表缓存(缓存键: string, 数据: MediaListResponse): void {
  if (!生产环境启用缓存) {
    return
  }
  const 项: 公开文娱列表缓存项 = {
    保存时间: Date.now(),
    数据版本: 读取缓存版本(),
    数据,
  }
  // 刷新最近访问顺序并同步内存缓存。
  内存缓存.delete(缓存键)
  内存缓存.set(缓存键, 项)
  限制内存缓存数量()

  if (typeof sessionStorage === 'undefined') {
    return
  }
  const 存储键 = 缓存前缀 + encodeURIComponent(缓存键)
  try {
    const 其它键 = Object.keys(sessionStorage).filter(
      (键) => 键.startsWith(缓存前缀) && 键 !== 存储键,
    )
    if (其它键.length >= 最多缓存条目) {
      const 排序项 = 其它键
        .map((键) => {
          let 保存时间 = 0
          try {
            const raw = sessionStorage.getItem(键)
            const parsed = raw ? (JSON.parse(raw) as { 保存时间?: unknown }) : null
            if (typeof parsed?.保存时间 === 'number') {
              保存时间 = parsed.保存时间
            }
          } catch {
            // 损坏的缓存条目按最旧处理。
          }
          return { 键, 保存时间 }
        })
        .sort((left, right) => left.保存时间 - right.保存时间)
      for (const item of 排序项.slice(0, Math.max(1, 其它键.length - 最多缓存条目 + 1))) {
        sessionStorage.removeItem(item.键)
      }
    }
    sessionStorage.setItem(存储键, JSON.stringify(项))
  } catch {
    // 会话存储容量不足或不可用时降级为页面内存缓存。
  }
}
