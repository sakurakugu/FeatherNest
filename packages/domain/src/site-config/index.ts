/**
 * 站点级固定配置：属于部署时一次确定的设置，集中在配置里维护，不提供界面修改。
 */

/** 站点时区（IANA 时区标识），全站日期分组与显示统一按该时区计算。 */
export const 站点时区 = 'Asia/Shanghai'

/** 文章封面地址填写 api 时依次尝试的随机图接口。 */
export const 随机封面图接口: readonly string[] = [
  'https://t.alcy.cc/pc',
  'https://www.dmoe.cc/random.php',
  'https://uapis.cn/api/v1/random/image?category=acg&type=pc',
]

/** 站点时区下的日期时间各字段。 */
export interface 站点日期时间部件 {
  year: number
  month: number
  day: number
  hour: number
  minute: number
  second: number
}

const 日期时间格式器 = new Intl.DateTimeFormat('en-CA', {
  timeZone: 站点时区,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
})

function 补零(value: number, length = 2) {
  return String(value).padStart(length, '0')
}

/**
 * 解析为站点时区下的日期时间部件。
 * 纯日期字符串（如 2026-03-08）按原日历日期处理，避免时区转换导致倒退一天。
 */
export function 获取站点日期时间部件(
  value: Date | string | null | undefined,
): 站点日期时间部件 | null {
  if (!value) return null
  if (typeof value === 'string') {
    const 匹配 = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim())
    if (匹配) {
      return {
        year: Number(匹配[1]),
        month: Number(匹配[2]),
        day: Number(匹配[3]),
        hour: 0,
        minute: 0,
        second: 0,
      }
    }
  }
  const 日期 = value instanceof Date ? value : new Date(value)
  if (Number.isNaN(日期.getTime())) return null

  const 字段: Partial<Record<Intl.DateTimeFormatPartTypes, string>> = {}
  for (const 项 of 日期时间格式器.formatToParts(日期)) {
    字段[项.type] = 项.value
  }
  const year = Number(字段.year)
  const month = Number(字段.month)
  const day = Number(字段.day)
  if (!year || !month || !day) return null
  const hour = Number(字段.hour ?? 0)
  return {
    year,
    month,
    day,
    hour: hour === 24 ? 0 : hour,
    minute: Number(字段.minute ?? 0),
    second: Number(字段.second ?? 0),
  }
}

/** 获取当前时刻在站点时区下的日期时间部件。 */
export function 获取站点当前日期时间(): 站点日期时间部件 {
  return 获取站点日期时间部件(new Date()) ?? {
    year: new Date().getFullYear(),
    month: new Date().getMonth() + 1,
    day: new Date().getDate(),
    hour: 0,
    minute: 0,
    second: 0,
  }
}

/** 格式化为 YYYY-MM-DD（站点时区）。 */
export function 格式化站点日期(value: Date | string | null | undefined, 分隔符 = '-'): string {
  const 部件 = 获取站点日期时间部件(value)
  if (!部件) return ''
  return `${部件.year}${分隔符}${补零(部件.month)}${分隔符}${补零(部件.day)}`
}

/** 格式化为 YYYY/M/D（站点时区，月日不补零，对齐中文短日期）。 */
export function 格式化站点短日期(value: Date | string | null | undefined): string {
  const 部件 = 获取站点日期时间部件(value)
  if (!部件) return ''
  return `${部件.year}/${部件.month}/${部件.day}`
}

/** 格式化为 YYYY-MM-DD HH:mm（站点时区）。 */
export function 格式化站点日期时间(value: Date | string | null | undefined): string {
  const 部件 = 获取站点日期时间部件(value)
  if (!部件) return ''
  return `${部件.year}-${补零(部件.month)}-${补零(部件.day)} ${补零(部件.hour)}:${补零(部件.minute)}`
}

/** 格式化为 YYYY/MM/DD HH:mm（站点时区，对齐中文日期时间）。 */
export function 格式化站点中文日期时间(value: Date | string | null | undefined): string {
  const 部件 = 获取站点日期时间部件(value)
  if (!部件) return ''
  return `${部件.year}/${补零(部件.month)}/${补零(部件.day)} ${补零(部件.hour)}:${补零(部件.minute)}`
}

/** 格式化为 YYYY年M月D日 HH:mm:ss（站点时区）。 */
export function 格式化站点中文日期时间带秒(value: Date | string | null | undefined): string {
  const 部件 = 获取站点日期时间部件(value)
  if (!部件) return ''
  return `${部件.year}年${部件.month}月${部件.day}日 ${补零(部件.hour)}:${补零(部件.minute)}:${补零(部件.second)}`
}

/** 获取站点时区下的年份。 */
export function 获取站点年份(value: Date | string | null | undefined): number | null {
  return 获取站点日期时间部件(value)?.year ?? null
}

/**
 * 生成版权年份文案：起始年与当前年相同只显示单年，跨年显示「起始年-当前年」。
 * 当前年早于起始年时只显示当前年，避免出现倒序区间。
 */
export function 格式化版权年份(起始年份: number, 当前年份: number): string {
  return 当前年份 > 起始年份 ? `${起始年份}-${当前年份}` : `${当前年份}`
}
