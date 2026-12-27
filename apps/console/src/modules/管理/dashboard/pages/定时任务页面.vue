<script setup lang="ts">
import {
  computed,
  onBeforeUnmount,
  onMounted,
  reactive,
  ref,
  watch,
} from 'vue'
import { useRoute } from 'vue-router'
import {
  ElButton,
  ElCheckbox,
  ElForm,
  ElFormItem,
  ElIcon,
  ElInput,
  ElMessage,
  ElMessageBox,
  ElOption,
  ElPagination,
  ElPopover,
  ElSelect,
  ElSwitch,
} from 'element-plus'
import {
  Delete,
  Document,
  Filter,
  Plus,
  Search,
  VideoPause,
  VideoPlay,
} from '@element-plus/icons-vue'
import { watchDebounced } from '@vueuse/core'
import {
  BaseDialog,
  PencilEditIcon,
  RefreshButton,
  SortDirectionIcon,
  比较中文自然顺序 as 比较文本,
  补足刷新时长,
} from '@feathernest/ui'
import '@feathernest/ui/styles/manager.css'
import { 获取API错误消息 } from '../../../../shared/api'
import SendMode from '../components/发送模式设置.vue'
import { 获取推送渠道 } from '../../api'
import type { PushChannel } from '../../types'
import {
  删除脚本任务,
  执行脚本任务,
  获取脚本任务,
  获取脚本运行时,
  获取脚本文件,
  读取脚本文件,
  保存脚本文件,
  获取全局环境变量,
  保存全局环境变量 as 保存全局变量配置,
  安装Python依赖,
  安装Node依赖,
  保存脚本任务,
  获取脚本历史,
  获取脚本日志,
  停止脚本运行,
} from '../../scheduled-tasks'
import type { ScriptTask, ScriptTaskPayload, ScriptRun } from '../../scheduled-tasks'

const 任务列表 = ref<ScriptTask[]>([])
const 渠道列表 = ref<PushChannel[]>([])
const 运行时 = ref<Record<string, string | null>>({})
const 脚本文件数 = ref(0)
const 全局变量文本 = ref('{}')
const 全局变量键名 = ref<string[]>([])
const 依赖文本 = ref('')
const Node依赖文本 = ref('')
const 文件管理打开 = ref(false)
const 文件列表 = ref<{ path: string; size: number }[]>([])
const 当前文件路径 = ref('')
const 当前文件内容 = ref('')
const 文件保存中 = ref(false)
const 导入文件输入 = ref<HTMLInputElement>()
const 加载中 = ref(false)
const 标签页 = ref<'tasks' | 'history'>('tasks')
const 保存中 = ref(false)
const 操作中 = ref(false)
const 编辑打开 = ref(false)
const 编辑ID = ref<string | null>(null)
const 已有变量 = ref<string[]>([])
const 替换变量 = ref(false)
const 变量文本 = ref('{}')
const 历史列表 = ref<ScriptRun[]>([])
const 历史任务 = ref<string>('')
const 页码 = ref(1)
const 历史总数 = ref(0)
const 当前日志 = ref<ScriptRun | null>(null)
const 日志打开 = ref(false)
type TaskSortField = 'name' | 'runtime' | 'cron' | 'status' | 'next_run_at'
type HistorySortField =
  'task_name' | 'trigger' | 'status' | 'started_at' | 'finished_at' | 'exit_code'
const 任务排序字段 = ref<TaskSortField | ''>('')
const 任务排序方向 = ref<'asc' | 'desc'>('asc')
const 历史排序字段 = ref<HistorySortField | ''>('')
const 历史排序方向 = ref<'asc' | 'desc'>('desc')
type TaskRuntimeFilter = 'all' | ScriptTask['runtime']
type TaskStatusFilter = 'all' | 'enabled' | 'disabled'
type HistoryTriggerFilter = '' | 'manual' | 'schedule'
type HistoryStatusFilter =
  '' | 'queued' | 'running' | 'success' | 'failed' | 'cancelled' | 'timed_out' | 'interrupted'
const route = useRoute()
const 任务搜索词 = ref('')

// 支持从顶栏全站搜索结果带入关键词
watch(
  () => route.query.search,
  (值) => {
    const 关键词 = typeof 值 === 'string' ? 值 : ''
    if (任务搜索词.value === 关键词) return
    任务搜索词.value = 关键词
  },
  { immediate: true },
)

const 任务运行时筛选 = ref<TaskRuntimeFilter>('all')
const 任务状态筛选 = ref<TaskStatusFilter>('all')
const 历史搜索词 = ref('')
const 历史触发筛选 = ref<HistoryTriggerFilter>('')
const 历史状态筛选 = ref<HistoryStatusFilter>('')
const 任务运行时筛选选项: Array<{ label: string; value: TaskRuntimeFilter }> = [
  { label: '全部', value: 'all' },
  { label: 'Python', value: 'python' },
  { label: 'Node.js', value: 'node' },
  { label: 'Bash', value: 'shell' },
]
const 任务状态筛选选项: Array<{ label: string; value: TaskStatusFilter }> = [
  { label: '全部', value: 'all' },
  { label: '启用', value: 'enabled' },
  { label: '停用', value: 'disabled' },
]
const 历史触发筛选选项: Array<{ label: string; value: HistoryTriggerFilter }> = [
  { label: '全部', value: '' },
  { label: '手动', value: 'manual' },
  { label: '定时', value: 'schedule' },
]
const 示例 = {
  python: 'import os\nprint("你好，FeatherNest！")\nprint(os.getenv("EXAMPLE", "未设置"))\n',
  node: 'console.log("你好，FeatherNest！")\nconsole.log(process.env.EXAMPLE ?? "未设置")\n',
  shell:
    '#!/usr/bin/env bash\nset -euo pipefail\nprintf "你好，FeatherNest！\\n"\nprintf "%s\\n" "${EXAMPLE:-未设置}"\n',
}
const 表单 = reactive<ScriptTaskPayload>({
  name: '',
  runtime: 'python',
  script: 示例.python,
  cron: '0 9 * * *',
  timezone: 'Asia/Shanghai',
  enabled: false,
  notify_on: 'failure',
  send_mode: 'parallel',
  channel_ids: [],
  environment: null,
})
const 状态名称: Record<string, string> = {
  queued: '排队中',
  running: '执行中',
  success: '成功',
  failed: '失败',
  cancelled: '已停止',
  timed_out: '超时',
  interrupted: '已中断',
}
const 历史状态筛选选项: Array<{ label: string; value: HistoryStatusFilter }> = [
  { label: '全部', value: '' },
  ...Object.entries(状态名称).map(([value, label]) => ({
    label,
    value: value as HistoryStatusFilter,
  })),
]
const 运行时名称: Record<string, string> = {
  python: 'Python',
  node: 'Node.js',
  shell: 'Bash',
}
const 任务筛选数量 = computed(() => Number(任务运行时筛选.value !== 'all'))
const 历史筛选数量 = computed(
  () => Number(Boolean(历史任务.value)) + Number(Boolean(历史状态筛选.value)),
)
const 任务状态计数 = computed(() => {
  const enabled = 任务列表.value.filter((task) => task.enabled).length
  return {
    all: 任务列表.value.length,
    enabled,
    disabled: 任务列表.value.length - enabled,
  }
})
const 历史触发计数 = ref<{ all: number; manual: number; schedule: number } | null>(null)
const taskGridColumns = 'minmax(180px, 1.4fr) 88px minmax(160px, 1fr) 82px minmax(160px, 1fr) 112px'
const historyGridColumns =
  'minmax(170px, 1.3fr) 64px 100px minmax(150px, 1fr) minmax(150px, 1fr) 70px 80px'
