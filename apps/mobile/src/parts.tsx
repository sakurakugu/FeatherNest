import React, { useEffect, useMemo, useState, useRef, createContext, useContext } from 'react'
import {
  Alert,
  View,
  Text,
  Pressable,
  ScrollView,
  RefreshControl,
  Platform,
  Modal,
  Animated,
  Easing,
  StyleSheet,
  PanResponder,
  Keyboard,
  useWindowDimensions,
} from 'react-native'
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context'
import { useTheme } from '@react-navigation/native'
import Ionicons from '@expo/vector-icons/Ionicons'
import { Unauthorized, type Session } from './cloud'
import { client } from './features'
import { Button, styles as s } from './ui'
import { SelectionMenu, type SelectionMenuProps } from './selection'
import { useLoadErrorToast } from './toast'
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
  selection,
}: {
  selection?: SelectionMenuProps
  children: React.ReactNode
  source?: { loading: boolean; error: string; reload: () => void }
}) {
  const insets = useSafeAreaInsets()
  const [menuHeight, setMenuHeight] = useState(0)
  const { colors: c } = useTheme()
  useLoadErrorToast(source?.error)
  return (
    <SafeAreaView
      edges={['left', 'right', 'bottom']}
      style={{ flex: 1, backgroundColor: c.background }}
    >
      <ScrollView
        maintainVisibleContentPosition={selection ? { minIndexForVisible: 0 } : undefined}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[s.content, !!selection?.count && { paddingBottom: menuHeight + 28 }]}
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
        {children}
      </ScrollView>
      {!!selection?.count && (
        <SelectionMenu menu={selection} bottom={insets.bottom} onHeight={setMenuHeight} />
      )}
    </SafeAreaView>
  )
}
export function Sheet({
  children,
  close,
  title,
  busy,
  action,
  selection,
}: {
  children: React.ReactNode
  selection?: SelectionMenuProps
  close: () => void
  title: string
  busy: boolean
  action?: { label: string; onPress: () => void; disabled?: boolean }
}) {
  const { colors: c } = useTheme()
  const { height } = useWindowDimensions()
  const translateY = useRef(new Animated.Value(height)).current
  const backdrop = useRef(new Animated.Value(0)).current
  const closing = useRef(false)
  const dragStart = useRef(0)
  const heightRef = useRef(height)
  heightRef.current = height
  const busyRef = useRef(busy)
  busyRef.current = busy
  const closeRef = useRef(close)
  closeRef.current = close
  const insets = useSafeAreaInsets()
  const [keyboardHeight, setKeyboardHeight] = useState(0)
  const [headerHeight, setHeaderHeight] = useState(0)
  const [menuHeight, setMenuHeight] = useState(0)
  useEffect(() => {
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow'
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide'
    const showSub = Keyboard.addListener(showEvent, (event) => {
      setKeyboardHeight(Math.max(0, event.endCoordinates.height))
    })
    const hideSub = Keyboard.addListener(hideEvent, () => setKeyboardHeight(0))
    return () => {
      showSub.remove()
      hideSub.remove()
    }
  }, [])
  const bottomInset = keyboardHeight > 0 ? 0 : insets.bottom
  const maxPanelHeight = Math.max(
    180,
    Math.min(height * 0.88, height - keyboardHeight - 24),
  )
  const contentMaxHeight = Math.max(120, maxPanelHeight - headerHeight - bottomInset)
  // 关闭时先播放下滑动画，结束后再通知父级卸载
  function dismiss() {
    if (busyRef.current || closing.current) return
    closing.current = true
    Keyboard.dismiss()
    Animated.parallel([
      Animated.timing(translateY, {
        toValue: heightRef.current,
        duration: 220,
        easing: Easing.in(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(backdrop, {
        toValue: 0,
        duration: 200,
        useNativeDriver: true,
      }),
    ]).start(({ finished }) => {
      if (finished) closeRef.current()
    })
  }
  const dismissRef = useRef(dismiss)
  dismissRef.current = dismiss
  useEffect(() => {
    Animated.parallel([
      Animated.timing(translateY, {
        toValue: 0,
        duration: 260,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(backdrop, { toValue: 1, duration: 220, useNativeDriver: true }),
    ]).start()
  }, [translateY, backdrop])
  // 顶部把手支持手势拖动：向下拖过关即关闭，向上拖有阻尼回弹
  const pan = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => !busyRef.current && !closing.current,
      onMoveShouldSetPanResponder: (_, g) =>
        !busyRef.current && !closing.current && Math.abs(g.dy) > 2,
      onPanResponderGrant: () => {
        translateY.stopAnimation((v) => {
          dragStart.current = v
        })
        backdrop.stopAnimation()
      },
      onPanResponderMove: (_, g) => {
        let next = dragStart.current + g.dy
        if (next < 0) next = Math.max(next * 0.18, -28)
        translateY.setValue(next)
        const ratio = Math.max(0, Math.min(1, next / (heightRef.current * 0.7)))
        backdrop.setValue(1 - ratio * 0.85)
      },
      onPanResponderRelease: (_, g) => {
        if (g.dy > 110 || g.vy > 0.8) {
          dismissRef.current()
          return
        }
        Animated.parallel([
          Animated.spring(translateY, {
            toValue: 0,
            useNativeDriver: true,
            bounciness: 4,
            speed: 16,
          }),
          Animated.timing(backdrop, { toValue: 1, duration: 160, useNativeDriver: true }),
        ]).start()
      },
      onPanResponderTerminate: () => {
        Animated.parallel([
          Animated.spring(translateY, {
            toValue: 0,
            useNativeDriver: true,
            bounciness: 4,
            speed: 16,
          }),
          Animated.timing(backdrop, { toValue: 1, duration: 160, useNativeDriver: true }),
        ]).start()
      },
      onPanResponderTerminationRequest: () => false,
    }),
  ).current
  return (
    <Modal
      transparent
      statusBarTranslucent
      animationType="none"
      onRequestClose={() => dismissRef.current()}
    >
      <View style={{ flex: 1 }}>
        <Animated.View style={[StyleSheet.absoluteFill, { opacity: backdrop }]}>
          <Pressable
            accessible={false}
            onPress={() => dismissRef.current()}
            style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(0, 0, 0, 0.42)' }]}
          />
        </Animated.View>
        <View
          style={{
            flex: 1,
            justifyContent: 'flex-end',
            paddingBottom: keyboardHeight,
          }}
        >
          <Animated.View
            style={{
              width: '100%',
              maxHeight: maxPanelHeight,
              borderRadius: 22,
              backgroundColor: c.background,
              shadowColor: '#000',
              shadowOpacity: 0.18,
              shadowRadius: 16,
              shadowOffset: { width: 0, height: -4 },
              elevation: 16,
              transform: [{ translateY }],
            }}
          >
            <View
              style={{
                backgroundColor: c.background,
                borderTopLeftRadius: 22,
                borderTopRightRadius: 22,
                overflow: 'hidden',
                paddingBottom: bottomInset,
              }}
            >
              {/* 固定头部：把手和标题不随内容滚动 */}
              <View
                onLayout={(event) => {
                  const next = event.nativeEvent.layout.height
                  setHeaderHeight((prev) => (Math.abs(prev - next) > 0.5 ? next : prev))
                }}
              >
                <View
                  {...pan.panHandlers}
                  style={{ alignItems: 'center', justifyContent: 'center', paddingVertical: 10 }}
                >
                  <View
                    style={{
                      width: 38,
                      height: 5,
                      borderRadius: 3,
                      backgroundColor: c.border,
                    }}
                  />
                </View>
                <View
                  style={{
                    height: 1,
                    backgroundColor: c.border,
                  }}
                />
                <View
                  style={[
                    s.row,
                    {
                      justifyContent: 'space-between',
                      paddingHorizontal: 18,
                      paddingTop: 12,
                      paddingBottom: 10,
                    },
                  ]}
                >
                  <Text style={{ flex: 1, color: c.text, fontSize: 19, fontWeight: '600' }}>
                    {title}
                  </Text>
                  {action ? (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={action.label}
                      disabled={action.disabled ?? busy}
                      onPress={action.onPress}
                      hitSlop={8}
                      style={{
                        paddingHorizontal: 4,
                        paddingVertical: 2,
                        opacity: (action.disabled ?? busy) ? 0.4 : 1,
                      }}
                    >
                      <Text style={{ color: c.primary, fontSize: 16, fontWeight: '600' }}>
                        {action.label}
                      </Text>
                    </Pressable>
                  ) : (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="关闭"
                      disabled={busy}
                      onPress={() => dismissRef.current()}
                      hitSlop={8}
                      style={{ paddingHorizontal: 4, paddingVertical: 2, opacity: busy ? 0.4 : 1 }}
                    >
                      <Ionicons name="close" size={22} color={c.text} />
                    </Pressable>
                  )}
                </View>
              </View>
              <ScrollView
                style={{ maxHeight: contentMaxHeight }}
                maintainVisibleContentPosition={selection ? { minIndexForVisible: 0 } : undefined}
                keyboardShouldPersistTaps="handled"
                keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
                contentContainerStyle={{
                  paddingHorizontal: 18,
                  paddingTop: 16,
                  paddingBottom: selection?.count ? menuHeight + 28 : 40,
                  gap: 16,
                }}
              >
                {children}
              </ScrollView>
              {!!selection?.count && (
                <SelectionMenu menu={selection} bottom={bottomInset} onHeight={setMenuHeight} />
              )}
            </View>
          </Animated.View>
        </View>
      </View>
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
