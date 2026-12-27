import React, { useState, useEffect, useCallback } from 'react'
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StatusBar,
  Text,
  View,
  useColorScheme,
} from 'react-native'
import { NavigationContainer, DefaultTheme, DarkTheme, useTheme } from '@react-navigation/native'
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context'
import * as Secure from 'expo-secure-store'
import { randomUUID } from 'expo-crypto'
import Storage from '@react-native-async-storage/async-storage'
import { cacheKey, login, logout, server, type Session } from './src/cloud'
import { Button, Field, styles as s } from './src/ui'
import { verify } from './src/verify'
import { Workspace } from './src/Workspace'

const sessionKey = 'feathernest.session'
// 真机通过 adb reverse 映射本机后端，模拟器也可用 10.0.2.2
const local = 'http://127.0.0.1:8000/api/v1'
const emulator = 'http://10.0.2.2:8000/api/v1'
function Login({ done, initial }: { done: (session: Session) => void; initial: string }) {
  const { colors: c } = useTheme()
  const [address, setAddress] = useState(initial)
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function submit(dev = false) {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      const base = server(address, __DEV__)
      if (dev && base !== local && base !== emulator) throw Error('快捷登录仅用于本机开发')
      const device = (await Secure.getItemAsync('feathernest.device')) || randomUUID()
      await Secure.setItemAsync('feathernest.device', device)
      const session = await login(
        base,
        device,
        Platform.OS,
        dev ? undefined : { username: username.trim(), password, ...(await verify(base)) },
      )
      await Secure.setItemAsync(sessionKey, JSON.stringify(session))
      await Storage.setItem('server', base).catch(() => console.warn('[栖羽] 接口地址未保存'))
      done(session)
    } catch (e) {
      setError(e instanceof Error ? e.message : '登录失败')
    } finally {
      setBusy(false)
    }
  }
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: c.background }}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={[s.content, { justifyContent: 'center' }]}
        >
          <Text style={[s.heading, { color: c.text }]}>栖羽</Text>
          <Text style={[s.small, { color: c.text }]}>登录你的个人工作台</Text>
          <Field
            placeholder="服务器地址（HTTPS）"
            accessibilityLabel="服务器地址"
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="url"
            value={address}
            onChangeText={setAddress}
          />
          <Field
            placeholder="用户名"
            autoCapitalize="none"
            autoComplete="username"
            value={username}
            onChangeText={setUsername}
          />
          <Field
            placeholder="密码"
            secureTextEntry
            autoComplete="current-password"
            value={password}
            onChangeText={setPassword}
          />
          {!!error && <Text style={{ color: c.notification }}>{error}</Text>}
          <Button
            label={busy ? '正在连接…' : '登录'}
            disabled={busy || !username.trim() || !password}
            onPress={() => void submit()}
          />
          {__DEV__ && (
            <Button
              plain
              label="本机开发者登录"
              disabled={busy}
              onPress={() => void submit(true)}
            />
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  )
}
export default function App() {
  const [session, setSession] = useState<Session | null>(null)
  const [ready, setReady] = useState(false)
  const [address, setAddress] = useState(__DEV__ ? local : '')
  const [mode, setMode] = useState('跟随系统')
  const system = useColorScheme()
  const dark = mode === '跟随系统' ? system === 'dark' : mode === '深色'
  const theme = dark ? DarkTheme : DefaultTheme
  const colors = {
    ...theme.colors,
    ...(dark
      ? {
          background: '#111917',
          card: '#1d2926',
          text: '#eef5ef',
          primary: '#8cdec0',
          border: '#30403b',
          notification: '#ffa39b',
        }
      : {
          background: '#f3f6f2',
          card: '#ffffff',
          text: '#182e28',
          primary: '#12664f',
          border: '#dfe8e3',
          notification: '#b23731',
        }),
  }
  useEffect(() => {
    async function restore() {
      try {
        const saved = await Storage.multiGet(['server', 'mode'])
        if (saved[0]?.[1]) setAddress(saved[0][1])
        if (saved[1]?.[1]) setMode(saved[1][1])
        const raw = await Secure.getItemAsync(sessionKey)
        if (raw) {
          const user: Session = JSON.parse(raw)
          if (
            user.token &&
            user.id &&
            user.user?.id &&
            Date.parse(user.expires) > Date.now() &&
            server(user.base, __DEV__) === user.base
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
      setAddress(session.base)
      setSession(null)
      await Storage.removeItem(cacheKey(session)).catch(() => console.warn('[栖羽] 清理缓存失败'))
      if (expired) Alert.alert('登录已过期，请重新登录')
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
  return (
    <SafeAreaProvider>
      <StatusBar barStyle={dark ? 'light-content' : 'dark-content'} />
      <NavigationContainer theme={{ ...theme, colors }}>
        {!ready ? (
          <View style={{ flex: 1, justifyContent: 'center', backgroundColor: colors.background }}>
            <ActivityIndicator color={colors.primary} />
          </View>
        ) : session ? (
          <Workspace
            session={session}
            expired={expired}
            signOut={() => void leave(false)}
            mode={mode}
            setMode={(v) => {
              setMode(v)
              void Storage.setItem('mode', v).catch(() => console.warn('[栖羽] 主题未保存'))
            }}
          />
        ) : (
          <Login initial={address} done={setSession} />
        )}
      </NavigationContainer>
    </SafeAreaProvider>
  )
}
