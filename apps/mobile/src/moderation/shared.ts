// 评论管理与访问记录共用的类型、查询地址与展示辅助函数。
// 不依赖 React Native，便于在 Node 测试中直接验证纯函数。
import type { paths } from '../../../../packages/api/src/generated/system'

export type 评论状态值 = 'pending' | 'approved' | 'rejected'
export type 评论筛选状态 = '' | 评论状态值 | 'trash'
export type 评论排序字段 = 'created_at' | 'like_count' | 'nickname' | 'target_title'
export type 评论排序方向 = 'asc' | 'desc'
export type 评论批量操作 = 'approve' | 'reject' | 'delete'

export type 评论列表响应 = paths['/comments/admin']['get']['responses'][200]['content']['application/json']
export type 评论记录 = 评论列表响应['items'][number]

export type 评论统计信息 = {
  total: number
  pending: number
  approved: number
  rejected: number
  trash: number
  paths: { path: string; title: string | null; count: number }[]
}

/** 生成类型里的统计字段都是可选的，这里统一补齐为零。 */
export function 归一化评论统计(raw: 评论列表响应['counts'] | undefined): 评论统计信息 {
  return {
    total: raw?.total ?? 0,
    pending: raw?.pending ?? 0,
    approved: raw?.approved ?? 0,
    rejected: raw?.rejected ?? 0,
    trash: raw?.trash ?? 0,
    paths: (raw?.paths ?? []).map((项) => ({
      path: 项.path,
      title: 项.title ?? null,
      count: 项.count,
    })),
  }
}

export type 访客列表响应 = paths['/stats/visitors']['get']['responses'][200]['content']['application/json']
export type 访客记录 = NonNullable<访客列表响应['items']>[number]
export type 访客排序字段 = 'last_visited_at' | 'first_visited_at' | 'visit_count'

export const 评论每页条数 = 20
export const 访客每页条数 = 20

/** 拼接查询串，空值不发送，规则与手机端其他页面一致。 */
export function 查询串(参数: Record<string, string | number | boolean | null | undefined>) {
  const 片段: string[] = []
  for (const 键 of Object.keys(参数)) {
    const 值 = 参数[键]
    if (值 === undefined || 值 === null || 值 === '') continue
    片段.push(encodeURIComponent(键) + '=' + encodeURIComponent(String(值)))
  }
  return 片段.length ? '?' + 片段.join('&') : ''
}

/** 评论管理列表地址：回收站使用 is_deleted，状态筛选只在非回收站时发送。 */
export function 评论列表地址(查询: {
  页码: number
  状态: 评论筛选状态
  路径: string
  搜索: string
  排序字段: 评论排序字段 | ''
  排序方向: 评论排序方向
}) {
  return (
    '/comments/admin' +
    查询串({
      page: 查询.页码,
      page_size: 评论每页条数,
      status: 查询.状态 && 查询.状态 !== 'trash' ? 查询.状态 : undefined,
      is_deleted: 查询.状态 === 'trash',
      path: 查询.路径 || undefined,
      search: 查询.搜索 || undefined,
      sort_by: 查询.排序字段 || 'created_at',
      sort_order: 查询.排序方向,
    })
  )
}

/** 访客访问列表地址，与云端页面一致使用 keyword 搜索 IP、UA 与路径。 */
export function 访客列表地址(查询: {
  页码: number
  关键词: string
  排序字段: 访客排序字段
  排序方向: 评论排序方向
}) {
  return (
    '/stats/visitors' +
    查询串({
      page: 查询.页码,
      page_size: 访客每页条数,
      keyword: 查询.关键词 || undefined,
      sort_by: 查询.排序字段,
      sort_order: 查询.排序方向,
    })
  )
}

function 补零(值: number) {
  return String(值).padStart(2, '0')
}

/** 格式化为本地时间：评论列表用分钟精度，访问记录与详情用秒精度。 */
export function 格式化时间(值: string | null | undefined, 含秒 = false) {
  if (!值) return '—'
  const 日期 = new Date(值)
  if (Number.isNaN(日期.getTime())) return '—'
  const 文本 =
    日期.getFullYear() +
    '-' +
    补零(日期.getMonth() + 1) +
    '-' +
    补零(日期.getDate()) +
    ' ' +
    补零(日期.getHours()) +
    ':' +
    补零(日期.getMinutes())
  return 含秒 ? 文本 + ':' + 补零(日期.getSeconds()) : 文本
}

