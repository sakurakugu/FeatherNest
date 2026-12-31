<script setup lang="ts">
import ReminderEditor from '../../components/待办提醒.vue'
/* global HTMLInputElement */
import {
  ArrowLeft,
  CircleCheck,
  CircleCheckFilled,
  Delete,
  Download,
  Filter,
  Plus,
  RefreshRight,
  Search,
  Star,
  Upload,
  WarningFilled,
} from '@element-plus/icons-vue'
import {
  BaseDialog,
  PencilEditIcon,
  RefreshButton,
  SortDirectionIcon,
  TagInlineInput,
  比较中文自然顺序,
  使用路由搜索同步,
  补足刷新时长,
} from '@feathernest/ui'
import '@feathernest/ui/styles/manager.css'
import {
  ElButton,
  ElCheckbox,
  ElDatePicker,
  ElForm,
  ElFormItem,
  ElIcon,
  ElInput,
  ElInputNumber,
  ElMessage,
  ElOption,
  ElPopover,
  ElSelect,
  ElSlider,
  ElSwitch,
  ElTimePicker,
  ElTooltip,
} from 'element-plus'
import { storeToRefs } from 'pinia'
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import TodoGantt from '../../components/待办甘特图.vue'
import { 使用待办页面批量操作 } from '../../composables/page-batch-actions'
import { 使用待办删除确认 } from '../../composables/page-delete-confirm'
import {
  todoPinFilterLabel,
  使用待办页面过滤器,
  type TodoPinFilter,
  type TodoViewMode,
} from '../../composables/page-filters'
import { 使用待办页面多选 } from '../../composables/page-multi-select'
import { 使用待办页面传输 } from '../../composables/page-transfer'
import {
  从待办创建编辑表单,
  创建空待办表单,
  创建空待办编辑表单,
  构建待办创建负载,
  构建待办更新负载,
  解析标签输入,
} from '../../helpers/todo-form'
import {
  是否临近截止,
  是否逾期,
  按状态和置顶创建排序待办,
  获取优先级强调色,
  获取象限,
  获取循环文本,
  格式化日期时间,
  格式化精确日期时间,
  获取回收站剩余删除文本,
  解析标签,
  recurrenceOptions,
  statusLabel,
} from '../../helpers/todo-item'
import {
  使用待办存储,
  type RecurrenceType,
  type Todo,
  type TodoCreateParams,
  type TodoStatus,
  type TodoUpdateParams,
} from '../../store'

type InputInstance = InstanceType<typeof ElInput>

const todoStore = 使用待办存储()
const { todos, deletedTodos, deletedLoaded } = storeToRefs(todoStore)
const route = useRoute()
/** 已经通过路由参数打开过的待办，避免重复弹窗 */
const openedTargetId = ref('')

/** 视图模式：list 列表 / cards 卡片 / quadrants 四象限 / gantt 时间条 / important 重要日 */
const viewMode = ref<TodoViewMode>('list')
/** 是否处于回收站 */
const showRecycleBin = ref(false)

const 视图选项 = [
  { value: 'list', label: '列表' },
  { value: 'cards', label: '卡片' },
  { value: 'quadrants', label: '四象限' },
  { value: 'gantt', label: '时间条' },
  { value: 'important', label: '重要日' },
] as const satisfies readonly { value: TodoViewMode, label: string }[]

const 可用视图选项 = computed(() => (
  showRecycleBin.value
    ? 视图选项.filter((item) => item.value === 'list' || item.value === 'important')
    : 视图选项
))

/* ---------------- 筛选与排序 ---------------- */

const {
  selectedStatuses,
  searchKeyword,
  pinFilter,
  recurrenceFilter,
  selectedTags,
  filteredImportantTodos,
  filteredDeletedImportantTodos,
  isImportantRecycleBinView,
  currentTodos,
  statusGroups,
  hasSearchKeyword,
  extraFilterCount,
  hasAnyFilters,
  recurrenceFilterLabel,
  selectAllStatuses,
  removeSelectedTag,
  resetAllFilters,
} = 使用待办页面过滤器({
  todos,
  deletedTodos,
  viewMode,
  showRecycleBin,
})
使用路由搜索同步(searchKeyword)

/** 当前标签页对应的状态筛选 */
const 当前状态筛选 = computed<'all' | TodoStatus>(() => (
  selectedStatuses.value.length === 2 ? 'all' : (selectedStatuses.value[0] ?? 'all')
))

function 设置状态筛选(value: 'all' | TodoStatus) {
  if (value === 'all') {
    selectAllStatuses()
    return
  }
  selectedStatuses.value = [value]
}

type 排序键 = '' | 'title' | 'end_date' | 'status' | 'importance' | 'urgency'

const 排序选项 = [
  { value: 'title', label: '标题' },
  { value: 'end_date', label: '截止时间' },
  { value: 'importance', label: '重要程度' },
  { value: 'urgency', label: '紧急程度' },
  { value: 'created_at', label: '创建时间' },
] as const satisfies readonly { value: Exclude<排序键, ''> | 'created_at', label: string }[]

const 排序字段 = ref<排序键 | 'created_at'>('')
const 排序方向 = ref<'asc' | 'desc'>('asc')

function 切换排序(field: 排序键 | 'created_at') {
  if (排序字段.value !== field) {
    排序字段.value = field
    排序方向.value = 'asc'
    return
  }
  if (排序方向.value === 'asc') {
    排序方向.value = 'desc'
    return
  }
  排序字段.value = ''
  排序方向.value = 'asc'
}

function 排序方向图标(field: 排序键 | 'created_at'): 'asc' | 'desc' | '' {
  return 排序字段.value === field ? 排序方向.value : ''
}

function 排序提示(field: 排序键 | 'created_at', label: string): string {
  const 方向 = 排序方向图标(field) === 'asc' ? '升序' : 排序方向图标(field) === 'desc' ? '降序' : '默认排序'
  return `${label}，${方向}`
}

/** 当前生效的附加筛选数量 */
const 筛选数量 = computed(() => extraFilterCount.value)

/** 是否启用了搜索、置顶、循环或标签筛选 */
const 已生效筛选 = computed(() => (
  Boolean(searchKeyword.value.trim())
  || pinFilter.value !== 'all'
  || recurrenceFilter.value !== 'all'
  || selectedTags.value.length > 0
))

const 循环筛选选项 = computed(() => [
  { value: 'all' as const, label: '全部' },
  { value: 'recurring' as const, label: '仅循环' },
  { value: 'none' as const, label: '不循环' },
  ...recurrenceOptions
    .filter((option) => option.value !== 'none')
    .map((option) => ({ value: option.value, label: option.label })),
])

function 切换标签筛选(tag: string) {
  if (selectedTags.value.includes(tag)) {
    removeSelectedTag(tag)
    return
  }
  selectedTags.value = [...selectedTags.value, tag]
}

/** 已有标签（排除重要日标记） */
const 可筛选标签 = computed(() => {
  const 标签集 = new Set<string>()
  todos.value.forEach((todo) => {
    解析标签(todo.tags).forEach((tag) => {
      if (tag !== '重要日') {
        标签集.add(tag)
      }
    })
  })
  return [...标签集].sort((左, 右) => 左.localeCompare(右, 'zh-CN'))
})

/* ---------------- 列表数据 ---------------- */

function 是否为重要日(todo: Todo): boolean {
  return Boolean(todo.tags?.includes('重要日'))
}

const 统计信息 = computed(() => {
  const 普通待办 = todos.value.filter((todo) => !是否为重要日(todo))
  const 重要日 = todos.value.filter(是否为重要日)
  return {
    普通待办,
    重要日,
    已完成: 普通待办.filter((todo) => todo.status === 'done').length,
  }
})

const 页面标题 = computed(() => {
  if (showRecycleBin.value) {
    return viewMode.value === 'important' ? '重要日回收站' : '待办回收站'
  }
  return viewMode.value === 'important' ? '重要日' : '待办事项'
})

const 页面摘要 = computed(() => {
  if (showRecycleBin.value) {
    const 数量 = viewMode.value === 'important'
      ? deletedTodos.value.filter(是否为重要日).length
      : deletedTodos.value.filter((todo) => !是否为重要日(todo)).length
    return `回收站 ${数量} 条 · 删除后保留 90 天`
  }
  return `共 ${统计信息.value.普通待办.length} 条待办 · 已完成 ${统计信息.value.已完成} · ${统计信息.value.重要日.length} 个重要日`
})

/** 重要日数据沿用过滤结果 */
const 重要日待办 = computed(() => (
  isImportantRecycleBinView.value ? filteredDeletedImportantTodos.value : filteredImportantTodos.value
))

function 时间戳(value: string | null): number {
  if (!value) {
    return Number.MAX_SAFE_INTEGER
  }
  const 时间 = new Date(value).getTime()
  return Number.isNaN(时间) ? Number.MAX_SAFE_INTEGER : 时间
}

const 普通视图列表 = computed(() => {
  const 列表 = currentTodos.value
  const field = 排序字段.value
  if (!field) {
    return 列表
  }
  const 方向 = 排序方向.value === 'asc' ? 1 : -1
  return [...列表].sort((左, 右) => {
    if (左.is_pinned !== 右.is_pinned) {
      return 左.is_pinned ? -1 : 1
    }
    let 结果: number
    if (field === 'title') {
      结果 = 比较中文自然顺序(左.title, 右.title)
    } else if (field === 'end_date') {
      结果 = 时间戳(左.end_date) - 时间戳(右.end_date)
    } else if (field === 'status') {
      结果 = Number(左.status === 'done') - Number(右.status === 'done')
    } else if (field === 'importance') {
      结果 = 左.importance - 右.importance
    } else if (field === 'urgency') {
      结果 = 左.urgency - 右.urgency
    } else {
      结果 = 左.created_at.localeCompare(右.created_at)
    }
    if (结果 === 0) {
      return 左.created_at.localeCompare(右.created_at) || 左.id.localeCompare(右.id)
    }
    return 结果 * 方向
  })
})

