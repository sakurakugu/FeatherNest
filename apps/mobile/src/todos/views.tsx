import React, { useEffect, useMemo, useState } from 'react'
import { Alert, Pressable, Text, View } from 'react-native'
import { useTheme } from '@react-navigation/native'
import { Label } from '../parts'
import { Field, styles as s } from '../ui'
import type { Todo } from '../cloud'
import type { client } from '../features'
import {
  computeImportantDays,
  formatLocalDate,
  formatTodoDate,
  formatTodoDateTime,
  isOverdue,
  occursOnDay,
  pad2,
  priorityLabel,
  quadrantOf,
  recurrenceText,
  trashRemainingText,
  type CalendarSets,
  type CompletionHistoryResponse,
  type HolidayYear,
} from './helpers'

type Api = ReturnType<typeof client>

export type RowActions = {
  recycle: boolean
  selectMode: boolean
  selected: string[]
  busy: boolean
  onPress: (todo: Todo) => void
  onLongPress: (todo: Todo) => void
  onEdit: (todo: Todo) => void
  onToggleStatus: (todo: Todo) => void
  onTogglePin: (todo: Todo) => void
  onDelete: (todo: Todo) => void
  onRestore: (todo: Todo) => void
  onPurge: (todo: Todo) => void
  onAdjustOccurrence: (todo: Todo, iso: string, action: 'complete' | 'uncomplete') => void
}

const COMPLETED_COLOR = '#4caf50'
const PARTIAL_COLOR = '#ff9800'

export function MiniButton({
  label,
  onPress,
  disabled = false,
}: {
  label: string
  onPress: () => void
  disabled?: boolean
}) {
  const { colors: c } = useTheme()
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      style={{
        paddingHorizontal: 12,
        paddingVertical: 7,
        borderRadius: 12,
        backgroundColor: c.background,
        borderWidth: 1,
        borderColor: c.border,
        opacity: disabled ? 0.45 : 1,
      }}
    >
      <Text style={{ color: c.primary, fontSize: 13 }}>{label}</Text>
    </Pressable>
  )
}

