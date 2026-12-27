import api from '../../shared/api'
import type { PushSendMode } from './types'

export interface ScriptTask {
  id: string
  name: string
  runtime: 'python' | 'node' | 'shell'
  script: string
  cron: string
  timezone: string
  enabled: boolean
  environment_keys: string[]
  notify_on: 'never' | 'failure' | 'always'
  send_mode: PushSendMode
  channel_ids: string[]
  next_run_at: string | null
}

export type ScriptTaskPayload = Omit<ScriptTask, 'id' | 'environment_keys' | 'next_run_at'> & {
  environment: Record<string, string> | null
}

export interface ScriptRun {
  id: string
  task_id: string | null
  task_name: string
  trigger: string
  status: string
  output?: string
  output_truncated: boolean
  exit_code: number | null
  error: string | null
  cancel_requested: boolean
  notification_results: { channel_id: string; name?: string; success: boolean; error?: string }[]
  created_at: string
  started_at: string | null
  finished_at: string | null
}

export type ScriptRunSortField =
  'task_name' | 'trigger' | 'status' | 'started_at' | 'finished_at' | 'exit_code'

export interface ScriptRunHistoryQuery {
  taskId?: string
  page: number
  sortBy?: ScriptRunSortField
  sortOrder?: 'asc' | 'desc'
  keyword?: string
  trigger?: 'manual' | 'schedule'
  status?: string
}

const base = '/scheduled-tasks'
export const 获取脚本任务 = async () => (await api.get<ScriptTask[]>(base)).data
export const 获取脚本运行时 = async () =>
  (await api.get<Record<string, string | null>>(`${base}/runtimes`)).data
export const 获取脚本文件 = async () =>
  (await api.get<{ path: string; size: number }[]>(`${base}/files`)).data
export const 读取脚本文件 = async (path: string) =>
  (await api.get<{ path: string; content: string }>(`${base}/files/${encodeURIComponent(path).replaceAll('%2F', '/')}`)).data
export const 保存脚本文件 = async (path: string, content: string) =>
  api.put(`${base}/files/${encodeURIComponent(path).replaceAll('%2F', '/')}`, { content })
export const 获取全局环境变量 = async () =>
  (await api.get<{ keys: string[] }>(`${base}/environment/global`)).data
export const 保存全局环境变量 = async (environment: Record<string, string>) =>
  (await api.put<{ keys: string[] }>(`${base}/environment/global`, { environment })).data
export const 安装Python依赖 = async (packages: string[]) =>
  (await api.post<{ installed: string[] }>(`${base}/dependencies/python`, { packages })).data
export const 安装Node依赖 = async (packages: string[]) =>
  (await api.post<{ installed: string[] }>(`${base}/dependencies/node`, { packages })).data
export const 保存脚本任务 = async (id: string | null, payload: ScriptTaskPayload) =>
  id
    ? (await api.put<ScriptTask>(`${base}/${id}`, payload)).data
    : (await api.post<ScriptTask>(base, payload)).data
export const 删除脚本任务 = async (id: string) => api.delete(`${base}/${id}`)
export const 执行脚本任务 = async (id: string) =>
  (await api.post<ScriptRun>(`${base}/${id}/run`)).data
export const 获取脚本历史 = async (query: ScriptRunHistoryQuery) =>
  (
    await api.get<{
      items: ScriptRun[]
      total: number
      counts?: { all: number; manual: number; schedule: number }
    }>(`${base}/runs/history`, {
      params: {
        task_id: query.taskId,
        page: query.page,
        page_size: 20,
        sort_by: query.sortBy || undefined,
        sort_order: query.sortOrder || undefined,
        keyword: query.keyword || undefined,
        trigger: query.trigger || undefined,
        status: query.status || undefined,
      },
    })
  ).data
export const 获取脚本日志 = async (id: string) =>
  (await api.get<ScriptRun>(`${base}/runs/${id}`)).data
export const 停止脚本运行 = async (id: string) => api.post(`${base}/runs/${id}/cancel`)
