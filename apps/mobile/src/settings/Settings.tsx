import React, { useEffect, useState } from 'react'
import { Alert, AppState, BackHandler, Linking, NativeModules, Pressable, ScrollView, Text, View } from 'react-native'
import { useNavigation, useTheme } from '@react-navigation/native'
import Ionicons from '@expo/vector-icons/Ionicons'
import { useAppearance, withAlpha } from '../appearance'
import { useTabConfig } from '../tabConfig'
import { useService } from '../parts'
import { ThemeSettings } from './ThemeSettings'
import { TabBarSettings } from './TabBarSettings'
import { SystemSettings } from '../SystemSettings'
import { readPushEnabled, setPushEnabled } from '../Devices'
import { Accounts, AccountSessions } from '../Accounts'
import { SettingsCard } from './ui'
import { ToggleSwitch } from '../ToggleSwitch'
import { MusicSettings } from '../MusicSettings'
import { useProfileLayout } from '../profileLayout'

type SettingsScreen =
  | 'main'
  | 'theme'
  | 'tabs'
  | 'music'
  | 'account'
  | 'accountSessions'
  | 'general'
  | 'ssg'
  | 'auth'
  | 'backup'

type RowProps = {
  title: string
  icon: string
  last?: boolean
  onPress: () => void
}

/** 与「我的」页分组入口一致的小行样式。 */
function SettingsRow({ title, icon, last = false, onPress }: RowProps) {
  const { colors: c, dark } = useTheme()
  const { hue } = useAppearance()
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      onPress={onPress}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        paddingHorizontal: 16,
        paddingVertical: 13,
        backgroundColor: pressed
          ? dark
            ? 'rgba(255,255,255,0.05)'
            : 'rgba(0,0,0,0.03)'
          : 'transparent',
        borderBottomWidth: last ? 0 : 1,
        borderBottomColor: dark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.07)',
      })}
    >
      <Ionicons name={icon as never} color={c.primary} size={19} />
      <Text style={{ flex: 1, color: c.text, fontSize: 16, fontWeight: '600' }}>{title}</Text>
      <Ionicons
        name="chevron-forward"
        color={withAlpha(hue, dark ? 15 : 25, dark ? 92 : 12, 0.45)}
        size={18}
      />
    </Pressable>
  )
}


/** 「我的」页布局：开启后在列表模式与类似哔哩哔哩的图标模式间切换。 */
function ProfileLayoutSwitch() {
  const { colors: c, dark } = useTheme()
  const { iconMode, setMode } = useProfileLayout()
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        paddingHorizontal: 16,
        paddingVertical: 13,
        borderBottomWidth: 1,
        borderBottomColor: dark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.07)',
      }}
    >
      <Ionicons
        name={iconMode ? 'grid-outline' : 'list-outline'}
        color={c.primary}
        size={19}
      />
      <Text style={{ flex: 1, color: c.text, fontSize: 16, fontWeight: '600' }}>
        「我的」页图标模式
      </Text>
      <ToggleSwitch
        label="「我的」页图标模式"
        value={iconMode}
        onValueChange={(next) => setMode(next ? 'icon' : 'list')}
      />
    </View>
  )
}

/** 消息推送：主页上直接一个开关，开启前检查系统通知权限。 */
function PushSwitch({
  signedIn,
  requireLogin,
}: {
  signedIn: boolean
  requireLogin: () => void
}) {
  const { colors: c, dark } = useTheme()
  const { session, act, busy } = useService()
  const [enabled, setEnabled] = useState(false)
  const enabledRef = React.useRef(false)
  enabledRef.current = enabled

  // 回到前台时重新同步：用户可能刚在系统通知设置里开启或关闭了权限。
  useEffect(() => {
    if (!signedIn) {
      setEnabled(false)
      return
    }
    let active = true
    async function sync() {
      const on = await readPushEnabled(session)
      if (!active) return
      if (!on) {
        setEnabled(false)
        return
      }
      const granted = NativeModules.NestPhone?.notificationPermission
        ? await NativeModules.NestPhone.notificationPermission().catch(() => true)
        : true
      if (active) setEnabled(granted === true)
    }
    void sync().catch(() => undefined)
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') void sync().catch(() => undefined)
    })
    return () => {
      active = false
      subscription.remove()
    }
  }, [signedIn, session])

  function toggle(next: boolean) {
    if (!signedIn) {
      requireLogin()
      return
    }
    void act(async () => {
      const ok = await setPushEnabled(session, next)
      if (next && !ok) {
        Alert.alert('需要通知权限', '请在系统设置中允许栖羽发送通知后再开启。', [
          { text: '取消', style: 'cancel' },
          {
            text: '去通知设置',
            onPress: () =>
              void (NativeModules.NestPhone?.notificationSettings
                ? NativeModules.NestPhone.notificationSettings()
                : Linking.openSettings()
              ).catch(() => undefined),
          },
        ])
        return
      }
      setEnabled(next)
    })
  }

  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        paddingHorizontal: 16,
        paddingVertical: 13,
        borderBottomWidth: 1,
        borderBottomColor: dark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.07)',
      }}
    >
      <Ionicons name="notifications-outline" color={c.primary} size={19} />
      <Text style={{ flex: 1, color: c.text, fontSize: 16, fontWeight: '600' }}>消息推送</Text>
      <ToggleSwitch label="消息推送" value={enabled} disabled={busy} onValueChange={toggle} />
    </View>
  )
}

