import { useEffect, useSyncExternalStore } from 'react'
import Storage from '@react-native-async-storage/async-storage'

/** 一条接口环境配置。 */
export type ApiEnvironmentItem = { id: string; name: string; baseUrl: string }

/** 内置的线上接口环境（与 cloud.server() 的 /api/v1 规范化保持一致）。 */
export const DEFAULT_SERVER_API_BASE = 'https://api.sakurakugu.com/api/v1'
/** 内置的本地开发接口环境。 */
export const DEFAULT_LOCAL_API_BASE = 'http://127.0.0.1:8000/api/v1'
export const DEFAULT_SERVER_ENVIRONMENT_ID = 'server'
export const DEFAULT_LOCAL_ENVIRONMENT_ID = 'local'

/** 新增的环境或对内置环境的修改都保存在这个键中。 */
export const API_ENV_CUSTOM_KEY = 'feathernest:api-env:custom'
/** 当前选中的环境 ID。 */
export const API_ENV_ACTIVE_KEY = 'feathernest:api-env:active'
/** 登录页使用的服务器地址，切换环境时同步为当前环境的 baseUrl。 */
export const SERVER_STORAGE_KEY = 'server'
export const API_ENV_STORAGE_KEYS = [API_ENV_CUSTOM_KEY, API_ENV_ACTIVE_KEY] as const
/** 三个相关存储键的集中说明，便于调用方查看。 */
export const API_ENV_STORAGE = {
  custom: API_ENV_CUSTOM_KEY,
  active: API_ENV_ACTIVE_KEY,
  server: SERVER_STORAGE_KEY,
} as const
/** 连通性检测的 15 秒超时。 */
export const API_ENV_CHECK_TIMEOUT_MS = 15000

/** 两个不可删除的内置环境。 */
export const BUILTIN_API_ENVIRONMENTS: readonly ApiEnvironmentItem[] = [
  { id: DEFAULT_SERVER_ENVIRONMENT_ID, name: '线上环境', baseUrl: DEFAULT_SERVER_API_BASE },
  { id: DEFAULT_LOCAL_ENVIRONMENT_ID, name: '本地开发', baseUrl: DEFAULT_LOCAL_API_BASE },
]

export type ApiEnvironmentState = {
  environments: ApiEnvironmentItem[]
  activeId: string
  ready: boolean
}

export type ApiEnvironmentCheckResult = {
  reachable: boolean
  message: string
  status?: number
}

function isDevelopmentBuild() {
  return typeof __DEV__ === 'boolean' ? __DEV__ : false
}

/** 与旧版一致：开发时默认本地开发，正式包默认线上环境。 */
export function getDefaultApiEnvironmentId(): string {
  return isDevelopmentBuild() ? DEFAULT_LOCAL_ENVIRONMENT_ID : DEFAULT_SERVER_ENVIRONMENT_ID
}

let current: ApiEnvironmentState = {
  environments: BUILTIN_API_ENVIRONMENTS.map((item) => ({ ...item })),
  activeId: getDefaultApiEnvironmentId(),
  ready: false,
}

const listeners = new Set<() => void>()

function emit() {
  // 产生新的快照对象，保证 useSyncExternalStore 能观察到变化。
  current = { ...current }
  for (const listener of listeners) listener()
}

