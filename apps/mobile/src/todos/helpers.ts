import type { RecurrenceType, Todo, TodoCreate, TodoStatus, TodoUpdate } from '../cloud'

export const IMPORTANT_DAY_TAG = '重要日'
export const TODO_TRASH_RETENTION_DAYS = 90
const DAY_MS = 24 * 60 * 60 * 1000

export const recurrenceOptions: { value: RecurrenceType; label: string }[] = [
  { value: 'none', label: '不循环' },
  { value: 'daily', label: '每天' },
  { value: 'weekly', label: '每周' },
  { value: 'monthly', label: '每月' },
  { value: 'yearly', label: '每年' },
  { value: 'workday', label: '工作日（含调休）' },
  { value: 'weekend', label: '周末（周六、周日）' },
  { value: 'holiday', label: '节假日（含周末）' },
  { value: 'custom', label: '自定义' },
]

export function recurrenceText(type: string, interval?: number): string {
  if (type === 'custom') return '每' + (interval ?? 1) + '天'
  return recurrenceOptions.find((item) => item.value === type)?.label ?? type
}

export function priorityLabel(value: number): string {
  if (value >= 86) return '非常重要'
  if (value >= 67) return '重要'
  if (value >= 33) return '一般'
  return '不重要'
}

export function quadrantOf(importance: number, urgency: number): number {
  if (importance >= 50 && urgency >= 50) return 1
  if (importance >= 50) return 2
  if (urgency >= 50) return 3
  return 4
}

export function isImportantDay(todo: Pick<Todo, 'tags'>): boolean {
  return !!todo.tags && todo.tags.includes(IMPORTANT_DAY_TAG)
}

export function sortTodos(todos: readonly Todo[]): Todo[] {
  return [...todos].sort((left, right) => {
    if (left.status !== right.status) return left.status === 'todo' ? -1 : 1
    if (left.is_pinned !== right.is_pinned) return left.is_pinned ? -1 : 1
    return new Date(right.created_at).getTime() - new Date(left.created_at).getTime()
  })
}

export type TodoPinFilter = 'all' | 'pinned' | 'unpinned'
export type TodoRecurrenceFilter = 'all' | 'recurring' | RecurrenceType

export function matchesAdvanced(
  todo: Todo,
  filters: {
    search: string
    pin: TodoPinFilter
    recurrence: TodoRecurrenceFilter
    tags: string[]
  },
): boolean {
  const keyword = filters.search.trim().toLowerCase()
  if (keyword) {
    const fields = [todo.title, todo.description ?? '', ...(todo.tags ?? [])]
    if (!fields.join(' ').toLowerCase().includes(keyword)) return false
  }
  if (filters.pin === 'pinned' && !todo.is_pinned) return false
  if (filters.pin === 'unpinned' && todo.is_pinned) return false
  if (filters.recurrence === 'recurring') {
    if (todo.recurrence_type === 'none') return false
  } else if (filters.recurrence !== 'all' && todo.recurrence_type !== filters.recurrence) {
    return false
  }
  if (filters.tags.length) {
    const todoTags = todo.tags ?? []
    if (!filters.tags.some((tag) => todoTags.includes(tag))) return false
  }
  return true
}

export function parseTags(text: string): string[] {
  return text
    .split(/[,，]/)
    .map((tag) => tag.trim())
    .filter(Boolean)
}

export function allExistingTags(todos: readonly Todo[]): string[] {
  const set = new Set<string>()
  for (const todo of todos) {
    for (const tag of todo.tags ?? []) {
      const value = tag.trim()
      if (value) set.add(value)
    }
  }
  return Array.from(set).sort()
}

export function suggestableTags(todos: readonly Todo[]): string[] {
  return allExistingTags(todos).filter((tag) => tag !== IMPORTANT_DAY_TAG)
}

export function pad2(value: number): string {
  return String(value).padStart(2, '0')
}

export function formatLocalDate(date: Date): string {
  return date.getFullYear() + '-' + pad2(date.getMonth() + 1) + '-' + pad2(date.getDate())
}

export function parseLocalDateText(text: string): Date {
  const match = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(text.trim())
  if (!match) throw Error('日期格式应为 YYYY-MM-DD')
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  const date = new Date(year, month - 1, day)
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day)
    throw Error('日期无效：' + text.trim())
  return date
}