/** 设置主页与各二级页面，统一采用「我的」页同款分组卡片样式。 */
export function Settings() {
  const { signedIn, requireLogin } = useService()
  const { colors: c } = useTheme()
  const [screen, setScreen] = useState<SettingsScreen>('main')
  const navigation = useNavigation()

  // 二级页沿用原生标题栏的返回按钮，标题随页面变化；返回时先回到设置主页。
  const subTitle: Record<SettingsScreen, string> = {
    main: '设置',
    theme: '主题设置',
    tabs: '底部导航',
    music: '音乐播放器',
    account: '账号与安全',
    accountSessions: '登录会话',
    general: '全站与展示',
    ssg: '静态生成',
    auth: '认证与登录',
    backup: '数据备份',
  }

  useEffect(() => {
    navigation.setOptions({ headerShown: true, title: subTitle[screen] })
  }, [navigation, screen])

  useEffect(() => {
    const unsubscribe = navigation.addListener('beforeRemove', (event: any) => {
      if (screen === 'main') return
      event.preventDefault()
      setScreen(screen === 'accountSessions' ? 'account' : 'main')
    })
    return unsubscribe
  }, [navigation, screen])

  useEffect(() => {
    if (screen === 'main') return
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      setScreen(screen === 'accountSessions' ? 'account' : 'main')
      return true
    })
    return () => subscription.remove()
  }, [screen])

  if (screen !== 'main') {
    let content: React.ReactNode = null
    if (screen === 'theme') content = <ThemeSettings />
    else if (screen === 'tabs') content = <TabBarSettings />
    else if (screen === 'music') content = <MusicSettings />
    else if (screen === 'account') content = <Accounts onOpenSessions={() => setScreen('accountSessions')} />
    else if (screen === 'accountSessions') content = <AccountSessions />
    else if (screen === 'general') content = <SystemSettings section="general" />
    else if (screen === 'ssg') content = <SystemSettings section="ssg" />
    else if (screen === 'auth') content = <SystemSettings section="auth" />
    else if (screen === 'backup') content = <SystemSettings section="backup" />
    return <View style={{ flex: 1, backgroundColor: c.background }}>{content}</View>
  }

  return (
    <View style={{ flex: 1, backgroundColor: c.background }}>
      <ScrollView contentContainerStyle={{ paddingHorizontal: 18, paddingTop: 16, paddingBottom: 28 }}>
        <Text style={{ color: c.text, fontSize: 19, fontWeight: '600', marginBottom: 10 }}>
          外观与界面
        </Text>
        <SettingsCard padded={false}>
          <SettingsRow
            title="主题设置"
            icon="color-palette-outline"
            onPress={() => setScreen('theme')}
          />
          <ProfileLayoutSwitch />
          <SettingsRow
            title="底部导航"
            icon="navigate-outline"
            last
            onPress={() => setScreen('tabs')}
          />
        </SettingsCard>

        <Text style={{ color: c.text, fontSize: 19, fontWeight: '600', marginTop: 16, marginBottom: 10 }}>
          提醒与账号
        </Text>
        <SettingsCard padded={false}>
          {signedIn && (
            <SettingsRow
              title="音乐播放器"
              icon="musical-notes-outline"
              onPress={() => setScreen('music')}
            />
          )}
          <PushSwitch signedIn={signedIn} requireLogin={requireLogin} />
          <SettingsRow
            title="账号与安全"
            icon="shield-checkmark-outline"
            last
            onPress={() => setScreen('account')}
          />
        </SettingsCard>

        {signedIn && (
          <>
            <Text
              style={{
                color: c.text,
                fontSize: 19,
                fontWeight: '600',
                marginTop: 16,
                marginBottom: 10,
              }}
            >
              系统管理
            </Text>
            <SettingsCard padded={false}>
              <SettingsRow
                title="全站与展示"
                icon="options-outline"
                onPress={() => setScreen('general')}
              />
              <SettingsRow
                title="静态生成"
                icon="time-outline"
                onPress={() => setScreen('ssg')}
              />
              <SettingsRow
                title="数据备份"
                icon="archive-outline"
                onPress={() => setScreen('backup')}
              />
              <SettingsRow
                title="认证与登录"
                icon="key-outline"
                last
                onPress={() => setScreen('auth')}
              />
            </SettingsCard>
          </>
        )}
      </ScrollView>
    </View>
  )
}
