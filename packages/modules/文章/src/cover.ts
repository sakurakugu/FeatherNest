import { 随机封面图接口 } from '@feathernest/domain/site-config'
import { 构建授权文章资源URL } from './media'

/** 文章封面地址填写该值时，从配置的随机图接口获取封面。 */
export const 随机封面占位值 = 'api'

/** 判断封面地址是否为随机封面占位值。 */
export function 是否为随机封面地址(url: string | null | undefined): boolean {
  return (url ?? '').trim().toLowerCase() === 随机封面占位值
}

function 计算种子哈希(seed?: string): number {
  if (!seed) return 0
  return Math.abs(
    seed.split('').reduce((acc, char) => ((acc << 5) - acc + char.charCodeAt(0)) | 0, 0),
  )
}

function 追加种子参数(apiUrl: string, hash: number): string {
  if (hash === 0) return apiUrl
  const separator = apiUrl.includes('?') ? '&' : '?'
  return `${apiUrl}${separator}v=${hash}`
}

/**
 * 解析文章封面可尝试的地址列表。
 * 普通封面返回单个授权地址；随机封面返回全部随机图接口地址，客户端按顺序重试。
 */
export function 解析文章封面地址列表(
  url: string | null | undefined,
  seed?: string,
): string[] {
  const 原始地址 = (url ?? '').trim()
  if (!原始地址) return []
  if (!是否为随机封面地址(原始地址)) return [构建授权文章资源URL(原始地址)]

  const 哈希 = 计算种子哈希(seed)
  return 随机封面图接口.map((接口地址) => 追加种子参数(接口地址, 哈希))
}

/** 解析文章封面的首选地址；用于海报、预览等只需单个地址的场景。 */
export function 解析文章封面地址(
  url: string | null | undefined,
  seed?: string,
): string {
  return 解析文章封面地址列表(url, seed)[0] ?? ''
}
