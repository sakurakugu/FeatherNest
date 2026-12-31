import Ionicons from '@expo/vector-icons/Ionicons'
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs'
import { useIsFocused, useTheme } from '@react-navigation/native'
import { createNativeStackNavigator } from '@react-navigation/native-stack'
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { Alert, Image, Pressable, RefreshControl, ScrollView, Text, View, type ScrollViewInstance } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { Accounts } from './Accounts'
import { AIManage } from './AIManage'
import { AnnouncementsManage } from './AnnouncementsManage'
import { useAppearance, withAlpha } from './appearance'
import { Articles } from './Articles'
import { Bills } from './Bills'
import { Blog } from './blog'
import { BlogManage } from './BlogManage'
import { Unauthorized, type Session } from './cloud'
import { CommentsManage } from './CommentsManage'
import { apiBase, defaultAvatarUrl } from './config'
import { useSiteAuthor } from './useSiteAuthor'
import { usePush, useScanLogin } from './Devices'
import { featureGroups, type Feature } from './features'
import { Files } from './Files'
import { FilesProtocols } from './FilesProtocols'
import { FriendLinksManage } from './FriendLinksManage'
import { LoginModal } from './Login'
import { Materials } from './Materials'
import { MediaManage } from './MediaManage'
import { Moments } from './Moments'
import { MusicSettings } from './MusicSettings'
import { Access, useService } from './parts'
import { useProfileLayout } from './profileLayout'
import { PushManage } from './PushManage'
import { ScheduledTasks } from './ScheduledTasks'
import { Settings } from './settings/Settings'
import { SponsorsManage } from './SponsorsManage'
import { Stats } from './Stats'
import { SystemSettings } from './SystemSettings'
import { APP_TAB_DEFINITION_MAP, useTabConfig, type AppTabId } from './tabConfig'
import { Todos } from './Todos'
import { Tools } from './Tools'
import { Button } from './ui'
import { Usage } from './Usage'
import { VisitorRecords } from './VisitorRecords'


type Props = {
  session: Session | null
  expired: () => void
  signIn: (session: Session) => void | Promise<void>
  signOut: () => void
}
type Routes = { 主界面: undefined; 模块: { name: Feature } }
type Tabs = Record<AppTabId, undefined>
const Stack = createNativeStackNavigator<Routes>()
const Tab = createBottomTabNavigator<Tabs>()

const OpenContext = createContext<(name: Feature) => void>(() => {})
const SignOutContext = createContext<() => void>(() => {})
const useOpen = () => useContext(OpenContext)

// 功能入口图标与「我的」页分组列表使用同一套 Ionicons。
const FEATURE_ICONS: Record<Feature, string> = {
  博客: 'reader-outline',
  待办: 'checkmark-circle-outline',
  动态: 'chatbubble-ellipses-outline',
  文章: 'document-text-outline',
  资料库: 'albums-outline',
  账单: 'card-outline',
  博客管理: 'document-text-outline',
  公告管理: 'megaphone-outline',
  友链管理: 'link-outline',
  赞赏管理: 'gift-outline',
  评论管理: 'chatbox-ellipses-outline',
  文娱: 'film-outline',
  音乐播放器: 'musical-notes-outline',
  文件管理: 'folder-open-outline',
  文件协议: 'git-network-outline',
  定时任务: 'time-outline',
  访问记录: 'eye-outline',
  'AI 管理': 'sparkles-outline',
  数据统计: 'stats-chart-outline',
  '账号与安全': 'shield-checkmark-outline',
  手机使用: 'phone-portrait-outline',
  推送管理: 'paper-plane-outline',
  系统设置: 'options-outline',
  工具: 'build-outline',
  设置: 'settings-outline',
}

