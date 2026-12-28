import type { SSGStatus } from './types'
import { formatDateTime } from './format.ts'

export type SSGTone = 'info' | 'success' | 'warning' | 'danger'

/** 将 SSG 状态映射为与云端页面一致的状态文案与色调。 */
export function ssgStatusDisplay(status: SSGStatus | null | undefined): {
  text: string
  tone: SSGTone
} {
  if (!status) return { text: '加载中', tone: 'info' }
  if (!status.configured) return { text: '未启用内网服务', tone: 'info' }
  if (!status.reachable) return { text: '服务不可达', tone: 'danger' }
  if (status.status === 'running') return { text: '生成中', tone: 'warning' }
  if (status.last_error) return { text: '上次失败', tone: 'danger' }
  return { text: '就绪', tone: 'success' }
}

/** 生成 SSG 运行状态摘要，覆盖未配置、不可达、生成中、失败与最近结果。 */
export function ssgSummary(status: SSGStatus | null | undefined): string {
  if (!status) return '正在获取运行状态…'
  if (!status.configured)
    return '当前未配置 SSG_SERVICE_URL（本地开发可忽略，生产部署后自动连接）'
  if (!status.reachable) return '无法连接 SSG 服务：' + (status.last_error || '请检查容器状态')
  if (status.status === 'running')
    return '正在执行更新（' + (status.last_reason || '增量生成') + '）'
  if (status.last_error) return '上次执行失败：' + status.last_error
  const result = status.last_result
  if (result) {
    const time = formatDateTime(status.last_finished_at)
    const when = time ? '（' + time + '）' : ''
    if (!result.changed) return '上次检查' + when + '无公开内容变更，已跳过渲染'
    const rendered = Array.isArray(result.rendered_routes) ? result.rendered_routes.length : 0
    const removed = Array.isArray(result.removed_routes) ? result.removed_routes.length : 0
    const duration =
      typeof result.duration_ms === 'number' && Number.isFinite(result.duration_ms)
        ? (result.duration_ms / 1000).toFixed(1)
        : '未知'
    return (
      '上次更新' +
      when +
      '：渲染 ' +
      rendered +
      ' 页，移除 ' +
      removed +
      ' 页，耗时 ' +
      duration +
      's'
    )
  }
  return '尚未执行运行期增量更新'
}
