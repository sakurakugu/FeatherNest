import { useSyncExternalStore } from 'react'
import { getSiteAuthor, subscribeSiteAuthor } from './siteProfile'

/** 订阅站点作者名（昵称），供前台固定展示使用。 */
export function useSiteAuthor() {
  return useSyncExternalStore(subscribeSiteAuthor, getSiteAuthor, getSiteAuthor)
}
