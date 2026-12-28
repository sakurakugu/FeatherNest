import { useSyncExternalStore } from 'react'
import Storage from '@react-native-async-storage/async-storage'

export type AppTabId = 'home' | 'todos' | 'moments' | 'articles' | 'materials' | 'bills' | 'profile'

export type AppTabDefinition = { id: AppTabId; label: string; icon: string; required?: boolean }

export const APP_TAB_DEFINITIONS: AppTabDefinition[] = [
  { id: 'home', label: '首页', icon: 'home-outline' },
  { id: 'todos', label: '待办', icon: 'checkmark-circle-outline' },
  { id: 'moments', label: '动态', icon: 'chatbubble-ellipses-outline' },
  { id: 'articles', label: '文章', icon: 'document-text-outline' },
  { id: 'materials', label: '资料', icon: 'albums-outline' },
  { id: 'bills', label: '账单', icon: 'card-outline' },
  { id: 'profile', label: '我的', icon: 'person-outline', required: true },
]

export const APP_TAB_DEFINITION_MAP = new Map(APP_TAB_DEFINITIONS.map((item) => [item.id, item]))
export const DEFAULT_APP_TAB_ORDER: AppTabId[] = APP_TAB_DEFINITIONS.map((item) => item.id)
export const DEFAULT_VISIBLE_APP_TAB_IDS: AppTabId[] = ['home', 'articles', 'todos', 'profile']
export const REQUIRED_APP_TAB_IDS: AppTabId[] = APP_TAB_DEFINITIONS.filter(
  (item) => item.required === true,
).map((item) => item.id)
export const MIN_VISIBLE_TAB_COUNT = 3
export const MAX_VISIBLE_TAB_COUNT = 5

export type TabConfigState = { ordered: AppTabId[]; visible: AppTabId[] }

const STORAGE_KEY = 'feathernest:mobile:tab-bar'
const listeners = new Set<() => void>()
let loaded = false

export function isAppTabId(value: unknown): value is AppTabId {
  return typeof value === 'string' && APP_TAB_DEFINITION_MAP.has(value as AppTabId)
}

function normalizeOrdered(ids: readonly AppTabId[]): AppTabId[] {
  const result: AppTabId[] = []
  for (const id of ids) if (isAppTabId(id) && !result.includes(id)) result.push(id)
  for (const id of DEFAULT_APP_TAB_ORDER) if (!result.includes(id)) result.push(id)
  return result
}

function normalizeVisible(ids: readonly AppTabId[], ordered: readonly AppTabId[]): AppTabId[] {
  const requested = new Set(ids.filter(isAppTabId))
  const required = new Set(REQUIRED_APP_TAB_IDS)
  const result = ordered.filter((id) => requested.has(id) || required.has(id))
  while (result.length > MAX_VISIBLE_TAB_COUNT) {
    let index = -1
    for (let i = result.length - 1; i >= 0; i -= 1) {
      if (!required.has(result[i])) {
        index = i
        break
      }
    }
    if (index < 0) break
    result.splice(index, 1)
  }
  for (const id of ordered) {
    if (result.length >= MIN_VISIBLE_TAB_COUNT) break
    if (!result.includes(id)) result.push(id)
  }
  return ordered.filter((id) => result.includes(id))
}

function normalize(ordered: readonly AppTabId[], visible: readonly AppTabId[]): TabConfigState {
  const nextOrdered = normalizeOrdered(ordered)
  return { ordered: nextOrdered, visible: normalizeVisible(visible, nextOrdered) }
}

let current: TabConfigState = normalize(
  DEFAULT_APP_TAB_ORDER,
  DEFAULT_VISIBLE_APP_TAB_IDS,
)

function emit() {
  current = { ...current }
  for (const listener of listeners) listener()
  void Storage.setItem(STORAGE_KEY, JSON.stringify(current)).catch(() =>
    console.warn('[栖羽] 底部导航设置保存失败'),
  )
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

function getSnapshot() {
  return current
}

/** 启动时读取底部导航设置，只执行一次。 */
export async function loadTabConfig() {
  if (loaded) return
  loaded = true
  try {
    const raw = await Storage.getItem(STORAGE_KEY)
    if (!raw) return
    const parsed = JSON.parse(raw) as { ordered?: unknown; visible?: unknown }
    const ordered = Array.isArray(parsed.ordered) ? parsed.ordered.filter(isAppTabId) : []
    const visible = Array.isArray(parsed.visible) ? parsed.visible.filter(isAppTabId) : []
    current = normalize(ordered, visible)
    emit()
  } catch {
    console.warn('[栖羽] 底部导航设置读取失败')
  }
}

export function getVisibleTabs(state: TabConfigState = current): AppTabId[] {
  return state.ordered.filter((id) => state.visible.includes(id))
}

export function setTabVisible(id: AppTabId, visible: boolean): boolean {
  const visibleSet = new Set(current.visible)
  if (visible === visibleSet.has(id)) return true
  if (visible) {
    if (visibleSet.size >= MAX_VISIBLE_TAB_COUNT) return false
    visibleSet.add(id)
  } else {
    if (REQUIRED_APP_TAB_IDS.includes(id) || visibleSet.size <= MIN_VISIBLE_TAB_COUNT) return false
    visibleSet.delete(id)
  }
  current = normalize(current.ordered, current.ordered.filter((x) => visibleSet.has(x)))
  emit()
  return true
}

export function moveTabTo(id: AppTabId, nextIndex: number): boolean {
  const index = current.ordered.indexOf(id)
  if (index < 0) return false
  const target = Math.max(0, Math.min(current.ordered.length - 1, nextIndex))
  if (target === index) return false
  const next = current.ordered.slice()
  const [moved] = next.splice(index, 1)
  next.splice(target, 0, moved)
  current = normalize(next, current.visible)
  emit()
  return true
}

export function moveTab(id: AppTabId, direction: -1 | 1): boolean {
  return moveTabTo(id, current.ordered.indexOf(id) + direction)
}

export function resetTabConfig() {
  current = normalize(DEFAULT_APP_TAB_ORDER, DEFAULT_VISIBLE_APP_TAB_IDS)
  emit()
}

export function useTabConfig() {
  const state = useSyncExternalStore(subscribe, getSnapshot, getSnapshot)
  return {
    ordered: state.ordered,
    visible: getVisibleTabs(state),
    setTabVisible,
    moveTab,
    moveTabTo,
    resetTabConfig,
  }
}
