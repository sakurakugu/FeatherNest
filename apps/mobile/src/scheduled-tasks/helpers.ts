/** 定时任务的纯校验、筛选、排序与展示辅助。 */
import {
  RUNTIME_NAMES,
  STATUS_NAMES,
  TRIGGER_NAMES,
  PAGE_SIZE,
} from './constants'
import type {
  ScriptHistoryTrigger,
  ScriptRun,
  ScriptRunHistoryQuery,
  ScriptRunStatus,
  ScriptRuntime,
  ScriptTask,
  TaskSortField,
} from './types'

function pad(value: number) {
  return String(value).padStart(2, '0')
}

/** 以本地时区把接口时间格式化为 YYYY-MM-DD HH:mm:ss。 */
export function formatTime(value: string | null | undefined): string {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return (
    date.getFullYear() +
    '-' +
    pad(date.getMonth() + 1) +
    '-' +
    pad(date.getDate()) +
    ' ' +
    pad(date.getHours()) +
    ':' +
    pad(date.getMinutes()) +
    ':' +
    pad(date.getSeconds())
  )
}

/** 排队中或执行中的运行仍然活跃，可以查看实时日志或请求停止。 */
export function isActiveRun(run: Pick<ScriptRun, 'status'> | string): boolean {
  const status = typeof run === 'string' ? run : run.status
  return status === 'queued' || status === 'running'
}

/** 与云端页面一致：已请求停止的活跃运行显示“正在停止”。 */
export function runStatusLabel(run: Pick<ScriptRun, 'status' | 'cancel_requested'>): string {
  if (run.cancel_requested && isActiveRun(run)) return '正在停止'
  return STATUS_NAMES[run.status] ?? run.status
}

export function triggerLabel(trigger: string): string {
  return TRIGGER_NAMES[trigger] ?? trigger
}

/** 列表中展示脚本首行，空脚本时显示占位文案。 */
export function scriptFirstLine(script: string): string {
  return script.split('\n')[0] || '无脚本内容'
}

let collator: Intl.Collator | null = null
try {
  collator = new Intl.Collator('zh-CN', { numeric: true, sensitivity: 'base' })
} catch {
  collator = null
}

/** 中文自然顺序比较；运行环境没有 Intl.Collator 时退化为普通字符串比较。 */
export function compareText(left: string, right: string): number {
  if (collator) return collator.compare(left, right)
  return left < right ? -1 : left > right ? 1 : 0
}

function compareNullableTime(
  left: string | null,
  right: string | null,
  direction: 1 | -1,
): number {
  if (!left && !right) return 0
  if (!left) return 1
  if (!right) return -1
  return (new Date(left).getTime() - new Date(right).getTime()) * direction
}

/** 任务筛选：关键词匹配任务名称、脚本、Cron 与运行时名称。 */
export function filterTasks(
  tasks: ScriptTask[],
  keyword: string,
  runtime: 'all' | ScriptRuntime,
  status: 'all' | 'enabled' | 'disabled',
): ScriptTask[] {
  const needle = keyword.trim().toLowerCase()
  return tasks.filter((task) => {
    if (runtime !== 'all' && task.runtime !== runtime) return false
    if (status === 'enabled' && !task.enabled) return false
    if (status === 'disabled' && task.enabled) return false
    if (!needle) return true
    return [task.name, task.script, task.cron, RUNTIME_NAMES[task.runtime] ?? task.runtime]
      .join(' ')
      .toLowerCase()
      .includes(needle)
  })
}

/** 任务排序：空字段返回原顺序；空时间始终排在最后。 */
export function sortTasks(
  tasks: ScriptTask[],
  field: TaskSortField | '',
  order: 'asc' | 'desc',
): ScriptTask[] {
  if (!field) return tasks
  const direction = order === 'asc' ? 1 : -1
  return [...tasks].sort((left, right) => {
    if (field === 'next_run_at') {
      return (
        compareNullableTime(left.next_run_at, right.next_run_at, direction) ||
        compareText(left.name, right.name) ||
        left.id.localeCompare(right.id)
      )
    }
    let result = 0
    switch (field) {
      case 'name':
        result = compareText(left.name, right.name)
        break
      case 'runtime':
        result = compareText(
          RUNTIME_NAMES[left.runtime] ?? left.runtime,
          RUNTIME_NAMES[right.runtime] ?? right.runtime,
        )
        break
      case 'cron':
        result = compareText(left.cron, right.cron)
        break
      case 'status':
        result = Number(left.enabled) - Number(right.enabled)
        break
    }
    return result * direction || compareText(left.name, right.name) || left.id.localeCompare(right.id)
  })
}

