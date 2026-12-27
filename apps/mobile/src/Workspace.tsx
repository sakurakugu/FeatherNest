import React, { createContext, useContext, useState } from 'react'
import {
  Alert,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  Text,
  View,
} from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { useTheme } from '@react-navigation/native'
import { createBottomTabNavigator, type BottomTabScreenProps } from '@react-navigation/bottom-tabs'
import {
  createNativeStackNavigator,
  type NativeStackScreenProps,
} from '@react-navigation/native-stack'
import Ionicons from '@expo/vector-icons/Ionicons'
import { type Session, type Todo } from './cloud'
import { useTodos } from './useTodos'
import { Button, Field, styles as s } from './ui'

import { Access, Choices } from './parts'
import { modules, type Feature } from './features'
import { Accounts, Usage, Scan, Notifications, Stats, usePush } from './Devices'
import { Bills } from './Bills'
import { Content } from './Content'
import Storage from '@react-native-async-storage/async-storage'
function Module({ name }: { name: Feature }) {
  switch (name) {
    case '账单':
      return <Bills />
    case '账号与安全':
      return <Accounts />
    case '手机使用':
      return <Usage />
    case '扫码登录':
      return <Scan />
    case '消息推送':
      return <Notifications />
    case '数据统计':
      return <Stats />
    default:
      return <Content kind={name} />
  }
}
type Props = {
  session: Session
  expired: () => void
  signOut: () => void
  mode: string
  setMode: (value: string) => void
}
type Routes = { 模块: { name: Feature }; 主界面: undefined; 编辑: { item?: Todo } }
type Tabs = { 首页: undefined; 待办: undefined; 快捷: undefined; 我的: undefined }
const Stack = createNativeStackNavigator<Routes>()
const Tab = createBottomTabNavigator<Tabs>()
const Context = createContext<
  | (Props &
      ReturnType<typeof useTodos> & {
        edit: (item?: Todo) => void
        open: (name: Feature) => void
        shortcut: Feature | null
        choose: (v: string) => void
      })
  | null
>(null)
function useWorkspace() {
  const state = useContext(Context)
  if (!state) throw Error('工作台尚未初始化')
  return state
}
const icons = {
  首页: 'home-outline',
  待办: 'checkmark-circle-outline',
  我的: 'person-outline',
  快捷: 'apps-outline',
} as const
export function Workspace(props: Props) {
  usePush(props.session)
  const [shortcut, setShortcut] = useState<Feature | null>(null)
  React.useEffect(() => {
    void Storage.getItem('shortcut')
      .then((v) => setShortcut(modules.find((x) => x === v) ?? null))
      .catch(() => console.warn('[栖羽] 无法读取标签设置'))
  }, [])
  function choose(v: string) {
    setShortcut(modules.find((x) => x === v) ?? null)
    void Storage.setItem('shortcut', v).catch(() => console.warn('[栖羽] 标签设置保存失败'))
  }
  const todos = useTodos(props.session, props.expired)
  return (
    <Access.Provider value={props}>
      <Stack.Navigator screenOptions={{ headerShown: false }}>
        <Stack.Screen name="主界面">
          {({ navigation }) => (
            <Context.Provider
              value={{
                ...props,
                ...todos,
                shortcut,
                choose,
                open: (name) => navigation.navigate('模块', { name }),
                edit: (item) => navigation.navigate('编辑', { item }),
              }}
            >
              <Tab.Navigator
                screenOptions={({ route }) => ({
                  headerShown: false,
                  tabBarHideOnKeyboard: true,
                  tabBarIcon: ({ color, size }) => (
                    <Ionicons name={icons[route.name]} color={color} size={size} />
                  ),
                })}
              >
                <Tab.Screen name="首页" component={Tasks} />
                <Tab.Screen name="待办" component={Tasks} />
                {shortcut && (
                  <Tab.Screen name="快捷" options={{ title: shortcut, headerShown: true }}>
                    {() => <Module key={shortcut} name={shortcut} />}
                  </Tab.Screen>
                )}
                <Tab.Screen name="我的" component={Profile} />
              </Tab.Navigator>
            </Context.Provider>
          )}
        </Stack.Screen>
        <Stack.Screen name="编辑" options={{ presentation: 'modal', gestureEnabled: !todos.busy }}>
          {(screen) => <Editor {...screen} state={todos} />}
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
    </Access.Provider>
  )
}

