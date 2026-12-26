/** 可用于展示日期的文章时间字段。 */
export interface 可显示日期的文章 {
  article_created_at?: string | null
  published_at?: string | null
  created_at?: string | null
}

/** 文章对外展示使用的日期：优先文章创建时间，其次发布时间，最后文件创建时间。 */
export function 获取文章显示日期(article: 可显示日期的文章): string | null {
  return article.article_created_at || article.published_at || article.created_at || null
}