/* ---------------- 重要日信息 ---------------- */

interface 重要日条目 {
  todo: Todo
  type: 'countdown' | 'countup'
  totalDays: number
  years: number
  days: number
  targetDate: Date | null
  nextAnniversary: Date | null
}

function 解析日期(value: string | null): Date | null {
  if (!value) {
    return null
  }
  const 日期 = new Date(value)
  return Number.isNaN(日期.getTime()) ? null : 日期
}

function 当天零点(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate())
}

function 天数差(start: Date, end: Date): number {
  const 起点 = 当天零点(start)
  const 终点 = 当天零点(end)
  return Math.floor((终点.getTime() - 起点.getTime()) / 86400000)
}

function 年日跨度(start: Date, end: Date): { years: number, days: number } {
  let years = end.getFullYear() - start.getFullYear()
  let 锚点 = new Date(start.getFullYear() + years, start.getMonth(), start.getDate())
  if (锚点 > end) {
    years -= 1
    锚点 = new Date(start.getFullYear() + years, start.getMonth(), start.getDate())
  }
  return {
    years: Math.max(0, years),
    days: Math.max(0, 天数差(锚点, end)),
  }
}

function 下一次周年(startDate: Date): Date {
  const today = 当天零点(new Date())
  const 今年 = new Date(today.getFullYear(), startDate.getMonth(), startDate.getDate())
  return 今年 < today
    ? new Date(today.getFullYear() + 1, startDate.getMonth(), startDate.getDate())
    : 今年
}

function 构建重要日条目(todo: Todo): 重要日条目 {
  const today = 当天零点(new Date())
  const startDate = 解析日期(todo.start_date)
  const endDate = 解析日期(todo.end_date)

  if (startDate && !endDate) {
    const { years, days } = 年日跨度(startDate, today)
    return {
      todo,
      type: 'countup',
      totalDays: 天数差(startDate, today),
      years,
      days,
      targetDate: startDate,
      nextAnniversary: 下一次周年(startDate),
    }
  }

  if (!startDate && endDate) {
    const { years, days } = 年日跨度(today, endDate)
    return {
      todo,
      type: 'countdown',
      totalDays: Math.abs(天数差(today, endDate)),
      years,
      days,
      targetDate: endDate,
      nextAnniversary: null,
    }
  }

  if (startDate && endDate) {
    if (endDate > today) {
      const { years, days } = 年日跨度(today, endDate)
      return {
        todo,
        type: 'countdown',
        totalDays: Math.abs(天数差(today, endDate)),
        years,
        days,
        targetDate: endDate,
        nextAnniversary: null,
      }
    }
    const { years, days } = 年日跨度(startDate, today)
    return {
      todo,
      type: 'countup',
      totalDays: 天数差(startDate, today),
      years,
      days,
      targetDate: startDate,
      nextAnniversary: 下一次周年(startDate),
    }
  }

  return {
    todo,
    type: 'countup',
    totalDays: 0,
    years: 0,
    days: 0,
    targetDate: null,
    nextAnniversary: null,
  }
}

const 重要日列表 = computed(() => {
  const 列表 = 重要日待办.value.map(构建重要日条目)
  return 列表.sort((左, 右) => {
    if (左.todo.is_pinned !== 右.todo.is_pinned) {
      return 左.todo.is_pinned ? -1 : 1
    }
    if (左.type !== 右.type) {
      return 左.type === 'countdown' ? -1 : 1
    }
    if (左.type === 'countdown') {
      return 左.totalDays - 右.totalDays
    }
    return 右.totalDays - 左.totalDays
  })
})

const quadrantTitles: Record<number, string> = {
  1: '重要且紧急',
  2: '重要不紧急',
  3: '不重要紧急',
  4: '不重要不紧急',
}

/** 四象限分组 */
const 象限分组 = computed(() => {
  const 分组: Record<number, Todo[]> = { 1: [], 2: [], 3: [], 4: [] }
  普通视图列表.value.forEach((todo) => {
    分组[获取象限(todo.importance, todo.urgency)].push(todo)
  })
  return ([1, 2, 3, 4] as const).map((key) => ({
    key,
    title: quadrantTitles[key],
    className: `is-q${key}`,
    todos: 按状态和置顶创建排序待办(分组[key]),
  }))
})

/** 当前视图下可见的待办，供多选使用 */
const 视图列表 = computed(() => (
  viewMode.value === 'important'
    ? 重要日列表.value.map((item) => item.todo)
    : 普通视图列表.value
))

/* ---------------- 多选与批量操作 ---------------- */

const 多选可选源 = computed(() => [...todos.value, ...deletedTodos.value])
const {
  multiSelectedIds,
  isMultiSelectMode,
  selectedTodos,
  allVisibleSelected,
  hasSelectedTodoNeedingPin,
  hasSelectedTodoNeedingDone,
  multiSelectPinLabel,
  multiSelectActionLabel,
  enterMultiSelect,
  toggleMultiSelect,
  exitMultiSelect,
  toggleSelectAllVisibleTodos,
} = 使用待办页面多选({
  visibleTodosForMultiSelect: 视图列表,
  allTodos: 多选可选源,
})

function 是否已选中(id: string): boolean {
  return multiSelectedIds.value.includes(id)
}

function 切换选中(todo: Todo) {
  toggleMultiSelect(todo)
}

async function 切换完成(todo: Todo) {
  try {
    if (todo.status === 'done') {
      await todoStore.uncompleteTodo(todo.id)
      ElMessage.success('已恢复为待办')
    } else {
      await todoStore.completeTodo(todo.id)
      ElMessage.success('已标记完成')
    }
  } catch {
    ElMessage.error('更新状态失败')
  }
}

const {
  batchChangeSelectedStatus,
  batchTogglePinSelectedTodos,
  batchDeleteSelectedTodos,
  batchRestoreSelectedTodos,
  batchPermanentDeleteSelectedTodos,
  handleChangeStatusForComponent,
  handleAdjustOccurrenceForComponent,
} = 使用待办页面批量操作({
  selectedTodos,
  hasSelectedTodoNeedingDone,
  hasSelectedTodoNeedingPin,
  exitMultiSelect,
  changeStatus: async (todo, status) => {
    if (status === 'done') {
      await todoStore.completeTodo(todo.id)
      return
    }
    await todoStore.uncompleteTodo(todo.id)
  },
  updateTodo: (id, body) => todoStore.updateTodo(id, body),
  deleteTodo: (id) => todoStore.deleteTodo(id),
  restoreTodo: (id) => todoStore.restoreTodo(id),
  permanentlyDeleteTodo: (id) => todoStore.permanentlyDeleteTodo(id),
  completeTodo: (id, occurredOn) => todoStore.completeTodo(id, occurredOn),
  uncompleteTodo: (id, occurredOn) => todoStore.uncompleteTodo(id, occurredOn),
})

/* ---------------- 删除、导入导出 ---------------- */

const {
  showDeleteConfirm,
  deleteMode,
  dontAskAgain,
  handleDeleteRequest,
  confirmDelete,
  cancelDelete,
} = 使用待办删除确认({
  deleteTodo: (id) => todoStore.deleteTodo(id),
  permanentlyDeleteTodo: (id) => todoStore.permanentlyDeleteTodo(id),
})

const showTransferDialog = ref(false)
const todoImportInput = ref<HTMLInputElement | null>(null)
const {
  includeDeletedTodosInExport,
  isImportingTodos,
  exportTodoTotal,
  exportTodos,
  triggerTodoImport,
  handleTodoImport,
} = 使用待办页面传输({
  todos,
  deletedTodos,
  deletedLoaded,
  todoImportInput,
  closeTransferDialog: () => {
    showTransferDialog.value = false
  },
  fetchDeletedTodos: () => todoStore.fetchDeletedTodos(),
  addTodo: (body) => todoStore.addTodo(body),
  updateTodo: (id, body) => todoStore.updateTodo(id, body),
  deleteTodo: (id) => todoStore.deleteTodo(id),
})

/* ---------------- 新建与编辑 ---------------- */

const showTodoDialog = ref(false)
const editingTodo = ref<Todo | null>(null)
const 新建表单 = ref(创建空待办表单())
const 编辑表单 = ref(创建空待办编辑表单())
const 保存中 = ref(false)
const 新建标题输入 = ref<InputInstance | null>(null)

const 稳定表单 = computed(() => (editingTodo.value ? 编辑表单.value : 新建表单.value))

/** 可复用的已有标签 */
const 全部标签 = computed(() => {
  const 标签集 = new Set<string>()
  todos.value.forEach((todo) => {
    解析标签(todo.tags).forEach((tag) => {
      if (tag !== '重要日') {
        标签集.add(tag)
      }
    })
  })
  return [...标签集].sort((左, 右) => 左.localeCompare(右, 'zh-CN'))
})

function 可用标签(当前值: string): string[] {
  const 已用 = new Set(解析标签输入(当前值))
  return 全部标签.value.filter((tag) => !已用.has(tag))
}

function 追加标签(当前值: string, tag: string): string {
  const 标签 = 解析标签输入(当前值)
  if (!标签.includes(tag)) {
    标签.push(tag)
  }
  return 标签.join(',')
}

const 新建可用标签 = computed(() => 可用标签(新建表单.value.tags))
const 编辑可用标签 = computed(() => 可用标签(编辑表单.value.tags))

function 打开新建() {
  editingTodo.value = null
  新建表单.value = 创建空待办表单()
  showTodoDialog.value = true
  void nextTick(() => {
    新建标题输入.value?.focus()
    新建标题输入.value?.input?.focus()
  })
}

function 打开编辑(todo: Todo) {
  if (showRecycleBin.value) {
    return
  }
  editingTodo.value = todo
  编辑表单.value = 从待办创建编辑表单(todo)
  showTodoDialog.value = true
  void nextTick(() => {
    新建标题输入.value?.focus()
    新建标题输入.value?.input?.focus()
  })
}

function 关闭待办弹窗() {
  showTodoDialog.value = false
}