function Tasks({
  route,
  navigation,
}: BottomTabScreenProps<Tabs, '首页'> | BottomTabScreenProps<Tabs, '待办'>) {
  const { items, busy, ready, error, run, edit, open } = useWorkspace()
  const { colors: c } = useTheme()
  const [filter, setFilter] = useState('全部')
  const [query, setQuery] = useState('')
  const home = route.name === '首页'
  const pending = items.filter((t) => t.status === 'todo')
  const rows = home
    ? pending.slice(0, 5)
    : items.filter(
        (t) =>
          (filter === '全部' || (filter === '已完成') === (t.status === 'done')) &&
          t.title.toLowerCase().includes(query.trim().toLowerCase()),
      )
  const today = new Date()
  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={{ flex: 1 }}>
      <FlatList
        data={rows}
        keyExtractor={(t) => t.id}
        contentContainerStyle={[s.content, { gap: 8 }]}
        keyboardDismissMode="on-drag"
        keyboardShouldPersistTaps="handled"
        refreshing={busy}
        onRefresh={() => void run()}
        ListHeaderComponent={
          <View style={{ gap: 14, marginBottom: 6 }}>
            <View style={[s.row, { justifyContent: 'space-between' }]}>
              <Text style={[s.heading, { color: c.text }]}>{home ? '栖羽' : '待办'}</Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="新建待办"
                hitSlop={6}
                onPress={() => edit()}
                style={({ pressed }) => ({
                  padding: 9,
                  borderRadius: 24,
                  backgroundColor: c.primary,
                  opacity: pressed ? 0.65 : 1,
                })}
              >
                <Ionicons name="add" color={c.background} size={26} />
              </Pressable>
            </View>
            {!!error && (
              <Text accessibilityRole="alert" style={{ color: c.notification }}>
                {error}，下拉刷新
              </Text>
            )}
            {home ? (
              <>
                <View style={[s.card, { backgroundColor: c.primary, padding: 22 }]}>
                  <Text style={{ color: c.background }}>
                    {today.getMonth() + 1} 月 {today.getDate()} 日 · 星期
                    {'日一二三四五六'[today.getDay()]}
                  </Text>
                  <Text style={[s.heading, { color: c.background }]}>
                    {ready ? pending.length + ' 项待完成' : '正在读取…'}
                  </Text>
                  <Text style={{ color: c.background }}>
                    {items.filter((t) => t.status === 'done').length} 项已完成
                  </Text>
                </View>
                <View style={[s.row, { justifyContent: 'space-between' }]}>
                  {modules.slice(0, 4).map((name) => (
                    <Pressable
                      key={name}
                      onPress={() => open(name)}
                      style={({ pressed }) => ({
                        paddingVertical: 16,
                        flex: 1,
                        backgroundColor: c.card,
                        borderRadius: 16,
                        opacity: pressed ? 0.65 : 1,
                      })}
                    >
                      <Text style={{ color: c.primary, textAlign: 'center', fontWeight: '600' }}>
                        {name}
                      </Text>
                    </Pressable>
                  ))}
                </View>
                <View style={[s.row, { justifyContent: 'space-between' }]}>
                  <Text style={[s.section, { color: c.text }]}>接下来</Text>
                  <Button label="查看全部  ›" plain onPress={() => navigation.navigate('待办')} />
                </View>
              </>
            ) : (
              <>
                <Field
                  value={query}
                  onChangeText={setQuery}
                  placeholder="搜索待办"
                  returnKeyType="search"
                />
                <View style={s.row}>
                  {['未完成', '已完成', '全部'].map((v) => (
                    <Pressable
                      key={v}
                      accessibilityRole="button"
                      accessibilityState={{ selected: filter === v }}
                      onPress={() => setFilter(v)}
                      style={{
                        backgroundColor: filter === v ? c.primary : c.card,
                        borderRadius: 24,
                        paddingHorizontal: 17,
                        paddingVertical: 13,
                      }}
                    >
                      <Text style={{ color: filter === v ? c.background : c.text }}>{v}</Text>
                    </Pressable>
                  ))}
                </View>
              </>
            )}
          </View>
        }
        ListEmptyComponent={
          <Text style={{ color: c.text, opacity: 0.65, textAlign: 'center', paddingVertical: 32 }}>
            {!ready
              ? '正在读取…'
              : error
                ? '暂无可显示的数据'
                : home
                  ? '待办已清空，休息一下吧'
                  : '没有符合条件的待办'}
          </Text>
        }
        renderItem={({ item }) => {
          const done = item.status === 'done'
          return (
            <View
              style={[
                s.row,
                { backgroundColor: c.card, borderRadius: 18, paddingHorizontal: 8, gap: 0 },
              ]}
            >
              <Pressable
                accessibilityRole="checkbox"
                accessibilityState={{ checked: done }}
                accessibilityLabel={item.title}
                disabled={busy}
                onPress={() => void run({ kind: 'toggle', item })}
                style={{ padding: 12 }}
              >
                <Ionicons
                  name={done ? 'checkmark-circle' : 'ellipse-outline'}
                  size={25}
                  color={c.primary}
                />
              </Pressable>
              <Pressable
                onPress={() => edit(item)}
                style={({ pressed }) => ({
                  flex: 1,
                  paddingVertical: 17,
                  paddingRight: 12,
                  gap: 4,
                  opacity: pressed ? 0.5 : 1,
                })}
              >
                <Text
                  style={{
                    fontSize: 17,
                    color: c.text,
                    textDecorationLine: done ? 'line-through' : 'none',
                  }}
                >
                  {item.title}
                </Text>
                {!!item.end_date && (
                  <Text style={[s.small, { color: c.text }]}>截止 {item.end_date}</Text>
                )}
              </Pressable>
            </View>
          )
        }}
      />
    </SafeAreaView>
  )
}

