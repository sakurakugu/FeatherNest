import { useSyncExternalStore } from 'react'
import Storage from '@react-native-async-storage/async-storage'

/** 「我的」页可滑动入口区间的布局：列表模式或类似哔哩哔哩的图标网格模式。 */
export type ProfileLayoutMode = 'list' | 'icon'

const STORAGE_KEY = 'feathernest:mobile:profile-layout'
const listeners = new Set<() => void>()
let loaded = false
let current: ProfileLayoutMode = 'list'

function emit() {
  for (const listener of listeners) listener()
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

/** 启动时读取「我的」页布局偏好，只执行一次。 */
export async function loadProfileLayout() {
  if (loaded) return
  loaded = true
  try {
    const raw = await Storage.getItem(STORAGE_KEY)
    if (raw === 'icon' || raw === 'list') {
      current = raw
      emit()
    }
  } catch {
    console.warn('[栖羽] 「我的」页布局设置读取失败')
  }
}

export function setProfileLayout(mode: ProfileLayoutMode) {
  if (current === mode) return
  current = mode
  emit()
  void Storage.setItem(STORAGE_KEY, mode).catch(() =>
    console.warn('[栖羽] 「我的」页布局设置保存失败'),
  )
}

export function useProfileLayout() {
  const mode = useSyncExternalStore(subscribe, getSnapshot, getSnapshot)
  return {
    mode,
    iconMode: mode === 'icon',
    setMode: setProfileLayout,
  }
}