const 活跃 = (run: ScriptRun) => ['queued', 'running'].includes(run.status)
const 时间 = (value: string | null) =>
  value ? new Date(value).toLocaleString('zh-CN', { hour12: false }) : '—'
const 报错 = (error: unknown) => ElMessage.error(获取API错误消息(error, '操作失败'))

function 任务排序图标(field: TaskSortField) {
  return 任务排序字段.value === field ? 任务排序方向.value : ''
}

function 历史排序图标(field: HistorySortField) {
  return 历史排序字段.value === field ? 历史排序方向.value : ''
}

function 切换任务排序(field: TaskSortField) {
  if (任务排序字段.value !== field) {
    任务排序字段.value = field
    任务排序方向.value = 'asc'
  } else if (任务排序方向.value === 'asc') {
    任务排序方向.value = 'desc'
  } else {
    任务排序字段.value = ''
    任务排序方向.value = 'asc'
  }
}

function 切换历史排序(field: HistorySortField) {
  if (历史排序字段.value !== field) {
    历史排序字段.value = field
    历史排序方向.value = field === 'started_at' ? 'desc' : 'asc'
  } else if (历史排序方向.value === 'asc') {
    历史排序方向.value = 'desc'
  } else {
    历史排序字段.value = ''
    历史排序方向.value = 'desc'
  }
  页码.value = 1
  void 刷新历史().catch(报错)
}

function 当前排序已启用() {
  return 标签页.value === 'tasks' ? Boolean(任务排序字段.value) : Boolean(历史排序字段.value)
}

function 重置当前排序() {
  if (标签页.value === 'tasks') {
    任务排序字段.value = ''
    任务排序方向.value = 'asc'
    return
  }
  历史排序字段.value = ''
  历史排序方向.value = 'desc'
  页码.value = 1
  void 刷新历史().catch(报错)
}

function 比较时间(left: string | null, right: string | null, direction: 1 | -1) {
  if (!left && !right) return 0
  if (!left) return 1
  if (!right) return -1
  return (new Date(left).getTime() - new Date(right).getTime()) * direction
}

const 筛选任务列表 = computed(() => {
  const keyword = 任务搜索词.value.trim().toLowerCase()
  return 任务列表.value.filter((task) => {
    if (任务运行时筛选.value !== 'all' && task.runtime !== 任务运行时筛选.value) {
      return false
    }
    if (任务状态筛选.value === 'enabled' && !task.enabled) {
      return false
    }
    if (任务状态筛选.value === 'disabled' && task.enabled) {
      return false
    }
    if (!keyword) {
      return true
    }
    return [task.name, task.script, task.cron, 运行时名称[task.runtime]]
      .join(' ')
      .toLowerCase()
      .includes(keyword)
  })
})

const 排序任务列表 = computed(() => {
  if (!任务排序字段.value) {
    return 筛选任务列表.value
  }
  const direction = 任务排序方向.value === 'asc' ? 1 : -1
  return [...筛选任务列表.value].sort((left, right) => {
    let result = 0
    switch (任务排序字段.value) {
      case 'name':
        result = 比较文本(left.name, right.name)
        break
      case 'runtime':
        result = 比较文本(
          运行时名称[left.runtime] ?? left.runtime,
          运行时名称[right.runtime] ?? right.runtime,
        )
        break
      case 'cron':
        result = 比较文本(left.cron, right.cron)
        break
      case 'status':
        result = Number(left.enabled) - Number(right.enabled)
        break
      case 'next_run_at':
        return 比较时间(left.next_run_at, right.next_run_at, direction)
    }
    return result * direction || 比较文本(left.name, right.name) || left.id.localeCompare(right.id)
  })
})

async function 刷新历史() {
  const data = await 获取脚本历史({
    taskId: 历史任务.value || undefined,
    page: 页码.value,
    sortBy: 历史排序字段.value || undefined,
    sortOrder: 历史排序字段.value ? 历史排序方向.value : undefined,
    keyword: 历史搜索词.value.trim() || undefined,
    trigger: 历史触发筛选.value || undefined,
    status: 历史状态筛选.value || undefined,
  })
  历史列表.value = data.items
  历史总数.value = data.total
  历史触发计数.value = data.counts ?? null
}

function 清除当前筛选() {
  if (标签页.value === 'tasks') {
    任务运行时筛选.value = 'all'
    return
  }
  历史状态筛选.value = ''
  历史任务.value = ''
  页码.value = 1
  void 刷新历史().catch(报错)
}

function 应用历史筛选() {
  页码.value = 1
  void 刷新历史().catch(报错)
}

