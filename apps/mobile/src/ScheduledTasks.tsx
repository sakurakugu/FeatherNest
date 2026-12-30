import React, { useEffect, useRef, useState } from 'react'
import { Alert, AppState, Dimensions, Modal, NativeModules, Platform, Pressable, ScrollView, Text, View } from 'react-native'
import { useTheme } from '@react-navigation/native'
import Ionicons from '@expo/vector-icons/Ionicons'
import { Button, Field, styles as s } from './ui'
import { useHeaderRefresh } from './headerRefresh'
import { SettingsSegmented, SettingsSelect } from './settings/ui'
import { Card, Choices, Label, Page, Pager, Sheet, confirm, useData } from './parts'
import {
  EXAMPLES,
  HISTORY_SORT_ITEMS,
  HISTORY_STATUS_ITEMS,
  NOTIFY_ON_CHOICES,
  ORDER_CHOICES,
  PAGE_SIZE,
  RUNTIME_CHOICES,
  RUNTIME_FILTER_ITEMS,
  RUNTIME_NAMES,
  SEND_MODE_CHOICES,
  TASK_SORT_ITEMS,
} from './scheduled-tasks/constants'
import {
  buildHistoryQueryString,
  filterTasks,
  formatTime,
  isActiveRun,
  parseEnvironment,
  parsePackages,
  readPickedFile,
  runStatusLabel,
  scriptFirstLine,
  sortTasks,
  triggerLabel,
  validateCron,
  validateScriptPath,
  validateTimezone,
} from './scheduled-tasks/helpers'
import {
  cancelRun,
  deleteTask,
  getChannels,
  getGlobalEnvironment,
  getRunLog,
  getRuntimes,
  getScriptFiles,
  getTasks,
  installNodePackages,
  installPythonPackages,
  readScriptFile,
  runTask,
  saveGlobalEnvironment,
  saveTask,
  writeScriptFile,
} from './scheduled-tasks/api'
import type {
  HistorySortField,
  PushChannel,
  ScriptFileInfo,
  ScriptHistoryTrigger,
  ScriptNotifyOn,
  ScriptRun,
  ScriptRunHistoryQuery,
  ScriptRunHistoryResponse,
  ScriptRunStatus,
  ScriptRuntime,
  ScriptSendMode,
  ScriptTask,
  ScriptTaskPayload,
  TaskDraft,
  TaskSortField,
} from './scheduled-tasks/types'

type ConsoleData = {
  tasks: ScriptTask[]
  runtimes: Record<string, string | null>
  channels: PushChannel[]
  files: ScriptFileInfo[]
  globalKeys: string[]
  history: ScriptRunHistoryResponse
}

type LiveData = {
  key: string
  tasks: ScriptTask[]
  history: ScriptRunHistoryResponse
}

type ScriptFileDraft = { path: string; content: string }

/** 多选渠道与文件选择使用的可选标签。 */
function Chip({
  label,
  selected,
  disabled = false,
  onPress,
}: {
  label: string
  selected: boolean
  disabled?: boolean
  onPress: () => void
}) {
  const { colors: c } = useTheme()
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked: selected, disabled }}
      disabled={disabled}
      onPress={onPress}
      style={{
        alignSelf: 'flex-start',
        maxWidth: '100%',
        paddingHorizontal: 14,
        paddingVertical: 10,
        borderRadius: 22,
        backgroundColor: selected ? c.primary : c.card,
        opacity: disabled ? 0.5 : 1,
      }}
    >
      <Text style={{ color: selected ? c.background : c.text }}>{label}</Text>
    </Pressable>
  )
}

function sortChoices(base: string[][], field: string, order: 'asc' | 'desc'): string[][] {
  return base.map(([id, label]) => [
    id,
    id && field === id ? label + (order === 'asc' ? ' ↑' : ' ↓') : label,
  ])
}

