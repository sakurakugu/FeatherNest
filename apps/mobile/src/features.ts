import type { Session } from './cloud'
import { request } from './cloud.ts'
export const modules = [
  '博客',
  '待办',
  '动态',
  '文章',
  '资料库',
  '账单',
  '博客管理',
  '公告管理',
  '友链管理',
  '赞赏管理',
  '评论管理',
  '文娱',
  '音乐播放器',
  '文件管理',
  '文件协议',
  '定时任务',
  '访问记录',
  'AI 管理',
  '数据统计',
  '账号与安全',
  '手机使用',
  '推送管理',
  '系统设置',
  '工具',
  '设置',
] as const
export type Feature = (typeof modules)[number]
export type FeatureGroup = { title: string; items: readonly Feature[] }
export const featureGroups: readonly FeatureGroup[] = [
  {
    title: '常用',
    items: ['博客', '待办', '动态', '文章', '资料库', '账单'],
  },
  {
    title: '博客管理',
    items: [
      '博客管理', '公告管理', '友链管理', '赞赏管理', '评论管理',
      '文娱',
    ],
  },
  {
    title: '文件与自动化',
    items: ['文件管理', '文件协议', '定时任务', '访问记录', 'AI 管理', '工具'],
  },
  {
    title: '设备与系统',
    items: ['数据统计', '手机使用', '推送管理'],
  },
]
export function client(session: Session) {
  return <T = void>(path: string, method = 'GET', body?: unknown) =>
    request<T>(session.base, path, method, session.token, body)
}
export function cents(value: string) {
  const v = value.trim()
  if (!/^\d+(\.\d{1,2})?$/.test(v)) throw Error('金额最多保留两位小数')
  const [integer, decimal = ''] = v.split('.')
  const amount = Number(integer + decimal.padEnd(2, '0'))
  if (!Number.isSafeInteger(amount) || amount <= 0) throw Error('请输入有效金额')
  return amount
}
export function qrToken(value: string, prefix: string) {
  if (!prefix || !value.startsWith(prefix)) throw Error('请扫描栖羽登录二维码')
  const token = decodeURIComponent(value.slice(prefix.length))
  if (!token || /[\s&#]/.test(token)) throw Error('二维码内容无效')
  return token
}
export type ScreenEvent = { type: number; time: number }