function 选择历史触发筛选(value: HistoryTriggerFilter) {
  历史触发筛选.value = value
  应用历史筛选()
}

function 选择历史状态筛选(value: HistoryStatusFilter) {
  历史状态筛选.value = value
  应用历史筛选()
}

watchDebounced(
  历史搜索词,
  () => {
    if (标签页.value !== 'history') {
      return
    }
    页码.value = 1
    void 刷新历史().catch(报错)
  },
  { debounce: 260 },
)
async function 刷新() {
  if (加载中.value) return
  const 开始时刻 = performance.now()
  加载中.value = true
  try {
    const [tasks, runtimes, channels, files, globalEnvironment] = await Promise.all([
      获取脚本任务(),
      获取脚本运行时(),
      获取推送渠道(),
      获取脚本文件(),
      获取全局环境变量(),
    ])
    任务列表.value = tasks
    运行时.value = runtimes
    渠道列表.value = channels
    脚本文件数.value = files.length
    全局变量键名.value = globalEnvironment.keys
    await 刷新历史()
  } catch (error) {
    报错(error)
  } finally {
    await 补足刷新时长(开始时刻)
    加载中.value = false
  }
}

async function 保存全局变量() {
  try {
    const parsed: unknown = JSON.parse(全局变量文本.value)
    if (!parsed || Array.isArray(parsed) || typeof parsed !== 'object' || Object.values(parsed).some((value) => typeof value !== 'string')) {
      throw new Error('全局环境变量必须是由字符串键值组成的 JSON 对象')
    }
    const result = await 保存全局变量配置(parsed as Record<string, string>)
    全局变量键名.value = result.keys
    ElMessage.success('全局变量库已加密保存，所有任务共享')
  } catch (error) {
    ElMessage.error(error instanceof SyntaxError ? '全局环境变量 JSON 格式错误' : error instanceof Error ? error.message : '保存失败')
  }
}

async function 安装依赖() {
  const packages = 依赖文本.value.split(/[\s,]+/).filter(Boolean)
  if (!packages.length) return
  操作中.value = true
  try {
    await 安装Python依赖(packages)
    依赖文本.value = ''
    ElMessage.success('Python 依赖已安装并缓存')
  } catch (error) {
    报错(error)
  } finally {
    操作中.value = false
  }
}

async function 安装Node依赖包() {
  const packages = Node依赖文本.value.split(/[\s,]+/).filter(Boolean)
  if (!packages.length) return
  操作中.value = true
  try {
    await 安装Node依赖(packages)
    Node依赖文本.value = ''
    ElMessage.success('Node.js 依赖已安装并缓存')
  } catch (error) {
    报错(error)
  } finally {
    操作中.value = false
  }
}

async function 管理脚本文件() {
  try {
    文件列表.value = await 获取脚本文件()
    脚本文件数.value = 文件列表.value.length
    当前文件路径.value = 文件列表.value[0]?.path ?? ''
    if (当前文件路径.value) {
      当前文件内容.value = (await 读取脚本文件(当前文件路径.value)).content
    }
    文件管理打开.value = true
  } catch (error) {
    报错(error)
  }
}

async function 新建脚本文件() {
  try {
    const { value } = await ElMessageBox.prompt('请输入相对路径，例如 scripts/job.py。自定义通知脚本需命名为 custom-notification.py。', '新建脚本文件', {
      inputValue: 'scripts/new.py',
      inputPattern: /^(?!\/)(?!.*(?:^|\/)\.\.(?:\/|$))[A-Za-z0-9_.\-/]+$/,
      inputErrorMessage: '请输入有效的相对路径',
    })
    await 保存脚本文件(value, '')
    await 管理脚本文件()
    await 选择脚本文件(value)
  } catch (error) {
    if (error !== 'cancel' && error !== 'close') 报错(error)
  }
}

async function 导入脚本文件(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return
  if (!/^[A-Za-z0-9_.-]+$/.test(file.name) || file.size > 1_000_000) {
    ElMessage.error('文件名仅支持字母、数字、点、下划线和连字符，文件需小于 1 MB')
    return
  }
  try {
    const content = await file.text()
    await 保存脚本文件(file.name, content)
    await 管理脚本文件()
    await 选择脚本文件(file.name)
    ElMessage.success('脚本文件已导入')
  } catch (error) {
    报错(error)
  }
}

async function 选择脚本文件(path: string) {
  当前文件路径.value = path
  try {
    当前文件内容.value = (await 读取脚本文件(path)).content
  } catch (error) {
    报错(error)
  }
}