export function subscribeApiEnvironments(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

function getSnapshot() {
  return current
}

/** 去掉首尾空白和末尾斜杠。 */
export function normalizeApiBaseUrl(value: string): string {
  return value.trim().replace(/\/+$/, '')
}

/** 校验环境名称与接口基址，返回 null 表示通过，否则返回错误文案。 */
export function validateApiEnvironmentInput(name: string, baseUrl: string): string | null {
  if (!name.trim()) return '请输入环境名称'
  const base = normalizeApiBaseUrl(baseUrl)
  if (!/^https?:\/\//i.test(base)) return '接口基址必须以 http:// 或 https:// 开头'
  try {
    const url = new URL(base)
    if (!url.hostname) return '请输入完整的接口基址'
    if (url.username || url.password) return '接口基址不能包含账号或密码'
    if (url.search || url.hash) return '接口基址不能包含查询参数或锚点'
  } catch {
    return '请输入完整的接口基址'
  }
  return null
}

export function isBuiltinApiEnvironment(id: string): boolean {
  return BUILTIN_API_ENVIRONMENTS.some((item) => item.id === id)
}

function parseCustomEnvironments(raw: string | null): ApiEnvironmentItem[] {
  if (!raw) return []
  try {
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    const items: ApiEnvironmentItem[] = []
    for (const value of parsed) {
      if (!value || typeof value !== 'object') continue
      const record = value as Record<string, unknown>
      if (
        typeof record.id !== 'string' ||
        typeof record.name !== 'string' ||
        typeof record.baseUrl !== 'string'
      )
        continue
      const id = record.id.trim()
      const name = record.name.trim()
      const baseUrl = normalizeApiBaseUrl(record.baseUrl)
      if (!id || !name || validateApiEnvironmentInput(name, baseUrl)) continue
      if (items.some((item) => item.id === id)) continue
      items.push({ id, name, baseUrl })
    }
    return items
  } catch {
    console.warn('[栖羽] 自定义接口环境格式不正确，已忽略')
    return []
  }
}

/** 内置环境排在前面，自定义环境追加在后面；自定义里与内置 ID 相同的条目作为内置环境的修改。 */
function mergeEnvironments(customItems: ApiEnvironmentItem[]): ApiEnvironmentItem[] {
  const builtinIds = new Set(BUILTIN_API_ENVIRONMENTS.map((item) => item.id))
  const overrides = new Map(
    customItems.filter((item) => builtinIds.has(item.id)).map((item) => [item.id, item]),
  )
  const builtins = BUILTIN_API_ENVIRONMENTS.map((item) => {
    const override = overrides.get(item.id)
    return override ? { ...override } : { ...item }
  })
  const extras = customItems
    .filter((item) => !builtinIds.has(item.id))
    .map((item) => ({ ...item }))
  return [...builtins, ...extras]
}

function persistCustomEnvironments() {
  const customOnly = current.environments.filter((item) => {
    const builtin = BUILTIN_API_ENVIRONMENTS.find((base) => base.id === item.id)
    return !builtin || builtin.name !== item.name || builtin.baseUrl !== item.baseUrl
  })
  void Storage.setItem(API_ENV_CUSTOM_KEY, JSON.stringify(customOnly)).catch(() =>
    console.warn('[栖羽] 自定义接口环境保存失败'),
  )
}

function persistActiveId() {
  void Storage.setItem(API_ENV_ACTIVE_KEY, current.activeId).catch(() =>
    console.warn('[栖羽] 当前接口环境保存失败'),
  )
}

function persistServerAddress() {
  void Storage.setItem(SERVER_STORAGE_KEY, getActiveBaseUrl()).catch(() =>
    console.warn('[栖羽] 登录接口地址保存失败'),
  )
}

let loading: Promise<void> | null = null

/** 启动时读取接口环境，只真正执行一次。 */
export function loadApiEnvironments(): Promise<void> {
  if (loading) return loading
  loading = (async () => {
    try {
      const values = await Storage.multiGet([API_ENV_CUSTOM_KEY, API_ENV_ACTIVE_KEY])
      const customItems = parseCustomEnvironments(values[0]?.[1] ?? null)
      const environments = mergeEnvironments(customItems)
      const savedActiveId = values[1]?.[1] ?? ''
      const activeId = environments.some((item) => item.id === savedActiveId)
        ? savedActiveId
        : getDefaultApiEnvironmentId()
      current = { ...current, environments, activeId, ready: true }
      emit()
    } catch (error) {
      console.warn('[栖羽] 接口环境读取失败', error)
      current = { ...current, ready: true }
      emit()
    }
  })()
  return loading
}

export function getApiEnvironments(): ApiEnvironmentItem[] {
  return current.environments
}

export function getActiveApiEnvironmentId(): string {
  return current.activeId
}

export function getActiveApiEnvironment(): ApiEnvironmentItem {
  return (
    current.environments.find((item) => item.id === current.activeId) ??
    current.environments[0] ??
    BUILTIN_API_ENVIRONMENTS[0]!
  )
}

/** 当前接口环境的 baseUrl，可直接作为登录页初始地址。 */
export function getActiveBaseUrl(): string {
  return getActiveApiEnvironment().baseUrl
}

/** 切换当前环境并同步登录地址 Storage 的 server 键。切换后是否退出登录由主程序处理。 */
export function selectApiEnvironment(id: string): boolean {
  if (!current.environments.some((item) => item.id === id)) return false
  if (current.activeId === id) return true
  current = { ...current, activeId: id }
  emit()
  persistActiveId()
  persistServerAddress()
  return true
}

function createCustomEnvironmentId(): string {
  let id = ''
  do {
    id = 'custom-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 6)
  } while (current.environments.some((item) => item.id === id))
  return id
}

/** 新增环境并与旧版“新增并切换”一致，立即设为当前环境。 */
export function addApiEnvironment(name: string, baseUrl: string): ApiEnvironmentItem | null {
  if (validateApiEnvironmentInput(name, baseUrl)) return null
  const item: ApiEnvironmentItem = {
    id: createCustomEnvironmentId(),
    name: name.trim(),
    baseUrl: normalizeApiBaseUrl(baseUrl),
  }
  current = {
    ...current,
    environments: [...current.environments, item],
    activeId: item.id,
  }
  emit()
  persistCustomEnvironments()
  persistActiveId()
  persistServerAddress()
  return item
}

/** 修改任意环境（内置环境也可修改），修改当前环境地址时同步 server 键。 */
export function updateApiEnvironment(id: string, name: string, baseUrl: string): boolean {
  if (validateApiEnvironmentInput(name, baseUrl)) return false
  const index = current.environments.findIndex((item) => item.id === id)
  if (index < 0) return false
  const previous = current.environments[index]!
  const nextItem: ApiEnvironmentItem = {
    ...previous,
    name: name.trim(),
    baseUrl: normalizeApiBaseUrl(baseUrl),
  }
  const nextEnvironments = current.environments.slice()
  nextEnvironments[index] = nextItem
  current = { ...current, environments: nextEnvironments }
  emit()
  persistCustomEnvironments()
  if (id === current.activeId && previous.baseUrl !== nextItem.baseUrl) persistServerAddress()
  return true
}

/** 只允许删除自定义环境；删除当前环境后回到默认环境并同步 server 键。 */
export function removeApiEnvironment(id: string): boolean {
  if (isBuiltinApiEnvironment(id)) return false
  const target = current.environments.find((item) => item.id === id)
  if (!target) return false
  const nextEnvironments = current.environments.filter((item) => item.id !== id)
  const wasActive = current.activeId === id
  let nextActiveId = current.activeId
  if (wasActive) {
    const preferred = nextEnvironments.find((item) => item.id === getDefaultApiEnvironmentId())
    nextActiveId = (preferred ?? nextEnvironments[0])?.id ?? getDefaultApiEnvironmentId()
  }
  current = { ...current, environments: nextEnvironments, activeId: nextActiveId }
  emit()
  persistCustomEnvironments()
  if (wasActive) {
    persistActiveId()
    persistServerAddress()
  }
  return true
}

/** 恢复内置环境、移除自定义环境，并把当前环境切回默认。 */
export function resetApiEnvironments(): void {
  current = {
    environments: BUILTIN_API_ENVIRONMENTS.map((item) => ({ ...item })),
    activeId: getDefaultApiEnvironmentId(),
    ready: current.ready,
  }
  emit()
  void Storage.removeItem(API_ENV_CUSTOM_KEY).catch(() =>
    console.warn('[栖羽] 自定义接口环境清理失败'),
  )
  persistActiveId()
  persistServerAddress()
}

/** 不带 token 探测 baseUrl + /auth/capabilities，15 秒超时。 */
export async function checkApiEnvironment(baseUrl: string): Promise<ApiEnvironmentCheckResult> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), API_ENV_CHECK_TIMEOUT_MS)
  try {
    const response = await fetch(normalizeApiBaseUrl(baseUrl) + '/auth/capabilities', {
      method: 'GET',
      credentials: 'omit',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    })
    if (!response.ok) {
      return {
        reachable: false,
        message: '连接失败（HTTP ' + response.status + '）',
        status: response.status,
      }
    }
    return { reachable: true, message: '连接成功', status: response.status }
  } catch {
    if (controller.signal.aborted) return { reachable: false, message: '连接超时（15 秒）' }
    return { reachable: false, message: '无法连接，请检查接口地址或网络' }
  } finally {
    clearTimeout(timer)
  }
}

/** 设置页与主程序共用的接口环境状态和操作。 */
export function useApiEnvironments() {
  const state = useSyncExternalStore(subscribeApiEnvironments, getSnapshot, getSnapshot)
  useEffect(() => {
    void loadApiEnvironments()
  }, [])
  const activeEnvironment =
    state.environments.find((item) => item.id === state.activeId) ??
    state.environments[0] ??
    BUILTIN_API_ENVIRONMENTS[0]!
  return {
    environments: state.environments,
    activeId: state.activeId,
    activeEnvironmentId: state.activeId,
    activeEnvironment,
    activeBaseUrl: activeEnvironment.baseUrl,
    ready: state.ready,
    selectEnvironment: selectApiEnvironment,
    addEnvironment: addApiEnvironment,
    updateEnvironment: updateApiEnvironment,
    removeEnvironment: removeApiEnvironment,
    resetEnvironments: resetApiEnvironments,
  }
}