// 将日期文本与时间文本合成为旧版相同的本地时区 ISO 时间。
export function combineDateTime(dateText: string, timeText: string): string | null {
  const datePart = dateText.trim()
  const timePart = timeText.trim()
  if (!datePart) {
    if (timePart) throw Error('填写时间前请先填写日期')
    return null
  }
  const date = parseLocalDateText(datePart)
  if (timePart) {
    const match = /^(\d{1,2}):(\d{2})$/.exec(timePart)
    if (!match) throw Error('时间格式应为 HH:mm')
    const hour = Number(match[1])
    const minute = Number(match[2])
    if (hour > 23 || minute > 59) throw Error('时间无效：' + timePart)
    date.setHours(hour, minute, 0, 0)
  } else {
    date.setHours(0, 0, 0, 0)
  }
  return date.toISOString()
}

export function splitIsoDate(iso: string | null | undefined): { date: string; time: string } {
  if (!iso) return { date: '', time: '' }
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return { date: '', time: '' }
  return {
    date: formatLocalDate(date),
    time: pad2(date.getHours()) + ':' + pad2(date.getMinutes()),
  }
}

export function formatTodoDate(value: string | null | undefined): string {
  if (!value) return ''
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  return date.getFullYear() + '-' + pad2(date.getMonth() + 1) + '-' + pad2(date.getDate())
}

export function formatTodoDateTime(value: string | null | undefined): string {
  if (!value) return ''
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  return date.getMonth() + 1 + '/' + date.getDate() + ' ' + pad2(date.getHours()) + ':' + pad2(date.getMinutes())
}

export function isNearDeadline(endDate: string | null | undefined): boolean {
  if (!endDate) return false
  const time = new Date(endDate).getTime()
  if (Number.isNaN(time)) return false
  const diff = time - Date.now()
  return diff > 0 && diff < DAY_MS
}

export function isOverdue(endDate: string | null | undefined): boolean {
  if (!endDate) return false
  const time = new Date(endDate).getTime()
  if (Number.isNaN(time)) return false
  return time < Date.now()
}

export function trashExpireAt(deletedAt: string | null | undefined): Date | null {
  if (!deletedAt) return null
  const date = new Date(deletedAt)
  if (Number.isNaN(date.getTime())) return null
  return new Date(date.getTime() + TODO_TRASH_RETENTION_DAYS * DAY_MS)
}

export function trashRemainingDays(deletedAt: string | null | undefined): number | null {
  const expire = trashExpireAt(deletedAt)
  if (!expire) return null
  const now = new Date()
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  return Math.max(0, Math.floor((expire.getTime() - todayStart.getTime()) / DAY_MS))
}

export function trashRemainingText(deletedAt: string | null | undefined): string {
  const days = trashRemainingDays(deletedAt)
  if (days === null) return '等待自动删除'
  return '还剩' + days + '天删除'
}

export type ReminderDraft = {
  type: 'start' | 'end' | 'custom'
  minutes: string
  date: string
  time: string
}

export type TodoFormState = {
  id?: string
  status: TodoStatus
  title: string
  description: string
  importance: string
  urgency: string
  startDate: string
  startTime: string
  endDate: string
  endTime: string
  reminders: ReminderDraft[] | null
  channelIds: string[]
  isPinned: boolean
  tags: string
  recurrenceType: RecurrenceType
  recurrenceInterval: string
  recurrenceCount: string
  timesPerInterval: string
}

export function newTodoForm(): TodoFormState {
  return {
    status: 'todo',
    title: '',
    description: '',
    importance: '33',
    urgency: '33',
    startDate: '',
    startTime: '',
    endDate: '',
    endTime: '',
    reminders: null,
    channelIds: [],
    isPinned: false,
    tags: '',
    recurrenceType: 'none',
    recurrenceInterval: '1',
    recurrenceCount: '0',
    timesPerInterval: '1',
  }
}

