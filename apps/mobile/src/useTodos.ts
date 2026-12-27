import { useCallback, useEffect, useRef, useState } from 'react'
import { AppState } from 'react-native'
import Storage from '@react-native-async-storage/async-storage'
import {
  cacheKey,
  change,
  list,
  readCache,
  reconcile,
  Unauthorized,
  type Session,
  type Todo,
  type Change,
} from './cloud'

export function useTodos(session: Session, expired: () => void) {
  const [items, setItems] = useState<Todo[]>([])
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(true)
  const [ready, setReady] = useState(false)
  const lock = useRef(false)
  const live = useRef(false)
  const initialized = useRef(false)
  const current = useRef<Todo[]>([])
  const key = cacheKey(session)
  const run = useCallback(
    async (action?: Change) => {
      if (!initialized.current || lock.current || !live.current) return false
      if (Date.parse(session.expires) <= Date.now()) {
        expired()
        return false
      }
      lock.current = true
      setBusy(true)
      try {
        const next = action
          ? reconcile(current.current, action, await change(session, action))
          : await list(session)
        if (!live.current) return false
        current.current = next
        setItems(next)
        setError('')
        await Storage.setItem(key, JSON.stringify(next)).catch(() =>
          console.warn('[栖羽] 待办缓存写入失败'),
        )
        return true
      } catch (e) {
        if (!live.current) return false
        if (e instanceof Unauthorized) {
          expired()
          return false
        }
        setError(e instanceof Error ? e.message : '操作失败')
        return false
      } finally {
        lock.current = false
        if (live.current) {
          setBusy(false)
          setReady(true)
        }
      }
    },
    [session, expired, key],
  )
  useEffect(() => {
    live.current = true
    let cancelled = false
    let subscription: ReturnType<typeof AppState.addEventListener> | undefined
    async function start() {
      const cached = readCache(await Storage.getItem(key).catch(() => null))
      if (cancelled) return
      if (cached) {
        current.current = cached
        setItems(cached)
        setReady(true)
      }
      initialized.current = true
      subscription = AppState.addEventListener('change', (state) => {
        if (state === 'active') void run()
      })
      await run()
    }
    void start()
    return () => {
      initialized.current = false
      cancelled = true
      live.current = false
      subscription?.remove()
    }
  }, [key, run])
  return { items, busy, error, ready, run }
}
