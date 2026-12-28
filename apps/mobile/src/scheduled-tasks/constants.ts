/** 运行时、状态与示例等界面展示常量。 */
import type { ScriptRunStatus, ScriptRuntime } from './types'

export const PAGE_SIZE = 20

export const RUNTIME_NAMES: Record<ScriptRuntime, string> = {
  python: 'Python',
  node: 'Node.js',
  shell: 'Bash',
}

/** 表单中的运行时选项，与云端下拉选项保持一致。 */
export const RUNTIME_CHOICES: string[][] = [
  ['python', 'Python'],
  ['node', 'Node.js（CommonJS）'],
  ['shell', 'Shell（Bash）'],
]

export const RUNTIME_FILTER_ITEMS: string[][] = [
  ['all', '全部运行时'],
  ['python', 'Python'],
  ['node', 'Node.js'],
  ['shell', 'Bash'],
]

export const STATUS_NAMES: Record<string, string> = {
  queued: '排队中',
  running: '执行中',
  success: '成功',
  failed: '失败',
  cancelled: '已停止',
  timed_out: '超时',
  interrupted: '已中断',
}

export const HISTORY_STATUS_ITEMS: string[][] = [
  ['', '全部状态'],
  ...Object.entries(STATUS_NAMES).map(([value, label]) => [value, label]),
]

export const RUN_STATUS_VALUES: ScriptRunStatus[] = [
  'queued',
  'running',
  'success',
  'failed',
  'cancelled',
  'timed_out',
  'interrupted',
]

export const NOTIFY_ON_CHOICES: string[][] = [
  ['failure', '仅失败 / 超时 / 中断时'],
  ['always', '每次执行结束'],
  ['never', '不通知'],
]

export const SEND_MODE_CHOICES: string[][] = [
  ['parallel', '并发发送'],
  ['sequential', '顺序发送'],
]

export const TRIGGER_NAMES: Record<string, string> = {
  manual: '手动',
  schedule: '定时',
}

export const TASK_SORT_ITEMS: string[][] = [
  ['', '默认排序'],
  ['name', '任务名称'],
  ['runtime', '运行时'],
  ['cron', '计划'],
  ['status', '状态'],
  ['next_run_at', '下次执行'],
]

export const HISTORY_SORT_ITEMS: string[][] = [
  ['', '默认排序（最新在前）'],
  ['task_name', '任务名称'],
  ['trigger', '触发方式'],
  ['status', '状态'],
  ['started_at', '开始时间'],
  ['finished_at', '结束时间'],
  ['exit_code', '退出码'],
]

export const ORDER_CHOICES: string[][] = [
  ['asc', '升序'],
  ['desc', '降序'],
]

/** 与云端页面一致的脚本示例，按运行时分三种。 */
export const EXAMPLES: Record<ScriptRuntime, string> = {
  python: 'import os\nprint("你好，FeatherNest！")\nprint(os.getenv("EXAMPLE", "未设置"))\n',
  node: 'console.log("你好，FeatherNest！")\nconsole.log(process.env.EXAMPLE ?? "未设置")\n',
  shell:
    '#!/usr/bin/env bash\nset -euo pipefail\nprintf "你好，FeatherNest！\\n"\nprintf "%s\\n" "${EXAMPLE:-未设置}"\n',
}