// 旧版所有功能页的入口。首页（公开博客）和各底部标签页也有对应页面。
function Module({ name, open }: { name: Feature; open: (name: Feature) => void }) {
  switch (name) {
    case '博客':
      return <Blog />
    case '待办':
      return <Todos inStack />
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
    case '手机使用':
      return <Usage />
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

function isPublicFeature(name: Feature) {
  return name === '博客' || name === '设置'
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

// 底部导航完全由标签栏设置决定：可见 3~5 个，可以排序，“我的”必选。
function Tabs() {
  const { colors: c } = useTheme()
  const { visible } = useTabConfig()
  const { signedIn, requireLogin } = useService()
  return (
    <Tab.Navigator
      screenOptions={({ route }) => {
        const def = APP_TAB_DEFINITION_MAP.get(route.name as AppTabId)
        return {
          headerShown: false,
          tabBarHideOnKeyboard: true,
          tabBarActiveTintColor: c.primary,
          tabBarInactiveTintColor: c.text,
          tabBarStyle: {
            backgroundColor: c.card,
            borderTopColor: c.border,
          },
          // 让文字距底部的间距与图标距顶部的间距一致
          tabBarLabelStyle: {
            marginTop: -4,
          },
          tabBarIcon: ({ color, size }) => (
            <Ionicons name={(def?.icon ?? 'ellipse-outline') as never} color={color} size={size} />
          ),
        }
      }}
      screenListeners={({ route }) => ({
        tabPress: (event) => {
          if (!signedIn && route.name !== 'home' && route.name !== 'profile') {
            event.preventDefault()
            requireLogin()
          }
        },
      })}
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

/** 扫码图标：四角取景框中间加一条横线。 */
function ScanIcon({ color, size }: { color: string; size: number }) {
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Ionicons name="scan-outline" color={color} size={size} />
      <View
        style={{
          position: 'absolute',
          width: size * 0.55,
          height: Math.max(1, size * 0.06),
          borderRadius: 2,
          backgroundColor: color,
        }}
      />
    </View>
  )
}

/** 「我的」页右上角的小方形图标按钮。 */
function TopButton({
  icon,
  label,
  onPress,
}: {
  icon: string
  label: string
  onPress: () => void
}) {
  const { colors: c, dark } = useTheme()
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={6}
      onPress={onPress}
      style={({ pressed }) => ({
        width: 42,
        height: 42,
        alignItems: 'center',
        justifyContent: 'center',
        borderRadius: 14,
        backgroundColor: dark ? 'rgba(255,255,255,0.06)' : 'rgba(255,255,255,0.78)',
        borderWidth: 1,
        borderColor: dark ? c.border : 'rgba(0,0,0,0.06)',
        opacity: pressed ? 0.55 : 1,
      })}
    >
      {icon === 'scan-outline' ? (
        <ScanIcon color={c.primary} size={20} />
      ) : (
        <Ionicons name={icon as never} color={c.primary} size={20} />
      )}
    </Pressable>
  )
}

/** 「我的」页分组入口列表。 */
function EntryRow({
  title,
  icon,
  onPress,
  last = false,
}: {
  title: string
  icon: string
  onPress: () => void
  last?: boolean
}) {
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
      {icon === 'scan-outline' ? (
        <ScanIcon color={c.primary} size={19} />
      ) : (
        <Ionicons name={icon as never} color={c.primary} size={19} />
      )}
      <Text style={{ flex: 1, color: c.text, fontSize: 16, fontWeight: '600' }}>{title}</Text>
      <Ionicons name="chevron-forward" color={withAlpha(hue, dark ? 15 : 25, dark ? 92 : 12, 0.45)} size={18} />
    </Pressable>
  )
}

/** 图标模式下的单个入口：上方图标、下方文字，四列排布，样式参考哔哩哔哩「我的」页。 */
function EntryGridItem({
  title,
  icon,
  onPress,
}: {
  title: string
  icon: string
  onPress: () => void
}) {
  const { colors: c } = useTheme()
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      onPress={onPress}
      style={({ pressed }) => ({
        width: '25%',
        alignItems: 'center',
        paddingVertical: 10,
        paddingHorizontal: 4,
        gap: 8,
        opacity: pressed ? 0.55 : 1,
      })}
    >
      <Ionicons name={icon as never} color={c.primary} size={28} />
      <Text
        numberOfLines={1}
        style={{ color: c.text, fontSize: 13, fontWeight: '400', textAlign: 'center' }}
      >
        {title}
      </Text>
    </Pressable>
  )
}

function EntryCard({ children }: { children: React.ReactNode }) {
  const { colors: c, dark } = useTheme()
  return (
    <View
      style={{
        borderRadius: 16,
        overflow: 'hidden',
        backgroundColor: c.card,
        borderWidth: 1,
        borderColor: dark ? c.border : 'rgba(0,0,0,0.05)',
      }}
    >
      {children}
    </View>
  )
}

function ProfileStat({ value, label, divider }: { value: number; label: string; divider?: boolean }) {
  const { colors: c, dark } = useTheme()
  return (
    <View
      style={{
        flex: 1,
        alignItems: 'center',
        gap: 0,
        paddingVertical: 0,
        borderLeftWidth: divider ? 1 : 0,
        borderLeftColor: dark ? c.border : 'rgba(0,0,0,0.08)',
      }}
    >
      <Text style={{ color: c.text, fontSize: 17, fontWeight: '700', lineHeight: 20 }}>{value}</Text>
      <Text style={{ color: c.text, fontSize: 12, opacity: 0.55, lineHeight: 15 }}>{label}</Text>
    </View>
  )
}

/** 登录用户的文章、动态、待办数量，进入「我的」页或下拉时刷新。 */
function ProfileStats({ refreshSignal }: { refreshSignal: number }) {
  const { api, session, signedIn } = useService()
  const access = useContext(Access)!
  const focused = useIsFocused()
  const [loading, setLoading] = useState(false)
  const [counts, setCounts] = useState({ articles: 0, moments: 0 })
  const [todoCount, setTodoCount] = useState(0)

  useEffect(() => {
    if (!focused || !signedIn) return
    let active = true
    setLoading(true)
    void Promise.all([
      api<{ total: number }>('/articles/my/list?page=1&page_size=1&is_deleted=false'),
      api<{ total: number }>('/moments/my/list?page=1&page_size=1&is_deleted=false'),
      api<{ id: string; status: string }[]>('/todos?is_deleted=false'),
    ])
      .then(([articles, moments, todos]) => {
        if (!active) return
        setCounts({ articles: articles.total, moments: moments.total })
        setTodoCount(todos.length)
      })
      .catch((error) => {
        if (!active) return
        if (error instanceof Unauthorized) access.expired()
        console.warn('[栖羽] 个人统计读取失败', error)
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [focused, refreshSignal, api, session, signedIn, access])

  return (
    <View
      style={{
        flexDirection: 'row',
        marginBottom: 4,
        opacity: loading ? 0.6 : 1,
      }}
    >
      <ProfileStat value={counts.articles} label="文章" />
      <ProfileStat value={counts.moments} label="动态" divider />
      <ProfileStat value={todoCount} label="待办" divider />
    </View>
  )
}


function Profile() {
  const { colors: c, dark } = useTheme()
  const siteAuthorName = useSiteAuthor()
  const { session, signedIn, requireLogin } = useService()
  const { scan: startScan } = useScanLogin()
  const open = useOpen()
  const { dark: isDark, hue, setMode } = useAppearance()
  const { iconMode } = useProfileLayout()
  const signOut = useContext(SignOutContext)
  const [refreshing, setRefreshing] = useState(false)
  const [statsSignal, setStatsSignal] = useState(0)
  const listRef = useRef<ScrollViewInstance>(null)

  // 登录状态切换后头部高度会变化，把列表滚回顶部，避免保留旧滚动位置导致首行图标像是被裁切。
  useEffect(() => {
    listRef.current?.scrollTo({ y: 0, animated: false })
  }, [signedIn])

  function handleOpen(name: Feature) {
    if (!signedIn && !isPublicFeature(name)) {
      requireLogin()
      return
    }
    open(name)
  }

  function toggleTheme() {
    setMode(isDark ? '浅色' : '深色')
  }

  function openSettings() {
    open('设置')
  }

  function handleScan() {
    if (!signedIn) {
      requireLogin()
      return
    }
    startScan()
  }

  function handleRefresh() {
    setRefreshing(true)
    setStatsSignal((value) => value + 1)
    setTimeout(() => setRefreshing(false), 500)
  }

  // 登录用户名仅用于认证，前台展示固定站点作者名，与云端博客保持一致。
  const displayName = signedIn ? siteAuthorName : '游客'

  return (
    <View style={{ flex: 1, backgroundColor: c.background }}>
      <View style={{ paddingHorizontal: 18, paddingTop: 10 }}>
        <View
          style={{
            flexDirection: 'row',
            justifyContent: 'flex-end',
            gap: 10,
            marginBottom: 4,
          }}
        >
          <TopButton icon="scan-outline" label="扫码登录" onPress={handleScan} />
          <TopButton
            icon={isDark ? 'sunny-outline' : 'moon-outline'}
            label={isDark ? '切换到日间模式' : '切换到夜间模式'}
            onPress={toggleTheme}
          />
          <TopButton icon="settings-outline" label="设置" onPress={openSettings} />
        </View>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel={signedIn ? '账号与安全' : '登录'}
          onPress={() => (signedIn ? open('账号与安全') : requireLogin())}
          style={({ pressed }) => ({
            flexDirection: 'row',
            alignItems: 'center',
            gap: 14,
            paddingVertical: 4,
            marginBottom: 4,
            opacity: pressed ? 0.65 : 1,
          })}
        >
          {signedIn ? (
            <Image
              source={{ uri: defaultAvatarUrl }}
              style={{ width: 52, height: 52, borderRadius: 26, backgroundColor: c.border }}
              accessibilityLabel="用户头像"
            />
          ) : (
            <View
              style={{
                width: 52,
                height: 52,
                borderRadius: 26,
                backgroundColor: c.primary,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Text style={{ color: c.background, fontSize: 20, fontWeight: '700' }}>游</Text>
            </View>
          )}
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text
              numberOfLines={1}
              style={{ color: c.text, fontSize: 20, fontWeight: '700' }}
            >
              {displayName}
            </Text>
            {!signedIn && (
              <Text style={{ color: c.text, opacity: 0.55, fontSize: 14, marginTop: 2 }}>
                登录后查看你的个人资料与统计
              </Text>
            )}
          </View>
          {signedIn ? (
            <Ionicons name="chevron-forward" color={withAlpha(hue, dark ? 15 : 25, dark ? 92 : 12, 0.5)} size={20} />
          ) : (
            <View
              style={{
                minWidth: 64,
                height: 36,
                paddingHorizontal: 16,
                borderRadius: 12,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: c.primary,
              }}
            >
              <Text style={{ color: dark ? '#10332c' : '#ffffff', fontSize: 15, fontWeight: '600' }}>
                登录
              </Text>
            </View>
          )}
        </Pressable>

        {signedIn ? (
          <ProfileStats refreshSignal={statsSignal} />
        ) : (
          <View style={{ flexDirection: 'row', marginBottom: 4 }}>
            <ProfileStat value={0} label="文章" />
            <ProfileStat value={0} label="动态" divider />
            <ProfileStat value={0} label="待办" divider />
          </View>
        )}

      </View>
      <ScrollView
        ref={listRef}
        contentContainerStyle={{ paddingHorizontal: 18, paddingBottom: 28 }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={handleRefresh}
            tintColor={c.primary}
          />
        }
      >
        {featureGroups.map((group) => (
          <View key={group.title} style={{ marginTop: 14 }}>
            <Text
              style={{
                color: c.text,
                fontSize: 16,
                fontWeight: '600',
                marginBottom: 8,
              }}
            >
              {group.title}
            </Text>
            {iconMode ? (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -4 }}>
                {group.items.map((name) => (
                  <EntryGridItem
                    key={name}
                    title={name}
                    icon={FEATURE_ICONS[name] ?? 'ellipse-outline'}
                    onPress={() => handleOpen(name)}
                  />
                ))}
              </View>
            ) : (
              <EntryCard>
                {group.items.map((name, index) => (
                  <EntryRow
                    key={name}
                    title={name}
                    icon={FEATURE_ICONS[name] ?? 'ellipse-outline'}
                    last={index === group.items.length - 1}
                    onPress={() => handleOpen(name)}
                  />
                ))}
              </EntryCard>
            )}
          </View>
        ))}

        {signedIn && (
          <View style={{ marginTop: 10 }}>
            <Button
              plain
              label="退出登录"
              onPress={() =>
                Alert.alert('退出登录？', '将清除此设备的待办缓存并切换到游客模式。', [
                  { text: '取消' },
                  { text: '退出', style: 'destructive', onPress: signOut },
                ])
              }
            />
          </View>
        )}
      </ScrollView>
    </View>
  )
}


export function Workspace(props: Props) {
  const { session, signIn } = props
  const [loginVisible, setLoginVisible] = useState(false)
  const signedIn = !!session
  const guestSession = useMemo<Session>(
    () =>
      session ?? {
        base: apiBase,
        token: '',
        expires: '',
        user: { id: 'guest', username: '游客' },
        id: 'guest',
      },
    [session],
  )
  const openLogin = useCallback(() => setLoginVisible(true), [])
  const access = useMemo(
    () => ({
      session: guestSession,
      signedIn,
      expired: props.expired,
      requireLogin: openLogin,
    }),
    [guestSession, signedIn, props.expired, openLogin],
  )
  const done = useCallback(
    async (next: Session) => {
      await signIn(next)
      setLoginVisible(false)
    },
    [signIn],
  )
  usePush(session)
  return (
    <Access.Provider value={access}>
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
      <LoginModal
        visible={loginVisible}
        close={() => setLoginVisible(false)}
        done={done}
      />
    </Access.Provider>
  )
}
