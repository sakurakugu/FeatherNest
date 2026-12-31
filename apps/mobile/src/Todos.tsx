import React, { useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { Alert, Keyboard, Pressable, Text, View } from 'react-native'
import Ionicons from '@expo/vector-icons/Ionicons'
import { useTheme } from '@react-navigation/native'
import { SearchFilterRow, SearchInput } from './searchFilter'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Access, Choices, Label, Page, confirm, useService } from './parts'
import { Button, Field, styles as s } from './ui'
import { useTodos } from './useTodos'
import { client } from './features'
import { Unauthorized, type Change, type Todo, type TodoStatus } from './cloud'
import {
  buildImportantPayload,
  buildTodoCreate,
  buildTodoUpdate,
  buildTransferPayload,
  importantFormFromTodo,
  isImportantDay,
  matchesAdvanced,
  newImportantForm,
  newTodoForm,
  parseTransferText,
  recurrenceOptions,
  sortTodos,
  suggestableTags,
  todoFingerprint,
  todoToForm,
  transferFingerprint,
  type ImportantFormState,
  type TodoFormState,
  type TodoPinFilter,
  type TodoRecurrenceFilter,
  type TodoTransferItem,
} from './todos/helpers'
import { GanttView, ImportantDaysView, QuadrantsView, TodoList, type RowActions } from './todos/views'
import { ImportantDayFormSheet, TodoFormSheet, TransferSheet } from './todos/forms'

type ViewMode = 'list' | 'cards' | 'quadrants' | 'gantt' | 'important'

const VIEW_ITEMS: string[][] = [
  ['list', '列表'],
  ['cards', '卡片'],
  ['quadrants', '四象限'],
  ['gantt', '甘特图'],
  ['important', '重要日'],
]
const RECYCLE_VIEW_ITEMS: string[][] = [
  ['list', '待办列表'],
  ['important', '重要日'],
]

function ToggleChip({
  label,
  active,
  onPress,
}: {
  label: string
  active: boolean
  onPress: () => void
}) {
  const { colors: c } = useTheme()
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
      onPress={onPress}
      style={{
        paddingHorizontal: 13,
        paddingVertical: 9,
        borderRadius: 20,
        backgroundColor: active ? c.primary : c.card,
      }}
    >
      <Text style={{ color: active ? c.background : c.text, fontSize: 14 }}>{label}</Text>
    </Pressable>
  )
}

export function Todos({ inStack = false }: { inStack?: boolean }) {
  return <TodoPage inStack={inStack} />
}