async function 保存脚本内容() {
  if (!当前文件路径.value) return
  文件保存中.value = true
  try {
    await 保存脚本文件(当前文件路径.value, 当前文件内容.value)
    ElMessage.success('脚本文件已保存')
  } catch (error) {
    报错(error)
  } finally {
    文件保存中.value = false
  }
}
function 编辑(task?: ScriptTask) {
  编辑ID.value = task?.id ?? null
  已有变量.value = task?.environment_keys ?? []
  替换变量.value = !task
  变量文本.value = '{}'
  Object.assign(
    表单,
    task
      ? {
          name: task.name,
          runtime: task.runtime,
          script: task.script,
          cron: task.cron,
          timezone: task.timezone,
          enabled: task.enabled,
          notify_on: task.notify_on,
          send_mode: task.send_mode,
          channel_ids: [...task.channel_ids],
          environment: null,
        }
      : {
          name: '',
          runtime: 'python',
          script: 示例.python,
          cron: '0 9 * * *',
          timezone: 'Asia/Shanghai',
          enabled: false,
          notify_on: 'failure',
          send_mode: 'parallel',
          channel_ids: [],
          environment: null,
        },
  )
  编辑打开.value = true
}
async function 保存() {
  保存中.value = true
  try {
    let environment: Record<string, string> | null = null
    if (替换变量.value) {
      const parsed: unknown = JSON.parse(变量文本.value)
      if (
        !parsed ||
        Array.isArray(parsed) ||
        typeof parsed !== 'object' ||
        Object.values(parsed).some((value) => typeof value !== 'string')
      ) {
        throw new Error('环境变量必须是由字符串键值组成的 JSON 对象')
      }
      environment = parsed as Record<string, string>
    }
    await 保存脚本任务(编辑ID.value, { ...表单, environment })
    编辑打开.value = false
    变量文本.value = '{}'
    ElMessage.success('任务已保存')
    await 刷新()
  } catch (error) {
    if (error instanceof SyntaxError) ElMessage.error('环境变量 JSON 格式错误')
    else if (error instanceof Error && error.message.startsWith('环境变量'))
      ElMessage.error(error.message)
    else 报错(error)
  } finally {
    保存中.value = false
  }
}
async function 执行(task: ScriptTask) {
  操作中.value = true
  try {
    await 执行脚本任务(task.id)
    ElMessage.success('已加入执行队列')
    await 刷新历史()
  } catch (error) {
    报错(error)
  } finally {
    操作中.value = false
  }
}
async function 删除(task: ScriptTask) {
  try {
    await ElMessageBox.confirm(`删除“${task.name}”？运行历史将保留。`, '删除任务', {
      type: 'warning',
    })
    await 删除脚本任务(task.id)
    await 刷新()
  } catch (error) {
    if (error !== 'cancel' && error !== 'close') 报错(error)
  }
}
async function 查看日志(run: ScriptRun) {
  try {
    当前日志.value = await 获取脚本日志(run.id)
    日志打开.value = true
  } catch (error) {
    报错(error)
  }
}
async function 停止(run: ScriptRun) {
  try {
    await 停止脚本运行(run.id)
    ElMessage.success('已请求停止')
    await 刷新历史()
  } catch (error) {
    报错(error)
  }
}
async function 筛选历史() {
  页码.value = 1
  try {
    await 刷新历史()
  } catch (error) {
    报错(error)
  }
}
let 轮询: ReturnType<typeof setInterval> | undefined
let 轮询中 = false
function 开始轮询() {
  if (轮询) return
  轮询 = setInterval(async () => {
    if (轮询中) return
    轮询中 = true
    try {
      await 刷新历史()
      if (日志打开.value && 当前日志.value) 当前日志.value = await 获取脚本日志(当前日志.value.id)
      任务列表.value = await 获取脚本任务()
    } catch {
      /* 后续轮询继续尝试，手动刷新会显示错误。 */
    } finally {
      轮询中 = false
    }
  }, 2500)
}
function 停止轮询() {
  clearInterval(轮询)
  轮询 = undefined
}
onMounted(() => {
  void 刷新()
  开始轮询()
})
onBeforeUnmount(停止轮询)
</script>

