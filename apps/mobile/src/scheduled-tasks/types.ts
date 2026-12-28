/** 定时任务与运行历史的接口类型，字段与云端 scheduled-tasks 接口保持一致。 */
export type ScriptRuntime = 'python' | 'node' | 'shell'
export type ScriptNotifyOn = 'never' | 'failure' | 'always'
export type ScriptSendMode = 'parallel' | 'sequential'
export type ScriptRunStatus =
  | 'queued'
  | 'running'
  | 'success'
  | 'failed'
  | 'cancelled'
  | 'timed_out'
  | 'interrupted'
export type ScriptHistoryTrigger = 'manual' | 'schedule'
export type TaskSortField = 'name' | 'runtime' | 'cron' | 'status' | 'next_run_at'
export type HistorySortField =
  | 'task_name'
  | 'trigger'
  | 'status'
  | 'started_at'
  | 'finished_at'
  | 'exit_code'

export interface ScriptTask {
  id: string
  name: string
  runtime: ScriptRuntime
  script: string
  cron: string
  timezone: string
  enabled: boolean
  environment_keys: string[]
  notify_on: ScriptNotifyOn
  send_mode: ScriptSendMode
  channel_ids: string[]
  next_run_at: string | null
}

/** 完整替换任务配置；environment 为 null 表示保留已保存的环境变量。 */
export interface ScriptTaskPayload {
  name: string
  runtime: ScriptRuntime
  script: string
  cron: string
  timezone: string
  enabled: boolean
  notify_on: ScriptNotifyOn
  send_mode: ScriptSendMode
  channel_ids: string[]
  environment: Record<string, string> | null
}

export interface ScriptRunNotificationResult {
  channel_id: string
  name?: string
  success: boolean
  error?: string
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
  notification_results: ScriptRunNotificationResult[]
  created_at: string
  started_at: string | null
  finished_at: string | null
}

export interface ScriptRunHistoryQuery {
  taskId?: string
  page: number
  sortBy?: HistorySortField
  sortOrder?: 'asc' | 'desc'
  keyword?: string
  trigger?: ScriptHistoryTrigger
  status?: ScriptRunStatus
}

export interface ScriptRunHistoryResponse {
  items: ScriptRun[]
  total: number
  counts?: { all: number; manual: number; schedule: number }
}

export interface ScriptFileInfo {
  path: string
  size: number
}

export interface ScriptFileContent {
  path: string
  content: string
}

export interface PushChannel {
  id: string
  name: string
  provider: string
  enabled: boolean
  has_config: boolean
  created_at: string
  updated_at: string
}

/** 任务编辑草稿；环境变量文本单独保存，只有选择整体替换时才提交。 */
export interface TaskDraft {
  id: string | null
  name: string
  runtime: ScriptRuntime
  script: string
  cron: string
  timezone: string
  enabled: boolean
  notify_on: ScriptNotifyOn
  send_mode: ScriptSendMode
  channel_ids: string[]
  environmentText: string
  replaceEnvironment: boolean
  existingKeys: string[]
}