function Profile() {
  const { session, signOut, mode, setMode, busy, open, shortcut, choose } = useWorkspace()
  const { colors: c } = useTheme()
  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={s.content}>
        <Text style={[s.heading, { color: c.text }]}>我的</Text>
        <View style={[s.card, { backgroundColor: c.card }]}>
          <Ionicons name="person-circle-outline" color={c.primary} size={48} />
          <Text style={[s.section, { color: c.text }]}>{session.user.username}</Text>
          <Text selectable style={[s.small, { color: c.text }]}>
            {session.base}
          </Text>
        </View>
        <View style={[s.card, { backgroundColor: c.card, gap: 0 }]}>
          {modules.map((name) => (
            <Pressable
              key={name}
              onPress={() => open(name)}
              style={({ pressed }) => [
                s.row,
                { minHeight: 52, opacity: pressed ? 0.6 : 1, justifyContent: 'space-between' },
              ]}
            >
              <Text style={{ fontSize: 16, color: c.text }}>{name}</Text>
              <Ionicons color={c.primary} name="chevron-forward" size={18} />
            </Pressable>
          ))}
        </View>
        <Text style={[s.section, { color: c.text }]}>底部快捷标签</Text>
        <Choices
          items={[['', '关闭'], ...modules.slice(0, 6).map((x) => [x, x])]}
          value={shortcut ?? ''}
          onChange={choose}
        />
        <Text style={[s.section, { color: c.text }]}>外观</Text>
        <View style={[s.card, { backgroundColor: c.card, gap: 0 }]}>
          {['跟随系统', '浅色', '深色'].map((v) => (
            <Pressable
              key={v}
              onPress={() => setMode(v)}
              style={[s.row, { minHeight: 52, justifyContent: 'space-between' }]}
            >
              <Text style={{ fontSize: 16, color: c.text }}>{v}</Text>
              {mode === v && <Ionicons name="checkmark" size={21} color={c.primary} />}
            </Pressable>
          ))}
        </View>
        <Button
          plain
          disabled={busy}
          label="退出登录"
          onPress={() =>
            Alert.alert('退出登录？', '将清除此设备的待办缓存。', [
              { text: '取消' },
              { text: '退出', style: 'destructive', onPress: signOut },
            ])
          }
        />
      </ScrollView>
    </SafeAreaView>
  )
}

function Editor({
  navigation,
  route,
  state,
}: NativeStackScreenProps<Routes, '编辑'> & { state: ReturnType<typeof useTodos> }) {
  const item = route.params.item
  const [title, setTitle] = useState(item?.title ?? '')
  const [description, setDescription] = useState(item?.description ?? '')
  const { colors: c } = useTheme()
  async function save(remove = false) {
    const data = { title: title.trim(), description: description.trim() || null }
    const ok = await state.run(
      item
        ? remove
          ? { kind: 'delete', id: item.id }
          : { kind: 'edit', id: item.id, data }
        : { kind: 'create', data },
    )
    if (ok && navigation.isFocused()) navigation.goBack()
  }
  return (
    <SafeAreaView style={{ flex: 1 }}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={s.content}>
          <View style={[s.row, { justifyContent: 'space-between' }]}>
            <Text style={[s.section, { color: c.text }]}>{item ? '编辑待办' : '新建待办'}</Text>
            <Button label="取消" plain disabled={state.busy} onPress={() => navigation.goBack()} />
          </View>
          <Field
            autoFocus={!item}
            maxLength={300}
            placeholder="准备做什么？"
            value={title}
            onChangeText={setTitle}
          />
          <Field
            multiline
            placeholder="补充说明"
            value={description}
            onChangeText={setDescription}
            style={{ minHeight: 128, textAlignVertical: 'top' }}
          />
          {!!state.error && <Text style={{ color: c.notification }}>{state.error}</Text>}
          <Button
            label={state.busy ? '正在连接…' : '保存'}
            disabled={state.busy || !title.trim()}
            onPress={() => void save()}
          />
          {item && (
            <Button
              plain
              label="移入回收站"
              disabled={state.busy}
              onPress={() =>
                Alert.alert('移入回收站？', item.title, [
                  { text: '取消' },
                  { text: '移入', style: 'destructive', onPress: () => void save(true) },
                ])
              }
            />
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  )
}
