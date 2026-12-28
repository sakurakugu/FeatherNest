import React, { createContext, useContext } from 'react'
import { Alert, Pressable, ScrollView, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { useTheme } from '@react-navigation/native'
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs'
import { createNativeStackNavigator } from '@react-navigation/native-stack'
import Ionicons from '@expo/vector-icons/Ionicons'
import type { Session } from './cloud'
import { Access, useService } from './parts'
import { Button, styles as s } from './ui'
import { modules, type Feature } from './features'
import { APP_TAB_DEFINITION_MAP, useTabConfig, type AppTabId } from './tabConfig'
import { Blog } from './blog'
import { Todos } from './Todos'
import { Moments } from './Moments'
import { Materials } from './Materials'
import { Articles } from './Articles'
import { Bills } from './Bills'
import { Stats } from './Stats'
import { Accounts } from './Accounts'
import { Usage } from './Usage'
import { BlogManage } from './BlogManage'
import { Settings } from './settings/Settings'
import { Notifications, Scan, usePush } from './Devices'

type Props = { session: Session; expired: () => void; signOut: () => void }
type Routes = { 主界面: undefined; 模块: { name: Feature } }
type Tabs = Record<AppTabId, undefined>
const Stack = createNativeStackNavigator<Routes>()
const Tab = createBottomTabNavigator<Tabs>()

const OpenContext = createContext<(name: Feature) => void>(() => {})
const SignOutContext = createContext<() => void>(() => {})
const useOpen = () => useContext(OpenContext)

// 旧版所有功能页的入口。首页（公开博客）和各底部标签页也有对应页面。
function Module({ name }: { name: Feature }) {
  const signOut = useContext(SignOutContext)
  switch (name) {
    case '博客':
      return <Blog />
    case '待办':
      return <Todos />
    case '动态':
      return <Moments />
    case '文章':
      return <Articles />
    case '资料库':
      return <Materials />
    case '账单':
      return <Bills />
    case '博客管理':
      return <BlogManage />
    case '数据统计':
      return <Stats />
    case '账号与安全':
      return <Accounts />
    case '扫码登录':
      return <Scan />
    case '手机使用':
      return <Usage />
    case '消息推送':
      return <Notifications />
    case '设置':
      return <Settings onEnvironmentChange={signOut} />
  }
}

// 标签页没有导航标题栏，由外层统一补上状态栏安全区，避免大标题被状态栏压住。
function withTopSafeArea(Component: React.ComponentType) {
  return function TabScreen() {
    const { colors: c } = useTheme()
    return (
      <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: c.background }}>
        <Component />
      </SafeAreaView>
    )
  }
}

const tabComponents: Record<AppTabId, React.ComponentType> = {
  home: withTopSafeArea(Blog),
  todos: withTopSafeArea(Todos),
  moments: withTopSafeArea(Moments),
  articles: withTopSafeArea(Articles),
  materials: withTopSafeArea(Materials),
  bills: withTopSafeArea(Bills),
  profile: withTopSafeArea(Profile),
}

// 底部导航完全由旧版的标签栏设置决定：可见 3~5 个，可以排序，“我的”必选。
function Tabs() {
  const { visible } = useTabConfig()
  return (
    <Tab.Navigator
      screenOptions={({ route }) => {
        const def = APP_TAB_DEFINITION_MAP.get(route.name as AppTabId)
        return {
          headerShown: false,
          tabBarHideOnKeyboard: true,
          tabBarIcon: ({ color, size }) => (
            <Ionicons name={(def?.icon ?? 'ellipse-outline') as never} color={color} size={size} />
          ),
        }
      }}
    >
      {visible.map((id) => (
        <Tab.Screen
          key={id}
          name={id}
          component={tabComponents[id]}
          options={{ title: APP_TAB_DEFINITION_MAP.get(id)?.label ?? id }}
        />
      ))}
    </Tab.Navigator>
  )
}

function Profile() {
  const { colors: c } = useTheme()
  const { session } = useService()
  const open = useOpen()
  const signOut = useContext(SignOutContext)
  return (
    <View style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={s.content}>
        <Text style={[s.heading, { color: c.text }]}>我的</Text>
        <View style={[s.card, { backgroundColor: c.card }]}>
          <Ionicons name="person-circle-outline" color={c.primary} size={48} />
          <Text style={[s.section, { color: c.text }]}>{session.user.username}</Text>
          <Text selectable style={[s.small, { color: c.text }]}>
            {session.base}
          </Text>
        </View>
        <Button label="设置" onPress={() => open('设置')} />
        <Text style={[s.section, { color: c.text }]}>功能页面</Text>
        <View style={[s.card, { backgroundColor: c.card, gap: 0 }]}>
          {modules
            .filter((name) => name !== '设置')
            .map((name) => (
              <Pressable
                key={name}
                onPress={() => open(name)}
                style={({ pressed }) => [
                  s.row,
                  {
                    minHeight: 52,
                    opacity: pressed ? 0.6 : 1,
                    justifyContent: 'space-between',
                  },
                ]}
              >
                <Text style={{ fontSize: 16, color: c.text }}>{name}</Text>
                <Ionicons color={c.primary} name="chevron-forward" size={18} />
              </Pressable>
            ))}
        </View>
        <Button
          plain
          label="退出登录"
          onPress={() =>
            Alert.alert('退出登录？', '将清除此设备的待办缓存。', [
              { text: '取消' },
              { text: '退出', style: 'destructive', onPress: signOut },
            ])
          }
        />
      </ScrollView>
    </View>
  )
}

export function Workspace(props: Props) {
  usePush(props.session)
  return (
    <Access.Provider value={props}>
      <SignOutContext.Provider value={props.signOut}>
        <Stack.Navigator screenOptions={{ headerShown: false }}>
          <Stack.Screen name="主界面">
            {({ navigation }) => (
              <OpenContext.Provider
                value={(name) => navigation.navigate('模块', { name })}
              >
                <Tabs />
              </OpenContext.Provider>
            )}
          </Stack.Screen>
          <Stack.Screen
            name="模块"
            options={({ route }) => ({
              headerShown: true,
              title: route.params.name,
              headerBackTitle: '返回',
            })}
          >
            {({ route }) => <Module key={route.params.name} name={route.params.name} />}
          </Stack.Screen>
        </Stack.Navigator>
      </SignOutContext.Provider>
    </Access.Provider>
  )
}