function TodoRow({
  todo,
  actions,
  variant,
}: {
  todo: Todo
  actions: RowActions
  variant: 'list' | 'cards'
}) {
  const { colors: c } = useTheme()
  const done = todo.status === 'done'
  const selected = actions.selected.includes(todo.id)
  const tags = (todo.tags ?? []).filter(Boolean)
  const hasProgress = todo.recurrence_type !== 'none' && todo.times_per_interval > 1
  const progress = hasProgress
    ? Math.min(todo.interval_progress || 0, todo.times_per_interval) + '/' + todo.times_per_interval
    : ''
  return (
    <Pressable
      onPress={() => actions.onPress(todo)}
      onLongPress={() => actions.onLongPress(todo)}
      delayLongPress={400}
      style={[
        s.card,
        {
          backgroundColor: c.card,
          padding: 14,
          gap: 8,
          borderWidth: selected ? 2 : 0,
          borderColor: c.primary,
          opacity: actions.busy ? 0.6 : 1,
        },
      ]}
    >
      <View style={[s.row, { alignItems: 'flex-start' }]}>
        {actions.selectMode ? (
          <Text style={{ fontSize: 20, color: selected ? c.primary : c.text }}>
            {selected ? '☑' : '☐'}
          </Text>
        ) : actions.recycle ? (
          <Text style={{ fontSize: 18, color: c.text }}>♻</Text>
        ) : (
          <Pressable
            accessibilityRole="checkbox"
            accessibilityState={{ checked: done }}
            hitSlop={8}
            disabled={actions.busy}
            onPress={() => actions.onToggleStatus(todo)}
          >
            <Text style={{ fontSize: 22, color: done ? c.primary : c.text }}>
              {done ? '☑' : '☐'}
            </Text>
          </Pressable>
        )}
        <View style={{ flex: 1, gap: 4 }}>
          <Text
            style={{
              color: c.text,
              opacity: done ? 0.55 : 1,
              fontSize: 17,
              fontWeight: '600',
              textDecorationLine: done ? 'line-through' : 'none',
            }}
          >
            {(todo.is_pinned ? '★ ' : '') + todo.title}
          </Text>
          {!!todo.description && (
            <Text
              style={[s.small, { color: c.text }]}
              numberOfLines={variant === 'cards' ? 4 : 2}
            >
              {todo.description}
            </Text>
          )}
          <Text style={[s.small, { color: c.text }]}>
            {[
              '重要性 ' + todo.importance,
              '紧急性 ' + todo.urgency + '（' + priorityLabel(todo.urgency) + '）',
              todo.recurrence_type !== 'none'
                ? recurrenceText(todo.recurrence_type, todo.recurrence_interval)
                : '',
              progress ? '进度 ' + progress : '',
            ]
              .filter(Boolean)
              .join(' · ')}
          </Text>
          {!!(todo.start_date || todo.end_date) && (
            <Text
              style={[
                s.small,
                {
                  color:
                    !done && isOverdue(todo.end_date) ? c.notification : c.text,
                },
              ]}
            >
              {todo.start_date ? '开始 ' + formatTodoDateTime(todo.start_date) : ''}
              {todo.start_date && todo.end_date ? ' → ' : ''}
              {todo.end_date
                ? (!done && isOverdue(todo.end_date) ? '已逾期 ' : '截止 ') +
                  formatTodoDateTime(todo.end_date)
                : ''}
            </Text>
          )}
          {!!tags.length && (
            <View style={[s.row, { flexWrap: 'wrap' }]}>
              {tags.map((tag) => (
                <Text key={tag} style={{ fontSize: 12, color: c.primary }}>
                  {'#' + tag}
                </Text>
              ))}
            </View>
          )}
          {actions.recycle && !!todo.deleted_at && (
            <Text style={[s.small, { color: c.text }]}>{trashRemainingText(todo.deleted_at)}</Text>
          )}
          {actions.selectMode && (
            <Text style={[s.small, { color: selected ? c.primary : c.text }]}>
              {selected ? '已选择' : '点击选择'}
            </Text>
          )}
        </View>
      </View>
      {!actions.selectMode && (
        <View style={[s.row, { flexWrap: 'wrap' }]}>
          {actions.recycle ? (
            <>
              <MiniButton
                label="恢复"
                disabled={actions.busy}
                onPress={() => actions.onRestore(todo)}
              />
              <MiniButton
                label="永久删除"
                disabled={actions.busy}
                onPress={() => actions.onPurge(todo)}
              />
            </>
          ) : (
            <>
              <MiniButton
                label="编辑"
                disabled={actions.busy}
                onPress={() => actions.onEdit(todo)}
              />
              <MiniButton
                label={todo.is_pinned ? '取消置顶' : '置顶'}
                disabled={actions.busy}
                onPress={() => actions.onTogglePin(todo)}
              />
              <MiniButton
                label="移入回收站"
                disabled={actions.busy}
                onPress={() => actions.onDelete(todo)}
              />
            </>
          )}
        </View>
      )}
    </Pressable>
  )
}

export function TodoList({
  todos,
  actions,
  variant = 'list',
}: {
  todos: Todo[]
  actions: RowActions
  variant?: 'list' | 'cards'
}) {
  if (!todos.length) return <Label>{actions.recycle ? '回收站是空的' : '暂无数据'}</Label>
  return (
    <View style={{ gap: 10 }}>
      {todos.map((todo) => (
        <TodoRow key={todo.id} todo={todo} actions={actions} variant={variant} />
      ))}
    </View>
  )
}

export function QuadrantsView({ todos, actions }: { todos: Todo[]; actions: RowActions }) {
  const groups = useMemo(() => {
    const result: Record<number, Todo[]> = { 1: [], 2: [], 3: [], 4: [] }
    for (const todo of todos) result[quadrantOf(todo.importance, todo.urgency)].push(todo)
    return result
  }, [todos])
  const titles: Record<number, string> = {
    1: '重要且紧急',
    2: '重要不紧急',
    3: '不重要紧急',
    4: '不重要不紧急',
  }
  return (
    <View style={{ gap: 14 }}>
      {[1, 2, 3, 4].map((quadrant) => (
        <View key={quadrant} style={{ gap: 8 }}>
          <Label bold>{titles[quadrant] + '（' + groups[quadrant].length + '）'}</Label>
          {groups[quadrant].length ? (
            <TodoList todos={groups[quadrant]} actions={actions} />
          ) : (
            <Label>暂无待办</Label>
          )}
        </View>
      ))}
    </View>
  )
}