export function todoToForm(todo: Todo): TodoFormState {
  const start = splitIsoDate(todo.start_date)
  const end = splitIsoDate(todo.end_date)
  return {
    id: todo.id,
    status: todo.status,
    title: todo.title,
    description: todo.description ?? '',
    importance: String(todo.importance),
    urgency: String(todo.urgency),
    startDate: start.date,
    startTime: todo.start_date_only ? '' : start.time,
    endDate: end.date,
    endTime: todo.end_date_only ? '' : end.time,
    reminders: todo.reminders?.map(rule => ({
      type: rule.trigger_type,
      minutes: String(rule.offset_minutes ?? 0),
      ...splitIsoDate(rule.remind_at),
    })) ?? null,
    channelIds: todo.reminder_channel_ids ?? [],
    isPinned: todo.is_pinned,
    tags: (todo.tags ?? []).join(','),
    recurrenceType: todo.recurrence_type,
    recurrenceInterval: String(todo.recurrence_interval),
    recurrenceCount: String(todo.recurrence_count),
    timesPerInterval: String(todo.times_per_interval),
  }
}

function intField(text: string, fallback: number, min: number, max: number): number {
  const value = text.trim()
  if (!value) return fallback
  const parsed = Number(value)
  if (!Number.isFinite(parsed)) return fallback
  return Math.min(max, Math.max(min, Math.round(parsed)))
}

export function buildTodoCreate(form: TodoFormState): TodoCreate {
  const start = combineDateTime(form.startDate, form.startTime)
  const end = combineDateTime(form.endDate, form.endTime)
  if (form.startDate.trim() && form.endDate.trim()) {
    const startDate = parseLocalDateText(form.startDate)
    const endDate = parseLocalDateText(form.endDate)
    if (endDate.getTime() < startDate.getTime()) throw Error('结束日期不能早于开始日期')
  }
  return {
    title: form.title.trim(),
    description: form.description.trim() || null,
    importance: intField(form.importance, 33, 0, 100),
    urgency: intField(form.urgency, 33, 0, 100),
    start_date: start,
    end_date: end,
    start_date_only: !!start && !form.startTime.trim(),
    end_date_only: !!end && !form.endTime.trim(),
    reminders: form.reminders?.filter(rule => rule.type === 'custom' || (rule.type === 'start' ? start : end))
      .map(rule => {
        if (rule.type === 'custom') {
          if (!rule.date.trim() || !rule.time.trim()) throw Error('请填写指定提醒的日期和时间')
          return { trigger_type: rule.type, remind_at: combineDateTime(rule.date, rule.time) }
        }
        if (!/^[0-9]+$/.test(rule.minutes) || Number(rule.minutes) > 525600)
          throw Error('提前分钟数应为 0 到 525600 的整数')
        return { trigger_type: rule.type, offset_minutes: Number(rule.minutes) }
      }) ?? null,
    reminder_channel_ids: form.channelIds.length ? form.channelIds : null,
    is_pinned: form.isPinned,
    tags: parseTags(form.tags),
    recurrence_type: form.recurrenceType,
    recurrence_interval: intField(form.recurrenceInterval, 1, 1, 365),
    recurrence_count: intField(form.recurrenceCount, 0, -1, 999),
    times_per_interval: intField(form.timesPerInterval, 1, 1, 999),
  }
}

export function buildTodoUpdate(form: TodoFormState): TodoUpdate {
  return { ...buildTodoCreate(form), status: form.status }
}

export type ImportantFormState = {
  id?: string
  title: string
  description: string
  dateType: 'start' | 'end'
  date: string
  recurrenceType: RecurrenceType
  recurrenceInterval: string
}

export function newImportantForm(): ImportantFormState {
  return {
    title: '',
    description: '',
    dateType: 'start',
    date: '',
    recurrenceType: 'yearly',
    recurrenceInterval: '1',
  }
}

export function importantFormFromTodo(todo: Todo): ImportantFormState {
  let dateType: 'start' | 'end' = 'start'
  let date = ''
  if (todo.end_date && !todo.start_date) {
    dateType = 'end'
    date = formatTodoDate(todo.end_date)
  } else if (todo.start_date) {
    dateType = 'start'
    date = formatTodoDate(todo.start_date)
  }
  return {
    id: todo.id,
    title: todo.title,
    description: todo.description ?? '',
    dateType,
    date,
    recurrenceType: todo.recurrence_type === 'none' ? 'yearly' : todo.recurrence_type,
    recurrenceInterval: String(todo.recurrence_interval || 1),
  }
}