watch(showTodoDialog, (value) => {
  if (value) {
    return
  }
  editingTodo.value = null
  新建表单.value = 创建空待办表单()
})

async function 保存待办(继续新建 = false) {
  const 表单 = 稳定表单.value
  if (!表单.title.trim()) {
    ElMessage.warning('请填写标题')
    return
  }
  保存中.value = true
  try {
    if (editingTodo.value) {
      await todoStore.updateTodo(editingTodo.value.id, 构建待办更新负载(编辑表单.value))
      ElMessage.success('保存成功')
      关闭待办弹窗()
      return
    }
    await todoStore.addTodo(构建待办创建负载(新建表单.value))
    ElMessage.success('创建成功')
    if (继续新建) {
      新建表单.value = 创建空待办表单()
      void nextTick(() => {
        新建标题输入.value?.focus()
        新建标题输入.value?.input?.focus()
      })
      return
    }
    关闭待办弹窗()
  } catch {
    ElMessage.error(editingTodo.value ? '保存失败' : '创建失败')
  } finally {
    保存中.value = false
  }
}

/* ---------------- 重要日弹窗 ---------------- */

const showImportantDayDialog = ref(false)
const 正在编辑重要日 = ref<Todo | null>(null)
const 重要日表单 = ref({
  title: '',
  description: '',
  dateType: 'countup' as 'countup' | 'countdown',
  date: null as Date | null,
  recurrence_type: 'yearly' as RecurrenceType,
  recurrence_interval: 1,
})

function 打开重要日(待编辑?: Todo) {
  正在编辑重要日.value = 待编辑 ?? null
  if (待编辑) {
    const 使用截止 = Boolean(待编辑.end_date) && !待编辑.start_date
    重要日表单.value = {
      title: 待编辑.title,
      description: 待编辑.description ?? '',
      dateType: 使用截止 ? 'countdown' : 'countup',
      date: 解析日期(使用截止 ? 待编辑.end_date : 待编辑.start_date),
      recurrence_type: 待编辑.recurrence_type === 'none' ? 'yearly' : 待编辑.recurrence_type,
      recurrence_interval: 待编辑.recurrence_interval || 1,
    }
  } else {
    重要日表单.value = {
      title: '',
      description: '',
      dateType: 'countup',
      date: null,
      recurrence_type: 'yearly',
      recurrence_interval: 1,
    }
  }
  showImportantDayDialog.value = true
}

async function 保存重要日() {
  const 表单 = 重要日表单.value
  if (!表单.title.trim()) {
    ElMessage.warning('请填写标题')
    return
  }
  if (!表单.date) {
    ElMessage.warning('请选择日期')
    return
  }

  const 基础负载 = {
    title: 表单.title,
    description: 表单.description || undefined,
    tags: ['重要日'],
    reminders: 正在编辑重要日.value ? undefined : [],
    start_date_only: true,
    end_date_only: true,
    recurrence_type: 表单.recurrence_type,
    recurrence_interval: 表单.recurrence_interval,
    recurrence_count: -1,
    times_per_interval: 1,
    importance: 50,
    urgency: 50,
  }

  const 负载: TodoCreateParams | TodoUpdateParams = 表单.dateType === 'countup'
    ? { ...基础负载, start_date: 表单.date.toISOString(), end_date: null }
    : { ...基础负载, start_date: null, end_date: 表单.date.toISOString() }

  保存中.value = true
  try {
    if (正在编辑重要日.value) {
      await todoStore.updateTodo(正在编辑重要日.value.id, 负载)
      ElMessage.success('保存成功')
    } else {
      await todoStore.addTodo(负载 as TodoCreateParams)
      ElMessage.success('创建成功')
    }
    showImportantDayDialog.value = false
    正在编辑重要日.value = null
  } catch {
    ElMessage.error(正在编辑重要日.value ? '保存失败' : '创建失败')
  } finally {
    保存中.value = false
  }
}

/* ---------------- 其它操作 ---------------- */

async function 切换置顶(todo: Todo) {
  try {
    await todoStore.togglePin(todo.id)
  } catch {
    ElMessage.error('置顶失败')
  }
}

async function 恢复待办(id: string) {
  try {
    await todoStore.restoreTodo(id)
    ElMessage.success('已恢复')
  } catch {
    ElMessage.error('恢复失败')
  }
}

async function 执行新建() {
  if (viewMode.value === 'important') {
    打开重要日()
    return
  }
  打开新建()
}

async function 打开回收站() {
  showRecycleBin.value = true
  if (!deletedLoaded.value) {
    await todoStore.fetchDeletedTodos()
  }
}

function 关闭回收站() {
  showRecycleBin.value = false
}

const 刷新中 = ref(false)

async function 刷新列表() {
  const 开始时刻 = performance.now()
  刷新中.value = true
  try {
    await todoStore.fetchTodos()
    if (showRecycleBin.value) {
      await todoStore.fetchDeletedTodos()
    }
  } catch {
    ElMessage.error('待办加载失败')
  } finally {
    await 补足刷新时长(开始时刻)
    刷新中.value = false
  }
}

onMounted(() => {
  void 刷新列表()
})

watch([viewMode, showRecycleBin], () => {
  exitMultiSelect()
})

watch(showRecycleBin, async (value) => {
  if (!value) {
    return
  }
  if (!可用视图选项.value.some((item) => item.value === viewMode.value)) {
    viewMode.value = 'list'
  }
  if (!deletedLoaded.value) {
    await todoStore.fetchDeletedTodos()
  }
})

watch(includeDeletedTodosInExport, async (value) => {
  if (value && !deletedLoaded.value) {
    await todoStore.fetchDeletedTodos()
  }
})

// 从其它页面跳转过来时直接打开指定待办
watch(
  [() => route.query.open, todos],
  ([value, 已加载]) => {
    if (typeof value !== 'string' || !value || openedTargetId.value === value) {
      return
    }
    const 目标 = 已加载.find((todo) => todo.id === value)
    if (目标) {
      openedTargetId.value = value
      打开编辑(目标)
    }
  },
  { immediate: true },
)

/* ---------------- 展示辅助 ---------------- */

function 截止状态类(todo: Todo): string {
  if (是否逾期(todo.end_date)) {
    return 'is-overdue'
  }
  if (是否临近截止(todo.end_date)) {
    return 'is-near'
  }
  return ''
}

function 时间提示(todo: Todo): string {
  if (showRecycleBin.value && todo.deleted_at) {
    return `删除于 ${格式化精确日期时间(todo.deleted_at)}`
  }
  const 片段: string[] = []
  if (todo.start_date) {
    片段.push(`开始 ${格式化精确日期时间(todo.start_date)}`)
  }
  if (todo.end_date) {
    片段.push(`截止 ${格式化精确日期时间(todo.end_date)}`)
  }
  return 片段.join(' · ') || '未设置时间'
}

function 时间摘要(todo: Todo): string {
  if (showRecycleBin.value && todo.deleted_at) {
    return `删除于 ${格式化日期时间(todo.deleted_at)}`
  }
  if (todo.end_date) {
    return `截止 ${格式化日期时间(todo.end_date)}`
  }
  if (todo.start_date) {
    return `开始 ${格式化日期时间(todo.start_date)}`
  }
  return '未设置时间'
}

function 循环摘要(todo: Todo): string {
  if (todo.recurrence_type === 'none') {
    return ''
  }
  return 获取循环文本(todo.recurrence_type, todo.recurrence_interval)
}

function 完成进度文本(todo: Todo): string {
  if (todo.recurrence_type === 'none' || todo.times_per_interval <= 1) {
    return ''
  }
  return `${Math.min(todo.interval_progress || 0, todo.times_per_interval)}/${todo.times_per_interval}`
}

function 优先级颜色(value: number): string {
  return 获取优先级强调色(value)
}

function 优先级文本(value: number): string {
  if (value >= 86) {
    return '非常重要'
  }
  if (value >= 67) {
    return '重要'
  }
  if (value >= 33) {
    return '一般'
  }
  return '不重要'
}