/** 评论列表的相对时间，口径与云端评论管理页面保持一致。 */
export function 相对时间(值: string | null | undefined, 当前时刻 = Date.now()) {
  if (!值) return '—'
  const 时间戳 = new Date(值).getTime()
  if (Number.isNaN(时间戳)) return '—'
  const 差值 = 当前时刻 - 时间戳
  if (差值 < 0) return 格式化时间(值)
  const 分钟数 = Math.floor(差值 / 60000)
  if (分钟数 < 1) return '刚刚'
  if (分钟数 < 60) return 分钟数 + ' 分钟前'
  const 今天零点 = new Date(当前时刻).setHours(0, 0, 0, 0)
  const 目标零点 = new Date(时间戳).setHours(0, 0, 0, 0)
  const 天数 = Math.round((今天零点 - 目标零点) / 86400000)
  if (天数 <= 0) return Math.floor(差值 / 3600000) + ' 小时前'
  if (天数 === 1) return '昨天'
  if (天数 < 7) return 天数 + ' 天前'
  const 日期 = new Date(时间戳)
  if (日期.getFullYear() === new Date(当前时刻).getFullYear())
    return 补零(日期.getMonth() + 1) + '-' + 补零(日期.getDate())
  return 日期.getFullYear() + '-' + 补零(日期.getMonth() + 1) + '-' + 补零(日期.getDate())
}

/** 整数千分位展示，避免不同 JavaScript 引擎的 Intl 差异。 */
export function 格式化数字(值: number) {
  const 数字 = Number.isFinite(值) ? Math.round(值) : 0
  const 符号 = 数字 < 0 ? '-' : ''
  return 符号 + String(Math.abs(数字)).replace(/\B(?=(\d{3})+(?!\d))/g, ',')
}

export function 评论状态文案(状态: string) {
  if (状态 === 'approved') return '已通过'
  if (状态 === 'rejected') return '已拒绝'
  if (状态 === 'pending') return '待审核'
  return 状态 || '未知状态'
}

/** 从浏览器标识里解析出便于手机阅读的浏览器与系统，完整 UA 仍会在详情中展示。 */
export function 解析浏览器(userAgent: string | null | undefined) {
  const 文本 = (userAgent ?? '').trim()
  if (!文本) return '未知设备'
  const 规则: [RegExp, string][] = [
    [/Edg(?:e|A|iOS)?\/([\d.]+)/i, 'Edge'],
    [/MicroMessenger\/([\d.]+)/i, '微信'],
    [/MQQBrowser\/([\d.]+)/i, 'QQ 浏览器'],
    [/OPR\/([\d.]+)/i, 'Opera'],
    [/FxiOS\/([\d.]+)/i, 'Firefox'],
    [/Firefox\/([\d.]+)/i, 'Firefox'],
    [/CriOS\/([\d.]+)/i, 'Chrome'],
    [/Chrome\/([\d.]+)/i, 'Chrome'],
    [/Version\/([\d.]+).*Safari/i, 'Safari'],
    [/Safari\/([\d.]+)/i, 'Safari'],
  ]
  let 浏览器 = ''
  for (const [正则, 名称] of 规则) {
    const 匹配 = 文本.match(正则)
    if (!匹配) continue
    浏览器 = 名称 + (匹配[1] ? ' ' + 匹配[1].split('.')[0] : '')
    break
  }
  if (!浏览器) 浏览器 = /curl\/([\d.]+)/i.test(文本) ? 'curl' : '未知浏览器'

  let 系统 = ''
  if (/HarmonyOS/i.test(文本)) 系统 = 'HarmonyOS'
  else if (/Android/i.test(文本)) 系统 = 'Android'
  else if (/iPhone|iPad|iPod/i.test(文本)) 系统 = 'iOS'
  else if (/Windows NT/i.test(文本)) 系统 = 'Windows'
  else if (/Macintosh|Mac OS X/i.test(文本)) 系统 = 'macOS'
  else if (/Linux/i.test(文本)) 系统 = 'Linux'
  return 系统 ? 浏览器 + ' · ' + 系统 : 浏览器
}

/** 把接口地址去掉 /api/v1 后拼出博客页面地址，评论管理里用于打开目标页面。 */
export function 站点链接(接口地址: string, 路径: string) {
  if (/^https?:\/\//i.test(路径)) return 路径
  const 根地址 = 接口地址.replace(/\/api\/v1\/?$/i, '')
  return 根地址 + (路径.startsWith('/') ? 路径 : '/' + 路径)
}

export type 评论线程 = { 根评论: 评论记录; 回复: 评论记录[] }

/**
 * 后台评论接口是平铺结构，一级评论与回复混在一起分页返回。
 * 按当前页已加载的数据，把回复归到它的一级评论下，供手机端折叠展示。
 * 父评论不在本页的回复会作为线程根显示，避免数据丢失。
 */
export function 生成评论线程(列表: 评论记录[]): 评论线程[] {
  const 已加载 = new Map(列表.map((项) => [项.id, 项]))
  const 线程表 = new Map<string, 评论线程>()
  const 结果: 评论线程[] = []
  for (const 项 of 列表) {
    let 根 = 项
    const 已走过 = new Set<string>([项.id])
    while (根.parent_id) {
      const 父 = 已加载.get(根.parent_id)
      if (!父 || 已走过.has(父.id)) break
      已走过.add(父.id)
      根 = 父
    }
    let 线程 = 线程表.get(根.id)
    if (!线程) {
      线程 = { 根评论: 根, 回复: [] }
      线程表.set(根.id, 线程)
      结果.push(线程)
    }
    if (项.id !== 根.id) 线程.回复.push(项)
  }
  return 结果
}