export function buildImportantPayload(form: ImportantFormState): TodoCreate {
  const iso = combineDateTime(form.date, '')
  if (!iso) throw Error('请选择日期')
  const base: TodoCreate = {
    title: form.title.trim(),
    description: form.description.trim() || null,
    tags: [IMPORTANT_DAY_TAG],
    reminders: form.id ? undefined : [],
    start_date_only: form.dateType === 'start',
    end_date_only: form.dateType === 'end',
    recurrence_type: form.recurrenceType,
    recurrence_interval: intField(form.recurrenceInterval, 1, 1, 365),
    recurrence_count: -1,
    times_per_interval: 1,
    importance: 50,
    urgency: 50,
  }
  if (form.dateType === 'start') return { ...base, start_date: iso, end_date: null }
  return { ...base, start_date: null, end_date: iso }
}

export type TodoTransferItem = {
  title: string
  description?: string
  status: TodoStatus
  importance: number
  urgency: number
  start_date?: string
  end_date?: string
  start_date_only?: boolean
  end_date_only?: boolean
  reminders?: Todo['reminders']
  reminder_channel_ids?: string[] | null
  is_pinned: boolean
  tags: string[]
  recurrence_type: RecurrenceType
  recurrence_interval: number
  recurrence_count: number
  times_per_interval: number
  interval_progress: number
  is_deleted: boolean
}

const transferRecurrenceTypes: RecurrenceType[] = [
  'none',
  'daily',
  'weekly',
  'monthly',
  'yearly',
  'workday',
  'weekend',
  'holiday',
  'custom',
]

function transferNumber(value: unknown, fallback: number, min: number, max: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback
  return Math.min(max, Math.max(min, Math.round(value)))
}

function transferDate(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined
  if (!value.trim()) return undefined
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? undefined : date.toISOString()
}

function transferText(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined
  const text = value.trim()
  return text || undefined
}

export function normalizeTransferItem(raw: unknown): TodoTransferItem | null {
  if (!raw || typeof raw !== 'object') return null
  const value = raw as Record<string, unknown>
  if (typeof value.title !== 'string' || !value.title.trim()) return null
  const recurrenceType = transferRecurrenceTypes.includes(value.recurrence_type as RecurrenceType)
    ? (value.recurrence_type as RecurrenceType)
    : 'none'
  const times = transferNumber(value.times_per_interval, 1, 1, 999)
  const progress = transferNumber(value.interval_progress, 0, 0, 999)
  const tags = Array.isArray(value.tags)
    ? value.tags
        .filter((tag): tag is string => typeof tag === 'string')
        .map((tag) => tag.trim())
        .filter(Boolean)
    : []
  return {
    title: value.title.trim(),
    description: transferText(value.description),
    status: value.status === 'done' ? 'done' : 'todo',
    importance: transferNumber(value.importance, 33, 0, 100),
    urgency: transferNumber(value.urgency, 33, 0, 100),
    start_date: transferDate(value.start_date),
    end_date: transferDate(value.end_date),
    start_date_only: Boolean(value.start_date_only),
    end_date_only: Boolean(value.end_date_only),
    reminders: Array.isArray(value.reminders) ? value.reminders : null,
    reminder_channel_ids: Array.isArray(value.reminder_channel_ids) ? value.reminder_channel_ids : null,
    is_pinned: Boolean(value.is_pinned),
    tags,
    recurrence_type: recurrenceType,
    recurrence_interval: transferNumber(value.recurrence_interval, 1, 1, 365),
    recurrence_count: recurrenceType === 'none' ? 0 : transferNumber(value.recurrence_count, 0, -1, 999),
    times_per_interval: recurrenceType === 'none' ? 1 : times,
    interval_progress: recurrenceType === 'none' ? 0 : Math.min(progress, times),
    is_deleted: Boolean(value.is_deleted),
  }
}

export function parseTransferText(text: string): TodoTransferItem[] {
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch {
    throw Error('导入文件格式不正确')
  }
  let array: unknown[]
  if (Array.isArray(parsed)) array = parsed
  else if (parsed && typeof parsed === 'object' && Array.isArray((parsed as { todos?: unknown }).todos))
    array = (parsed as { todos: unknown[] }).todos
  else throw Error('导入文件格式不正确')
  const normalized = array
    .map((item) => normalizeTransferItem(item))
    .filter((item): item is TodoTransferItem => item !== null)
  if (!normalized.length) throw Error('导入文件中没有可用的待办事项')
  return normalized
}