function 格式化短日期(date: Date | null): string {
  if (!date) {
    return '未设置日期'
  }
  const pad = (value: number) => String(value).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

function 禁用截止日期(date: Date): boolean {
  const start = 稳定表单.value.start_date
  if (!start) {
    return false
  }
  return 当天零点(date).getTime() < 当天零点(start).getTime()
}

function 禁用开始日期(date: Date): boolean {
  const end = 稳定表单.value.end_date
  if (!end) {
    return false
  }
  return 当天零点(date).getTime() > 当天零点(end).getTime()
}

const 空状态文本 = computed(() => {
  if (hasAnyFilters.value) {
    return '当前筛选条件下没有待办'
  }
  if (showRecycleBin.value) {
    return viewMode.value === 'important' ? '回收站里没有重要日' : '回收站是空的'
  }
  if (viewMode.value === 'important') {
    return '还没有记录重要日'
  }
  return '还没有待办，点击右上角新建'
})

const 弹窗标题 = computed(() => (editingTodo.value ? '编辑待办' : '新建待办'))
</script>

<template>
  <div class="manager-page todo-manager">
    <header class="manager-head">
      <div>
        <h1>{{ 页面标题 }}</h1>
        <p>{{ 页面摘要 }}</p>
      </div>
      <div class="manager-head-actions">
        <ElButton plain @click="showTransferDialog = true">
          <ElIcon><Download /></ElIcon>
          <span>导入 / 导出</span>
        </ElButton>
        <RefreshButton :loading="刷新中" label="刷新" @click="刷新列表" />
        <ElButton v-if="showRecycleBin" plain @click="关闭回收站">
          <ElIcon><ArrowLeft /></ElIcon>
          <span>返回列表</span>
        </ElButton>
        <ElButton v-else plain @click="打开回收站">
          <ElIcon><Delete /></ElIcon>
          <span>回收站</span>
        </ElButton>
        <ElButton v-if="!showRecycleBin" type="primary" @click="执行新建">
          <ElIcon><Plus /></ElIcon>
          <span>{{ viewMode === 'important' ? '新建重要日' : '新建待办' }}</span>
        </ElButton>
      </div>
    </header>

    <div class="manager-toolbar">
      <div class="manager-mode-nav" role="group" aria-label="待办视图">
        <button
          v-for="item in 可用视图选项"
          :key="item.value"
          class="manager-mode-nav__item"
          :class="{ 'is-active': viewMode === item.value }"
          type="button"
          @click="viewMode = item.value"
        >
          {{ item.label }}
        </button>
      </div>

      <div class="manager-filters">
        <ElPopover
          popper-class="manager-popover"
          placement="bottom-start"
          :width="320"
          trigger="click"
        >
          <template #reference>
            <button
              class="manager-filter-button"
              :class="{ 'is-active': 筛选数量 > 0 }"
              type="button"
            >
              <ElIcon><Filter /></ElIcon>
              <span>筛选</span>
              <small v-if="筛选数量">{{ 筛选数量 }}</small>
            </button>
          </template>
          <div class="manager-filter-panel">
            <div class="manager-filter-group">
              <label>置顶</label>
              <div class="manager-filter-chips">
                <button
                  v-for="(label, value) in todoPinFilterLabel"
                  :key="value"
                  class="manager-filter-chip"
                  :class="{ 'is-active': pinFilter === value }"
                  type="button"
                  @click="pinFilter = value as TodoPinFilter"
                >
                  {{ label }}
                </button>
              </div>
            </div>

            <div class="manager-filter-group">
              <label>循环</label>
              <ElSelect v-model="recurrenceFilter" size="small" style="width: 100%">
                <ElOption
                  v-for="item in 循环筛选选项"
                  :key="item.value"
                  :label="item.label"
                  :value="item.value"
                />
              </ElSelect>
            </div>

            <div class="manager-filter-group">
              <label>标签</label>
              <div v-if="可筛选标签.length" class="manager-filter-chips manager-filter-chips--tall">
                <button
                  v-for="tag in 可筛选标签"
                  :key="tag"
                  class="manager-filter-chip"
                  :class="{ 'is-active': selectedTags.includes(tag) }"
                  type="button"
                  @click="切换标签筛选(tag)"
                >
                  {{ tag }}
                </button>
              </div>
              <p v-else class="todo-filter-hint">还没有可用标签</p>
            </div>

            <div v-if="viewMode !== 'important'" class="manager-filter-group">
              <label>排序</label>
              <div class="manager-sort-options">
                <button
                  v-for="item in 排序选项"
                  :key="item.value"
                  class="manager-filter-chip manager-sort-option"
                  :class="{ 'is-active': 排序字段 === item.value }"
                  type="button"
                  @click="切换排序(item.value)"
                >
                  <span>{{ item.label }}</span>
                  <ElIcon><SortDirectionIcon :direction="排序方向图标(item.value)" /></ElIcon>
                </button>
              </div>
            </div>

            <div class="manager-filter-footer">
              <span>已选 {{ 筛选数量 }} 个条件</span>
              <button class="todo-text-button" type="button" @click="resetAllFilters">
                清除筛选
              </button>
            </div>
          </div>
        </ElPopover>

        <label class="manager-search">
          <ElIcon><Search /></ElIcon>
          <input v-model="searchKeyword" type="search" placeholder="搜索标题、描述或标签" />
        </label>
      </div>
    </div>

    <div class="manager-tabs-row">
      <nav class="manager-tabs" aria-label="状态分类">
        <button
          class="manager-tab"
          :class="{ 'is-active': 当前状态筛选 === 'all' }"
          type="button"
          @click="设置状态筛选('all')"
        >
          {{ viewMode === 'important' ? '全部重要日' : '全部' }}<small>{{ viewMode === 'important' ? 重要日列表.length : statusGroups.todo.length + statusGroups.done.length }}</small>
        </button>
        <template v-if="viewMode !== 'important'">
          <button
            class="manager-tab"
            :class="{ 'is-active': 当前状态筛选 === 'todo' }"
            type="button"
            @click="设置状态筛选('todo')"
          >
            待办<small>{{ statusGroups.todo.length }}</small>
          </button>
          <button
            class="manager-tab"
            :class="{ 'is-active': 当前状态筛选 === 'done' }"
            type="button"
            @click="设置状态筛选('done')"
          >
            已完成<small>{{ statusGroups.done.length }}</small>
          </button>
        </template>
      </nav>
      <div v-if="已生效筛选" class="todo-filter-chips">
        <span v-if="hasSearchKeyword" class="todo-filter-chip">
          搜索：{{ searchKeyword.trim() }}
          <button type="button" @click="searchKeyword = ''">×</button>
        </span>
        <span v-if="pinFilter !== 'all'" class="todo-filter-chip">
          置顶：{{ todoPinFilterLabel[pinFilter] }}
          <button type="button" @click="pinFilter = 'all'">×</button>
        </span>
        <span v-if="recurrenceFilter !== 'all'" class="todo-filter-chip">
          循环：{{ recurrenceFilterLabel }}
          <button type="button" @click="recurrenceFilter = 'all'">×</button>
        </span>
        <span
          v-for="tag in selectedTags"
          :key="`filter-${tag}`"
          class="todo-filter-chip"
        >
          标签：{{ tag }}
          <button type="button" @click="removeSelectedTag(tag)">×</button>
        </span>
      </div>
    </div>

    <div v-if="isMultiSelectMode" class="todo-selection">
      <span class="todo-selection-count">已选择 {{ multiSelectedIds.length }} 项</span>
      <div class="todo-selection-actions">
        <ElButton size="small" @click="toggleSelectAllVisibleTodos">
          {{ allVisibleSelected ? '取消全选' : '全选当前视图' }}
        </ElButton>
        <template v-if="showRecycleBin">
          <ElButton size="small" type="success" plain @click="batchRestoreSelectedTodos">
            <ElIcon><RefreshRight /></ElIcon>
            <span>恢复</span>
          </ElButton>
          <ElButton size="small" type="danger" plain @click="batchPermanentDeleteSelectedTodos">
            <ElIcon><Delete /></ElIcon>
            <span>永久删除</span>
          </ElButton>
        </template>
        <template v-else>
          <ElButton size="small" @click="batchTogglePinSelectedTodos">
            <ElIcon><Star /></ElIcon>
            <span>{{ multiSelectPinLabel }}</span>
          </ElButton>
          <ElButton size="small" @click="batchChangeSelectedStatus">
            <ElIcon><CircleCheckFilled /></ElIcon>
            <span>{{ multiSelectActionLabel }}</span>
          </ElButton>
          <ElButton size="small" type="danger" plain @click="batchDeleteSelectedTodos">
            <ElIcon><Delete /></ElIcon>
            <span>删除</span>
          </ElButton>
        </template>
        <button class="todo-text-button" type="button" @click="exitMultiSelect">退出多选</button>
      </div>
    </div>

    <!-- 列表视图 -->
    <div v-if="viewMode === 'list'" class="manager-list-body todo-list-body">
      <p v-if="!视图列表.length" class="manager-empty">{{ 空状态文本 }}</p>
      <div v-else class="manager-table todo-table">
        <div class="manager-row manager-row-head todo-row">
          <div class="manager-cell todo-select-cell">
            <ElCheckbox
              :model-value="allVisibleSelected"
              :indeterminate="!allVisibleSelected && multiSelectedIds.length > 0"
              aria-label="全选当前视图"
              @change="toggleSelectAllVisibleTodos"
            />
          </div>
          <div class="manager-cell">
            <button
              class="manager-sort-heading"
              :class="{ 'is-active': 排序字段 === 'title' }"
              type="button"
              :title="排序提示('title', '标题')"
              :aria-label="排序提示('title', '标题')"
              @click="切换排序('title')"
            >
              <span>标题</span>
              <ElIcon><SortDirectionIcon :direction="排序方向图标('title')" /></ElIcon>
            </button>
          </div>
          <div class="manager-cell todo-col-tags">标签</div>
          <div class="manager-cell todo-col-priority">重要 / 紧急</div>
          <div class="manager-cell todo-col-time">
            <button
              class="manager-sort-heading"
              :class="{ 'is-active': 排序字段 === 'end_date' }"
              type="button"
              :title="排序提示('end_date', '时间')"
              :aria-label="排序提示('end_date', '时间')"
              @click="切换排序('end_date')"
            >
              <span>{{ showRecycleBin ? '删除时间' : '时间' }}</span>
              <ElIcon><SortDirectionIcon :direction="排序方向图标('end_date')" /></ElIcon>
            </button>
          </div>
          <div class="manager-cell todo-col-status">
            <button
              class="manager-sort-heading"
              :class="{ 'is-active': 排序字段 === 'status' }"
              type="button"
              :title="排序提示('status', '状态')"
              :aria-label="排序提示('status', '状态')"
              @click="切换排序('status')"
            >
              <span>状态</span>
              <ElIcon><SortDirectionIcon :direction="排序方向图标('status')" /></ElIcon>
            </button>
          </div>
          <div class="manager-fixed-actions"><span>操作</span></div>
        </div>

        <div
          v-for="todo in 视图列表"
          :key="todo.id"
          class="manager-row todo-row"
          :class="{ 'is-done': todo.status === 'done', 'is-selected': 是否已选中(todo.id) }"
        >
          <div class="manager-cell todo-select-cell">
            <ElCheckbox
              :model-value="是否已选中(todo.id)"
              :aria-label="`选择 ${todo.title}`"
              @change="切换选中(todo)"
            />
          </div>

          <div class="manager-cell todo-title-cell">
            <div class="todo-title-line">
              <ElIcon v-if="todo.is_pinned" class="todo-pin" :size="12"><Star /></ElIcon>
              <button class="todo-title" type="button" @click="打开编辑(todo)">
                {{ todo.title }}
              </button>
              <span v-if="循环摘要(todo)" class="todo-flag">{{ 循环摘要(todo) }}</span>
              <span v-if="完成进度文本(todo)" class="todo-flag todo-flag--progress">{{ 完成进度文本(todo) }}</span>
            </div>
            <p v-if="todo.description" class="todo-desc">{{ todo.description }}</p>
          </div>

          <div class="manager-cell todo-tags-cell todo-col-tags">
            <div v-if="解析标签(todo.tags).length" class="todo-tags">
              <span
                v-for="tag in 解析标签(todo.tags)"
                :key="`${todo.id}-${tag}`"
                class="todo-tag"
                :class="{ 'is-important': tag === '重要日' }"
              >
                {{ tag }}
              </span>
            </div>
            <span v-else class="manager-muted">—</span>
          </div>

          <div class="manager-cell todo-priority-cell todo-col-priority">
            <span class="todo-priority" :title="`重要 ${todo.importance} · ${优先级文本(todo.importance)}`">
              <em>重要</em>
              <i><b :style="{ width: `${todo.importance}%`, background: 优先级颜色(todo.importance) }" /></i>
            </span>
            <span class="todo-priority" :title="`紧急 ${todo.urgency} · ${优先级文本(todo.urgency)}`">
              <em>紧急</em>
              <i><b :style="{ width: `${todo.urgency}%`, background: 优先级颜色(todo.urgency) }" /></i>
            </span>
          </div>

          <div class="manager-cell todo-time-cell todo-col-time" :title="时间提示(todo)">
            <template v-if="showRecycleBin">
              <span class="todo-time-main">
                {{ todo.deleted_at ? 格式化精确日期时间(todo.deleted_at) : '未知' }}
              </span>
              <span class="todo-time-sub">{{ 获取回收站剩余删除文本(todo.deleted_at) }}</span>
            </template>
            <template v-else>
              <span
                class="todo-time-main"
                :class="[截止状态类(todo), { 'manager-muted': !todo.start_date && !todo.end_date }]"
              >
                {{ 时间摘要(todo) }}
              </span>
              <span v-if="todo.start_date && todo.end_date" class="todo-time-sub">
                开始 {{ 格式化日期时间(todo.start_date) }}
              </span>
            </template>
          </div>

          <div class="manager-cell todo-status-cell todo-col-status">
            <span class="manager-status">
              <i :class="todo.status === 'done' ? 'manager-dot--success' : 'manager-dot--primary'" />
              {{ statusLabel[todo.status] }}
            </span>
          </div>

          <div class="manager-fixed-actions">
            <div class="manager-ops">
              <ElTooltip
                v-if="!showRecycleBin"
                :content="todo.status === 'done' ? '重设为待办' : '设为完成'"
                placement="top"
                :show-after="240"
              >
                <button
                  type="button"
                  :aria-label="todo.status === 'done' ? '重设为待办' : '设为完成'"
                  @click="切换完成(todo)"
                >
                  <ElIcon>
                    <CircleCheckFilled v-if="todo.status === 'done'" />
                    <CircleCheck v-else />
                  </ElIcon>
                </button>
              </ElTooltip>
              <ElTooltip v-if="!showRecycleBin" content="置顶" placement="top" :show-after="240">
                <button
                  type="button"
                  :class="{ 'is-active': todo.is_pinned }"
                  aria-label="置顶"
                  @click="切换置顶(todo)"
                >
                  <ElIcon><Star /></ElIcon>
                </button>
              </ElTooltip>
              <ElTooltip v-else content="恢复" placement="top" :show-after="240">
                <button type="button" aria-label="恢复" @click="恢复待办(todo.id)">
                  <ElIcon><RefreshRight /></ElIcon>
                </button>
              </ElTooltip>
              <ElTooltip v-if="!showRecycleBin" content="编辑" placement="top" :show-after="240">
                <button type="button" aria-label="编辑" @click="打开编辑(todo)">
                  <ElIcon><PencilEditIcon /></ElIcon>
                </button>
              </ElTooltip>
              <ElTooltip
                :content="showRecycleBin ? '永久删除' : '删除'"
                placement="top"
                :show-after="240"
              >
                <button
                  class="manager-delete"
                  type="button"
                  :aria-label="showRecycleBin ? '永久删除' : '删除'"
                  @click="handleDeleteRequest(todo.id, showRecycleBin ? 'permanent' : 'soft')"
                >
                  <ElIcon><Delete /></ElIcon>
                </button>
              </ElTooltip>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- 卡片视图 -->
    <div v-else-if="viewMode === 'cards'" class="manager-list-body">
      <p v-if="!视图列表.length" class="manager-empty">{{ 空状态文本 }}</p>
      <div v-else class="manager-cards todo-cards">
        <article
          v-for="todo in 视图列表"
          :key="todo.id"
          class="manager-card todo-card"
          :class="{ 'is-done': todo.status === 'done', 'is-selected': 是否已选中(todo.id) }"
        >
          <div class="todo-card-head">
            <ElCheckbox
              :model-value="是否已选中(todo.id)"
              :aria-label="`选择 ${todo.title}`"
              @change="切换选中(todo)"
            />
            <span class="manager-status">
              <i :class="todo.status === 'done' ? 'manager-dot--success' : 'manager-dot--primary'" />
              {{ statusLabel[todo.status] }}
            </span>
            <ElIcon v-if="todo.is_pinned" class="todo-pin" :size="12"><Star /></ElIcon>
            <span v-if="完成进度文本(todo)" class="todo-flag todo-flag--progress">
              {{ 完成进度文本(todo) }}
            </span>
          </div>
          <h3>
            <button type="button" class="todo-title" @click="打开编辑(todo)">{{ todo.title }}</button>
          </h3>
          <p>{{ todo.description || '暂无描述' }}</p>
          <div v-if="解析标签(todo.tags).length" class="todo-tags">
            <span
              v-for="tag in 解析标签(todo.tags)"
              :key="`${todo.id}-card-${tag}`"
              class="todo-tag"
              :class="{ 'is-important': tag === '重要日' }"
            >
              {{ tag }}
            </span>
          </div>
          <footer>
            <span class="todo-card-time" :class="截止状态类(todo)">{{ 时间摘要(todo) }}</span>
            <span v-if="循环摘要(todo)" class="todo-card-loop">{{ 循环摘要(todo) }}</span>
            <div class="manager-ops">
              <ElTooltip
                v-if="!showRecycleBin"
                :content="todo.status === 'done' ? '重设为待办' : '设为完成'"
                placement="top"
                :show-after="240"
              >
                <button type="button" aria-label="切换状态" @click="切换完成(todo)">
                  <ElIcon>
                    <CircleCheckFilled v-if="todo.status === 'done'" />
                    <CircleCheck v-else />
                  </ElIcon>
                </button>
              </ElTooltip>
              <ElTooltip v-if="!showRecycleBin" content="置顶" placement="top" :show-after="240">
                <button type="button" aria-label="置顶" @click="切换置顶(todo)">
                  <ElIcon><Star /></ElIcon>
                </button>
              </ElTooltip>
              <ElTooltip v-else content="恢复" placement="top" :show-after="240">
                <button type="button" aria-label="恢复" @click="恢复待办(todo.id)">
                  <ElIcon><RefreshRight /></ElIcon>
                </button>
              </ElTooltip>
              <ElTooltip v-if="!showRecycleBin" content="编辑" placement="top" :show-after="240">
                <button type="button" aria-label="编辑" @click="打开编辑(todo)">
                  <ElIcon><PencilEditIcon /></ElIcon>
                </button>
              </ElTooltip>
              <ElTooltip content="删除" placement="top" :show-after="240">
                <button
                  class="manager-delete"
                  type="button"
                  aria-label="删除"
                  @click="handleDeleteRequest(todo.id, showRecycleBin ? 'permanent' : 'soft')"
                >
                  <ElIcon><Delete /></ElIcon>
                </button>
              </ElTooltip>
            </div>
          </footer>
        </article>
      </div>
    </div>

    <!-- 四象限视图 -->
    <div v-else-if="viewMode === 'quadrants'" class="todo-quadrants">
      <section v-for="quadrant in 象限分组" :key="quadrant.key" class="todo-quadrant">
        <header>
          <span class="todo-quadrant-title" :class="quadrant.className">{{ quadrant.title }}</span>
          <small>{{ quadrant.todos.length }}</small>
        </header>
        <div class="todo-quadrant-body">
          <p v-if="!quadrant.todos.length" class="todo-quadrant-empty">暂无待办</p>
          <div
            v-for="todo in quadrant.todos"
            :key="todo.id"
            class="todo-quadrant-row"
            :class="{ 'is-selected': 是否已选中(todo.id) }"
          >
            <ElCheckbox
              :model-value="是否已选中(todo.id)"
              :aria-label="`选择 ${todo.title}`"
              @change="切换选中(todo)"
            />
            <button class="todo-quadrant-main" type="button" @click="打开编辑(todo)">
              <span class="todo-quadrant-name" :class="{ 'is-done': todo.status === 'done' }">
                <ElIcon v-if="todo.is_pinned" class="todo-pin" :size="11"><Star /></ElIcon>
                {{ todo.title }}
              </span>
              <small :class="截止状态类(todo)">{{ 时间摘要(todo) }}</small>
            </button>
            <div class="manager-ops">
              <button type="button" aria-label="切换状态" @click="切换完成(todo)">
                <ElIcon>
                  <CircleCheckFilled v-if="todo.status === 'done'" />
                  <CircleCheck v-else />
                </ElIcon>
              </button>
              <button type="button" aria-label="置顶" @click="切换置顶(todo)">
                <ElIcon><Star /></ElIcon>
              </button>
              <button
                class="manager-delete"
                type="button"
                aria-label="删除"
                @click="handleDeleteRequest(todo.id, 'soft')"
              >
                <ElIcon><Delete /></ElIcon>
              </button>
            </div>
          </div>
        </div>
      </section>
    </div>

    <!-- 时间条视图 -->
    <div v-else-if="viewMode === 'gantt'" class="manager-list-body todo-gantt-body">
      <TodoGantt
        :todos="视图列表"
        :multi-select-mode="isMultiSelectMode"
        :selected-ids="multiSelectedIds"
        @edit="打开编辑"
        @toggle-pin="切换置顶"
        @delete="(id: string, mode: 'soft' | 'permanent') => handleDeleteRequest(id, mode)"
        @restore="恢复待办"
        @change-status="handleChangeStatusForComponent"
        @adjust-occurrence="handleAdjustOccurrenceForComponent"
        @long-press="enterMultiSelect"
        @toggle-select="toggleMultiSelect"
      />
    </div>

    <!-- 重要日视图 -->
    <div v-else-if="viewMode === 'important'" class="manager-list-body">
      <p v-if="!重要日列表.length" class="manager-empty">{{ 空状态文本 }}</p>
      <div v-else class="manager-cards todo-important-cards">
        <article
          v-for="item in 重要日列表"
          :key="item.todo.id"
          class="manager-card todo-important-card"
          :class="{ 'is-selected': 是否已选中(item.todo.id) }"
        >
          <div class="todo-card-head">
            <ElCheckbox
              :model-value="是否已选中(item.todo.id)"
              :aria-label="`选择 ${item.todo.title}`"
              @change="切换选中(item.todo)"
            />
            <span class="todo-important-type">{{ item.type === 'countdown' ? '倒计时' : '正计时' }}</span>
            <ElIcon v-if="item.todo.is_pinned" class="todo-pin" :size="12"><Star /></ElIcon>
          </div>
          <h3>
            <button type="button" class="todo-title" @click="打开重要日(item.todo)">
              {{ item.todo.title }}
            </button>
          </h3>
          <div class="todo-important-days">
            <small>{{ item.type === 'countdown' ? '还剩' : '已经' }}</small>
            <strong>{{ item.totalDays }}</strong>
            <small>天</small>
            <span v-if="item.years > 0" class="todo-important-span">
              {{ item.years }} 年 {{ item.days }} 天
            </span>
          </div>
          <p class="todo-important-meta">
            <span>{{ item.type === 'countdown' ? '目标' : '始于' }} {{ 格式化短日期(item.targetDate) }}</span>
            <span v-if="item.nextAnniversary">下次 {{ 格式化短日期(item.nextAnniversary) }}</span>
            <span v-if="item.todo.recurrence_type !== 'none'">每年重复</span>
          </p>
          <div v-if="解析标签(item.todo.tags).length" class="todo-tags">
            <span
              v-for="tag in 解析标签(item.todo.tags)"
              :key="`${item.todo.id}-${tag}`"
              class="todo-tag"
              :class="{ 'is-important': tag === '重要日' }"
            >
              {{ tag }}
            </span>
          </div>
          <footer>
            <span v-if="showRecycleBin" class="todo-card-time">
              {{ item.todo.deleted_at ? 获取回收站剩余删除文本(item.todo.deleted_at) : '已删除' }}
            </span>
            <span v-else class="todo-card-time">{{ 循环摘要(item.todo) || '无循环' }}</span>
            <div class="manager-ops">
              <template v-if="showRecycleBin">
                <ElTooltip content="恢复" placement="top" :show-after="240">
                  <button type="button" aria-label="恢复" @click="恢复待办(item.todo.id)">
                    <ElIcon><RefreshRight /></ElIcon>
                  </button>
                </ElTooltip>
              </template>
              <template v-else>
                <ElTooltip content="置顶" placement="top" :show-after="240">
                  <button type="button" aria-label="置顶" @click="切换置顶(item.todo)">
                    <ElIcon><Star /></ElIcon>
                  </button>
                </ElTooltip>
                <ElTooltip content="编辑" placement="top" :show-after="240">
                  <button type="button" aria-label="编辑" @click="打开重要日(item.todo)">
                    <ElIcon><PencilEditIcon /></ElIcon>
                  </button>
                </ElTooltip>
              </template>
              <ElTooltip
                :content="showRecycleBin ? '永久删除' : '删除'"
                placement="top"
                :show-after="240"
              >
                <button
                  class="manager-delete"
                  type="button"
                  aria-label="删除"
                  @click="handleDeleteRequest(item.todo.id, showRecycleBin ? 'permanent' : 'soft')"
                >
                  <ElIcon><Delete /></ElIcon>
                </button>
              </ElTooltip>
            </div>
          </footer>
        </article>
      </div>
    </div>

    <!-- 新建 / 编辑待办 -->
    <BaseDialog
      v-model="showTodoDialog"
      class="manager-dialog"
      width="min(620px, 94vw)"
      destroy-on-close
    >
      <template #header>
        <div class="manager-dialog-header">
          <i />
          <strong>{{ 弹窗标题 }}</strong>
          <span>{{ editingTodo ? '修改后立即生效' : '填写标题即可创建' }}</span>
        </div>
      </template>
      <div class="manager-dialog-form">
        <ElForm label-position="top" @submit.prevent="保存待办(false)">
          <ElFormItem label="标题" required>
            <ElInput
              ref="新建标题输入"
              v-model="稳定表单.title"
              placeholder="要做什么？"
              maxlength="120"
            />
          </ElFormItem>
          <ElFormItem label="描述">
            <ElInput
              v-model="稳定表单.description"
              type="textarea"
              :rows="2"
              placeholder="可选描述"
            />
          </ElFormItem>

          <div class="todo-form-grid">
            <ElFormItem :label="`重要性 · ${优先级文本(稳定表单.importance)}`">
              <ElSlider v-model="稳定表单.importance" :min="0" :max="100" show-stops />
            </ElFormItem>
            <ElFormItem :label="`紧急性 · ${优先级文本(稳定表单.urgency)}`">
              <ElSlider v-model="稳定表单.urgency" :min="0" :max="100" show-stops />
            </ElFormItem>
          </div>

          <ElFormItem label="时间">
            <div class="todo-form-range">
              <div class="todo-form-range-side">
                <ElDatePicker
                  v-model="稳定表单.start_date"
                  type="date"
                  placeholder="开始日期"
                  clearable
                  :disabled-date="禁用开始日期"
                />
                <ElTimePicker v-model="稳定表单.start_time" placeholder="时间" clearable />
              </div>
              <span class="todo-form-range-sep">至</span>
              <div class="todo-form-range-side">
                <ElDatePicker
                  v-model="稳定表单.end_date"
                  type="date"
                  placeholder="截止日期"
                  clearable
                  :disabled-date="禁用截止日期"
                />
                <ElTimePicker v-model="稳定表单.end_time" placeholder="时间" clearable />
              </div>
            </div>
          </ElFormItem>

          <ReminderEditor
            v-model:rules="稳定表单.reminders"
            v-model:channels="稳定表单.reminder_channel_ids"
            :has-start="!!稳定表单.start_date"
            :has-end="!!稳定表单.end_date"
            :date-only="!稳定表单.end_time"
          />

          <ElFormItem label="标签">
            <TagInlineInput
              v-model="稳定表单.tags"
              :existing-tags="全部标签"
              placeholder="标签，用逗号分隔"
            />
            <div v-if="editingTodo ? 编辑可用标签.length : 新建可用标签.length" class="todo-suggest-tags">
              <button
                v-for="tag in (editingTodo ? 编辑可用标签 : 新建可用标签)"
                :key="tag"
                class="todo-tag todo-tag--action"
                type="button"
                @click="稳定表单.tags = 追加标签(稳定表单.tags, tag)"
              >
                + {{ tag }}
              </button>
            </div>
          </ElFormItem>

          <ElFormItem label="循环">
            <div class="todo-form-inline">
              <ElSelect v-model="稳定表单.recurrence_type" style="width: 100%">
                <ElOption
                  v-for="item in recurrenceOptions"
                  :key="item.value"
                  :label="item.label"
                  :value="item.value"
                />
              </ElSelect>
              <template v-if="稳定表单.recurrence_type === 'custom'">
                <span class="todo-form-inline-text">每</span>
                <ElInputNumber v-model="稳定表单.recurrence_interval" :min="1" :max="365" />
                <span class="todo-form-inline-text">天</span>
              </template>
            </div>
          </ElFormItem>

          <div v-if="稳定表单.recurrence_type !== 'none'" class="todo-form-grid">
            <ElFormItem label="循环次数">
              <ElInputNumber v-model="稳定表单.recurrence_count" :min="-1" :max="999" />
              <p class="todo-form-hint">-1 表示无限，0 表示不循环</p>
            </ElFormItem>
            <ElFormItem label="每天完成次数">
              <ElInputNumber v-model="稳定表单.times_per_interval" :min="1" :max="999" />
              <p class="todo-form-hint">单日需要完成的次数</p>
            </ElFormItem>
          </div>
        </ElForm>
      </div>
      <template #footer>
        <div class="manager-dialog-footer">
          <span>{{ editingTodo ? '修改会立即保存到服务端' : '回车保存，可连续新建' }}</span>
          <ElButton @click="关闭待办弹窗">取消</ElButton>
          <ElButton
            v-if="!editingTodo"
            :loading="保存中"
            @click="保存待办(true)"
          >
            保存并继续
          </ElButton>
          <ElButton type="primary" :loading="保存中" @click="保存待办(false)">
            {{ editingTodo ? '保存' : '创建' }}
          </ElButton>
        </div>
      </template>
    </BaseDialog>

    <!-- 新建 / 编辑重要日 -->
    <BaseDialog
      v-model="showImportantDayDialog"
      class="manager-dialog"
      width="min(520px, 94vw)"
      destroy-on-close
    >
      <template #header>
        <div class="manager-dialog-header">
          <i />
          <strong>{{ 正在编辑重要日 ? '编辑重要日' : '新建重要日' }}</strong>
          <span>正计时纪念过去，倒计时期待未来</span>
        </div>
      </template>
      <div class="manager-dialog-form">
        <ElForm label-position="top" @submit.prevent="保存重要日">
          <ElFormItem label="标题" required>
            <ElInput v-model="重要日表单.title" placeholder="例如：结婚纪念日" maxlength="60" />
          </ElFormItem>
          <ElFormItem label="描述">
            <ElInput v-model="重要日表单.description" type="textarea" :rows="2" placeholder="可选描述" />
          </ElFormItem>
          <ElFormItem label="计时方式">
            <div class="todo-date-type">
              <button
                class="todo-date-type-option"
                :class="{ 'is-active': 重要日表单.dateType === 'countup' }"
                type="button"
                @click="重要日表单.dateType = 'countup'"
              >
                正计时（纪念过去）
              </button>
              <button
                class="todo-date-type-option"
                :class="{ 'is-active': 重要日表单.dateType === 'countdown' }"
                type="button"
                @click="重要日表单.dateType = 'countdown'"
              >
                倒计时（期待未来）
              </button>
            </div>
          </ElFormItem>
          <ElFormItem :label="重要日表单.dateType === 'countup' ? '起始日期' : '目标日期'" required>
            <ElDatePicker
              v-model="重要日表单.date"
              type="date"
              :placeholder="重要日表单.dateType === 'countup' ? '从哪一天开始' : '哪一天到来'"
              style="width: 100%"
            />
          </ElFormItem>
          <ElFormItem label="重复">
            <ElSelect v-model="重要日表单.recurrence_type" style="width: 100%">
              <ElOption label="每年" value="yearly" />
              <ElOption label="每月" value="monthly" />
              <ElOption label="每周" value="weekly" />
              <ElOption label="不重复" value="none" />
              <ElOption label="自定义" value="custom" />
            </ElSelect>
            <div v-if="重要日表单.recurrence_type === 'custom'" class="todo-form-inline">
              <span class="todo-form-inline-text">每</span>
              <ElInputNumber v-model="重要日表单.recurrence_interval" :min="1" :max="365" />
              <span class="todo-form-inline-text">天</span>
            </div>
          </ElFormItem>
        </ElForm>
      </div>
      <template #footer>
        <div class="manager-dialog-footer">
          <span>重要日会带上「重要日」标签，可在重要日视图查看</span>
          <ElButton @click="showImportantDayDialog = false">取消</ElButton>
          <ElButton type="primary" :loading="保存中" @click="保存重要日">保存</ElButton>
        </div>
      </template>
    </BaseDialog>

    <!-- 导入 / 导出 -->
    <BaseDialog
      v-model="showTransferDialog"
      class="manager-dialog"
      width="min(480px, 94vw)"
    >
      <template #header>
        <div class="manager-dialog-header">
          <i />
          <strong>待办导入 / 导出</strong>
          <span>JSON 格式，按业务内容去重合并</span>
        </div>
      </template>
      <div class="manager-dialog-form">
        <p class="todo-transfer-tip">
          导出为 JSON 文件；导入会追加到当前账号，业务内容完全一致时会自动合并去重，不会清空现有待办。
        </p>
        <div class="todo-transfer-actions">
          <ElButton type="primary" plain @click="exportTodos">
            <span class="todo-transfer-action">
              <span class="todo-transfer-action-head">
                <ElIcon><Download /></ElIcon>
                一键导出
              </span>
              <small>当前可导出 {{ exportTodoTotal }} 条{{ includeDeletedTodosInExport ? '（含回收站）' : '' }}</small>
            </span>
          </ElButton>
          <ElButton type="success" plain :loading="isImportingTodos" @click="triggerTodoImport">
            <span class="todo-transfer-action">
              <span class="todo-transfer-action-head">
                <ElIcon><Upload /></ElIcon>
                一键导入
              </span>
              <small>选择导出的 JSON 文件追加导入</small>
            </span>
          </ElButton>
        </div>
        <div class="manager-switch-row">
          <div class="manager-switch-copy">
            <strong>导出包含回收站</strong>
            <span>开启后会把已删除的待办一并导出</span>
          </div>
          <ElSwitch v-model="includeDeletedTodosInExport" />
        </div>
        <input
          ref="todoImportInput"
          class="todo-import-input"
          type="file"
          accept=".json,application/json"
          @change="handleTodoImport"
        >
      </div>
      <template #footer>
        <div class="manager-dialog-footer">
          <span>导入过程不会覆盖已有待办</span>
          <ElButton @click="showTransferDialog = false">关闭</ElButton>
        </div>
      </template>
    </BaseDialog>

    <!-- 删除确认 -->
    <BaseDialog
      v-model="showDeleteConfirm"
      class="manager-dialog"
      width="min(380px, 92vw)"
      :close-on-click-modal="false"
      :close-on-press-escape="false"
    >
      <template #header>
        <div class="manager-dialog-header">
          <i />
          <strong>{{ deleteMode === 'permanent' ? '永久删除' : '移到回收站' }}</strong>
        </div>
      </template>
      <div class="manager-dialog-form">
        <div class="todo-delete-confirm">
          <ElIcon :size="28" class="todo-delete-icon"><WarningFilled /></ElIcon>
          <div>
            <p>
              {{ deleteMode === 'permanent' ? '永久删除后无法恢复，确定继续吗？' : '删除后会进入回收站，可在 90 天内恢复。' }}
            </p>
            <ElCheckbox v-model="dontAskAgain">本次都不再询问（刷新后恢复）</ElCheckbox>
          </div>
        </div>
      </div>
      <template #footer>
        <div class="manager-dialog-footer">
          <span />
          <ElButton @click="cancelDelete">取消</ElButton>
          <ElButton :type="deleteMode === 'permanent' ? 'danger' : 'primary'" @click="confirmDelete">
            {{ deleteMode === 'permanent' ? '永久删除' : '删除' }}
          </ElButton>
        </div>
      </template>
    </BaseDialog>
  </div>
</template>

<style scoped>
.todo-manager {
  padding-bottom: 0;
}

.todo-manager .manager-head {
  flex-wrap: wrap;
}

.todo-manager .manager-head-actions {
  flex-wrap: wrap;
  justify-content: flex-end;
}

/* 筛选面板里的提示文字 */
.todo-filter-hint {
  margin: 0;
  color: var(--manager-placeholder);
  font-size: 11.5px;
}

.todo-text-button {
  color: var(--manager-muted);
  font-size: 11px;
  background: transparent;
  border: 0;
  cursor: pointer;
}

.todo-text-button:hover {
  color: var(--el-color-primary);
}

/* 已生效筛选条件 */
.todo-manager .manager-tabs-row {
  margin-bottom: 8px;
}

.todo-filter-chips {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  margin-left: auto;
}

.todo-filter-chip {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 2px 4px 2px 8px;
  border: 1px solid var(--manager-line);
  border-radius: 999px;
  color: var(--manager-ink-2);
  font-size: 11px;
  line-height: 1.6;
}

.todo-filter-chip button {
  display: grid;
  place-items: center;
  width: 14px;
  height: 14px;
  border: 0;
  border-radius: 999px;
  background: transparent;
  color: var(--manager-placeholder);
  font-size: 12px;
  line-height: 1;
  cursor: pointer;
}

.todo-filter-chip button:hover {
  background: var(--manager-line);
  color: var(--manager-ink);
}

/* 多选工具条 */
.todo-selection {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
  margin-bottom: 10px;
  padding: 8px 12px;
  border: 1px solid var(--manager-line);
  border-radius: 6px;
  background: var(--manager-hover);
  font-size: 12px;
}

.todo-selection-count {
  color: var(--manager-ink);
  font-weight: 500;
}

.todo-selection-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  margin-left: auto;
}

