import React, { useEffect, useState } from 'react'
import { BackHandler, Text, View } from 'react-native'
import { useNavigation, useTheme } from '@react-navigation/native'
import { SafeAreaView } from 'react-native-safe-area-context'
import Ionicons from '@expo/vector-icons/Ionicons'
import { useAppearance } from '../appearance'
import { useTabConfig } from '../tabConfig'
import { Card, Label, Page } from '../parts'
import { styles as s } from '../ui'
import { useApiEnvironments } from './apiEnvironments'
import { ThemeSettings } from './ThemeSettings'
import { TabBarSettings } from './TabBarSettings'
import { ApiEnvironmentSettings } from './ApiEnvironmentSettings'

type SettingsScreen = 'main' | 'theme' | 'tabs' | 'api'

type SettingsProps = {
  /** 接口环境切换或当前环境地址变化后通知主程序，用于退出登录。 */
  onEnvironmentChange?: () => void
}

function Entry({
  title,
  detail,
  onPress,
}: {
  title: string
  detail: string
  onPress: () => void
}) {
  const { colors: c } = useTheme()
  return (
    <Card open={onPress}>
      <View style={[s.row, { justifyContent: 'space-between' }]}>
        <View style={{ flex: 1 }}>
          <Text style={{ color: c.text, fontSize: 17, fontWeight: '600' }}>{title}</Text>
          <Label>{detail}</Label>
        </View>
        <Ionicons name="chevron-forward" color={c.primary} size={20} />
      </View>
    </Card>
  )
}

/** 设置主页与主题、底部导航、接口环境三个子页。 */
export function Settings({ onEnvironmentChange }: SettingsProps = {}) {
  const { colors: c } = useTheme()
  const [screen, setScreen] = useState<SettingsScreen>('main')
  const { mode, hue, dark } = useAppearance()
  const { visible } = useTabConfig()
  const { activeEnvironment, ready } = useApiEnvironments()
  const navigation = useNavigation()

  // 子页打开时，系统返回键先回到设置主页。
  useEffect(() => {
    if (screen === 'main') return
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      setScreen('main')
      return true
    })
    return () => subscription.remove()
  }, [screen])

  // 进入子页时隐藏原生 header，避免标题栏返回箭头直接把整个设置页弹掉；
  // 子页自带的返回按钮和系统返回键都会先回到设置主页。
  useEffect(() => {
    navigation.setOptions({ headerShown: screen === 'main' })
  }, [navigation, screen])

  if (screen === 'theme')
    return (
      <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: c.background }}>
        <ThemeSettings onBack={() => setScreen('main')} />
      </SafeAreaView>
    )
  if (screen === 'tabs')
    return (
      <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: c.background }}>
        <TabBarSettings onBack={() => setScreen('main')} />
      </SafeAreaView>
    )
  if (screen === 'api')
    return (
      <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: c.background }}>
        <ApiEnvironmentSettings
          onBack={() => setScreen('main')}
          onEnvironmentChange={onEnvironmentChange}
        />
      </SafeAreaView>
    )

  return (
    <Page>
      <Entry
        title="主题设置"
        detail={
          '明暗模式：' + mode + '（当前' + (dark ? '深色' : '浅色') + '） · 色相 ' + hue + '°'
        }
        onPress={() => setScreen('theme')}
      />
      <Entry
        title="底部导航"
        detail={'当前显示 ' + visible.length + ' 个标签，可调整显示与顺序'}
        onPress={() => setScreen('tabs')}
      />
      <Entry
        title="接口环境"
        detail={ready ? '当前：' + activeEnvironment.name : '正在读取…'}
        onPress={() => setScreen('api')}
      />
      <Text style={[s.small, { color: c.text }]}>
        账号与安全、手机推送等设置可在“我的”中进入。
      </Text>
    </Page>
  )
}