export function toTransferItem(todo: Todo): TodoTransferItem {
  return {
    title: todo.title,
    description: todo.description ?? undefined,
    status: todo.status,
    importance: todo.importance,
    urgency: todo.urgency,
    start_date: todo.start_date ?? undefined,
    end_date: todo.end_date ?? undefined,
    start_date_only: todo.start_date_only,
    end_date_only: todo.end_date_only,
    reminders: todo.reminders,
    reminder_channel_ids: todo.reminder_channel_ids,
    is_pinned: todo.is_pinned,
    tags: todo.tags ?? [],
    recurrence_type: todo.recurrence_type,
    recurrence_interval: todo.recurrence_interval,
    recurrence_count: todo.recurrence_count,
    times_per_interval: todo.times_per_interval,
    interval_progress: todo.interval_progress,
    is_deleted: todo.is_deleted,
  }
}

export function transferFingerprint(item: TodoTransferItem): string {
  return JSON.stringify({
    title: item.title.trim(),
    description: item.description?.trim() || '',
    status: item.status,
    importance: item.importance,
    urgency: item.urgency,
    start_date: transferDate(item.start_date) || '',
    end_date: transferDate(item.end_date) || '',
    start_date_only: item.start_date_only ?? false,
    end_date_only: item.end_date_only ?? false,
    reminders: item.reminders ?? null,
    reminder_channel_ids: item.reminder_channel_ids ?? null,
    is_pinned: item.is_pinned,
    tags: Array.from(new Set(item.tags.map((tag) => tag.trim()).filter(Boolean))).sort(),
    recurrence_type: item.recurrence_type,
    recurrence_interval: item.recurrence_interval,
    recurrence_count: item.recurrence_count,
    times_per_interval: item.times_per_interval,
    interval_progress: item.interval_progress,
    is_deleted: item.is_deleted,
  })
}

export function todoFingerprint(todo: Todo): string {
  return transferFingerprint(toTransferItem(todo))
}

export function buildTransferPayload(todos: Todo[]) {
  return {
    version: 1,
    exported_at: new Date().toISOString(),
    total: todos.length,
    todos: todos.map((todo) => toTransferItem(todo)),
  }
}

function dayNumber(date: Date): number {
  return Date.UTC(date.getFullYear(), date.getMonth(), date.getDate())
}

function localDaysBetween(start: Date, end: Date): number {
  return Math.floor((dayNumber(end) - dayNumber(start)) / DAY_MS)
}

export type CalendarSets = { holidays: ReadonlySet<string>; workdays: ReadonlySet<string> }

// 旧版使用 rrule 的 between(dtstart, 步长) 判断当天是否活跃，这里按同一日历规则实现。
export function occursOnDay(
  todo: Pick<
    Todo,
    'recurrence_type' | 'recurrence_interval' | 'start_date' | 'end_date' | 'created_at'
  >,
  date: Date,
  calendar: CalendarSets,
): boolean {
  const type = todo.recurrence_type
  if (type === 'none') return false
  const anchorRaw = new Date(todo.start_date || todo.created_at)
  if (Number.isNaN(anchorRaw.getTime())) return false
  const anchor = dayNumber(anchorRaw)
  const target = dayNumber(date)
  if (!Number.isFinite(anchor) || target < anchor) return false
  if (todo.end_date) {
    const end = new Date(todo.end_date)
    if (!Number.isNaN(end.getTime()) && target > dayNumber(end)) return false
  }
  const key = formatLocalDate(date)
  const weekday = new Date(target).getUTCDay()
  if (type === 'workday') {
    return (
      calendar.workdays.has(key) ||
      (!calendar.holidays.has(key) && weekday >= 1 && weekday <= 5)
    )
  }
  if (type === 'holiday') return calendar.holidays.has(key)
  if (type === 'weekend') return weekday === 0 || weekday === 6
  const interval = Math.max(1, todo.recurrence_interval || 1)
  const diff = Math.round((target - anchor) / DAY_MS)
  if (type === 'daily' || type === 'custom') return diff % interval === 0
  if (type === 'weekly') return diff % 7 === 0 && (diff / 7) % interval === 0
  const anchorDate = new Date(anchor)
  const targetDate = new Date(target)
  if (type === 'monthly') {
    if (anchorDate.getUTCDate() !== targetDate.getUTCDate()) return false
    const months =
      (targetDate.getUTCFullYear() - anchorDate.getUTCFullYear()) * 12 +
      (targetDate.getUTCMonth() - anchorDate.getUTCMonth())
    return months % interval === 0
  }
  if (type === 'yearly') {
    if (
      anchorDate.getUTCMonth() !== targetDate.getUTCMonth() ||
      anchorDate.getUTCDate() !== targetDate.getUTCDate()
    )
      return false
    return (targetDate.getUTCFullYear() - anchorDate.getUTCFullYear()) % interval === 0
  }
  return false
}