function TodoPage({ inStack }: { inStack: boolean }) {
  const service = useService()
  const access = useContext(Access)!
  const state = useTodos(service.session, access.expired)
  const api = useMemo(() => client(service.session), [service.session])
  const { colors: c, dark } = useTheme()
  const insets = useSafeAreaInsets()

  const [view, setView] = useState<ViewMode>('list')
  const [recycle, setRecycle] = useState(false)
  const [search, setSearch] = useState('')
  const [statuses, setStatuses] = useState<TodoStatus[]>(['todo', 'done'])
  const [pinFilter, setPinFilter] = useState<TodoPinFilter>('all')
  const [recurrenceFilter, setRecurrenceFilter] = useState<TodoRecurrenceFilter>('all')
  const [selectedTags, setSelectedTags] = useState<string[]>([])
  const [selectMode, setSelectMode] = useState(false)
  const [selected, setSelected] = useState<string[]>([])
  const [editForm, setEditForm] = useState<TodoFormState>()
  const [importantForm, setImportantForm] = useState<ImportantFormState>()
  const [transferOpen, setTransferOpen] = useState(false)
  const [includeDeleted, setIncludeDeleted] = useState(false)

  const important = view === 'important'
  const isBusy = state.busy || state.deletedBusy

  const filtered = useMemo(() => {
    const source = recycle ? state.deleted : state.items
    const list = source.filter((todo) => {
      if (isImportantDay(todo) !== important) return false
      if (
        !matchesAdvanced(todo, {
          search,
          pin: pinFilter,
          recurrence: recurrenceFilter,
          tags: selectedTags,
        })
      )
        return false
      if (!important && !statuses.includes(todo.status)) return false
      return true
    })
    return sortTodos(list)
  }, [
    state.items,
    state.deleted,
    recycle,
    important,
    search,
    pinFilter,
    recurrenceFilter,
    selectedTags,
    statuses,
  ])

  const tags = useMemo(() => suggestableTags(state.items), [state.items])

  // 切换视图或回收站时，旧的临时选择失效。
  useEffect(() => {
    setSelectMode(false)
    setSelected([])
  }, [view, recycle])

  // 进入回收站时始终重新读取，保证恢复/删除后数据准确。
  useEffect(() => {
    if (recycle) void state.runDeleted()
  }, [recycle])

  // 进入回收站时若正好有请求占用锁而没读到，等空闲后自动补读一次。
  useEffect(() => {
    if (
      recycle &&
      !state.deletedReady &&
      !state.deletedBusy &&
      !state.deletedError &&
      !state.busy
    ) {
      void state.runDeleted()
    }
  }, [recycle, state.deletedReady, state.deletedBusy, state.deletedError, state.busy])

  // 把选择限制在当前可见的待办中。
  useEffect(() => {
    const visible = new Set(filtered.map((todo) => todo.id))
    setSelected((prev) => {
      const next = prev.filter((id) => visible.has(id))
      return next.length === prev.length ? prev : next
    })
  }, [filtered])

  function reload() {
    void (async () => {
      await state.run()
      if (recycle) await state.runDeleted()
    })()
  }

  function openRecycle() {
    if (view !== 'important') setView('list')
    setRecycle(true)
  }

  function toggleStatus(value: TodoStatus) {
    setStatuses((prev) => {
      if (prev.includes(value)) {
        if (prev.length <= 1) return prev
        return prev.filter((item) => item !== value)
      }
      return [...prev, value]
    })
  }

  function toggleTag(tag: string) {
    setSelectedTags((prev) =>
      prev.includes(tag) ? prev.filter((item) => item !== tag) : [...prev, tag],
    )
  }

  function resetAllFilters() {
    setSearch('')
    setStatuses(['todo', 'done'])
    setPinFilter('all')
    setRecurrenceFilter('all')
    setSelectedTags([])
  }

  function exitSelect() {
    setSelectMode(false)
    setSelected([])
  }

  function enterSelect(todo: Todo) {
    setSelectMode(true)
    setSelected((prev) => (prev.includes(todo.id) ? prev : [...prev, todo.id]))
  }

  function toggleSelect(todo: Todo) {
    setSelectMode(true)
    setSelected((prev) =>
      prev.includes(todo.id) ? prev.filter((id) => id !== todo.id) : [...prev, todo.id],
    )
  }

  function editTodo(todo: Todo) {
    if (isImportantDay(todo)) {
      setEditForm(undefined)
      setImportantForm(importantFormFromTodo(todo))
    } else {
      setImportantForm(undefined)
      setEditForm(todoToForm(todo))
    }
  }

  const startCreate = useCallback(() => {
    if (important) {
      setEditForm(undefined)
      setImportantForm(newImportantForm())
    } else {
      setImportantForm(undefined)
      setEditForm(newTodoForm())
    }
  }, [important])

  const showCreate = !recycle
  const showFab = showCreate && !inStack
  const extraFilterCount =
    (pinFilter !== 'all' ? 1 : 0) +
    (recurrenceFilter !== 'all' ? 1 : 0) +
    (selectedTags.length ? 1 : 0) +
    (!important && statuses.length !== 2 ? 1 : 0)

  function submitTodoForm(form: TodoFormState) {
    if (!form.title.trim()) {
      Alert.alert('无法保存', '请填写标题')
      return
    }
    try {
      if (form.id) {
        const data = buildTodoUpdate(form)
        void state.run({ kind: 'edit', id: form.id, data }).then((ok) => {
          if (ok) setEditForm(undefined)
        })
      } else {
        const data = buildTodoCreate(form)
        void state.run({ kind: 'create', data }).then((ok) => {
          if (ok) setEditForm(undefined)
        })
      }
    } catch (e) {
      Alert.alert('无法保存', e instanceof Error ? e.message : '请检查表单')
    }
  }

  function submitImportantForm(form: ImportantFormState) {
    if (!form.title.trim()) {
      Alert.alert('无法保存', '请填写标题')
      return
    }
    try {
      const payload = buildImportantPayload(form)
      const action: Change = form.id
        ? { kind: 'edit', id: form.id, data: payload }
        : { kind: 'create', data: payload }
      void state.run(action).then((ok) => {
        if (ok) setImportantForm(undefined)
      })
    } catch (e) {
      Alert.alert('无法保存', e instanceof Error ? e.message : '请检查表单')
    }
  }

  function askSoftDelete(todo: Todo) {
    confirm('移入回收站？', todo.title, () => {
      void state.run({ kind: 'delete', id: todo.id })
    })
  }

  function askPurge(todo: Todo) {
    confirm('永久删除？', '此操作不可恢复：' + todo.title, () => {
      void state.run({ kind: 'purge', id: todo.id })
    })
  }

  function selectedTodos(): Todo[] {
    const map = new Map<string, Todo>()
    for (const todo of state.items) map.set(todo.id, todo)
    for (const todo of state.deleted) map.set(todo.id, todo)
    return selected.map((id) => map.get(id)).filter((todo): todo is Todo => !!todo)
  }

  async function batchRun(
    list: Todo[],
    action: (todo: Todo) => Promise<boolean>,
  ): Promise<boolean> {
    for (const todo of list) {
      const ok = await action(todo)
      if (!ok) {
        Alert.alert('操作未完成', state.getState().error || '请检查网络后重试')
        return false
      }
    }
    return true
  }

  function batchStatus() {
    const list = selectedTodos()
    const target: TodoStatus = list.some((todo) => todo.status !== 'done') ? 'done' : 'todo'
    void (async () => {
      const ok = await batchRun(
        list.filter((todo) => todo.status !== target),
        (todo) => state.run({ kind: 'toggle', item: todo }),
      )
      if (ok) exitSelect()
    })()
  }

  function batchPin() {
    const list = selectedTodos()
    const nextPinned = list.some((todo) => !todo.is_pinned)
    void (async () => {
      const ok = await batchRun(
        list.filter((todo) => todo.is_pinned !== nextPinned),
        (todo) => state.run({ kind: 'pin', item: todo }),
      )
      if (ok) exitSelect()
    })()
  }

  function batchDelete() {
    const list = selectedTodos()
    if (!list.length) return
    confirm('批量删除', '确定将选中的 ' + list.length + ' 项移至回收站吗？', () => {
      void (async () => {
        const ok = await batchRun(list, (todo) => state.run({ kind: 'delete', id: todo.id }))
        if (ok) exitSelect()
      })()
    })
  }

  function batchRestore() {
    const list = selectedTodos()
    void (async () => {
      const ok = await batchRun(list, (todo) => state.run({ kind: 'restore', id: todo.id }))
      if (ok) exitSelect()
    })()
  }

  function batchPurge() {
    const list = selectedTodos()
    if (!list.length) return
    confirm('永久删除', '确定永久删除选中的 ' + list.length + ' 项吗？此操作不可恢复。', () => {
      void (async () => {
        const ok = await batchRun(list, (todo) => state.run({ kind: 'purge', id: todo.id }))
        if (ok) exitSelect()
      })()
    })
  }

  function toggleSelectAll() {
    const allSelected =
      filtered.length > 0 && filtered.every((todo) => selected.includes(todo.id))
    if (allSelected) {
      const visible = new Set(filtered.map((todo) => todo.id))
      setSelected((prev) => prev.filter((id) => !visible.has(id)))
      return
    }
    setSelected(filtered.map((todo) => todo.id))
  }

  function changeInclude(value: boolean) {
    setIncludeDeleted(value)
    if (value) void state.runDeleted()
  }

  async function exportJson(): Promise<string> {
    if (includeDeleted && !state.getState().deletedReady) {
      const ok = await state.runDeleted()
      if (!ok) throw new Error('无法读取回收站，导出已取消')
    }
    const current = state.getState()
    const list = includeDeleted ? [...current.items, ...current.deleted] : current.items
    return JSON.stringify(buildTransferPayload(list), null, 2)
  }

  async function importJson(text: string): Promise<string> {
    const parsed: TodoTransferItem[] = parseTransferText(text)
    if (parsed.some((item) => item.is_deleted) && !state.getState().deletedReady) {
      const ok = await state.runDeleted()
      if (!ok) throw new Error('无法读取回收站，导入已取消')
    }
    const current = state.getState()
    const fingerprints = new Set<string>([
      ...current.items.map(todoFingerprint),
      ...current.deleted.map(todoFingerprint),
    ])
    let imported = 0
    let merged = 0
    for (const [index, item] of parsed.entries()) {
      const fingerprint = transferFingerprint(item)
      if (fingerprints.has(fingerprint)) {
        merged += 1
        continue
      }
      try {
        const created = await api<Todo>('/todos', 'POST', {
          title: item.title,
          description: item.description ?? null,
          importance: item.importance,
          urgency: item.urgency,
          start_date: item.start_date ?? null,
          end_date: item.end_date ?? null,
          start_date_only: item.start_date_only,
          end_date_only: item.end_date_only,
          reminders: item.reminders,
          reminder_channel_ids: item.reminder_channel_ids,
          is_pinned: item.is_pinned,
          tags: item.tags,
          recurrence_type: item.recurrence_type,
          recurrence_interval: item.recurrence_interval,
          recurrence_count: item.recurrence_count,
          times_per_interval: item.times_per_interval,
        })
        if (item.status !== 'todo' || item.interval_progress > 0) {
          await api<Todo>('/todos/' + encodeURIComponent(created.id), 'PATCH', {
            status: item.status,
            interval_progress: item.interval_progress,
          })
        }
        if (item.is_deleted) {
          await api<void>('/todos/' + encodeURIComponent(created.id) + '?permanent=false', 'DELETE')
        }
        fingerprints.add(fingerprint)
        imported += 1
      } catch (e) {
        if (e instanceof Unauthorized) {
          access.expired()
          throw new Error('登录已过期，请重新登录')
        }
        throw new Error(
          '第 ' +
            (index + 1) +
            ' 条导入失败：' +
            (e instanceof Error ? e.message : '请检查待办字段') +
            (imported > 0 ? '（此前已导入 ' + imported + ' 条）' : '') +
            (merged > 0 ? '（已合并 ' + merged + ' 条重复待办）' : ''),
        )
      }
    }
    await state.run()
    await state.runDeleted()
    return merged > 0
      ? '已导入 ' + imported + ' 条，合并 ' + merged + ' 条重复待办'
      : '已导入 ' + imported + ' 条待办'
  }

  const selectedList = selectedTodos()
  const allVisibleSelected =
    filtered.length > 0 && filtered.every((todo) => selected.includes(todo.id))
  const hasSelectedNeedingPin = selectedList.some((todo) => !todo.is_pinned)
  const hasSelectedNeedingDone = selectedList.some((todo) => todo.status !== 'done')

  const actions: RowActions = {
    recycle,
    selectMode,
    selected,
    busy: isBusy,
    onPress: (todo) => {
      if (selectMode) toggleSelect(todo)
      else if (!recycle) editTodo(todo)
    },
    onLongPress: enterSelect,
    onEdit: editTodo,
    onToggleStatus: (todo) => {
      void state.run({ kind: 'toggle', item: todo })
    },
    onTogglePin: (todo) => {
      void state.run({ kind: 'pin', item: todo })
    },
    onDelete: askSoftDelete,
    onRestore: (todo) => {
      void state.run({ kind: 'restore', id: todo.id })
    },
    onPurge: askPurge,
    onAdjustOccurrence: (todo, iso, action) => {
      void state.run({
        kind: 'toggle',
        item: { ...todo, status: action === 'complete' ? 'todo' : 'done' },
        occurredOn: iso,
      })
    },
  }

  const title = recycle
    ? important
      ? '重要日回收站'
      : '待办回收站'
    : important
      ? '重要日'
      : ''

  const totalForExport = state.items.length + (includeDeleted ? state.deleted.length : 0)

  return (
    <View style={{ flex: 1, backgroundColor: c.background }}>
    <Page
      source={{
        loading: isBusy,
        error: state.error || state.deletedError,
        reload,
      }}
    >
      <SearchFilterRow
        filter={{
          count: extraFilterCount,
          children: (
            <>
              {!important && (
                <>
                  <Label bold>状态</Label>
                  <View style={[s.row, { flexWrap: 'wrap' }]}>
                    {(['todo', 'done'] as TodoStatus[]).map((value) => (
                      <ToggleChip
                        key={value}
                        label={value === 'todo' ? '待办' : '已完成'}
                        active={statuses.includes(value)}
                        onPress={() => toggleStatus(value)}
                      />
                    ))}
                  </View>
                </>
              )}
              <Label bold>置顶筛选</Label>
              <Choices
                items={[
                  ['all', '全部'],
                  ['pinned', '仅置顶'],
                  ['unpinned', '未置顶'],
                ]}
                value={pinFilter}
                onChange={(value) => setPinFilter(value as TodoPinFilter)}
              />
              <Label bold>循环筛选</Label>
              <Choices
                items={[
                  ['all', '全部'],
                  ['recurring', '仅循环'],
                  ...recurrenceOptions.map((item): string[] => [item.value, item.label]),
                ]}
                value={recurrenceFilter}
                onChange={(value) => setRecurrenceFilter(value as TodoRecurrenceFilter)}
              />
              <Label bold>标签多选筛选（命中任一标签即保留）</Label>
              <View style={[s.row, { flexWrap: 'wrap' }]}>
                {!tags.length && <Label>暂无标签</Label>}
                {tags.map((tag) => (
                  <ToggleChip
                    key={tag}
                    label={tag}
                    active={selectedTags.includes(tag)}
                    onPress={() => toggleTag(tag)}
                  />
                ))}
              </View>
              <Button label="清空全部筛选" plain onPress={resetAllFilters} />
            </>
          ),
        }}
      >
        <SearchInput
          placeholder="搜索标题、描述、标签"
          value={search}
          onChangeText={setSearch}
          onSubmit={() => Keyboard.dismiss()}
        />
      </SearchFilterRow>
      {!!title && (
        <View style={[s.row, { justifyContent: 'space-between' }]}>
          <Text style={[s.heading, { color: c.text }]}>{title}</Text>
        </View>
      )}
      <View style={[s.row, { flexWrap: 'wrap' }]}>
        {recycle ? (
          <Button label="返回列表" plain disabled={isBusy} onPress={() => setRecycle(false)} />
        ) : (
          <>
            <Button label="回收站" plain disabled={isBusy} onPress={openRecycle} />
            <Button
              label="导入 / 导出"
              plain
              disabled={isBusy}
              onPress={() => setTransferOpen(true)}
            />
          </>
        )}
        {selectMode ? (
          <Button label="退出多选" plain onPress={exitSelect} />
        ) : (
          <Button
            label="多选"
            plain
            disabled={isBusy || !filtered.length}
            onPress={() => setSelectMode(true)}
          />
        )}
        {inStack && showCreate && (
          <Button
            label={important ? '新建重要日' : '新建待办'}
            disabled={isBusy}
            onPress={startCreate}
          />
        )}
      </View>
      <Label>当前显示 {filtered.length} 项</Label>
      <Choices
        items={recycle ? RECYCLE_VIEW_ITEMS : VIEW_ITEMS}
        value={view}
        onChange={(value) => setView(value as ViewMode)}
      />
      {view === 'list' && <TodoList todos={filtered} actions={actions} />}
      {view === 'cards' && !recycle && (
        <TodoList todos={filtered} actions={actions} variant="cards" />
      )}
      {view === 'quadrants' && !recycle && <QuadrantsView todos={filtered} actions={actions} />}
      {view === 'gantt' && !recycle && (
        <GanttView todos={filtered} api={api} actions={actions} />
      )}
      {view === 'important' && <ImportantDaysView todos={filtered} actions={actions} />}
      {selectMode && (
        <View style={[s.card, { backgroundColor: c.card }]}>
          <View style={[s.row, { justifyContent: 'space-between' }]}>
            <Label bold>已选择 {selected.length} 项</Label>
            <Button
              label={allVisibleSelected ? '取消全选' : '全选当前视图'}
              plain
              disabled={isBusy}
              onPress={toggleSelectAll}
            />
            <Button label="退出多选" plain onPress={exitSelect} />
          </View>
          <View style={[s.row, { flexWrap: 'wrap' }]}>
            {recycle ? (
              <>
                <Button
                  label="恢复"
                  disabled={isBusy || !selectedList.length}
                  onPress={batchRestore}
                />
                <Button
                  label="永久删除"
                  disabled={isBusy || !selectedList.length}
                  onPress={batchPurge}
                />
              </>
            ) : (
              <>
                <Button
                  label={hasSelectedNeedingPin ? '置顶' : '取消置顶'}
                  disabled={isBusy || !selectedList.length}
                  onPress={batchPin}
                />
                <Button
                  label={hasSelectedNeedingDone ? '设为完成' : '设为待办'}
                  disabled={isBusy || !selectedList.length}
                  onPress={batchStatus}
                />
                <Button
                  label="删除"
                  disabled={isBusy || !selectedList.length}
                  onPress={batchDelete}
                />
              </>
            )}
          </View>
        </View>
      )}
      {editForm && (
        <TodoFormSheet
          initial={editForm}
          busy={isBusy}
          existingTags={tags}
          close={() => {
            if (!isBusy) setEditForm(undefined)
          }}
          submit={submitTodoForm}
        />
      )}
      {importantForm && (
        <ImportantDayFormSheet
          initial={importantForm}
          busy={isBusy}
          close={() => {
            if (!isBusy) setImportantForm(undefined)
          }}
          submit={submitImportantForm}
        />
      )}
      {transferOpen && (
        <TransferSheet
          close={() => {
            if (!isBusy) setTransferOpen(false)
          }}
          busy={isBusy}
          total={totalForExport}
          includeDeleted={includeDeleted}
          onChangeInclude={changeInclude}
          onExport={exportJson}
          onImport={importJson}
        />
      )}
      {showFab && <View style={{ height: 76 }} />}
    </Page>
    {showFab && (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={important ? '新建重要日' : '新建待办'}
        disabled={isBusy}
        onPress={startCreate}
        style={({ pressed }) => ({
          position: 'absolute',
          right: 20,
          bottom: insets.bottom + 20,
          width: 56,
          height: 56,
          borderRadius: 28,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: c.primary,
          opacity: isBusy ? 0.45 : pressed ? 0.75 : 1,
          transform: [{ scale: pressed ? 0.96 : 1 }],
          elevation: 4,
          shadowColor: '#000',
          shadowOpacity: 0.18,
          shadowRadius: 8,
          shadowOffset: { width: 0, height: 3 },
        })}
      >
        <Ionicons name="add" size={30} color={dark ? '#10332c' : '#fff'} />
      </Pressable>
    )}
    </View>
  )
}
