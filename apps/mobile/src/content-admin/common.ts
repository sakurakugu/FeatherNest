import { Alert, Linking } from 'react-native'

/** 内容管理页面共用的时间与地址辅助函数。 */

function pad(value: number) {
  return String(value).padStart(2, '0')
}

/** 按设备本地时间展示到分钟，无法解析时返回占位符。 */
export function formatDateTime(value: string | null | undefined): string {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '—'
  return (
    date.getFullYear() +
    '-' +
    pad(date.getMonth() + 1) +
    '-' +
    pad(date.getDate()) +
    ' ' +
    pad(date.getHours()) +
    ':' +
    pad(date.getMinutes())
  )
}

/** 与云端管理页一致的相对时间文案。 */
export function formatRelativeTime(value: string | null | undefined): string {
  if (!value) return '—'
  const timestamp = new Date(value).getTime()
  if (Number.isNaN(timestamp)) return '—'
  const difference = Date.now() - timestamp
  const minutes = Math.floor(difference / 60000)
  if (minutes < 1) return '刚刚'
  if (minutes < 60) return minutes + ' 分钟前'
  const today = new Date().setHours(0, 0, 0, 0)
  const targetDay = new Date(timestamp).setHours(0, 0, 0, 0)
  const days = Math.round((today - targetDay) / 86400000)
  if (days <= 0) return Math.floor(difference / 3600000) + ' 小时前'
  if (days === 1) return '昨天'
  if (days < 7) return days + ' 天前'
  return formatDateTime(value).slice(0, 10)
}

/** 把云端返回的相对资源地址解析为绝对地址，绝对地址和 data 地址原样保留。 */
export function resolveMediaUrl(value: string | null | undefined, base: string): string {
  const raw = (value || '').trim()
  if (!raw) return ''
  if (/^(https?:|data:)/i.test(raw)) return raw
  try {
    return new URL(raw, new URL(base).origin + '/').href
  } catch {
    return raw
  }
}

/** 判断是否为可交给系统打开的 HTTP(S) 地址。 */
export function isHttpUrl(value: string): boolean {
  return /^https?:\/\/\S+$/i.test(value.trim())
}

/** 用系统浏览器打开外部链接，失败时给出提示。 */
export function openExternalUrl(value: string): void {
  const url = value.trim()
  if (!isHttpUrl(url)) {
    Alert.alert('无法打开链接', '链接地址需以 http:// 或 https:// 开头')
    return
  }
  void Linking.openURL(url).catch(() => {
    Alert.alert('无法打开链接', '请检查设备是否能够访问这个地址')
  })
}

/** 公告正文的字数统计：不计算空白字符。 */
export function countWords(value: string): number {
  return value.replace(/\s/g, '').length
}

/** 校验 YYYY-MM-DD 格式且真实存在的日期。 */
export function isValidDateOnly(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const [year, month, day] = value.split('-').map(Number)
  const date = new Date(Date.UTC(year, month - 1, day))
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  )
}