<template>
  <div class="manager-page schedule-manager">
    <header class="manager-head">
      <div>
        <h1>定时任务</h1>
        <p>{{ 任务列表.length }} 个任务 · {{ 脚本文件数 }} 个脚本文件 · {{ 历史总数 }} 条运行记录</p>
      </div>
      <div class="manager-head-actions">
        <RefreshButton :loading="加载中" @click="刷新" />
        <ElButton @click="管理脚本文件"><ElIcon><Document /></ElIcon><span>脚本文件 {{ 脚本文件数 }}</span></ElButton>
        <ElButton type="primary" @click="编辑()">
          <ElIcon><Plus /></ElIcon>
          <span>新建任务</span>
        </ElButton>
      </div>
    </header>

    <div class="manager-toolbar task-toolbar">
      <div class="manager-mode-nav" role="group" aria-label="定时任务视图">
        <button
          type="button"
          class="manager-mode-nav__item"
          :class="{ 'is-active': 标签页 === 'tasks' }"
          @click="标签页 = 'tasks'"
        >
          任务
        </button>
        <button
          type="button"
          class="manager-mode-nav__item"
          :class="{ 'is-active': 标签页 === 'history' }"
          @click="标签页 = 'history'"
        >
          运行历史
        </button>
      </div>

      <div class="manager-filters">
        <ElPopover
          popper-class="manager-popover"
          placement="bottom-end"
          :width="300"
          trigger="click"
        >
          <template #reference>
            <button
              type="button"
              class="manager-filter-button"
              :class="{ 'is-active': 标签页 === 'tasks' ? 任务筛选数量 > 0 : 历史筛选数量 > 0 }"
            >
              <ElIcon><Filter /></ElIcon>
              <span>筛选</span>
              <small v-if="标签页 === 'tasks' ? 任务筛选数量 > 0 : 历史筛选数量 > 0">
                {{ 标签页 === 'tasks' ? 任务筛选数量 : 历史筛选数量 }}
              </small>
            </button>
          </template>

          <div class="manager-filter-panel">
            <template v-if="标签页 === 'tasks'">
              <div class="manager-filter-group">
                <label>运行时</label>
                <div class="manager-filter-chips">
                  <button
                    v-for="option in 任务运行时筛选选项"
                    :key="option.value"
                    type="button"
                    class="manager-filter-chip"
                    :class="{ 'is-active': 任务运行时筛选 === option.value }"
                    @click="任务运行时筛选 = option.value"
                  >
                    {{ option.label }}
                  </button>
                </div>
              </div>
            </template>

            <template v-else>
              <div class="manager-filter-group">
                <label>任务</label>
                <ElSelect
                  v-model="历史任务"
                  clearable
                  placeholder="全部任务"
                  class="full-width"
                  @change="筛选历史"
                >
                  <ElOption
                    v-for="task in 任务列表"
                    :key="task.id"
                    :label="task.name"
                    :value="task.id"
                  />
                </ElSelect>
              </div>
              <div class="manager-filter-group">
                <label>运行状态</label>
                <div class="manager-filter-chips">
                  <button
                    v-for="option in 历史状态筛选选项"
                    :key="option.value"
                    type="button"
                    class="manager-filter-chip"
                    :class="{ 'is-active': 历史状态筛选 === option.value }"
                    @click="选择历史状态筛选(option.value)"
                  >
                    {{ option.label }}
                  </button>
                </div>
              </div>
            </template>

            <div class="manager-filter-footer">
              <span>
                已选
                {{ 标签页 === 'tasks' ? 任务筛选数量 : 历史筛选数量 }}
                个条件
              </span>
              <button type="button" class="text-btn" @click="清除当前筛选">清除筛选</button>
            </div>
          </div>
        </ElPopover>

        <button
          v-if="当前排序已启用()"
          type="button"
          class="manager-filter-button"
          @click="重置当前排序"
        >
          默认排序
        </button>

        <label v-if="标签页 === 'tasks'" class="manager-search">
          <ElIcon><Search /></ElIcon>
          <input v-model="任务搜索词" type="search" placeholder="搜索任务名称或脚本" />
        </label>
        <label v-else class="manager-search">
          <ElIcon><Search /></ElIcon>
          <input v-model="历史搜索词" type="search" placeholder="搜索任务名称" />
        </label>
      </div>
    </div>

    <div class="manager-tabs-row task-tabs-row">
      <nav v-if="标签页 === 'tasks'" class="manager-tabs" aria-label="任务状态分类">
        <button
          v-for="option in 任务状态筛选选项"
          :key="option.value"
          type="button"
          class="manager-tab"
          :class="{ 'is-active': 任务状态筛选 === option.value }"
          @click="任务状态筛选 = option.value"
        >
          {{ option.label }}<small>{{ 任务状态计数[option.value] }}</small>
        </button>
      </nav>
      <nav v-else class="manager-tabs" aria-label="运行历史触发分类">
        <button
          v-for="option in 历史触发筛选选项"
          :key="option.value"
          type="button"
          class="manager-tab"
          :class="{ 'is-active': 历史触发筛选 === option.value }"
          @click="选择历史触发筛选(option.value)"
        >
          {{ option.label }}
          <small v-if="历史触发计数">{{
            历史触发计数[option.value === '' ? 'all' : option.value]
          }}</small>
        </button>
      </nav>
      <span class="runtime-hint">
        <span v-for="(label, key) in 运行时名称" :key="key" class="manager-status">
          <i :class="运行时[key] ? 'manager-dot--success' : 'manager-dot--muted'" />
          {{ label }}
        </span>
      </span>
    </div>

    <div v-show="标签页 === 'tasks'" class="manager-list-body schedule-list">
      <div v-if="!排序任务列表.length" class="manager-empty">
        {{ 任务列表.length ? '没有符合筛选条件的任务' : '还没有任务，点击右上角新建' }}
      </div>
      <div v-else class="manager-table task-table">
        <div
          class="manager-row manager-row-head"
          :style="{ '--manager-grid-columns': taskGridColumns }"
        >
          <button
            type="button"
            class="manager-sort-heading"
            :class="{ 'is-active': 任务排序字段 === 'name' }"
            @click="切换任务排序('name')"
          >
            <span>任务</span>
            <ElIcon><SortDirectionIcon :direction="任务排序图标('name')" /></ElIcon>
          </button>
          <button
            type="button"
            class="manager-sort-heading"
            :class="{ 'is-active': 任务排序字段 === 'runtime' }"
            @click="切换任务排序('runtime')"
          >
            <span>运行时</span>
            <ElIcon><SortDirectionIcon :direction="任务排序图标('runtime')" /></ElIcon>
          </button>
          <button
            type="button"
            class="manager-sort-heading"
            :class="{ 'is-active': 任务排序字段 === 'cron' }"
            @click="切换任务排序('cron')"
          >
            <span>计划</span>
            <ElIcon><SortDirectionIcon :direction="任务排序图标('cron')" /></ElIcon>
          </button>
          <button
            type="button"
            class="manager-sort-heading"
            :class="{ 'is-active': 任务排序字段 === 'status' }"
            @click="切换任务排序('status')"
          >
            <span>状态</span>
            <ElIcon><SortDirectionIcon :direction="任务排序图标('status')" /></ElIcon>
          </button>
          <button
            type="button"
            class="manager-sort-heading"
            :class="{ 'is-active': 任务排序字段 === 'next_run_at' }"
            @click="切换任务排序('next_run_at')"
          >
            <span>下次执行</span>
            <ElIcon><SortDirectionIcon :direction="任务排序图标('next_run_at')" /></ElIcon>
          </button>
          <div class="manager-fixed-actions"><span>操作</span></div>
        </div>

        <div
          v-for="task in 排序任务列表"
          :key="task.id"
          class="manager-row"
          :style="{ '--manager-grid-columns': taskGridColumns }"
        >
          <div class="task-name-cell">
            <strong class="manager-truncate">{{ task.name }}</strong>
            <span class="manager-muted manager-truncate">{{
              task.script.split('\n')[0] || '无脚本内容'
            }}</span>
          </div>
          <span class="manager-muted">{{ 运行时名称[task.runtime] ?? task.runtime }}</span>
          <div class="task-plan">
            <code>{{ task.cron }}</code>
            <small>{{ task.timezone }}</small>
          </div>
          <span class="manager-status">
            <i :class="task.enabled ? 'manager-dot--success' : 'manager-dot--muted'" />
            {{ task.enabled ? '启用' : '停用' }}
          </span>
          <span class="manager-date">{{ 时间(task.next_run_at) }}</span>
          <div class="manager-fixed-actions">
            <div class="manager-ops">
              <button type="button" title="立即执行" :disabled="操作中" @click="执行(task)">
                <ElIcon><VideoPlay /></ElIcon>
              </button>
              <button type="button" title="编辑任务" @click="编辑(task)">
                <ElIcon><PencilEditIcon /></ElIcon>
              </button>
              <button type="button" class="manager-delete" title="删除任务" @click="删除(task)">
                <ElIcon><Delete /></ElIcon>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>

    <div v-show="标签页 === 'history'" class="manager-list-body history-pane">
      <div class="history-scroll">
        <div v-if="!历史列表.length" class="manager-empty">暂无运行记录</div>
        <div v-else class="manager-table history-table">
          <div
            class="manager-row manager-row-head"
            :style="{ '--manager-grid-columns': historyGridColumns }"
          >
            <button
              type="button"
              class="manager-sort-heading"
              :class="{ 'is-active': 历史排序字段 === 'task_name' }"
              @click="切换历史排序('task_name')"
            >
              <span>任务</span>
              <ElIcon><SortDirectionIcon :direction="历史排序图标('task_name')" /></ElIcon>
            </button>
            <button
              type="button"
              class="manager-sort-heading"
              :class="{ 'is-active': 历史排序字段 === 'trigger' }"
              @click="切换历史排序('trigger')"
            >
              <span>触发</span>
              <ElIcon><SortDirectionIcon :direction="历史排序图标('trigger')" /></ElIcon>
            </button>
            <button
              type="button"
              class="manager-sort-heading"
              :class="{ 'is-active': 历史排序字段 === 'status' }"
              @click="切换历史排序('status')"
            >
              <span>状态</span>
              <ElIcon><SortDirectionIcon :direction="历史排序图标('status')" /></ElIcon>
            </button>
            <button
              type="button"
              class="manager-sort-heading"
              :class="{ 'is-active': 历史排序字段 === 'started_at' }"
              @click="切换历史排序('started_at')"
            >
              <span>开始时间</span>
              <ElIcon><SortDirectionIcon :direction="历史排序图标('started_at')" /></ElIcon>
            </button>
            <button
              type="button"
              class="manager-sort-heading"
              :class="{ 'is-active': 历史排序字段 === 'finished_at' }"
              @click="切换历史排序('finished_at')"
            >
              <span>结束时间</span>
              <ElIcon><SortDirectionIcon :direction="历史排序图标('finished_at')" /></ElIcon>
            </button>
            <button
              type="button"
              class="manager-sort-heading"
              :class="{ 'is-active': 历史排序字段 === 'exit_code' }"
              @click="切换历史排序('exit_code')"
            >
              <span>退出码</span>
              <ElIcon><SortDirectionIcon :direction="历史排序图标('exit_code')" /></ElIcon>
            </button>
            <div class="manager-fixed-actions"><span>操作</span></div>
          </div>

          <div
            v-for="run in 历史列表"
            :key="run.id"
            class="manager-row"
            :style="{ '--manager-grid-columns': historyGridColumns }"
          >
            <div class="task-name-cell">
              <strong class="manager-truncate">{{ run.task_name }}</strong>
              <span class="manager-muted">{{ 时间(run.created_at) }}</span>
            </div>
            <span class="manager-muted">{{ run.trigger === 'manual' ? '手动' : '定时' }}</span>
            <span class="manager-status">
              <i
                :class="
                  run.status === 'success'
                    ? 'manager-dot--success'
                    : 活跃(run)
                      ? 'manager-dot--primary'
                      : 'manager-dot--danger'
                "
              />
              {{ run.cancel_requested && 活跃(run) ? '正在停止' : 状态名称[run.status] }}
            </span>
            <span class="manager-date">{{ 时间(run.started_at || run.created_at) }}</span>
            <span class="manager-date">{{ 时间(run.finished_at) }}</span>
            <span class="manager-muted">{{ run.exit_code ?? '—' }}</span>
            <div class="manager-fixed-actions">
              <div class="manager-ops">
                <button type="button" title="查看日志" @click="查看日志(run)">
                  <ElIcon><Document /></ElIcon>
                </button>
                <button
                  v-if="活跃(run)"
                  type="button"
                  class="manager-delete"
                  title="停止运行"
                  :disabled="run.cancel_requested"
                  @click="停止(run)"
                >
                  <ElIcon><VideoPause /></ElIcon>
                </button>
              </div>
            </div>
          </div>
        </div>

        <div v-if="历史列表.length" class="pagination-row">
          <ElPagination
            v-model:current-page="页码"
            :page-size="20"
            :total="历史总数"
            layout="total, prev, pager, next"
            @current-change="刷新历史().catch(报错)"
          />
        </div>
      </div>
    </div>

    <BaseDialog
      v-model="编辑打开"
      width="850px"
      class="manager-dialog"
      destroy-on-close
      @closed="变量文本 = '{}'"
    >
      <template #header>
        <div class="manager-dialog-header">
          <i />
          <strong>{{ 编辑ID ? '编辑任务' : '新建任务' }}</strong>
          <span>脚本、调度与通知配置</span>
        </div>
      </template>

      <ElForm
        class="manager-dialog-form"
        label-position="top"
        require-asterisk-position="right"
        @submit.prevent="保存"
      >
        <div class="manager-form-section">基础信息</div>
        <div class="form-grid">
          <ElFormItem label="任务名称" required>
            <ElInput v-model="表单.name" maxlength="100" placeholder="例如：每日数据备份" />
          </ElFormItem>
          <ElFormItem label="运行状态">
            <div class="manager-switch-row">
              <div class="manager-switch-copy">
                <strong>启用定时执行</strong>
                <span>关闭后仍可手动执行</span>
              </div>
              <ElSwitch v-model="表单.enabled" />
            </div>
          </ElFormItem>
        </div>

        <div class="manager-form-section">运行环境</div>
        <div class="form-grid">
          <ElFormItem label="运行时" required>
            <ElSelect v-model="表单.runtime" class="full-width">
              <ElOption label="Python" value="python" />
              <ElOption label="Node.js（CommonJS）" value="node" />
              <ElOption label="Shell（Bash）" value="shell" />
            </ElSelect>
          </ElFormItem>
          <ElFormItem label="Cron 表达式" required>
            <ElInput v-model="表单.cron" placeholder="0 9 * * *" />
            <span class="field-tip">每天 9 点：0 9 * * *；每 30 分钟：*/30 * * * *</span>
          </ElFormItem>
          <ElFormItem label="时区" required>
            <ElInput v-model="表单.timezone" placeholder="Asia/Shanghai" />
          </ElFormItem>
        </div>

        <div class="manager-form-section">脚本内容</div>
        <ElFormItem label="脚本" required>
          <ElInput
            v-model="表单.script"
            type="textarea"
            :rows="13"
            class="code-input"
            spellcheck="false"
          />
          <button
            type="button"
            class="inline-text-action"
            @click="表单.script = 示例[表单.runtime]"
          >
            填入当前运行时示例（替换正文）
          </button>
        </ElFormItem>

        <ElFormItem label="环境变量">
          <div class="environment">
            <p>已保存的变量名：{{ 已有变量.join('、') || '无' }}。变量值加密保存，保存后不回显。</p>
            <ElCheckbox v-model="替换变量">整体替换环境变量（填写 {} 可清空）</ElCheckbox>
            <ElInput
              v-if="替换变量"
              v-model="变量文本"
              type="textarea"
              :rows="4"
              class="code-input"
              placeholder='{"EXAMPLE": "示例值"}'
              spellcheck="false"
            />
          </div>
        </ElFormItem>

        <div class="manager-form-section">全局变量库与依赖</div>
        <ElFormItem label="共享环境变量">
          <div class="environment">
            <p>所有任务共享；任务同名变量优先。已保存变量名：{{ 全局变量键名.join('、') || '无' }}。保存会整体替换变量库，变量值不回显。</p>
            <ElInput v-model="全局变量文本" type="textarea" :rows="3" class="code-input" placeholder='{"TOKEN": "密钥值"}' spellcheck="false" />
            <ElButton @click="保存全局变量">保存全局变量库</ElButton>
          </div>
        </ElFormItem>

        <ElFormItem label="安装 Python 依赖">
          <div class="environment">
            <p>包安装到持久缓存目录，后续任务可直接导入。自定义通知脚本命名为 custom-notification.py，可通过全局变量 FEATHERNEST_PUSH_TOKEN 调用 /api/v1/notifications/send。</p>
            <ElInput v-model="依赖文本" placeholder="requests==2.32.3, beautifulsoup4" />
            <ElButton :loading="操作中" @click="安装依赖">安装并缓存</ElButton>
          </div>
        </ElFormItem>
        <ElFormItem label="安装 Node.js 依赖">
          <div class="environment">
            <p>安装到共享 node_modules 持久缓存目录，使用逗号或空格分隔包名。</p>
            <ElInput v-model="Node依赖文本" placeholder="axios lodash@4.17.21" />
            <ElButton :loading="操作中" @click="安装Node依赖包">安装并缓存</ElButton>
          </div>
        </ElFormItem>

        <div class="manager-form-section">结果通知</div>
        <div class="form-grid">
          <ElFormItem label="通知时机">
            <ElSelect v-model="表单.notify_on" class="full-width">
              <ElOption label="仅失败 / 超时 / 中断时" value="failure" />
              <ElOption label="每次执行结束" value="always" />
              <ElOption label="不通知" value="never" />
            </ElSelect>
          </ElFormItem>
          <ElFormItem label="通知渠道">
            <ElSelect
              v-model="表单.channel_ids"
              multiple
              placeholder="选择已配置渠道"
              class="full-width"
            >
              <ElOption
                v-for="channel in 渠道列表"
                :key="channel.id"
                :label="channel.name + (channel.enabled ? '' : '（已停用）')"
                :value="channel.id"
                :disabled="!channel.enabled"
              />
            </ElSelect>
          </ElFormItem>
        </div>
        <ElFormItem v-if="表单.notify_on !== 'never'" label="发送模式">
          <SendMode v-model="表单.send_mode" v-model:order="表单.channel_ids" :items="渠道列表" />
        </ElFormItem>
        <p class="hint">
          脚本文件、依赖缓存和运行日志保存在持久数据卷；任务不设执行超时，退出码 0
          表示成功。脚本具有后端进程的系统权限，请仅运行自己信任的脚本。
        </p>
      </ElForm>

      <template #footer>
        <div class="manager-dialog-footer">
          <span>保存后按 Cron 表达式自动调度</span>
          <ElButton @click="编辑打开 = false">取消</ElButton>
          <ElButton type="primary" :loading="保存中" @click="保存">保存任务</ElButton>
        </div>
      </template>
    </BaseDialog>

    <BaseDialog v-model="日志打开" width="900px" class="manager-dialog">
      <template #header>
        <div class="manager-dialog-header">
          <i />
          <strong>{{ 当前日志?.task_name ?? '运行日志' }}</strong>
          <span>实时输出与执行结果</span>
        </div>
      </template>

      <div v-if="当前日志" class="log-dialog-body">
        <div class="log-summary">
          <span class="manager-status">
            <i
              :class="
                当前日志.status === 'success'
                  ? 'manager-dot--success'
                  : 活跃(当前日志)
                    ? 'manager-dot--primary'
                    : 'manager-dot--danger'
              "
            />
            {{ 状态名称[当前日志.status] }}
          </span>
          <span>退出码：{{ 当前日志.exit_code ?? '—' }}</span>
          <span>日志每 2.5 秒刷新</span>
          <ElButton
            v-if="活跃(当前日志)"
            text
            type="danger"
            :disabled="当前日志.cancel_requested"
            @click="停止(当前日志)"
          >
            停止运行
          </ElButton>
        </div>
        <p v-if="当前日志.error" class="error">{{ 当前日志.error }}</p>
        <pre class="log-output">{{ 当前日志.output || '暂无输出' }}</pre>
        <p v-if="当前日志.output_truncated" class="hint">输出已超过上限，仅保留前 100 万字符。</p>
        <p
          v-for="result in 当前日志.notification_results"
          :key="result.channel_id"
          class="notification-result"
        >
          通知 · {{ result.name || result.channel_id }}：{{
            result.success ? '发送成功' : result.error || '发送失败'
          }}
        </p>
      </div>

      <template #footer>
        <div class="manager-dialog-footer">
          <span>运行中的任务会持续追加输出</span>
          <ElButton @click="日志打开 = false">关闭</ElButton>
        </div>
      </template>
    </BaseDialog>

    <BaseDialog v-model="文件管理打开" width="1000px" class="manager-dialog">
      <template #header>
        <div class="manager-dialog-header"><i /><strong>脚本文件</strong><span>保存在持久目录，可在线查看与编辑</span></div>
      </template>
      <div class="environment">
        <div class="manager-head-actions">
          <ElButton @click="新建脚本文件">新建脚本</ElButton>
          <ElButton @click="导入文件输入?.click()">导入本地文件</ElButton>
          <input ref="导入文件输入" type="file" accept=".py,.js,.cjs,.sh,.txt" hidden @change="导入脚本文件" />
        </div>
        <ElSelect v-model="当前文件路径" class="full-width" placeholder="选择脚本文件" @change="选择脚本文件">
          <ElOption v-for="file in 文件列表" :key="file.path" :label="`${file.path}（${file.size} 字节）`" :value="file.path" />
        </ElSelect>
        <ElInput v-if="当前文件路径" v-model="当前文件内容" type="textarea" :rows="24" class="code-input" spellcheck="false" />
        <p v-else class="manager-empty">还没有脚本文件；先创建并保存一个任务。</p>
      </div>
      <template #footer>
        <div class="manager-dialog-footer"><span>{{ 当前文件路径 || '—' }}</span><ElButton @click="文件管理打开 = false">关闭</ElButton><ElButton type="primary" :disabled="!当前文件路径" :loading="文件保存中" @click="保存脚本内容">保存文件</ElButton></div>
      </template>
    </BaseDialog>
  </div>
