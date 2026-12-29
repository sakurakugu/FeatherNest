import React, { useState } from 'react'
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  Text,
} from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { useTheme } from '@react-navigation/native'
import Ionicons from '@expo/vector-icons/Ionicons'
import * as Secure from 'expo-secure-store'
import { randomUUID } from 'expo-crypto'
import { login, type Session } from './cloud'
import { apiBase } from './config'
import { verify } from './verify'
import { Button, Field, styles as s } from './ui'

type Props = {
  done: (session: Session) => void | Promise<void>
  onClose?: () => void
}

/** 登录页，可作为游客模式下的可关闭弹层，也可单独作为全屏页面使用。 */
export function Login({ done, onClose }: Props) {
  const { colors: c } = useTheme()
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function submit(dev = false) {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      if (dev && !__DEV__) throw Error('快捷登录仅用于开发版')
      const base = apiBase
      const device = (await Secure.getItemAsync('feathernest.device')) || randomUUID()
      await Secure.setItemAsync('feathernest.device', device)
      const session = await login(
        base,
        device,
        Platform.OS,
        dev ? undefined : { username: username.trim(), password, ...(await verify(base)) },
      )
      await done(session)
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
          {!!onClose && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="关闭登录，先以游客身份浏览"
              hitSlop={10}
              onPress={onClose}
              style={({ pressed }) => ({
                alignSelf: 'flex-start',
                flexDirection: 'row',
                alignItems: 'center',
                gap: 4,
                paddingVertical: 8,
                paddingRight: 12,
                opacity: pressed ? 0.55 : 1,
              })}
            >
              <Ionicons name="chevron-back" color={c.primary} size={20} />
              <Text style={{ color: c.primary, fontSize: 16, fontWeight: '600' }}>先逛逛</Text>
            </Pressable>
          )}
          <Text style={[s.heading, { color: c.text }]}>栖羽</Text>
          <Text style={[s.small, { color: c.text }]}>登录你的个人工作台</Text>
          <Text selectable style={[s.small, { color: c.text }]}>
            接口：{apiBase}
          </Text>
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

/** 游客模式下从“我的”页登录时使用的可关闭全屏弹层。 */
export function LoginModal({
  visible,
  close,
  done,
}: {
  visible: boolean
  close: () => void
  done: (session: Session) => void | Promise<void>
}) {
  return (
    <Modal visible={visible} animationType="slide" onRequestClose={close}>
      <Login done={done} onClose={close} />
    </Modal>
  )
}
