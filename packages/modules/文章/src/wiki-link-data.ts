import { 获取所有文章元数据 } from './api'
import type { ArticleMetaRecord } from './types'

const 缓存有效期毫秒 = 30_000

let 已缓存文章: ArticleMetaRecord[] | null = null
let 缓存过期时间 = 0
let 正在请求: Promise<ArticleMetaRecord[]> | null = null

/**
 * 获取 Wiki Link 解析所需的全站文章元数据。
 * 模块级缓存用于合并同一时间内的多次请求；强制刷新会在发布或切换文章后主动获取最新索引。
 */
export function 获取WikiLink文章索引(强制刷新 = false): Promise<ArticleMetaRecord[]> {
  if (!强制刷新 && 已缓存文章 && Date.now() < 缓存过期时间) {
    return Promise.resolve(已缓存文章)
  }
  if (正在请求) {
    return 正在请求
  }

  正在请求 = (async () => {
    try {
      const articles = await 获取所有文章元数据()
      已缓存文章 = articles
      缓存过期时间 = Date.now() + 缓存有效期毫秒
      return articles
    } finally {
      正在请求 = null
    }
  })()
  return 正在请求
}

/** 清空 Wiki Link 文章索引缓存，下次调用会重新请求后端。 */
export function 清空WikiLink文章索引缓存(): void {
  已缓存文章 = null
  缓存过期时间 = 0
  正在请求 = null
}
