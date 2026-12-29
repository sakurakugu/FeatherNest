import React, { useEffect, useMemo, useState, useRef, createContext, useContext } from 'react'
import {
  Alert,
  View,
  Text,
  Pressable,
  ScrollView,
  RefreshControl,
  KeyboardAvoidingView,
  Platform,
  Modal,
} from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { useTheme } from '@react-navigation/native'
import { Unauthorized, type Session } from './cloud'
import { client } from './features'
import { Button, styles as s } from './ui'
export type AccessValue = {
  session: Session
  signedIn: boolean
  expired: () => void
  requireLogin: () => void
}
export const Access = createContext<AccessValue | null>(null)
export function useService() {
  const { session, expired, signedIn, requireLogin } = useContext(Access)!
  const [busy, set] = useState(false)
  const lock = useRef(false)
  const api = useMemo(() => client(session), [session])
  async function act(fn: () => Promise<unknown>) {
    if (lock.current) return
    lock.current = true
    set(true)
    try {
      await fn()
    } catch (e) {
      if (e instanceof Unauthorized) {
        if (signedIn) expired()
        else Alert.alert('操作未完成', '请登录后重试')
      } else Alert.alert('操作未完成', e instanceof Error ? e.message : '请检查连接')
    } finally {
      lock.current = false
      set(false)
    }
  }
  return { session, api, act, busy, signedIn, requireLogin }
}
export function useData<T>(load: (api: ReturnType<typeof client>) => Promise<T>, key = '') {
  const service = useService()
  const [data, set] = useState<T>()
  const [error, fail] = useState('')
  const [version, update] = useState(0)
  const [loading, wait] = useState(true)
  useEffect(() => {
    let stale = false
    wait(true)
    fail('')
    set(undefined)
    void load(service.api)
      .then((v) => {
        if (!stale) set(v)
      })
      .catch((e) => {
        if (stale) return
        if (e instanceof Unauthorized && service.signedIn)
          void service.act(async () => {
            throw e
          })
        else fail(
          e instanceof Unauthorized
            ? '登录后查看'
            : e.message || '读取失败',
        )
      })
      .finally(() => {
        if (!stale) wait(false)
      })
    return () => {
      stale = true
    }
  }, [key, version, service.session])
  return { ...service, data, error, loading, reload: () => update((i) => i + 1) }
}
export function Page({
  children,
  source,
}: {
  children: React.ReactNode
  source?: { loading: boolean; error: string; reload: () => void }
}) {
  const { colors: c } = useTheme()
  return (
    <SafeAreaView
      edges={['left', 'right', 'bottom']}
      style={{ flex: 1, backgroundColor: c.background }}
    >
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={s.content}
        refreshControl={
          source ? (
            <RefreshControl
              refreshing={source.loading}
              onRefresh={source.reload}
              tintColor={c.primary}
            />
          ) : undefined
        }
      >
        {!!source?.error && <Label>{source.error}，下拉重试</Label>}
        {children}
      </ScrollView>
    </SafeAreaView>
  )
}
export function Sheet({
  children,
  close,
  title,
  busy,
}: {
  children: React.ReactNode
  close: () => void
  title: string
  busy: boolean
}) {
  const { colors: c } = useTheme()
  return (
    <Modal
      animationType="slide"
      onRequestClose={() => {
        if (!busy) close()
      }}
    >
      <SafeAreaView style={{ flex: 1, backgroundColor: c.background }}>
        <KeyboardAvoidingView
          style={{ flex: 1 }}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <ScrollView
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{
              paddingHorizontal: 18,
              paddingTop: 16,
              paddingBottom: 32,
              gap: 16,
            }}
          >
            <View style={[s.row, { justifyContent: 'space-between' }]}>
              <Text style={{ flex: 1, color: c.text, fontSize: 19, fontWeight: '600' }}>
                {title}
              </Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="取消"
                disabled={busy}
                onPress={close}
                hitSlop={8}
                style={{ paddingHorizontal: 4, paddingVertical: 2, opacity: busy ? 0.4 : 1 }}
              >
                <Text style={{ color: c.primary, fontSize: 16, fontWeight: '600' }}>取消</Text>
              </Pressable>
            </View>
            {children}
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </Modal>
  )
}
export function Label({ children, bold = false }: { children: React.ReactNode; bold?: boolean }) {
  const { colors: c } = useTheme()
  return <Text style={[{ color: c.text }, bold ? s.section : s.small]}>{children}</Text>
}
export function Card({ children, open }: { children: React.ReactNode; open?: () => void }) {
  const { colors: c } = useTheme()
  return (
    <Pressable
      disabled={!open}
      onPress={open}
      style={({ pressed }) => [s.card, { backgroundColor: c.card, opacity: pressed ? 0.65 : 1 }]}
    >
      {children}
    </Pressable>
  )
}
export function Choices({
  items,
  value,
  onChange,
}: {
  items: string[][]
  value: string
  onChange: (v: string) => void
}) {
  const { colors: c } = useTheme()
  return (
    <View style={[s.row, { flexWrap: 'wrap', gap: 8 }]}>
      {items.map(([id, label]) => {
        const active = id === value
        return (
          <Pressable
            key={id}
            accessibilityRole="radio"
            accessibilityState={{ checked: active }}
            onPress={() => onChange(id)}
            style={{
              paddingHorizontal: 12,
              paddingVertical: 8,
              borderRadius: 10,
              borderWidth: 1,
              borderColor: active ? c.primary : c.border,
              backgroundColor: active ? c.primary : 'transparent',
            }}
          >
            <Text
              style={{
                color: active ? c.background : c.text,
                fontSize: 14,
                fontWeight: active ? '600' : '400',
              }}
            >
              {label}
            </Text>
          </Pressable>
        )
      })}
    </View>
  )
}
export function Pager({
  page,
  total,
  set,
}: {
  page: number
  total: number
  set: (n: number) => void
}) {
  return total > 1 ? (
    <View style={[s.row, { justifyContent: 'space-between' }]}>
      <Button label="上一页" plain disabled={page <= 1} onPress={() => set(page - 1)} />
      <Label>
        {page} / {total}
      </Label>
      <Button label="下一页" plain disabled={page >= total} onPress={() => set(page + 1)} />
    </View>
  ) : null
}
export function confirm(title: string, detail: string, action: () => void) {
  Alert.alert(title, detail, [
    { text: '取消', style: 'cancel' },
    { text: '确认', onPress: action },
  ])
}