</template>

<style scoped>
.schedule-manager {
  min-width: 0;
}

.schedule-manager .manager-head-actions {
  flex-wrap: wrap;
}

.task-toolbar {
  display: flex;
  align-items: center;
  flex: none;
  margin-top: 18px;
  min-height: 30px;
}

.task-toolbar .manager-filters {
  margin-left: auto;
  flex-wrap: wrap;
}

.task-toolbar .manager-filter-button {
  font-size: 11.5px;
}

.schedule-manager .manager-tabs-row {
  margin-top: 8px;
}

.runtime-hint {
  display: inline-flex;
  align-items: center;
  align-self: center;
  gap: 14px;
  flex: none;
  padding-bottom: 1px;
  white-space: nowrap;
}

.runtime-hint .manager-status {
  font-size: 11.5px;
}

.task-toolbar .manager-search {
  width: 250px;
}

.text-btn {
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--manager-muted);
  font: inherit;
  font-size: 11px;
  cursor: pointer;
}

.text-btn:hover {
  color: var(--el-color-primary);
}

.schedule-list {
  scrollbar-gutter: stable;
}

.task-table,
.history-table {
  min-width: 940px;
}

.task-name-cell {
  display: grid;
  gap: 3px;
  min-width: 0;
}

.task-name-cell strong {
  overflow: hidden;
  color: var(--manager-ink);
  font-size: 12.5px;
  font-weight: 500;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.task-plan {
  display: flex;
  align-items: baseline;
  gap: 6px;
  min-width: 0;
}

.task-plan code {
  overflow: hidden;
  color: var(--manager-ink-2);
  font-family: ui-monospace, 'SF Mono', Consolas, monospace;
  font-size: 11.5px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.task-plan small {
  flex: 1;
  overflow: hidden;
  color: var(--manager-placeholder);
  font-size: 10.5px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.history-pane {
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

.history-scroll {
  flex: 1;
  min-height: 0;
  overflow: auto;
  scrollbar-gutter: stable;
}

.manager-select {
  width: 220px;
}

.manager-select :deep(.el-select__wrapper) {
  min-height: 30px;
  border-radius: 5px;
  font-size: 12px;
}

.pagination-row {
  display: flex;
  justify-content: flex-end;
  padding: 14px 0;
}

.log-dialog-body {
  max-height: calc(90dvh - 152px);
  overflow-y: auto;
  padding: 16px 20px 18px;
  scrollbar-gutter: stable;
}

.log-summary {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 12px;
  margin-bottom: 12px;
  color: var(--manager-muted);
  font-size: 11.5px;
}

.log-summary :deep(.el-button) {
  margin-left: auto;
}

.form-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0 16px;
}

.full-width {
  width: 100%;
}

.field-tip {
  margin-top: 4px;
  color: var(--manager-placeholder);
  font-size: 10.5px;
  line-height: 1.5;
}

.inline-text-action {
  margin-top: 7px;
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--manager-muted);
  font: inherit;
  font-size: 11px;
  cursor: pointer;
}

.inline-text-action:hover {
  color: var(--el-color-primary);
}

.environment {
  display: grid;
  gap: 8px;
  width: 100%;
}

.environment p {
  margin: 0;
  color: var(--manager-muted);
  font-size: 11.5px;
  line-height: 1.6;
}

.code-input :deep(textarea) {
  font-family: Consolas, 'Courier New', monospace;
  font-size: 12px;
  line-height: 1.6;
}

.hint {
  margin: 0;
  color: var(--manager-placeholder);
  font-size: 11px;
  line-height: 1.65;
}

.error {
  margin: 0 0 10px;
  color: var(--el-color-danger);
  font-size: 12px;
}

.log-output {
  min-height: 300px;
  max-height: 52vh;
  margin: 0;
  overflow: auto;
  padding: 14px 16px;
  border: 1px solid var(--manager-line);
  border-radius: 5px;
  background: var(--manager-hover);
  color: var(--manager-ink-2);
  font-family: Consolas, 'Courier New', monospace;
  font-size: 11.5px;
  line-height: 1.65;
  overflow-wrap: anywhere;
  white-space: pre-wrap;
  scrollbar-gutter: stable;
}

.log-dialog-body .hint {
  margin-top: 8px;
}

.notification-result {
  margin: 8px 0 0;
  color: var(--manager-ink-2);
  font-size: 11.5px;
}

@media (max-width: 760px) {
  .manager-head {
    flex-wrap: wrap;
    gap: 12px;
  }

  .schedule-manager .manager-head-actions {
    width: 100%;
    justify-content: flex-start;
    gap: 6px;
  }

  .task-toolbar {
    align-items: stretch;
    flex-direction: column;
    gap: 8px;
  }

  .task-toolbar .manager-mode-nav {
    align-self: flex-start;
  }

  .task-toolbar .manager-filters {
    margin-left: 0;
    flex-wrap: wrap;
  }

  .task-toolbar .manager-search {
    width: 100%;
  }

  .manager-tabs-row {
    flex-wrap: wrap;
    row-gap: 6px;
  }

  .runtime-hint {
    width: 100%;
    padding-bottom: 6px;
  }

  .manager-select {
    width: 100%;
  }

  .form-grid {
    grid-template-columns: 1fr;
  }
}
</style>