export function ImportantDaysView({ todos, actions }: { todos: Todo[]; actions: RowActions }) {
  const { colors: c } = useTheme()
  const infos = useMemo(() => computeImportantDays(todos), [todos])
  if (!infos.length)
    return (
      <Label>
        {actions.recycle ? '回收站是空的' : '暂无重要日（给待办添加“重要日”标签即可显示）'}
      </Label>
    )
  return (
    <View style={{ gap: 10 }}>
      {infos.map((item) => {
        const todo = item.todo
        const selected = actions.selected.includes(todo.id)
        const otherTags = (todo.tags ?? []).filter((tag) => tag && tag !== '重要日')
        const recurring = todo.recurrence_type === 'yearly' || todo.recurrence_type === 'monthly'
        const hasDate = !!(todo.start_date || todo.end_date)
        return (
          <Pressable
            key={todo.id}
            onPress={() => actions.onPress(todo)}
            onLongPress={() => actions.onLongPress(todo)}
            delayLongPress={400}
            style={[
              s.card,
              {
                backgroundColor: c.card,
                padding: 14,
                gap: 6,
                borderWidth: selected ? 2 : 0,
                borderColor: c.primary,
                opacity: actions.busy ? 0.6 : 1,
              },
            ]}
          >
            <View style={[s.row, { justifyContent: 'space-between' }]}>
              <Text style={{ color: c.text, fontWeight: '600', fontSize: 17, flex: 1 }}>
                {(todo.is_pinned ? '★ ' : '') + todo.title}
              </Text>
              <Text style={{ color: c.primary }}>
                {item.type === 'countdown' ? '倒计时' : '正计时'}
              </Text>
            </View>
            {hasDate ? (
              <Text style={{ color: c.text, fontSize: 20 }}>
                {item.type === 'countdown'
                  ? '还剩 ' + item.totalDays + ' 天'
                  : item.years > 0
                    ? '已经 ' + item.years + ' 年 ' + item.days + ' 天'
                    : '已经 ' + Math.abs(item.days) + ' 天'}
              </Text>
            ) : (
              <Text style={[s.small, { color: c.text }]}>
                {actions.recycle && todo.deleted_at
                  ? trashRemainingText(todo.deleted_at)
                  : '未设置日期'}
              </Text>
            )}
            {!!todo.description && (
              <Text style={[s.small, { color: c.text }]}>{todo.description}</Text>
            )}
            {hasDate && (
              <Text style={[s.small, { color: c.text }]}>
                {(item.type === 'countdown' ? '目标: ' : '始于: ') +
                  formatTodoDate(item.targetDate.toISOString())}
                {item.type === 'countdown' && item.years > 0
                  ? ' · 约 ' + item.years + ' 年 ' + item.days + ' 天'
                  : ''}
                {item.nextAnniversary && recurring
                  ? ' · 下次: ' + formatTodoDate(item.nextAnniversary.toISOString())
                  : ''}
              </Text>
            )}
            {recurring && (
              <Text style={[s.small, { color: c.text }]}>
                {todo.recurrence_type === 'yearly' ? '每年重复' : '每月重复'}
              </Text>
            )}
            {!!otherTags.length && (
              <Text style={[s.small, { color: c.primary }]}>
                {otherTags.map((tag) => '#' + tag).join(' ')}
              </Text>
            )}
            {actions.recycle && !!todo.deleted_at && hasDate && (
              <Text style={[s.small, { color: c.text }]}>{trashRemainingText(todo.deleted_at)}</Text>
            )}
            {!actions.selectMode && (
              <View style={[s.row, { flexWrap: 'wrap' }]}>
                {actions.recycle ? (
                  <>
                    <MiniButton
                      label="恢复"
                      disabled={actions.busy}
                      onPress={() => actions.onRestore(todo)}
                    />
                    <MiniButton
                      label="永久删除"
                      disabled={actions.busy}
                      onPress={() => actions.onPurge(todo)}
                    />
                  </>
                ) : (
                  <>
                    <MiniButton
                      label="编辑"
                      disabled={actions.busy}
                      onPress={() => actions.onEdit(todo)}
                    />
                    <MiniButton
                      label={todo.is_pinned ? '取消置顶' : '置顶'}
                      disabled={actions.busy}
                      onPress={() => actions.onTogglePin(todo)}
                    />
                    <MiniButton
                      label="移入回收站"
                      disabled={actions.busy}
                      onPress={() => actions.onDelete(todo)}
                    />
                  </>
                )}
              </View>
            )}
            {actions.selectMode && (
              <Text style={[s.small, { color: selected ? c.primary : c.text }]}>
                {selected ? '☑ 已选择' : '☐ 点击选择'}
              </Text>
            )}
          </Pressable>
        )
      })}
    </View>
  )
}