export interface ImportantDayInfo {
  todo: Todo
  type: 'countdown' | 'countup'
  days: number
  totalDays: number
  years: number
  targetDate: Date
  nextAnniversary?: Date
}

function localDateOnly(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate())
}

function yearDaySpan(start: Date, end: Date): { years: number; days: number } {
  let years = end.getFullYear() - start.getFullYear()
  let anchor = new Date(start.getFullYear() + years, start.getMonth(), start.getDate())
  if (anchor.getTime() > end.getTime()) {
    years -= 1
    anchor = new Date(start.getFullYear() + years, start.getMonth(), start.getDate())
  }
  return { years: Math.max(0, years), days: Math.max(0, localDaysBetween(anchor, end)) }
}

function nextAnniversaryYear(startDate: Date, today: Date): number {
  const currentYear = today.getFullYear()
  const anniversary = new Date(currentYear, startDate.getMonth(), startDate.getDate())
  return anniversary < today ? currentYear + 1 : currentYear
}

export function computeImportantDays(todos: readonly Todo[], now: Date = new Date()): ImportantDayInfo[] {
  const today = localDateOnly(now)
  const list: ImportantDayInfo[] = []
  for (const todo of todos) {
    if (!isImportantDay(todo)) continue
    const startDate = todo.start_date ? new Date(todo.start_date) : null
    const endDate = todo.end_date ? new Date(todo.end_date) : null
    const startValid = !!startDate && !Number.isNaN(startDate.getTime())
    const endValid = !!endDate && !Number.isNaN(endDate.getTime())
    if (startValid && !endValid) {
      const span = yearDaySpan(startDate, today)
      list.push({
        todo,
        type: 'countup',
        days: span.days,
        totalDays: localDaysBetween(startDate, today),
        years: span.years,
        targetDate: startDate,
        nextAnniversary: new Date(
          nextAnniversaryYear(startDate, today),
          startDate.getMonth(),
          startDate.getDate(),
        ),
      })
      continue
    }
    if (!startValid && endValid) {
      const span = yearDaySpan(today, endDate)
      list.push({
        todo,
        type: 'countdown',
        days: span.days,
        totalDays: Math.abs(localDaysBetween(today, endDate)),
        years: span.years,
        targetDate: endDate,
      })
      continue
    }
    if (startValid && endValid) {
      if (endDate > today) {
        const span = yearDaySpan(today, endDate)
        list.push({
          todo,
          type: 'countdown',
          days: span.days,
          totalDays: Math.abs(localDaysBetween(today, endDate)),
          years: span.years,
          targetDate: endDate,
        })
      } else {
        const span = yearDaySpan(startDate, today)
        list.push({
          todo,
          type: 'countup',
          days: span.days,
          totalDays: localDaysBetween(startDate, today),
          years: span.years,
          targetDate: startDate,
          nextAnniversary: new Date(
            nextAnniversaryYear(startDate, today),
            startDate.getMonth(),
            startDate.getDate(),
          ),
        })
      }
      continue
    }
    list.push({ todo, type: 'countup', days: 0, totalDays: 0, years: 0, targetDate: today })
  }
  return list.sort((left, right) => {
    if (left.todo.is_pinned !== right.todo.is_pinned) return left.todo.is_pinned ? -1 : 1
    if (left.type === right.type) {
      if (left.type === 'countdown') return left.totalDays - right.totalDays
      return right.years - left.years || right.days - left.days
    }
    return left.type === 'countdown' ? -1 : 1
  })
}

export type CompletionHistoryResponse = {
  days?: {
    date: string
    completed_count?: number
    items?: { todo_id: string; title?: string; completed_count: number }[]
  }[]
}

export type HolidayYear = {
  year: number
  supported: boolean
  holiday_dates: string[]
  workday_dates: string[]
}