.todo-selection-actions .el-button {
  margin-left: 0;
  border-radius: 5px;
  font-size: 12px;
}

/* 列表 */
.todo-list-body {
  padding-bottom: 20px;
}

.todo-table .todo-row {
  --manager-grid-columns: 34px minmax(180px, 2.4fr) minmax(96px, 0.9fr) 108px 170px 84px 124px;
}

.todo-manager .manager-row-head {
  align-items: center;
}

.todo-manager .manager-row-head .manager-cell {
  padding: 0;
}

.todo-select-cell {
  display: flex;
  align-items: center;
}

.todo-manager .manager-row.is-done .todo-title {
  color: var(--manager-placeholder);
  text-decoration: line-through;
}

.todo-manager .manager-row.is-selected {
  background: var(--el-color-primary-light-9);
}

.todo-title-cell {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.todo-title-line {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}

.todo-pin {
  flex: none;
  color: var(--manager-warning);
}

.todo-title {
  min-width: 0;
  overflow: hidden;
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--manager-ink);
  font: inherit;
  font-size: 12.5px;
  font-weight: 500;
  text-align: left;
  text-overflow: ellipsis;
  white-space: nowrap;
  cursor: pointer;
}

.todo-title:hover {
  color: var(--el-color-primary);
}

.todo-flag {
  flex: none;
  padding: 0 5px;
  border: 1px solid var(--manager-line);
  border-radius: 3px;
  color: var(--manager-muted);
  font-size: 10px;
  line-height: 1.6;
  white-space: nowrap;
}