function pct(value: number): `${number}%` {
  return (value + '%') as `${number}%`
}

export function GanttView({
  todos,
  api,
  actions,
}: {
  todos: Todo[]
  api: Api
  actions: RowActions
}) {
  const { colors: c } = useTheme()
  const [month, setMonth] = useState(() => {
    const now = new Date()
    return new Date(now.getFullYear(), now.getMonth(), 1)
  })
  const [monthText, setMonthText] = useState(() => {
    const now = new Date()
    return now.getFullYear() + '-' + pad2(now.getMonth() + 1)
  })
  const [history, setHistory] = useState<Record<string, Record<string, number>>>({})
  const [holidays, setHolidays] = useState<ReadonlySet<string>>(new Set())
  const [workdays, setWorkdays] = useState<ReadonlySet<string>>(new Set())
  const [historyLoading, setHistoryLoading] = useState(false)
  const year = month.getFullYear()
  const monthIndex = month.getMonth()
  const days = useMemo(() => {
    const last = new Date(year, monthIndex + 1, 0).getDate()
    const list: { date: Date; iso: string; day: number }[] = []
    for (let day = 1; day <= last; day += 1) {
      const date = new Date(year, monthIndex, day)
      list.push({ date, iso: formatLocalDate(date), day })
    }
    return list
  }, [year, monthIndex])
  const rangeStart = days[0].iso
  const rangeEnd = days[days.length - 1].iso
  const todayIso = formatLocalDate(new Date())
  const calendar: CalendarSets = useMemo(() => ({ holidays, workdays }), [holidays, workdays])

  useEffect(() => {
    let cancelled = false
    setHistoryLoading(true)
    void api<CompletionHistoryResponse>(
      '/stats/todos/completion-history?start_date=' + rangeStart + '&end_date=' + rangeEnd,
    )
      .then((data) => {
        if (cancelled) return
        const next: Record<string, Record<string, number>> = {}
        for (const day of data?.days ?? []) {
          for (const item of day.items ?? []) {
            next[item.todo_id] = next[item.todo_id] ?? {}
            next[item.todo_id][day.date] = item.completed_count
          }
        }
        setHistory(next)
      })
      .catch(() => {
        if (!cancelled) setHistory({})
      })
      .finally(() => {
        if (!cancelled) setHistoryLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [rangeStart, rangeEnd, todos, api])

  const years = useMemo(
    () => Array.from(new Set(days.map((day) => day.date.getFullYear()))).sort(),
    [days],
  )
  useEffect(() => {
    let cancelled = false
    void Promise.all(
      years.map((value) =>
        api<HolidayYear>('/calendar/years/' + value).catch(() => null as HolidayYear | null),
      ),
    ).then((list) => {
      if (cancelled) return
      const nextHolidays = new Set<string>()
      const nextWorkdays = new Set<string>()
      for (const item of list) {
        if (!item) continue
        for (const day of item.holiday_dates ?? []) nextHolidays.add(day)
        for (const day of item.workday_dates ?? []) nextWorkdays.add(day)
      }
      setHolidays(nextHolidays)
      setWorkdays(nextWorkdays)
    })
    return () => {
      cancelled = true
    }
  }, [years, api])

  const visibleTodos = useMemo(
    () =>
      todos.filter(
        (todo) =>
          !!(todo.start_date || todo.end_date) ||
          !!(todo.recurrence_type && todo.recurrence_type !== 'none'),
      ),
    [todos],
  )

  function changeMonth(delta: number) {
    const next = new Date(year, monthIndex + delta, 1)
    setMonth(next)
    setMonthText(next.getFullYear() + '-' + pad2(next.getMonth() + 1))
  }

  function applyMonth() {
    const match = /^(\d{4})-(\d{1,2})$/.exec(monthText.trim())
    if (!match) {
      Alert.alert('月份格式应为 YYYY-MM')
      return
    }
    const nextYear = Number(match[1])
    const nextMonth = Number(match[2])
    if (nextMonth < 1 || nextMonth > 12) {
      Alert.alert('月份应在 1 到 12 之间')
      return
    }
    setMonth(new Date(nextYear, nextMonth - 1, 1))
  }

  function barGeometry(todo: Todo): { left: `${number}%`; width: `${number}%` } | null {
    const start = todo.start_date ? new Date(todo.start_date) : null
    const end = todo.end_date ? new Date(todo.end_date) : null
    const startValid = !!start && !Number.isNaN(start.getTime())
    const endValid = !!end && !Number.isNaN(end.getTime())
    if (!startValid && !endValid) return null
    const displayStart = (startValid ? start : end) as Date
    const displayEnd = (endValid ? end : start) as Date
    const monthStart = new Date(year, monthIndex, 1).getTime()
    const monthEnd = new Date(year, monthIndex + 1, 0, 23, 59, 59, 999).getTime()
    if (displayStart.getTime() > monthEnd || displayEnd.getTime() < monthStart) return null
    const effectiveStart = displayStart.getTime() < monthStart ? new Date(monthStart) : displayStart
    const effectiveEnd = displayEnd.getTime() > monthEnd ? new Date(monthEnd) : displayEnd
    const startDay = effectiveStart.getDate() - 1
    const endDay = effectiveEnd.getDate() - 1
    const span = endDay - startDay + 1
    if (span <= 0) return null
    return { left: pct((startDay / days.length) * 100), width: pct((span / days.length) * 100) }
  }

  function toggleSelected(todo: Todo) {
    actions.onPress(todo)
  }

  return (
    <View style={{ gap: 10 }}>
      <View style={[s.row, { flexWrap: 'wrap' }]}>
        <MiniButton label="‹ 上个月" onPress={() => changeMonth(-1)} />
        <Label bold>{year + '年' + pad2(monthIndex + 1) + '月'}</Label>
        <MiniButton label="下个月 ›" onPress={() => changeMonth(1)} />
        <Field
          value={monthText}
          onChangeText={setMonthText}
          placeholder="YYYY-MM"
          style={{ width: 120, minHeight: 44, padding: 8, fontSize: 14 }}
        />
        <MiniButton label="查看" onPress={applyMonth} />
      </View>
      <View style={[s.row, { flexWrap: 'wrap' }]}>
        {[
          ['待完成', c.primary],
          ['已完成', COMPLETED_COLOR],
          ['部分完成', PARTIAL_COLOR],
          ['已过期', c.border],
        ].map(([label, color]) => (
          <View key={label} style={s.row}>
            <View style={{ width: 12, height: 12, borderRadius: 2, backgroundColor: color }} />
            <Text style={[s.small, { color: c.text }]}>{label}</Text>
          </View>
        ))}
      </View>
      <View style={[s.row, { gap: 0 }]}>
        {days.map((day) => (
          <View key={day.iso} style={{ flex: 1, alignItems: 'center' }}>
            <Text
              style={{
                fontSize: 9,
                color: day.iso === todayIso ? c.primary : c.text,
              }}
            >
              {day.day}
            </Text>
            <Text style={{ fontSize: 8, color: c.text, opacity: 0.55 }}>
              {'日一二三四五六'[day.date.getDay()]}
            </Text>
          </View>
        ))}
      </View>
      {historyLoading && <Label>正在读取完成记录…</Label>}
      {!visibleTodos.length && (
        <Label>暂无有时间安排的任务（添加开始时间或截止日期即可显示）</Label>
      )}
      {visibleTodos.map((todo) => {
        const segments = days
          .map((day, index) => ({ ...day, index }))
          .filter((day) => occursOnDay(todo, day.date, calendar))
        const bar = todo.recurrence_type === 'none' ? barGeometry(todo) : null
        const done = todo.status === 'done'
        return (
          <View
            key={todo.id}
            style={{
              gap: 4,
              paddingVertical: 8,
              borderBottomWidth: 1,
              borderColor: c.border,
            }}
          >
            <View style={[s.row, { justifyContent: 'space-between' }]}>
              <Pressable
                onPress={() => actions.onPress(todo)}
                onLongPress={() => actions.onLongPress(todo)}
                delayLongPress={400}
                style={{ flex: 1 }}
              >
                <Text
                  style={{
                    color: c.text,
                    fontSize: 15,
                    fontWeight: '600',
                    textDecorationLine: done ? 'line-through' : 'none',
                  }}
                >
                  {(todo.is_pinned ? '★ ' : '') + todo.title}
                </Text>
                <Text style={[s.small, { color: c.text }]}>
                  {[
                    todo.recurrence_type !== 'none'
                      ? recurrenceText(todo.recurrence_type, todo.recurrence_interval)
                      : '',
                    done ? '已完成' : '',
                    actions.selected.includes(todo.id) ? '已选择' : '',
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </Text>
              </Pressable>
              {!actions.selectMode && (
                <Pressable
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: done }}
                  disabled={actions.busy}
                  onPress={() => actions.onToggleStatus(todo)}
                  style={{ padding: 6 }}
                >
                  <Text style={{ fontSize: 20, color: done ? c.primary : c.text }}>
                    {done ? '☑' : '☐'}
                  </Text>
                </Pressable>
              )}
              {!actions.selectMode && (
                <MiniButton
                  label={todo.is_pinned ? '取消置顶' : '置顶'}
                  disabled={actions.busy}
                  onPress={() => actions.onTogglePin(todo)}
                />
              )}
            </View>
            <View
              style={{
                height: 26,
                borderRadius: 4,
                backgroundColor: c.background,
                position: 'relative',
                overflow: 'hidden',
              }}
            >
              {todo.recurrence_type === 'none' ? (
                bar ? (
                  <Pressable
                    onPress={() => toggleSelected(todo)}
                    onLongPress={() => actions.onLongPress(todo)}
                    style={{
                      position: 'absolute',
                      left: bar.left,
                      width: bar.width,
                      top: 3,
                      bottom: 3,
                      borderRadius: 4,
                      backgroundColor: done
                        ? COMPLETED_COLOR
                        : isOverdue(todo.end_date)
                          ? c.notification
                          : c.primary,
                      opacity: actions.busy ? 0.6 : 1,
                    }}
                  />
                ) : null
              ) : (
                segments.map((segment) => {
                  const count = history[todo.id]?.[segment.iso] ?? 0
                  const required = Math.max(1, todo.times_per_interval || 1)
                  const fill =
                    count >= required
                      ? COMPLETED_COLOR
                      : count > 0
                        ? PARTIAL_COLOR
                        : segment.iso < todayIso
                          ? c.border
                          : c.primary
                  return (
                    <Pressable
                      key={segment.iso}
                      onPress={() => {
                        if (actions.selectMode) {
                          actions.onPress(todo)
                          return
                        }
                        if (segment.iso > todayIso) return
                        actions.onAdjustOccurrence(
                          todo,
                          segment.iso,
                          count >= required ? 'uncomplete' : 'complete',
                        )
                      }}
                      onLongPress={() => actions.onLongPress(todo)}
                      style={{
                        position: 'absolute',
                        left: pct((segment.index / days.length) * 100),
                        width: pct(100 / days.length),
                        top: 2,
                        bottom: 2,
                        backgroundColor: fill,
                        opacity: actions.busy ? 0.6 : 1,
                      }}
                    />
                  )
                })
              )}
            </View>
            {actions.selectMode && (
              <Text style={[s.small, { color: c.text }]}>
                {actions.selected.includes(todo.id) ? '☑ 已选择（点击任务或日块切换）' : '☐ 点击选择任务'}
              </Text>
            )}
          </View>
        )
      })}
    </View>
  )
}