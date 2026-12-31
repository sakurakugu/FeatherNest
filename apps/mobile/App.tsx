import React, { useState, useEffect, useCallback, useMemo } from 'react'
import { ActivityIndicator, Alert, StatusBar, Text, View } from 'react-native'
import { NavigationContainer } from '@react-navigation/native'
import { SafeAreaProvider } from 'react-native-safe-area-context'
import * as Secure from 'expo-secure-store'
import { isLoaded } from 'expo-font'
import Ionicons from '@expo/vector-icons/Ionicons'
import Storage from '@react-native-async-storage/async-storage'
import { cacheKey, logout, request, type Session } from './src/cloud'
import { setSiteAuthor } from './src/siteProfile'
import { apiBase, sessionKey } from './src/config'
import { Button } from './src/ui'
import { Workspace } from './src/Workspace'
import {
  loadAppearance,
  makeNavigationTheme,
  useAppearance,
} from './src/appearance'
import { loadTabConfig } from './src/tabConfig'
import { loadProfileLayout } from './src/profileLayout'

// 图标字体只需在启动时加载一次；加载成功前不渲染图标，避免每个图标各自请求字体并产生未处理的错误。
function useIconFont() {
  const [ready, setReady] = useState(() => isLoaded('ionicons'))
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    if (ready) return
    let active = true
    void Ionicons.loadFont()
      .then(() => {
        if (active) setReady(true)
      })
      .catch((error: unknown) => {
        console.warn('[栖羽] 图标字体加载失败', error)
        if (active) setFailed(true)
      })
    return () => {
      active = false
    }
  }, [ready, attempt])
  const retry = useCallback(() => {
    setFailed(false)
    setAttempt((value) => value + 1)
  }, [])
  return { ready, failed, retry }
}

export default function App() {
  const [session, setSession] = useState<Session | null>(null)
  const [ready, setReady] = useState(false)
  const { hue, dark } = useAppearance()
  const theme = useMemo(() => makeNavigationTheme(dark, hue), [dark, hue])
  const iconFont = useIconFont()
  // 站点作者名由后台公开设置下发，启动时读取并缓存到内存，失败时沿用默认值。
  useEffect(() => {
    let active = true
    void request<{ site_author?: string }>(apiBase, '/system/public-settings')
      .then((data) => {
        if (active) setSiteAuthor(data.site_author)
      })
      .catch(() => console.warn('[栖羽] 站点展示资料读取失败'))
    return () => {
      active = false
    }
  }, [])
  useEffect(() => {
    async function restore() {
      try {
        await Promise.all([loadAppearance(), loadTabConfig(), loadProfileLayout()])
        const raw = await Secure.getItemAsync(sessionKey)
        if (raw) {
          const user: Session = JSON.parse(raw)
          if (
            user.token &&
            user.id &&
            user.user?.id &&
            Date.parse(user.expires) > Date.now() &&
            user.base === apiBase
          )
            setSession(user)
          else {
            await Secure.deleteItemAsync(sessionKey)
            if (user.user?.id) await Storage.removeItem(cacheKey(user))
          }
        }
      } catch {
        console.warn('[栖羽] 本地会话恢复失败')
      } finally {
        setReady(true)
      }
    }
    void restore()
  }, [])
  const leave = useCallback(
    async (expired: boolean) => {
      if (!session) return
      try {
        await Secure.deleteItemAsync(sessionKey)
      } catch {
        Alert.alert('清除本机登录信息失败，请重试')
        return
      }
      setSession(null)
      await Storage.removeItem(cacheKey(session)).catch(() => console.warn('[栖羽] 清理缓存失败'))
      if (expired) Alert.alert('登录已过期', '已切换到游客模式，可在“我的”中重新登录。')
      else
        await logout(session).catch(() =>
          Alert.alert('本机已退出', '云端会话未确认撤销，可在账号安全中检查。'),
        )
    },
    [session],
  )
  const expired = useCallback(() => {
    void leave(true)
  }, [leave])
  const signIn = useCallback(async (next: Session) => {
    await Secure.setItemAsync(sessionKey, JSON.stringify(next))
    setSession(next)
  }, [])
  const fontLoading = !iconFont.ready && !iconFont.failed
  return (
    <SafeAreaProvider>
      <StatusBar barStyle={dark ? 'light-content' : 'dark-content'} />
      <NavigationContainer theme={theme}>
        {!ready || fontLoading ? (
          <View style={{ flex: 1, justifyContent: 'center', backgroundColor: theme.colors.background }}>
            <ActivityIndicator color={theme.colors.primary} />
          </View>
        ) : iconFont.failed ? (
          <View
            style={{
              flex: 1,
              justifyContent: 'center',
              alignItems: 'center',
              padding: 24,
              backgroundColor: theme.colors.background,
            }}
          >
            <Text style={{ color: theme.colors.text, fontSize: 18, fontWeight: '600' }}>
              图标字体加载失败
            </Text>
            <Text
              style={{
                color: theme.colors.text,
                opacity: 0.72,
                textAlign: 'center',
                lineHeight: 21,
                marginTop: 8,
                marginBottom: 20,
              }}
            >
              请检查网络后重试，或重新打开应用。
            </Text>
            <Button label="重新加载" onPress={iconFont.retry} />
          </View>
        ) : (
          <Workspace
            session={session}
            expired={expired}
            signIn={signIn}
            signOut={() => void leave(false)}
          />
        )}
      </NavigationContainer>
    </SafeAreaProvider>
  )
}
