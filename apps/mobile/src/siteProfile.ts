// 站点展示资料：后端公开设置下发的站点作者名（昵称），前台固定展示，不跟随登录用户名。
// 默认使用通用名称，具体站点由后台配置。
export const DEFAULT_SITE_AUTHOR = 'FeatherNest'

let current = DEFAULT_SITE_AUTHOR
const listeners = new Set<() => void>()

export function getSiteAuthor() {
  return current
}

/** 更新站点作者名；空值回退默认值。 */
export function setSiteAuthor(value?: string | null) {
  const next = (value || '').trim() || DEFAULT_SITE_AUTHOR
  if (next === current) return
  current = next
  for (const listener of listeners) listener()
}

export function subscribeSiteAuthor(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}
