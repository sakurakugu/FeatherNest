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
import { featureGroups, type Feature } from './features'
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
import { Files } from './Files'
import { FilesProtocols } from './FilesProtocols'
import { MediaManage } from './MediaManage'
import { MusicSettings } from './MusicSettings'
import { AnnouncementsManage } from './AnnouncementsManage'
import { FriendLinksManage } from './FriendLinksManage'
import { SponsorsManage } from './SponsorsManage'
import { CommentsManage } from './CommentsManage'
import { VisitorRecords } from './VisitorRecords'
import { SystemSettings } from './SystemSettings'
import { ScheduledTasks } from './ScheduledTasks'
import { AIManage } from './AIManage'
import { PushManage } from './PushManage'
import { GlobalSearch } from './GlobalSearch'
import { Tools } from './Tools'

type Props = { session: Session; expired: () => void; signOut: () => void }
type Routes = { 主界面: undefined; 模块: { name: Feature } }
type Tabs = Record<AppTabId, undefined>
const Stack = createNativeStackNavigator<Routes>()
const Tab = createBottomTabNavigator<Tabs>()

const OpenContext = createContext<(name: Feature) => void>(() => {})
const SignOutContext = createContext<() => void>(() => {})
const useOpen = () => useContext(OpenContext)

// 旧版所有功能页的入口。首页（公开博客）和各底部标签页也有对应页面。
function Module({ name, open }: { name: Feature; open: (name: Feature) => void }) {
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
    case '公告管理':
      return <AnnouncementsManage />
    case '友链管理':
      return <FriendLinksManage />
    case '赞赏管理':
      return <SponsorsManage />
    case '评论管理':
      return <CommentsManage />
    case '文娱':
      return <MediaManage />
    case '音乐播放器':
      return <MusicSettings />
    case '全站搜索':
      return <GlobalSearch />
    case '文件管理':
      return <Files onOpenProtocols={() => open('文件协议')} />
    case '文件协议':
      return <FilesProtocols />
    case '定时任务':
      return <ScheduledTasks />
    case '访问记录':
      return <VisitorRecords />
    case 'AI 管理':
      return <AIManage />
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
    case '推送管理':
      return <PushManage />
    case '系统设置':
      return <SystemSettings />
    case '工具':
      return <Tools />
    case '设置':
      return <Settings />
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
        {featureGroups.map((group) => (
          <View key={group.title}>
            <Text style={[s.section, { color: c.text }]}>{group.title}</Text>
            <View style={[s.card, { backgroundColor: c.card, gap: 0 }]}>
              {group.items.map((name) => (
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
          </View>
        ))}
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
            {({ route, navigation }) => (
              <Module
                key={route.params.name}
                name={route.params.name}
                open={(next) => navigation.push('模块', { name: next })}
              />
            )}
          </Stack.Screen>
        </Stack.Navigator>
      </SignOutContext.Provider>
    </Access.Provider>
  )
}