.todo-flag--progress {
  border-color: transparent;
  background: var(--manager-line-soft);
  color: var(--manager-ink-2);
  font-family: ui-monospace, 'SF Mono', Consolas, monospace;
}

.todo-desc {
  overflow: hidden;
  margin: 0;
  color: var(--manager-placeholder);
  font-size: 11px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.todo-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  min-width: 0;
}

.todo-tag {
  padding: 1px 5px;
  border: 1px solid var(--manager-line);
  border-radius: 3px;
  color: var(--manager-muted);
  font-size: 10.5px;
  line-height: 1.6;
  white-space: nowrap;
}

.todo-tag.is-important {
  border-color: transparent;
  background: var(--el-color-primary-light-9);
  color: var(--el-color-primary);
}

.todo-tag--action {
  border-style: dashed;
  background: transparent;
  cursor: pointer;
}

.todo-tag--action:hover {
  border-color: var(--el-color-primary);
  color: var(--el-color-primary);
}

.todo-priority-cell {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.todo-priority {
  display: flex;
  align-items: center;
  gap: 6px;
  color: var(--manager-placeholder);
  font-size: 10px;
}

.todo-priority em {
  flex: none;
  width: 20px;
  font-style: normal;
}

.todo-priority i {
  position: relative;
  flex: 1;
  height: 3px;
  border-radius: 999px;
  background: var(--manager-line-soft);
  overflow: hidden;
}

.todo-priority b {
  position: absolute;
  inset: 0 auto 0 0;
  border-radius: 999px;
}

.todo-time-cell {
  display: flex;
  flex-direction: column;
  gap: 2px;
  color: var(--manager-ink-2);
  font-size: 11.5px;
}

.todo-time-cell .todo-time-main {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.todo-time-cell .todo-time-sub {
  color: var(--manager-placeholder);
  font-size: 10.5px;
}

.todo-manager .is-near {
  color: var(--manager-warning);
}

.todo-manager .is-overdue {
  color: var(--el-color-danger);
  font-weight: 500;
}

.todo-manager .todo-ops-active {
  color: var(--el-color-primary);
}

.todo-manager .manager-ops button.is-active {
  color: var(--manager-warning);
}

/* 卡片视图 */
.todo-manager .todo-cards {
  padding-bottom: 20px;
}

.todo-card {
  display: flex;
  flex-direction: column;
}

.todo-card.is-selected {
  border-color: var(--el-color-primary);
  box-shadow: 0 0 0 2px var(--el-color-primary-light-8);
}

.todo-card.is-done h3 {
  color: var(--manager-placeholder);
  text-decoration: line-through;
}

.todo-card-head {
  display: flex;
  align-items: center;
  gap: 8px;
}

.todo-card-head .manager-status {
  margin-left: auto;
}

.todo-card h3 {
  display: flex;
  margin-bottom: 0;
}

.todo-card h3 .todo-title {
  font-size: 13px;
}

.todo-card .todo-tags {
  margin-top: 10px;
}

.todo-card footer {
  margin-top: auto;
}

.todo-card-time {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.todo-card-loop {
  flex: none;
  color: var(--manager-placeholder);
}

/* 四象限 */
.todo-quadrants {
  display: grid;
  flex: 1;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  grid-template-rows: repeat(2, minmax(0, 1fr));
  gap: 12px;
  min-height: 0;
  padding-bottom: 20px;
}

.todo-quadrant {
  display: flex;
  flex-direction: column;
  min-height: 0;
  border: 1px solid var(--manager-line);
  border-radius: 7px;
  overflow: hidden;
}

.todo-quadrant > header {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 7px 12px;
  border-bottom: 1px solid var(--manager-line-soft);
}

.todo-quadrant-title {
  font-size: 12px;
  font-weight: 500;
}

.todo-quadrant-title.is-q1 {
  color: var(--el-color-danger);
}

.todo-quadrant-title.is-q2 {
  color: var(--manager-warning);
}

.todo-quadrant-title.is-q3 {
  color: var(--el-color-primary);
}

.todo-quadrant-title.is-q4 {
  color: var(--manager-muted);
}

.todo-quadrant > header small {
  margin-left: auto;
  color: var(--manager-placeholder);
  font-family: ui-monospace, 'SF Mono', Consolas, monospace;
  font-size: 10.5px;
}

.todo-quadrant-body {
  flex: 1;
  min-height: 0;
  overflow: auto;
  padding: 4px 0;
}

.todo-quadrant-empty {
  margin: 0;
  padding: 28px 12px;
  color: var(--manager-placeholder);
  font-size: 11.5px;
  text-align: center;
}

.todo-quadrant-row {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 5px 12px;
}

.todo-quadrant-row:hover {
  background: var(--manager-hover);
}

.todo-quadrant-row.is-selected {
  background: var(--el-color-primary-light-9);
}

.todo-quadrant-main {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 1px;
  min-width: 0;
  border: 0;
  background: transparent;
  text-align: left;
  cursor: pointer;
}

.todo-quadrant-name {
  overflow: hidden;
  color: var(--manager-ink);
  font-size: 12px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.todo-quadrant-name.is-done {
  color: var(--manager-placeholder);
  text-decoration: line-through;
}

.todo-quadrant-main small {
  color: var(--manager-placeholder);
  font-size: 10.5px;
}

/* 时间条视图 */
.todo-gantt-body {
  display: flex;
  flex-direction: column;
  min-height: 420px;
  padding-bottom: 20px;
}

.todo-gantt-body > * {
  flex: 1;
  min-height: 0;
}

/* 重要日 */
.todo-important-cards {
  padding-bottom: 20px;
}

.todo-important-card {
  display: flex;
  flex-direction: column;
}

.todo-important-card.is-selected {
  border-color: var(--el-color-primary);
  box-shadow: 0 0 0 2px var(--el-color-primary-light-8);
}

.todo-important-type {
  padding: 1px 6px;
  border-radius: 3px;
  background: var(--manager-line-soft);
  color: var(--manager-muted);
  font-size: 10.5px;
}

.todo-important-days {
  display: flex;
  align-items: baseline;
  gap: 5px;
  margin-top: 10px;
  color: var(--manager-muted);
  font-size: 11px;
}

.todo-important-days strong {
  color: var(--manager-ink);
  font-family: ui-monospace, 'SF Mono', Consolas, monospace;
  font-size: 24px;
  font-weight: 600;
  line-height: 1.1;
}

.todo-important-span {
  margin-left: 4px;
  color: var(--manager-placeholder);
  font-size: 10.5px;
}

.todo-important-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 8px 12px;
  margin: 8px 0 0;
  color: var(--manager-placeholder);
  font-size: 11px;
}

/* 覆盖 manager.css 中卡片段落的行钳制，让元信息一行展示 */
.todo-manager .manager-card .todo-important-meta {
  display: flex;
  min-height: 0;
  margin: 8px 0 0;
  overflow: visible;
  -webkit-box-orient: initial;
  -webkit-line-clamp: unset;
}

.todo-important-card .todo-tags {
  margin-top: 10px;
}

.todo-important-card footer {
  margin-top: auto;
}

/* 弹窗内表单 */
.todo-form-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0 16px;
}

.todo-form-range {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
}

.todo-form-range-side {
  display: flex;
  gap: 6px;
  flex: 1;
  min-width: 0;
}

.todo-form-range-side :deep(.el-date-editor) {
  flex: 1;
  min-width: 0;
}

.todo-form-range-sep {
  flex: none;
  color: var(--manager-placeholder);
  font-size: 12px;
}

.todo-form-inline {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  margin-top: 6px;
}

.todo-form-inline-text {
  flex: none;
  color: var(--manager-muted);
  font-size: 12px;
}

.todo-form-hint {
  margin: 4px 0 0;
  color: var(--manager-placeholder);
  font-size: 11px;
  line-height: 1.5;
}

.todo-suggest-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  width: 100%;
  margin-top: 6px;
}

.todo-date-type {
  display: flex;
  gap: 8px;
  width: 100%;
}

.todo-date-type-option {
  flex: 1;
  padding: 7px 10px;
  border: 1px solid var(--manager-line);
  border-radius: 5px;
  background: var(--manager-bg);
  color: var(--manager-ink-2);
  font: inherit;
  font-size: 12px;
  cursor: pointer;
  transition:
    border-color 0.14s,
    background 0.14s,
    color 0.14s;
}

.todo-date-type-option:hover {
  border-color: var(--el-border-color-dark, #d4d7de);
  color: var(--manager-ink);
}

.todo-date-type-option.is-active {
  border-color: var(--el-color-primary);
  background: var(--el-color-primary-light-9);
  color: var(--el-color-primary);
}

/* 导入导出 */
.todo-transfer-tip {
  margin: 0 0 14px;
  color: var(--manager-muted);
  font-size: 11.5px;
  line-height: 1.75;
}

.todo-transfer-actions {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
  margin-bottom: 14px;
}

.todo-transfer-actions .el-button {
  height: auto;
  margin-left: 0;
  padding: 10px 12px;
  border-radius: 6px;
}

.todo-transfer-action {
  display: flex;
  flex-direction: column;
  gap: 4px;
  align-items: flex-start;
  text-align: left;
}

.todo-transfer-action-head {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
}

.todo-transfer-action small {
  color: var(--manager-placeholder);
  font-size: 10.5px;
  font-weight: 400;
  line-height: 1.5;
}

.todo-import-input {
  display: none;
}

/* 删除确认 */
.todo-delete-confirm {
  display: flex;
  gap: 12px;
  align-items: flex-start;
}

.todo-delete-icon {
  flex: none;
  color: var(--el-color-danger);
}

.todo-delete-confirm p {
  margin: 0 0 10px;
  color: var(--manager-ink);
  font-size: 12.5px;
  line-height: 1.7;
}

/* 窄屏 */
@media (max-width: 1180px) {
  .todo-table .todo-row {
    --manager-grid-columns: 30px minmax(150px, 2.2fr) minmax(90px, 0.9fr) 150px 84px 116px;
  }

  .todo-col-priority {
    display: none;
  }
}

@media (max-width: 900px) {
  .todo-table .todo-row {
    --manager-grid-columns: 30px minmax(140px, 2fr) 120px 78px 104px;
  }

  .todo-col-tags {
    display: none;
  }

  .todo-quadrants {
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows: repeat(4, minmax(180px, 1fr));
    overflow: auto;
  }

  .todo-form-grid,
  .todo-transfer-actions {
    grid-template-columns: minmax(0, 1fr);
  }
}

@media (max-width: 768px) {
  .todo-manager .manager-toolbar {
    flex-wrap: wrap;
  }

  .todo-manager .manager-mode-nav {
    max-width: 100%;
    overflow-x: auto;
  }

  .todo-manager .manager-filters {
    flex: 0 0 100%;
    width: 100%;
    margin-left: 0;
    flex-wrap: wrap;
  }
}

@media (max-width: 640px) {
  .todo-table .todo-row {
    --manager-grid-columns: 28px minmax(120px, 1fr) 74px 96px;
  }

  .todo-col-status,
  .todo-col-time {
    display: none;
  }

  .todo-manager .manager-head-actions {
    width: 100%;
    justify-content: flex-start;
  }

  .todo-selection-actions {
    width: 100%;
  }
}
</style>
