import { useEffect, useSyncExternalStore } from 'react'
import { AppState } from 'react-native'
import Storage from '@react-native-async-storage/async-storage'
import {
  cacheKey,
  change,
  deletedCacheKey,
  list,
  listDeleted,
  readCache,
  reconcile,
  Unauthorized,
  type Session,
  type Todo,
  type Change,
} from './cloud'

export type TodoSnapshot = {
  items: Todo[]
  deleted: Todo[]
  busy: boolean
  deletedBusy: boolean
  error: string
  deletedError: string
  ready: boolean
  deletedReady: boolean
}

type Store = {
  getSnapshot: () => TodoSnapshot
  subscribe: (listener: () => void) => () => void
  run: (action?: Change) => Promise<boolean>
  runDeleted: () => Promise<boolean>
  mount: () => void
  unmount: () => void
  setExpired: (fn: () => void) => void
}

// 同一会话的多个组件共享一份待办状态，首页与待办页不会各自维护过期副本。
const stores = new Map<string, Store>()

function createStore(session: Session, expired: () => void): Store {
  let snapshot: TodoSnapshot = {
    items: [],
    deleted: [],
    busy: true,
    deletedBusy: false,
    error: '',
    deletedError: '',
    ready: false,
    deletedReady: false,
  }
  const listeners = new Set<() => void>()
  const key = cacheKey(session)
  const dkey = deletedCacheKey(session)
  let expiredRef = expired
  let initialized = false
  let live = false
  let lock = false
  let mountCount = 0
  let current: Todo[] = []
  let currentDeleted: Todo[] = []
  let subscription: { remove: () => void } | undefined

  const getSnapshot = () => snapshot
  const subscribe = (listener: () => void) => {
    listeners.add(listener)
    return () => {
      listeners.delete(listener)
    }
  }
  function emit(patch: Partial<TodoSnapshot>) {
    snapshot = { ...snapshot, ...patch }
    for (const listener of listeners) listener()
  }
  async function persistDeleted() {
    await Storage.setItem(dkey, JSON.stringify(currentDeleted)).catch(() =>
      console.warn('[栖羽] 回收站缓存写入失败'),
    )
  }

  // 正常列表已经成功写入后，把同一次操作同步到已加载的回收站缓存。
  function syncDeletedAfter(action: Change, before: Todo[], result: Todo | undefined) {
    if (!snapshot.deletedReady) return
    let next = currentDeleted
    if (action.kind === 'delete') {
      const target = before.find((t) => t.id === action.id)
      if (target) {
        const stamp = new Date().toISOString()
        next = [
          { ...target, is_deleted: true, deleted_at: stamp, updated_at: stamp },
          ...currentDeleted.filter((t) => t.id !== action.id),
        ]
      }
    } else if (action.kind === 'restore' || action.kind === 'purge') {
      next = currentDeleted.filter((t) => t.id !== action.id)
    } else if (result) {
      next = currentDeleted.map((t) => (t.id === result.id ? result : t))
    }
    if (next !== currentDeleted) {
      currentDeleted = next
      emit({ deleted: next })
      void persistDeleted()
    }
  }

  async function run(action?: Change) {
    if (!initialized || lock || !live) return false
    if (Date.parse(session.expires) <= Date.now()) {
      expiredRef()
      return false
    }
    lock = true
    emit({ busy: true })
    try {
      const before = current
      let result: Todo | undefined
      let next: Todo[]
      if (action) {
        result = await change(session, action)
        next = reconcile(before, action, result)
      } else {
        next = await list(session)
      }
      if (!live) return false
      current = next
      emit({ items: next, error: '' })
      await Storage.setItem(key, JSON.stringify(next)).catch(() =>
        console.warn('[栖羽] 待办缓存写入失败'),
      )
      if (action) syncDeletedAfter(action, before, result)
      return true
    } catch (e) {
      if (!live) return false
      if (e instanceof Unauthorized) {
        expiredRef()
        return false
      }
      emit({ error: e instanceof Error ? e.message : '操作失败' })
      return false
    } finally {
      lock = false
      if (live) emit({ busy: false, ready: true })
    }
  }

  async function runDeleted() {
    if (!initialized || lock || !live) return false
    if (Date.parse(session.expires) <= Date.now()) {
      expiredRef()
      return false
    }
    lock = true
    emit({ deletedBusy: true })
    try {
      const next = await listDeleted(session)
      if (!live) return false
      currentDeleted = next
      emit({ deleted: next, deletedError: '', deletedReady: true })
      await persistDeleted()
      return true
    } catch (e) {
      if (!live) return false
      if (e instanceof Unauthorized) {
        expiredRef()
        return false
      }
      emit({ deletedError: e instanceof Error ? e.message : '读取回收站失败' })
      return false
    } finally {
      lock = false
      if (live) emit({ deletedBusy: false })
    }
  }

  function mount() {
    mountCount += 1
    if (mountCount > 1) return
    live = true
    void (async () => {
      const [raw, rawDeleted] = await Promise.all([
        Storage.getItem(key).catch(() => null),
        Storage.getItem(dkey).catch(() => null),
      ])
      if (!live) return
      const cached = readCache(raw)
      if (cached) {
        current = cached
        emit({ items: cached, ready: true })
      }
      const cachedDeleted = readCache(rawDeleted)
      if (cachedDeleted) {
        currentDeleted = cachedDeleted
        emit({ deleted: cachedDeleted, deletedReady: true })
      }
      initialized = true
      subscription = AppState.addEventListener('change', (state) => {
        if (state === 'active') void run()
      })
      await run()
    })()
  }

  function unmount() {
    mountCount = Math.max(0, mountCount - 1)
    if (mountCount > 0) return
    live = false
    initialized = false
    subscription?.remove()
    subscription = undefined
    lock = false
    // 保留本次会话的 store 以便重新挂载时复用同一份内存状态；缓存仍按会话隔离。
  }

  const store: Store = {
    getSnapshot,
    subscribe,
    run,
    runDeleted,
    mount,
    unmount,
    setExpired: (fn) => {
      expiredRef = fn
    },
  }
  return store
}

function getStore(session: Session, expired: () => void) {
  const key = cacheKey(session)
  let store = stores.get(key)
  if (!store) {
    store = createStore(session, expired)
    stores.set(key, store)
  }
  return store
}

export function useTodos(session: Session, expired: () => void) {
  const store = getStore(session, expired)
  store.setExpired(expired)
  const snapshot = useSyncExternalStore(store.subscribe, store.getSnapshot)
  useEffect(() => {
    store.mount()
    return () => store.unmount()
  }, [store])
  return {
    items: snapshot.items,
    deleted: snapshot.deleted,
    busy: snapshot.busy,
    deletedBusy: snapshot.deletedBusy,
    error: snapshot.error,
    deletedError: snapshot.deletedError,
    ready: snapshot.ready,
    deletedReady: snapshot.deletedReady,
    run: store.run,
    runDeleted: store.runDeleted,
    getState: store.getSnapshot,
  }
}