export function ScheduledTasks() {
  const { colors: c } = useTheme()
  const mono = Platform.select({ android: 'monospace', ios: 'Courier', default: 'Courier' })

  const [tab, setTab] = useState<'tasks' | 'history'>('tasks')
  const [taskKeyword, setTaskKeyword] = useState('')
  const [taskRuntime, setTaskRuntime] = useState<'all' | ScriptRuntime>('all')
  const [taskStatus, setTaskStatus] = useState<'all' | 'enabled' | 'disabled'>('all')
  const [taskSort, setTaskSort] = useState<TaskSortField | ''>('')
  const [taskSortOrder, setTaskSortOrder] = useState<'asc' | 'desc'>('asc')

  const [historyKeywordInput, setHistoryKeywordInput] = useState('')
  const [historyKeyword, setHistoryKeyword] = useState('')
  const [historyTaskId, setHistoryTaskId] = useState('')
  const [historyTrigger, setHistoryTrigger] = useState<'' | ScriptHistoryTrigger>('')
  const [historyStatus, setHistoryStatus] = useState<'' | ScriptRunStatus>('')
  const [historySort, setHistorySort] = useState<HistorySortField | ''>('')
  const [historySortOrder, setHistorySortOrder] = useState<'asc' | 'desc'>('desc')
  const [page, setPage] = useState(1)
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [filterAnchor, setFilterAnchor] = useState<{
    x: number
    y: number
    width: number
    height: number
  } | null>(null)
  const filterTriggerRef = useRef<React.ComponentRef<typeof Pressable> | null>(null)

  const [taskDraft, setTaskDraft] = useState<TaskDraft | null>(null)
  const [pythonDeps, setPythonDeps] = useState('')
  const [nodeDeps, setNodeDeps] = useState('')
  const [globalEnvText, setGlobalEnvText] = useState('{}')
  const [globalKeys, setGlobalKeys] = useState<string[]>([])

  const [scriptsOpen, setScriptsOpen] = useState(false)
  const [fileList, setFileList] = useState<ScriptFileInfo[]>([])
  const [fileDraft, setFileDraft] = useState<ScriptFileDraft | null>(null)
  const [fileLoading, setFileLoading] = useState(false)
  const [newScriptPath, setNewScriptPath] = useState<string | null>(null)

  const [logRun, setLogRun] = useState<ScriptRun | null>(null)
  const [showFullOutput, setShowFullOutput] = useState(false)
  const [appActive, setAppActive] = useState(AppState.currentState === 'active')

  const historyQuery: ScriptRunHistoryQuery = {
    taskId: historyTaskId || undefined,
    page,
    sortBy: historySort || undefined,
    sortOrder: historySort ? historySortOrder : undefined,
    keyword: historyKeyword || undefined,
    trigger: historyTrigger || undefined,
    status: historyStatus || undefined,
  }
  const historyRequestPath = '/scheduled-tasks/runs/history?' + buildHistoryQueryString(historyQuery)
  const queryKey = JSON.stringify(historyQuery)

  const source = useData<ConsoleData>(async (api) => {
    const [taskList, runtimeMap, channelList, files, globalEnvironment, latestHistory] =
      await Promise.all([
        getTasks(api),
        getRuntimes(api),
        getChannels(api),
        getScriptFiles(api),
        getGlobalEnvironment(api),
        api<ScriptRunHistoryResponse>(historyRequestPath),
      ])
    return {
      tasks: taskList,
      runtimes: runtimeMap,
      channels: channelList,
      files,
      globalKeys: globalEnvironment.keys,
      history: latestHistory,
    }
  }, queryKey)
  const { api, act, busy, data, error, loading, reload } = source
  useHeaderRefresh(loading, refreshAll)

  const apiRef = useRef(api)
  apiRef.current = api
  const [live, setLive] = useState<LiveData | null>(null)

  const liveData = live && live.key === queryKey ? live : null
  const tasks = liveData?.tasks ?? data?.tasks ?? []
  const history = liveData?.history ?? data?.history
  const channels = data?.channels ?? []
  const runtimes = data?.runtimes ?? {}
  const hasLoaded = Boolean(data || liveData)
  const fileCount = data?.files.length ?? fileList.length
  const enabledCount = tasks.filter((task) => task.enabled).length
  const taskCounts = {
    all: tasks.length,
    enabled: enabledCount,
    disabled: tasks.length - enabledCount,
  }
  const visibleTasks = sortTasks(
    filterTasks(tasks, taskKeyword, taskRuntime, taskStatus),
    taskSort,
    taskSortOrder,
  )
  const historyPages = Math.max(1, Math.ceil((history?.total ?? 0) / PAGE_SIZE))
  const triggerCounts = history?.counts
  const triggerChoices: string[][] = [
    ['', triggerCounts ? '全部 ' + triggerCounts.all : '全部'],
    ['manual', triggerCounts ? '手动 ' + triggerCounts.manual : '手动'],
    ['schedule', triggerCounts ? '定时 ' + triggerCounts.schedule : '定时'],
  ]
  const fullOutput = logRun?.output ?? ''
  const longOutput = fullOutput.length > 200000
  const shownOutput =
    longOutput && !showFullOutput
      ? fullOutput.slice(0, 120000) +
        '\n…（中间省略 ' +
        (fullOutput.length - 160000) +
        ' 字符）…\n' +
        fullOutput.slice(-40000)
      : fullOutput
  const missingChannelIds = taskDraft
    ? taskDraft.channel_ids.filter((id) => !channels.some((channel) => channel.id === id))
    : []
  const hasTaskFilters = taskKeyword !== '' || taskRuntime !== 'all' || taskStatus !== 'all'
  const hasHistoryFilters =
    historyTaskId !== '' ||
    historyTrigger !== '' ||
    historyStatus !== '' ||
    historyKeyword !== ''
  const taskFilterCount = (taskStatus !== 'all' ? 1 : 0) + (taskRuntime !== 'all' ? 1 : 0)
  const historyFilterCount =
    (historyTaskId ? 1 : 0) + (historyTrigger ? 1 : 0) + (historyStatus ? 1 : 0)
  const taskSortItems = sortChoices(TASK_SORT_ITEMS, taskSort, taskSortOrder)
  const historySortItems = sortChoices(HISTORY_SORT_ITEMS, historySort, historySortOrder)

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      setAppActive(state === 'active')
    })
    return () => subscription.remove()
  }, [])

  useEffect(() => {
    setLive(null)
  }, [queryKey])

  useEffect(() => {
    if (!appActive) return
    let stopped = false
    let inFlight = false
    const timer = setInterval(() => {
      if (inFlight || stopped) return
      inFlight = true
      void Promise.all([
        getTasks(apiRef.current),
        apiRef.current<ScriptRunHistoryResponse>(historyRequestPath),
      ])
        .then(([nextTasks, nextHistory]) => {
          if (!stopped) setLive({ key: queryKey, tasks: nextTasks, history: nextHistory })
        })
        .catch(() => {
          // 轮询失败静默等待下一次，手动刷新或下拉刷新时才提示错误。
        })
        .finally(() => {
          inFlight = false
        })
    }, 2500)
    return () => {
      stopped = true
      clearInterval(timer)
    }
  }, [appActive, historyRequestPath, queryKey])

  useEffect(() => {
    const id = logRun?.id
    if (!id || !appActive) return
    let stopped = false
    let inFlight = false
    const timer = setInterval(() => {
      if (inFlight || stopped) return
      inFlight = true
      void getRunLog(apiRef.current, id)
        .then((run) => {
          if (!stopped) setLogRun(run)
        })
        .catch(() => {
          // 日志轮询失败时继续等下一次，不打断正在查看的日志。
        })
        .finally(() => {
          inFlight = false
        })
    }, 2500)
    return () => {
      stopped = true
      clearInterval(timer)
    }
  }, [appActive, logRun?.id])

  useEffect(() => {
    if (!history) return
    const last = Math.max(1, Math.ceil(history.total / PAGE_SIZE))
    if (page > last) setPage(last)
  }, [history, page])

  useEffect(() => {
    if (data?.globalKeys) setGlobalKeys(data.globalKeys)
  }, [data])

  useEffect(() => {
    setShowFullOutput(false)
  }, [logRun?.id])

  function refreshAll() {
    setLive(null)
    reload()
  }

  function changeTaskSort(value: string) {
    const field = value as TaskSortField | ''
    if (field !== taskSort) {
      setTaskSort(field)
      if (field) setTaskSortOrder('asc')
    } else if (field) {
      if (taskSortOrder === 'asc') setTaskSortOrder('desc')
      else {
        setTaskSort('')
        setTaskSortOrder('asc')
      }
    }
  }
  function changeTaskSortOrder(value: string) {
    setTaskSortOrder(value as 'asc' | 'desc')
  }
  function resetTaskSort() {
    setTaskSort('')
    setTaskSortOrder('asc')
  }
  function clearTaskFilters() {
    setTaskKeyword('')
    setTaskRuntime('all')
    setTaskStatus('all')
  }

  function changeHistorySort(value: string) {
    const field = value as HistorySortField | ''
    setPage(1)
    if (field !== historySort) {
      setHistorySort(field)
      if (field) setHistorySortOrder(field === 'started_at' ? 'desc' : 'asc')
    } else if (field) {
      if (historySortOrder === 'asc') setHistorySortOrder('desc')
      else {
        setHistorySort('')
        setHistorySortOrder('desc')
      }
    }
  }
  function changeHistorySortOrder(value: string) {
    setHistorySortOrder(value as 'asc' | 'desc')
    setPage(1)
  }
  function resetHistorySort() {
    setHistorySort('')
    setHistorySortOrder('desc')
    setPage(1)
  }
  function changeHistoryTrigger(value: string) {
    setHistoryTrigger(value as '' | ScriptHistoryTrigger)
    setPage(1)
  }
  function changeHistoryStatus(value: string) {
    setHistoryStatus(value as '' | ScriptRunStatus)
    setPage(1)
  }
  function applyHistoryKeyword() {
    setHistoryKeyword(historyKeywordInput.trim())
    setPage(1)
  }
  function selectHistoryTask(value: string) {
    setHistoryTaskId(value)
    setPage(1)
  }
  function clearHistoryFilters() {
    setHistoryKeywordInput('')
    setHistoryKeyword('')
    setHistoryTaskId('')
    setHistoryTrigger('')
    setHistoryStatus('')
    setPage(1)
  }

  function changeTab(value: string) {
    const next = value as 'tasks' | 'history'
    if (next === tab) return
    setTab(next)
    setFiltersOpen(false)
  }

  function toggleFilters() {
    if (filtersOpen) {
      setFiltersOpen(false)
      return
    }
    const node = filterTriggerRef.current
    if (!node) {
      setFiltersOpen(true)
      return
    }
    node.measureInWindow((x, y, width, height) => {
      setFilterAnchor({ x, y, width, height })
      setFiltersOpen(true)
    })
  }

  function updateDraft(patch: Partial<TaskDraft>) {
    setTaskDraft((draft) => (draft ? { ...draft, ...patch } : draft))
  }

  function openNewTask() {
    setTaskDraft({
      id: null,
      name: '',
      runtime: 'python',
      script: EXAMPLES.python,
      cron: '0 9 * * *',
      timezone: 'Asia/Shanghai',
      enabled: false,
      notify_on: 'failure',
      send_mode: 'parallel',
      channel_ids: [],
      environmentText: '{}',
      replaceEnvironment: true,
      existingKeys: [],
    })
  }

  function openTask(task: ScriptTask) {
    setTaskDraft({
      id: task.id,
      name: task.name,
      runtime: task.runtime,
      script: task.script,
      cron: task.cron,
      timezone: task.timezone,
      enabled: task.enabled,
      notify_on: task.notify_on,
      send_mode: task.send_mode,
      channel_ids: [...task.channel_ids],
      environmentText: '{}',
      replaceEnvironment: false,
      existingKeys: [...task.environment_keys],
    })
  }

  function toggleChannel(id: string) {
    setTaskDraft((draft) => {
      if (!draft) return draft
      return draft.channel_ids.includes(id)
        ? { ...draft, channel_ids: draft.channel_ids.filter((item) => item !== id) }
        : { ...draft, channel_ids: [...draft.channel_ids, id] }
    })
  }

  function moveChannel(index: number, step: number) {
    setTaskDraft((draft) => {
      if (!draft) return draft
      const ids = [...draft.channel_ids]
      const item = ids[index]
      if (item === undefined) return draft
      ids.splice(index, 1)
      ids.splice(index + step, 0, item)
      return { ...draft, channel_ids: ids }
    })
  }

  function channelName(id: string) {
    return channels.find((channel) => channel.id === id)?.name ?? '已删除'
  }

  function saveTaskDraft() {
    const draft = taskDraft
    if (!draft) return
    void act(async () => {
      const name = draft.name.trim()
      if (!name) throw Error('请输入任务名称')
      if (name.length > 100) throw Error('任务名称最多 100 个字符')
      if (!draft.script.trim()) throw Error('请输入脚本内容')
      if (draft.script.length > 200000) throw Error('任务脚本超过 200 KB')
      const cron = validateCron(draft.cron)
      const timezone = validateTimezone(draft.timezone)
      let environment: Record<string, string> | null = null
      if (draft.replaceEnvironment)
        environment = parseEnvironment(draft.environmentText, '环境变量')
      const payload: ScriptTaskPayload = {
        name,
        runtime: draft.runtime,
        script: draft.script,
        cron,
        timezone,
        enabled: draft.enabled,
        notify_on: draft.notify_on,
        send_mode: draft.send_mode,
        channel_ids: draft.channel_ids,
        environment,
      }
      await saveTask(api, draft.id, payload)
      setTaskDraft(null)
      Alert.alert('任务已保存')
      refreshAll()
    })
  }

  function payloadFromTask(task: ScriptTask, enabled: boolean): ScriptTaskPayload {
    return {
      name: task.name,
      runtime: task.runtime,
      script: task.script,
      cron: task.cron,
      timezone: task.timezone,
      enabled,
      notify_on: task.notify_on,
      send_mode: task.send_mode,
      channel_ids: [...task.channel_ids],
      environment: null,
    }
  }

  function toggleTask(task: ScriptTask) {
    void act(async () => {
      await saveTask(api, task.id, payloadFromTask(task, !task.enabled))
      refreshAll()
    })
  }

  function removeTask(task: ScriptTask) {
    confirm('删除任务', '删除“' + task.name + '”？运行历史将保留。', () => {
      void act(async () => {
        await deleteTask(api, task.id)
        if (taskDraft?.id === task.id) setTaskDraft(null)
        refreshAll()
      })
    })
  }

  function runNow(task: ScriptTask) {
    void act(async () => {
      await runTask(api, task.id)
      Alert.alert('已加入执行队列')
      refreshAll()
    })
  }

  function saveGlobalVariables() {
    void act(async () => {
      const environment = parseEnvironment(globalEnvText, '全局环境变量')
      const result = await saveGlobalEnvironment(api, environment)
      setGlobalKeys(result.keys)
      Alert.alert('全局变量库已加密保存，所有任务共享')
    })
  }

  function installDependencies(runtime: 'python' | 'node') {
    void act(async () => {
      const packages = parsePackages(runtime === 'python' ? pythonDeps : nodeDeps, runtime)
      if (runtime === 'python') {
        await installPythonPackages(api, packages)
        setPythonDeps('')
        Alert.alert('Python 依赖已安装并缓存')
      } else {
        await installNodePackages(api, packages)
        setNodeDeps('')
        Alert.alert('Node.js 依赖已安装并缓存')
      }
    })
  }

  function openScripts() {
    setScriptsOpen(true)
    setNewScriptPath(null)
    setFileDraft(null)
    setFileList([])
    void act(async () => {
      setFileLoading(true)
      try {
        const files = await getScriptFiles(api)
        setFileList(files)
        const first = files[0]
        if (first) {
          const result = await readScriptFile(api, first.path)
          setFileDraft({ path: result.path, content: result.content })
        }
      } finally {
        setFileLoading(false)
      }
    })
  }

  function loadScriptFile(path: string) {
    void act(async () => {
      setFileLoading(true)
      try {
        const result = await readScriptFile(api, path)
        setFileDraft({ path: result.path, content: result.content })
      } finally {
        setFileLoading(false)
      }
    })
  }

  function createScriptFile() {
    if (newScriptPath === null) return
    void act(async () => {
      const path = validateScriptPath(newScriptPath)
      if (fileList.some((file) => file.path === path))
        throw Error('该路径已存在，请直接选择并编辑')
      await writeScriptFile(api, path, '')
      const files = await getScriptFiles(api)
      setFileList(files)
      setFileDraft({ path, content: '' })
      setNewScriptPath(null)
      reload()
    })
  }

  function saveScriptContent() {
    const draft = fileDraft
    if (!draft) return
    void act(async () => {
      await writeScriptFile(api, draft.path, draft.content)
      Alert.alert('脚本文件已保存')
      const files = await getScriptFiles(api)
      setFileList(files)
      reload()
    })
  }

  function importScriptFile() {
    const phone = NativeModules.NestPhone
    if (!phone) {
      Alert.alert('当前设备不支持选择文件', '可先新建脚本文件，再把本地脚本内容粘贴到编辑框。')
      return
    }
    void act(async () => {
      const file = await phone.pick('file')
      if (!file) return
      const name = String(file.name || '')
      if (!/^[A-Za-z0-9_.-]+$/.test(name))
        throw Error('文件名仅支持字母、数字、点、下划线和连字符')
      const content = await readPickedFile(String(file.uri))
      if (content.length > 1000000) throw Error('文件需小于 1 MB')
      await writeScriptFile(api, name, content)
      const files = await getScriptFiles(api)
      setFileList(files)
      setFileDraft({ path: name, content })
      Alert.alert('脚本文件已导入')
      reload()
    })
  }

  function openLog(run: ScriptRun) {
    void act(async () => {
      const detail = await getRunLog(api, run.id)
      setLogRun(detail)
      setShowFullOutput(false)
    })
  }

  function closeLog() {
    setLogRun(null)
  }

  function stopRun(run: ScriptRun) {
    void act(async () => {
      await cancelRun(api, run.id)
      Alert.alert('已请求停止')
      refreshAll()
      if (logRun?.id === run.id) {
        const detail = await getRunLog(api, run.id)
        setLogRun(detail)
      }
    })
  }

  return (
    <>
      <Page source={{ loading, error, reload: refreshAll }}>
        {!hasLoaded && (
          <Label>{loading ? '正在读取定时任务…' : '暂未读取到定时任务'}</Label>
        )}
        {hasLoaded && (
          <>
            <Label>
              {tasks.length +
                ' 个任务 · ' +
                fileCount +
                ' 个脚本文件 · ' +
                (history?.total ?? 0) +
                ' 条运行记录'}
            </Label>
            <Label>
              {'运行时：' +
                (['python', 'node', 'shell'] as ScriptRuntime[])
                  .map(
                    (runtime) =>
                      RUNTIME_NAMES[runtime] + (runtimes[runtime] ? ' 可用' : ' 不可用'),
                  )
                  .join(' · ')}
            </Label>
            <View style={s.row}>
              <View style={{ flex: 1 }}>
                <Button
                  plain
                  label={'脚本文件 ' + fileCount}
                  disabled={busy}
                  onPress={openScripts}
                />
              </View>
              <View style={{ flex: 1 }}>
                <Button label="新建任务" disabled={busy} onPress={openNewTask} />
              </View>
            </View>
            <SettingsSegmented
              accessibilityLabel="定时任务分类"
              items={[
                ['tasks', '任务'],
                ['history', '运行历史'],
              ]}
              value={tab}
              onChange={changeTab}
              equal
            />

            {tab === 'tasks' && (
              <>
                <View style={[s.row, { alignItems: 'center' }]}>
                  <Field
                    style={{ flex: 1 }}
                    placeholder="搜索任务名称、脚本、Cron 或运行时"
                    value={taskKeyword}
                    onChangeText={setTaskKeyword}
                    returnKeyType="search"
                  />
                  <Pressable
                    ref={filterTriggerRef}
                    accessibilityRole="button"
                    accessibilityLabel={
                      '筛选' + (taskFilterCount ? '（已选 ' + taskFilterCount + ' 项）' : '')
                    }
                    accessibilityState={{ expanded: filtersOpen }}
                    onPress={toggleFilters}
                    style={{
                      width: 46,
                      height: 46,
                      alignItems: 'center',
                      justifyContent: 'center',
                      borderRadius: 10,
                      borderWidth: 1,
                      borderColor: filtersOpen || taskFilterCount ? c.primary : c.border,
                      backgroundColor: c.card,
                    }}
                  >
                    <Ionicons
                      name="funnel-outline"
                      size={20}
                      color={filtersOpen || taskFilterCount ? c.primary : c.text}
                    />
                    {taskFilterCount ? (
                      <View
                        style={{
                          position: 'absolute',
                          top: 4,
                          right: 4,
                          minWidth: 16,
                          height: 16,
                          paddingHorizontal: 3,
                          borderRadius: 8,
                          alignItems: 'center',
                          justifyContent: 'center',
                          backgroundColor: c.primary,
                        }}
                      >
                        <Text style={{ fontSize: 10, fontWeight: '700', color: c.background }}>
                          {taskFilterCount}
                        </Text>
                      </View>
                    ) : null}
                  </Pressable>
                </View>
                {hasTaskFilters && (
                  <Button plain label="清除筛选" onPress={clearTaskFilters} />
                )}
                <Label>
                  {'显示 ' + visibleTasks.length + ' / ' + tasks.length + ' 个任务'}
                </Label>
                {visibleTasks.length === 0 && (
                  <Label>
                    {tasks.length === 0
                      ? '还没有任务，点按“新建任务”创建'
                      : '没有符合筛选条件的任务'}
                  </Label>
                )}
                {visibleTasks.map((task) => (
                  <Card key={task.id}>
                    <View
                      style={[
                        s.row,
                        { justifyContent: 'space-between', alignItems: 'flex-start' },
                      ]}
                    >
                      <View style={{ flex: 1 }}>
                        <Label bold>{task.name}</Label>
                        <Text
                          numberOfLines={1}
                          style={{ color: c.text, fontSize: 13, opacity: 0.6 }}
                        >
                          {scriptFirstLine(task.script)}
                        </Text>
                      </View>
                      <Label>{task.enabled ? '启用' : '停用'}</Label>
                    </View>
                    <Label>
                      {(RUNTIME_NAMES[task.runtime] ?? task.runtime) +
                        ' · ' +
                        task.cron +
                        ' · ' +
                        task.timezone}
                    </Label>
                    <Label>{'下次执行：' + formatTime(task.next_run_at)}</Label>
                    <View style={s.row}>
                      <View style={{ flex: 1 }}>
                        <Button
                          label="立即运行"
                          disabled={busy}
                          onPress={() => runNow(task)}
                        />
                      </View>
                      <View style={{ flex: 1 }}>
                        <Button
                          plain
                          label="编辑"
                          disabled={busy}
                          onPress={() => openTask(task)}
                        />
                      </View>
                    </View>
                    <View style={s.row}>
                      <View style={{ flex: 1 }}>
                        <Button
                          plain
                          label={task.enabled ? '停用' : '启用'}
                          disabled={busy}
                          onPress={() => toggleTask(task)}
                        />
                      </View>
                      <View style={{ flex: 1 }}>
                        <Button
                          plain
                          label="删除"
                          disabled={busy}
                          onPress={() => removeTask(task)}
                        />
                      </View>
                    </View>
                  </Card>
                ))}
              </>
            )}

            {tab === 'history' && (
              <>
                <View style={[s.row, { alignItems: 'center' }]}>
                  <Field
                    style={{ flex: 1 }}
                    placeholder="搜索任务名称，回车确认"
                    value={historyKeywordInput}
                    returnKeyType="search"
                    onChangeText={(value) => {
                      setHistoryKeywordInput(value)
                      if (!value && historyKeyword) {
                        setHistoryKeyword('')
                        setPage(1)
                      }
                    }}
                    onSubmitEditing={applyHistoryKeyword}
                  />
                  <Button compact label="搜索" onPress={applyHistoryKeyword} />
                  <Pressable
                    ref={filterTriggerRef}
                    accessibilityRole="button"
                    accessibilityLabel={
                      '筛选' + (historyFilterCount ? '（已选 ' + historyFilterCount + ' 项）' : '')
                    }
                    accessibilityState={{ expanded: filtersOpen }}
                    onPress={toggleFilters}
                    style={{
                      width: 46,
                      height: 46,
                      alignItems: 'center',
                      justifyContent: 'center',
                      borderRadius: 10,
                      borderWidth: 1,
                      borderColor: filtersOpen || historyFilterCount ? c.primary : c.border,
                      backgroundColor: c.card,
                    }}
                  >
                    <Ionicons
                      name="funnel-outline"
                      size={20}
                      color={filtersOpen || historyFilterCount ? c.primary : c.text}
                    />
                    {historyFilterCount ? (
                      <View
                        style={{
                          position: 'absolute',
                          top: 4,
                          right: 4,
                          minWidth: 16,
                          height: 16,
                          paddingHorizontal: 3,
                          borderRadius: 8,
                          alignItems: 'center',
                          justifyContent: 'center',
                          backgroundColor: c.primary,
                        }}
                      >
                        <Text style={{ fontSize: 10, fontWeight: '700', color: c.background }}>
                          {historyFilterCount}
                        </Text>
                      </View>
                    ) : null}
                  </Pressable>
                </View>
                {hasHistoryFilters && (
                  <Button plain label="清除筛选" onPress={clearHistoryFilters} />
                )}
                <Label>
                  {'共 ' +
                    (history?.total ?? 0) +
                    ' 条运行记录 · 第 ' +
                    page +
                    ' / ' +
                    historyPages +
                    ' 页'}
                </Label>
                {(!history || history.items.length === 0) && <Label>暂无运行记录</Label>}
                {history?.items.map((run) => (
                  <Card key={run.id}>
                    <View
                      style={[
                        s.row,
                        { justifyContent: 'space-between', alignItems: 'flex-start' },
                      ]}
                    >
                      <View style={{ flex: 1 }}>
                        <Label bold>{run.task_name}</Label>
                      </View>
                      <Label>{runStatusLabel(run)}</Label>
                    </View>
                    <Label>
                      {triggerLabel(run.trigger) + ' · 创建 ' + formatTime(run.created_at)}
                    </Label>
                    <Label>
                      {'开始 ' +
                        formatTime(run.started_at || run.created_at) +
                        ' · 结束 ' +
                        formatTime(run.finished_at)}
                    </Label>
                    <Label>{'退出码：' + (run.exit_code ?? '—')}</Label>
                    <View style={s.row}>
                      <View style={{ flex: 1 }}>
                        <Button
                          plain
                          label="查看日志"
                          disabled={busy}
                          onPress={() => openLog(run)}
                        />
                      </View>
                      {isActiveRun(run) && (
                        <View style={{ flex: 1 }}>
                          <Button
                            plain
                            label={run.cancel_requested ? '正在停止' : '停止运行'}
                            disabled={busy || run.cancel_requested}
                            onPress={() => stopRun(run)}
                          />
                        </View>
                      )}
                    </View>
                  </Card>
                ))}
                <Pager page={page} total={historyPages} set={setPage} />
              </>
            )}
          </>
        )}
      </Page>

      <Modal
        transparent
        visible={filtersOpen}
        animationType="fade"
        statusBarTranslucent
        onRequestClose={() => setFiltersOpen(false)}
      >
        <View style={{ flex: 1 }}>
          <Pressable
            accessibilityLabel="关闭筛选"
            onPress={() => setFiltersOpen(false)}
            style={{
              position: 'absolute',
              left: 0,
              top: 0,
              right: 0,
              bottom: 0,
              backgroundColor: 'transparent',
            }}
          />
          {filterAnchor &&
            (() => {
              const window = Dimensions.get('window')
              const width = Math.min(Math.max(filterAnchor.width, 300), window.width - 16)
              const left = Math.max(8, Math.min(window.width - width - 8, filterAnchor.x))
              const top = filterAnchor.y + filterAnchor.height + 4
              const maxHeight = Math.max(160, window.height - top - 16)
              return (
                <View
                  style={{
                    position: 'absolute',
                    left,
                    top,
                    width,
                    maxWidth: '92%',
                    maxHeight,
                    borderWidth: 1,
                    borderColor: c.border,
                    borderRadius: 10,
                    overflow: 'hidden',
                    backgroundColor: c.card,
                    elevation: 10,
                    shadowColor: '#000',
                    shadowOpacity: 0.22,
                    shadowRadius: 8,
                    shadowOffset: { width: 0, height: 3 },
                  }}
                >
                  <ScrollView
                    keyboardShouldPersistTaps="handled"
                    contentContainerStyle={{ padding: 12, gap: 10 }}
                  >
                    {tab === 'tasks' ? (
                      <>
                        <Label bold>状态</Label>
                        <SettingsSegmented
                          accessibilityLabel="任务状态"
                          items={[
                            ['all', '全部 ' + taskCounts.all],
                            ['enabled', '启用 ' + taskCounts.enabled],
                            ['disabled', '停用 ' + taskCounts.disabled],
                          ]}
                          value={taskStatus}
                          onChange={(value) =>
                            setTaskStatus(value as 'all' | 'enabled' | 'disabled')
                          }
                          equal
                        />
                        <Label bold>运行时</Label>
                        <Choices
                          items={RUNTIME_FILTER_ITEMS}
                          value={taskRuntime}
                          onChange={(value) =>
                            setTaskRuntime(value as 'all' | ScriptRuntime)
                          }
                        />
                        <Label bold>排序</Label>
                        <Choices
                          items={taskSortItems}
                          value={taskSort}
                          onChange={changeTaskSort}
                        />
                        {!!taskSort && (
                          <>
                            <Label bold>排序方向</Label>
                            <SettingsSegmented
                              accessibilityLabel="排序方向"
                              items={ORDER_CHOICES}
                              value={taskSortOrder}
                              onChange={changeTaskSortOrder}
                              equal
                            />
                            <Button plain label="恢复默认排序" onPress={resetTaskSort} />
                          </>
                        )}
                        <Label>
                          点按已选排序字段可在升序、降序与取消之间切换；未选择时按默认顺序显示。
                        </Label>
                        {taskFilterCount > 0 ? (
                          <Button plain label="清除筛选" onPress={clearTaskFilters} />
                        ) : null}
                      </>
                    ) : (
                      <>
                        <Label bold>触发方式</Label>
                        <Choices
                          items={triggerChoices}
                          value={historyTrigger}
                          onChange={changeHistoryTrigger}
                        />
                        <Label bold>任务</Label>
                        <SettingsSelect
                          accessibilityLabel="运行任务"
                          items={[
                            ['', '全部任务'],
                            ...tasks.map((task) => [task.id, task.name] as [string, string]),
                          ]}
                          value={historyTaskId}
                          onChange={selectHistoryTask}
                        />
                        <Label bold>运行状态</Label>
                        <Choices
                          items={HISTORY_STATUS_ITEMS}
                          value={historyStatus}
                          onChange={changeHistoryStatus}
                        />
                        <Label bold>排序</Label>
                        <Choices
                          items={historySortItems}
                          value={historySort}
                          onChange={changeHistorySort}
                        />
                        {!!historySort && (
                          <>
                            <Label bold>排序方向</Label>
                            <SettingsSegmented
                              accessibilityLabel="排序方向"
                              items={ORDER_CHOICES}
                              value={historySortOrder}
                              onChange={changeHistorySortOrder}
                              equal
                            />
                            <Button plain label="恢复默认排序" onPress={resetHistorySort} />
                          </>
                        )}
                        <Label>
                          点按已选排序字段可在升序、降序与取消之间切换；未选择时按默认顺序显示。
                        </Label>
                        {historyFilterCount > 0 ? (
                          <Button plain label="清除筛选" onPress={clearHistoryFilters} />
                        ) : null}
                      </>
                    )}
                  </ScrollView>
                </View>
              )
            })()}
        </View>
      </Modal>

      {taskDraft && (
        <Sheet
          title={taskDraft.id ? '编辑任务' : '新建任务'}
          busy={busy}
          action={{
            label: busy ? '保存中…' : '保存',
            onPress: saveTaskDraft,
            disabled: busy,
          }}
          close={() => setTaskDraft(null)}
        >
          <Label>脚本、调度与通知配置</Label>
          <Label bold>基础信息</Label>
          <Label>任务名称</Label>
          <Field
            placeholder="例如：每日数据备份"
            maxLength={100}
            value={taskDraft.name}
            onChangeText={(name) => updateDraft({ name })}
          />
          <Label>运行状态</Label>
          <Choices
            items={[
              ['yes', '启用定时执行'],
              ['no', '仅手动执行'],
            ]}
            value={taskDraft.enabled ? 'yes' : 'no'}
            onChange={(value) => updateDraft({ enabled: value === 'yes' })}
          />
          <Label>关闭后仍可手动执行。</Label>

          <Label bold>运行环境</Label>
          <Label>运行时</Label>
          <Choices
            items={RUNTIME_CHOICES}
            value={taskDraft.runtime}
            onChange={(value) => updateDraft({ runtime: value as ScriptRuntime })}
          />
          <Label>Cron 表达式</Label>
          <Field
            placeholder="0 9 * * *"
            value={taskDraft.cron}
            autoCapitalize="none"
            autoCorrect={false}
            onChangeText={(cron) => updateDraft({ cron })}
          />
          <Label>
            每天 9 点：0 9 * * *；每 30 分钟：*/30 * * * *；五段依次为 分 时 日 月 周。
          </Label>
          <Label>时区</Label>
          <Field
            placeholder="Asia/Shanghai"
            value={taskDraft.timezone}
            autoCapitalize="none"
            autoCorrect={false}
            onChangeText={(timezone) => updateDraft({ timezone })}
          />

          <Label bold>脚本内容</Label>
          <Label>脚本</Label>
          <Field
            multiline
            value={taskDraft.script}
            onChangeText={(script) => updateDraft({ script })}
            autoCapitalize="none"
            autoCorrect={false}
            spellCheck={false}
            style={{
              minHeight: 240,
              textAlignVertical: 'top',
              fontFamily: mono,
              fontSize: 13,
            }}
          />
          <Button
            plain
            label={'填入 ' + RUNTIME_NAMES[taskDraft.runtime] + ' 示例（替换正文）'}
            disabled={busy}
            onPress={() => updateDraft({ script: EXAMPLES[taskDraft.runtime] })}
          />

          <Label bold>环境变量</Label>
          <Label>
            {'已保存的变量名：' +
              (taskDraft.existingKeys.join('、') || '无') +
              '。变量值加密保存，保存后不回显。'}
          </Label>
          <Choices
            items={[
              ['keep', '保留已保存的变量'],
              ['replace', '整体替换环境变量（填写 {} 可清空）'],
            ]}
            value={taskDraft.replaceEnvironment ? 'replace' : 'keep'}
            onChange={(value) =>
              updateDraft({ replaceEnvironment: value === 'replace' })
            }
          />
          {taskDraft.replaceEnvironment && (
            <Field
              multiline
              placeholder='{"EXAMPLE": "示例值"}'
              value={taskDraft.environmentText}
              onChangeText={(environmentText) => updateDraft({ environmentText })}
              autoCapitalize="none"
              autoCorrect={false}
              spellCheck={false}
              style={{
                minHeight: 110,
                textAlignVertical: 'top',
                fontFamily: mono,
                fontSize: 13,
              }}
            />
          )}

          <Label bold>全局变量库与依赖</Label>
          <Label>共享环境变量</Label>
          <Label>
            {'所有任务共享；任务同名变量优先。已保存变量名：' +
              (globalKeys.join('、') || '无') +
              '。保存会整体替换变量库，变量值不回显。'}
          </Label>
          <Field
            multiline
            placeholder='{"TOKEN": "密钥值"}'
            value={globalEnvText}
            onChangeText={setGlobalEnvText}
            autoCapitalize="none"
            autoCorrect={false}
            spellCheck={false}
            style={{
              minHeight: 90,
              textAlignVertical: 'top',
              fontFamily: mono,
              fontSize: 13,
            }}
          />
          <Button
            label="保存全局变量库"
            disabled={busy}
            onPress={saveGlobalVariables}
          />

          <Label>安装 Python 依赖</Label>
          <Label>
            包安装到持久缓存目录，后续任务可直接导入。自定义通知脚本命名为 custom-notification.py，可通过全局变量
            FEATHERNEST_PUSH_TOKEN 调用 /api/v1/notifications/send。
          </Label>
          <Field
            placeholder="requests==2.32.3, beautifulsoup4"
            value={pythonDeps}
            onChangeText={setPythonDeps}
            autoCapitalize="none"
            autoCorrect={false}
          />
          <Button
            label="安装并缓存"
            disabled={busy}
            onPress={() => installDependencies('python')}
          />

          <Label>安装 Node.js 依赖</Label>
          <Label>安装到共享 node_modules 持久缓存目录，使用逗号或空格分隔包名。</Label>
          <Field
            placeholder="axios lodash@4.17.21"
            value={nodeDeps}
            onChangeText={setNodeDeps}
            autoCapitalize="none"
            autoCorrect={false}
          />
          <Button
            label="安装并缓存"
            disabled={busy}
            onPress={() => installDependencies('node')}
          />

          <Label bold>结果通知</Label>
          <Label>通知时机</Label>
          <Choices
            items={NOTIFY_ON_CHOICES}
            value={taskDraft.notify_on}
            onChange={(value) => updateDraft({ notify_on: value as ScriptNotifyOn })}
          />
          <Label>通知渠道</Label>
          {channels.length === 0 && (
            <Label>还没有推送渠道，可先到“消息推送”创建。</Label>
          )}
          <View style={[s.row, { flexWrap: 'wrap' }]}>
            {channels.map((channel) => (
              <Chip
                key={channel.id}
                label={channel.name + (channel.enabled ? '' : '（已停用）')}
                selected={taskDraft.channel_ids.includes(channel.id)}
                disabled={busy || !channel.enabled}
                onPress={() => toggleChannel(channel.id)}
              />
            ))}
          </View>
          {channels.some((channel) => !channel.enabled) && (
            <Label>已停用的渠道不可选择，已选中的会保留。</Label>
          )}
          {missingChannelIds.length > 0 && (
            <>
              <Label>
                {'有 ' + missingChannelIds.length + ' 个已选渠道已被删除（仍保留在配置中）'}
              </Label>
              <Button
                plain
                label="移除失效渠道"
                disabled={busy}
                onPress={() =>
                  updateDraft({
                    channel_ids: taskDraft.channel_ids.filter((id) =>
                      channels.some((channel) => channel.id === id),
                    ),
                  })
                }
              />
            </>
          )}
          {taskDraft.notify_on !== 'never' && (
            <>
              <Label>发送模式</Label>
              <Choices
                items={SEND_MODE_CHOICES}
                value={taskDraft.send_mode}
                onChange={(value) => updateDraft({ send_mode: value as ScriptSendMode })}
              />
              <Label>
                {taskDraft.send_mode === 'parallel'
                  ? '同时发送到所有选中的可用渠道。'
                  : '从上到下依次尝试，失败或不可用时切换到下一项，首次成功后停止。'}
              </Label>
              {taskDraft.send_mode === 'sequential' &&
                taskDraft.channel_ids.length > 1 &&
                taskDraft.channel_ids.map((id, index) => (
                  <View key={id} style={s.row}>
                    <View style={{ flex: 1 }}>
                      <Label>
                        {index +
                          1 +
                          '. ' +
                          channelName(id) +
                          (channels.find((channel) => channel.id === id)?.enabled === false
                            ? '（已停用）'
                            : '')}
                      </Label>
                    </View>
                    <Button
                      plain
                      label="上移"
                      disabled={busy || index === 0}
                      onPress={() => moveChannel(index, -1)}
                    />
                    <Button
                      plain
                      label="下移"
                      disabled={busy || index === taskDraft.channel_ids.length - 1}
                      onPress={() => moveChannel(index, 1)}
                    />
                  </View>
                ))}
            </>
          )}
          <Label>
            脚本文件、依赖缓存和运行日志保存在持久数据卷；任务不设执行超时，退出码 0
            表示成功。脚本具有后端进程的系统权限，请仅运行自己信任的脚本。
          </Label>
        </Sheet>
      )}

      {scriptsOpen && (
        <Sheet
          title="脚本文件"
          busy={busy}
          action={
            fileDraft
              ? {
                  label: busy ? '保存中…' : '保存',
                  onPress: saveScriptContent,
                  disabled: busy,
                }
              : undefined
          }
          close={() => {
            setScriptsOpen(false)
            setNewScriptPath(null)
          }}
        >
          <Label>保存在持久目录，可在线查看与编辑。</Label>
          <Button
            label="新建脚本文件"
            disabled={busy}
            onPress={() => setNewScriptPath('scripts/new.py')}
          />
          {newScriptPath !== null && (
            <>
              <Label>新建脚本文件的相对路径</Label>
              <Field
                placeholder="scripts/job.py"
                value={newScriptPath}
                autoCapitalize="none"
                autoCorrect={false}
                onChangeText={setNewScriptPath}
              />
              <Button label="创建并编辑" disabled={busy} onPress={createScriptFile} />
              <Button
                plain
                label="取消新建"
                disabled={busy}
                onPress={() => setNewScriptPath(null)}
              />
              <Label>
                相对路径仅支持字母、数字、点、下划线和连字符，不能以 / 开头或包含 ..。自定义通知脚本需命名为
                custom-notification.py。
              </Label>
            </>
          )}
          <Button
            label="导入本地文件"
            disabled={busy || !NativeModules.NestPhone}
            onPress={importScriptFile}
          />
          {!NativeModules.NestPhone && (
            <Label>当前设备不支持选择文件，可先新建脚本文件，再把本地脚本内容粘贴到编辑框。</Label>
          )}
          {fileLoading && <Label>正在读取脚本文件…</Label>}
          {!fileLoading && fileList.length === 0 && (
            <Label>还没有脚本文件；先创建并保存一个任务。</Label>
          )}
          {fileList.length > 0 && <Label bold>{'选择文件（' + fileList.length + '）'}</Label>}
          <View style={[s.row, { flexWrap: 'wrap' }]}>
            {fileList.map((file) => (
              <Chip
                key={file.path}
                label={file.path + '（' + file.size + ' 字节）'}
                selected={fileDraft?.path === file.path}
                disabled={busy || fileLoading}
                onPress={() => loadScriptFile(file.path)}
              />
            ))}
          </View>
          {fileDraft && (
            <>
              <Label bold>{fileDraft.path}</Label>
              <Field
                multiline
                value={fileDraft.content}
                onChangeText={(content) =>
                  setFileDraft((current) => (current ? { ...current, content } : current))
                }
                autoCapitalize="none"
                autoCorrect={false}
                spellCheck={false}
                style={{
                  minHeight: 240,
                  textAlignVertical: 'top',
                  fontFamily: mono,
                  fontSize: 13,
                }}
              />
            </>
          )}
        </Sheet>
      )}

      {logRun && (
        <Sheet
          title={logRun.task_name || '运行日志'}
          busy={busy}
          close={closeLog}
        >
          <View style={s.row}>
            <Label bold>{runStatusLabel(logRun)}</Label>
            <Label>{'退出码：' + (logRun.exit_code ?? '—')}</Label>
          </View>
          <Label>
            {'触发：' +
              triggerLabel(logRun.trigger) +
              ' · 创建 ' +
              formatTime(logRun.created_at)}
          </Label>
          <Label>
            {'开始：' +
              formatTime(logRun.started_at) +
              ' · 结束：' +
              formatTime(logRun.finished_at)}
          </Label>
          <Label>日志每 2.5 秒刷新</Label>
          {isActiveRun(logRun) && (
            <Button
              label={logRun.cancel_requested ? '正在停止…' : '停止运行'}
              disabled={busy || logRun.cancel_requested}
              onPress={() => stopRun(logRun)}
            />
          )}
          {!!logRun.error && (
            <View style={[s.card, { backgroundColor: c.card }]}>
              <Label bold>错误</Label>
              <Text selectable style={{ color: c.notification }}>
                {logRun.error}
              </Text>
            </View>
          )}
          <Label bold>输出</Label>
          <View style={{ backgroundColor: c.card, borderRadius: 14, padding: 12 }}>
            <Text
              selectable
              style={{ color: c.text, fontSize: 12, lineHeight: 18, fontFamily: mono }}
            >
              {shownOutput || '暂无输出'}
            </Text>
          </View>
          {logRun.output_truncated && (
            <Label>输出已超过上限，仅保留前 100 万字符。</Label>
          )}
          {longOutput && !showFullOutput && (
            <Button
              plain
              label={'显示完整输出（' + fullOutput.length + ' 字符）'}
              onPress={() => setShowFullOutput(true)}
            />
          )}
          {logRun.notification_results.map((result, index) => (
            <Label key={result.channel_id + '-' + index}>
              {'通知 · ' +
                (result.name || result.channel_id) +
                '：' +
                (result.success ? '发送成功' : result.error || '发送失败')}
            </Label>
          ))}
        </Sheet>
      )}
    </>
  )
}