/** 校验五段 Cron。只做格式检查，具体取值是否合法由云端给出明确错误。 */
export function validateCron(text: string): string {
  const value = text.trim()
  if (value.length > 100) throw Error('Cron 表达式不能超过 100 个字符')
  const parts = value.split(/\s+/).filter(Boolean)
  if (parts.length !== 5 || !parts.every((part) => /^[0-9A-Za-z*,/?#\-]+$/.test(part)))
    throw Error('请输入有效的五段 Cron：分 时 日 月 周')
  return value
}

/** 校验 IANA 时区名称，例如 Asia/Shanghai。 */
export function validateTimezone(text: string): string {
  const value = text.trim()
  if (!value) throw Error('请填写时区，例如 Asia/Shanghai')
  try {
    new Intl.DateTimeFormat('zh-CN', { timeZone: value }).format(new Date())
  } catch (error) {
    if (error instanceof RangeError) throw Error('时区无效，例如 Asia/Shanghai')
    if (!/^[A-Za-z][A-Za-z0-9_+\-]*(?:\/[A-Za-z0-9_+\-]+)*$/.test(value))
      throw Error('时区无效，例如 Asia/Shanghai')
  }
  return value
}

/** 解析环境变量 JSON 文本，校验字段类型、变量名、数量与总长度。 */
export function parseEnvironment(text: string, label: string): Record<string, string> {
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch {
    throw Error(label + ' JSON 格式错误')
  }
  if (!parsed || Array.isArray(parsed) || typeof parsed !== 'object')
    throw Error(label + '必须是由字符串键值组成的 JSON 对象')
  const entries = Object.entries(parsed as Record<string, unknown>)
  if (entries.length > 100) throw Error(label + '最多 100 项')
  const environment: Record<string, string> = {}
  let size = 0
  for (const [key, value] of entries) {
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key))
      throw Error(label + '名称只能包含字母、数字和下划线，且不能以数字开头')
    if (typeof value !== 'string')
      throw Error(label + '必须是由字符串键值组成的 JSON 对象')
    if (value.includes('\0')) throw Error(label + '的值不能包含空字符')
    size += key.length + value.length
    environment[key] = value
  }
  if (size > 65536) throw Error(label + '总长度不能超过 64 KB')
  return environment
}

/** 拆分并校验依赖包名，与云端接口的包名规则保持一致。 */
export function parsePackages(text: string, runtime: 'python' | 'node'): string[] {
  const packages = text.split(/[\s,]+/).filter(Boolean)
  if (packages.length === 0) throw Error('请输入要安装的依赖包名')
  if (packages.length > 50) throw Error('依赖仅支持包名或固定版本号，最多 50 项')
  const pattern =
    runtime === 'python'
      ? /^[A-Za-z0-9_.-]+(?:==[A-Za-z0-9_.+!-]+)?$/
      : /^(?:@[A-Za-z0-9_.-]+\/)?[A-Za-z0-9_.-]+(?:@[A-Za-z0-9_.+-]+)?$/
  if (packages.some((name) => !pattern.test(name))) {
    throw Error(
      runtime === 'python'
        ? 'Python 依赖仅支持包名或固定版本号，例如 requests==2.32.3'
        : 'Node.js 依赖仅支持包名或固定版本号，例如 lodash@4.17.21',
    )
  }
  return packages
}

/** 校验脚本文件相对路径：不允许绝对路径、空段、. 和 ..。 */
export function validateScriptPath(text: string): string {
  const value = text.trim()
  const parts = value.split('/')
  if (
    !value ||
    value.startsWith('/') ||
    !/^[A-Za-z0-9_.\-/]+$/.test(value) ||
    parts.some((part) => !part || part === '.' || part === '..')
  )
    throw Error('请输入有效的相对路径，例如 scripts/job.py')
  return value
}

/** 拼接运行历史查询参数；page_size 固定为 20，与云端页面一致。 */
export function buildHistoryQueryString(query: ScriptRunHistoryQuery): string {
  const parts: string[] = []
  if (query.taskId) parts.push('task_id=' + encodeURIComponent(query.taskId))
  parts.push('page=' + query.page)
  parts.push('page_size=' + PAGE_SIZE)
  if (query.sortBy) {
    parts.push('sort_by=' + query.sortBy)
    parts.push('sort_order=' + (query.sortOrder ?? 'desc'))
  }
  if (query.keyword) parts.push('keyword=' + encodeURIComponent(query.keyword))
  if (query.trigger) parts.push('trigger=' + query.trigger)
  if (query.status) parts.push('status=' + query.status)
  return parts.join('&')
}

function readViaXhr(uri: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    xhr.open('GET', uri)
    xhr.responseType = 'blob'
    xhr.onload = () => {
      const blob = xhr.response
      if (!blob) {
        reject(new Error('无法读取文件内容'))
        return
      }
      const reader = new FileReader()
      reader.onload = () => resolve(String(reader.result ?? ''))
      reader.onerror = () => reject(new Error('无法读取文件内容'))
      reader.readAsText(blob)
    }
    xhr.onerror = () => reject(new Error('无法读取所选文件'))
    xhr.send()
  })
}

/** 读取系统文件选择器返回的 content:// 文件内容。 */
export async function readPickedFile(uri: string): Promise<string> {
  try {
    return await readViaXhr(uri)
  } catch {
    const response = await fetch(uri)
    if (!response.ok) throw Error('无法读取所选文件')
    return await response.text()
  }
}

export function isRunStatus(value: string): value is ScriptRunStatus {
  return Object.prototype.hasOwnProperty.call(STATUS_NAMES, value)
}

export function isHistoryTrigger(value: string): value is ScriptHistoryTrigger {
  return value === 'manual' || value === 'schedule'
}
