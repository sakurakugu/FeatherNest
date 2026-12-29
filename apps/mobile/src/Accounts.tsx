import Ionicons from '@expo/vector-icons/Ionicons'
import { useTheme } from '@react-navigation/native'
import { useContext, useEffect, useState } from 'react'
import { Alert, Pressable, Text, View } from 'react-native'
import type {
  AccessCredentialInfo,
  AuthUser,
  LoginSessionInfo,
} from '../../../packages/domain/src/auth/types'
import type { Session } from './cloud'
import { Access, confirm, useData } from './parts'
import {
  SettingsFieldRow,
  SettingsHint,
  SettingsPage,
  SettingsRow,
  SettingsSection,
  SettingsSelect,
} from './settings/ui'
import { Button, Field } from './ui'

type SortField = 'default' | 'device_name' | 'scope' | 'platform' | 'last_used_at' | 'expires_at'
type Direction = 'asc' | 'desc'

const SORT_ITEMS: string[][] = [
  ['default', '默认排序'],
  ['last_used_at', '最近活跃'],
  ['expires_at', '过期时间'],
  ['device_name', '名称'],
  ['scope', '权限范围'],
  ['platform', '客户端'],
]

function pad(value: number) {
  return String(value).padStart(2, '0')
}

/** 本地时间显示，未记录或无法解析时给出明确提示。 */
function formatDateTime(value: string | null | undefined) {
  if (!value) return '未记录'
  const time = Date.parse(value)
  if (!Number.isFinite(time)) return '未记录'
  const date = new Date(time)
  return (
    date.getFullYear() +
    '-' +
    pad(date.getMonth() + 1) +
    '-' +
    pad(date.getDate()) +
    ' ' +
    pad(date.getHours()) +
    ':' +
    pad(date.getMinutes())
  )
}

type AccessItem = LoginSessionInfo | AccessCredentialInfo

function accessPath(item: AccessItem) {
  if ('kind' in item) return `/auth/${item.kind}/sessions/${item.id}`
  switch (item.protocol) {
    case 'webdav':
      return `/auth/webdav/credentials/${item.id}`
    case 'mcp':
      return `/auth/mcp/token/${item.id}`
    case 's3':
      return `/files/protocols/credentials/${item.id}`
    case 'git':
      return `/files/protocols/git/${item.repo_id}/tokens/${item.id}`
  }
}

function accessStatus(item: AccessItem) {
  if ('revoked_at' in item && item.revoked_at) return '已吊销'
  if (item.expires_at && Date.parse(item.expires_at) <= Date.now()) return '已过期'
  return ''
}

function accessName(item: AccessItem) {
  return 'kind' in item ? item.device_name : item.name
}

function accessType(item: AccessItem) {
  if ('protocol' in item) {
    const label = { webdav: 'WebDAV', git: 'Git', s3: 'S3', mcp: 'MCP' }[item.protocol]
    return [label, item.resource_name].filter(Boolean).join(' · ')
  }
  return { browser: '浏览器', desktop: '桌面端', phone: '手机端', other: '其他设备' }[
    item.device_type
  ]
}

function scopeLabel(item: AccessItem) {
  if ('protocol' in item) return (item.read_only ? '只读' : '读写') + ' · ' + item.target
  return item.kind === 'browser' ? '浏览器 Cookie' : '完整客户端权限'
}

function platformLabel(item: AccessItem) {
  if ('protocol' in item) return item.last_user_agent || ''
  return [item.platform, item.kind === 'device' && item.client_version].filter(Boolean).join(' · ')
}

function sortSessions(sessions: AccessItem[], field: SortField, direction: Direction) {
  const multiplier = field === 'default' || direction === 'desc' ? -1 : 1
  const key = field === 'default' ? 'last_used_at' : field
  return [...sessions].sort((left, right) => {
    let result = 0
    if (key === 'last_used_at' || key === 'expires_at') {
      const a = left[key]
      const b = right[key]
      if (a && b) result = Date.parse(a) - Date.parse(b)
      else if (a || b) return a ? -1 : 1
    } else {
      const label = { device_name: accessName, scope: scopeLabel, platform: platformLabel }[key]
      result = label(left).localeCompare(label(right), 'zh-CN')
    }
    return result * multiplier || Date.parse(right.created_at) - Date.parse(left.created_at)
  })
}

function Tag({ text, primary = false }: { text: string; primary?: boolean }) {
  const { colors: c } = useTheme()
  return (
    <Text
      style={{
        paddingHorizontal: 6,
        paddingVertical: 2,
        borderWidth: 1,
        borderRadius: 6,
        borderColor: primary ? c.primary : c.border,
        color: primary ? c.primary : c.text,
        fontSize: 12,
        overflow: 'hidden',
        opacity: primary ? 1 : 0.7,
      }}
    >
      {text}
    </Text>
  )
}

function SessionCard({
  session,
  busy,
  onRevoke,
  last,
}: {
  session: AccessItem
  busy: boolean
  onRevoke: (session: AccessItem) => void
  last?: boolean
}) {
  const { colors: c, dark } = useTheme()
  const status = accessStatus(session)
  const current = 'kind' in session && session.is_current
  const actionLabel = 'protocol' in session ? '吊销凭证' : '退出登录'
  // 类型、权限范围与 IP 合并为一行展示，旧信息较多时可换行。
  const metaText = [accessType(session), scopeLabel(session), session.last_ip]
    .filter(Boolean)
    .join(' · ')
  const timeText =
    '最近使用 ' +
    formatDateTime(session.last_used_at) +
    ' · 过期 ' +
    (session.expires_at ? formatDateTime(session.expires_at) : '长期有效') +
    ('revoked_at' in session && session.revoked_at
      ? ' · 吊销 ' + formatDateTime(session.revoked_at)
      : '')
  const metaStyle = { color: c.text, fontSize: 12, lineHeight: 17, opacity: 0.62 }
  const platformText = platformLabel(session)
  const [expanded, setExpanded] = useState(false)
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessName(session)}
      accessibilityState={{ expanded }}
      onPress={() => platformText && setExpanded(!expanded)}
      style={({ pressed }) => ({
        paddingHorizontal: 14,
        paddingVertical: 10,
        gap: 3,
        borderBottomWidth: last ? 0 : 1,
        borderBottomColor: dark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.07)',
        backgroundColor: pressed ? (dark ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.02)') : 'transparent',
      })}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
        <Text
          numberOfLines={1}
          style={{ flex: 1, minWidth: 0, color: c.text, fontSize: 14, fontWeight: '600' }}
        >
          {accessName(session)}
        </Text>
        {current && <Tag text="当前" primary />}
        {!!status && <Tag text={status} />}
        {status !== '已吊销' ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={actionLabel}
            disabled={busy}
            onPress={() => onRevoke(session)}
            hitSlop={6}
            style={({ pressed }) => ({
              paddingHorizontal: 8,
              paddingVertical: 4,
              borderRadius: 7,
              borderWidth: 1,
              borderColor: c.border,
              opacity: busy ? 0.45 : pressed ? 0.6 : 1,
            })}
          >
            <Text style={{ color: c.primary, fontSize: 12, fontWeight: '600' }}>
              {actionLabel}
            </Text>
          </Pressable>
        ) : (
          <Text style={{ color: c.text, fontSize: 12, opacity: 0.5 }}>已失效</Text>
        )}
      </View>
      <Text style={metaStyle} numberOfLines={2}>
        {expanded && platformText ? '客户端 ' + platformText : metaText}
      </Text>
      <Text style={metaStyle} numberOfLines={2}>
        {timeText}
      </Text>
    </Pressable>
  )
}

/** 账号与安全主页面：资料、密码与登录会话入口。 */
export function Accounts({ onOpenSessions }: { onOpenSessions?: () => void }) {
  const profile = useData((api) => api<AuthUser>('/users/me'))
  const { api, act, busy } = profile
  const access = useContext(Access) as {
    session: Session
    expired: () => void
    signOut?: () => void
  } | null
  const signOut = access?.signOut
  const expired = access?.expired

  const [username, setUsername] = useState('')
  const [about, setAbout] = useState('')
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [internalSessions, setInternalSessions] = useState(false)

  useEffect(() => {
    if (!profile.data) return
    setUsername(profile.data.username)
    setAbout(profile.data.about ?? '')
  }, [profile.data])

  async function saveProfile() {
    const name = username.trim()
    if (!name) {
      Alert.alert('无法保存资料', '用户名不能为空')
      return
    }
    if (name.length < 2 || name.length > 50) {
      Alert.alert('无法保存资料', '用户名长度应为 2 到 50 个字符')
      return
    }
    await act(async () => {
      const updated = await api<AuthUser>('/users/me', 'PATCH', {
        username: name,
        about: about.trim() || null,
      })
      setUsername(updated.username)
      setAbout(updated.about ?? '')
      Alert.alert('个人资料已更新')
      profile.reload()
    })
  }

  async function changePassword() {
    if (!currentPassword || !newPassword || !confirmPassword) {
      Alert.alert('请填写完整密码信息')
      return
    }
    if (newPassword.length < 6) {
      Alert.alert('新密码至少 6 位')
      return
    }
    if (newPassword !== confirmPassword) {
      Alert.alert('两次输入的新密码不一致')
      return
    }
    if (newPassword === currentPassword) {
      Alert.alert('新密码不能与当前密码相同')
      return
    }
    await act(async () => {
      await api('/users/me/password', 'PATCH', {
        current_password: currentPassword,
        new_password: newPassword,
      })
      setCurrentPassword('')
      setNewPassword('')
      setConfirmPassword('')
      Alert.alert(
        '密码已修改',
        '所有登录会话已失效，请使用新密码重新登录。',
        [{ text: '重新登录', onPress: () => expired?.() }],
        { cancelable: false },
      )
    })
  }

  /** 退出当前设备：优先使用 App 传入的 signOut，缺失时走设备登出接口。 */
  function logoutCurrent() {
    if (signOut) {
      signOut()
      return
    }
    void act(async () => {
      await api('/auth/device/logout', 'POST')
      expired?.()
    })
  }

  if (!onOpenSessions && internalSessions) {
    return <AccountSessions onBack={() => setInternalSessions(false)} />
  }

  return (
    <SettingsPage source={profile}>
      <SettingsSection title="基础信息" padded={false}>
        <SettingsRow
          title="用户名"
          description="用于登录和全站展示"
          rightOnTitle
          right={
            <View style={{ width: 150 }}>
              <Field
                placeholder="用户名"
                value={username}
                onChangeText={setUsername}
                autoCapitalize="none"
                autoCorrect={false}
                maxLength={50}
              />
            </View>
          }
        />
        <SettingsFieldRow
          title="关于我"
          description="支持 Markdown，保存后会同步到博客的「关于我」页面"
          last
        >
          <Field
            multiline
            textAlignVertical="top"
            style={{ minHeight: 170 }}
            maxLength={50000}
            placeholder="支持 Markdown，会展示在博客的「关于我」页面"
            value={about}
            onChangeText={setAbout}
          />
          <SettingsHint>{about.length + ' / 50000 字'}</SettingsHint>
        </SettingsFieldRow>
      </SettingsSection>
      <Button label="保存" disabled={busy} onPress={() => void saveProfile()} />

      <SettingsSection title="修改密码" padded={false}>
        <SettingsRow
          title="当前密码"
          rightOnTitle
          right={
            <View style={{ width: 150 }}>
              <Field
                secureTextEntry
                placeholder="当前密码"
                value={currentPassword}
                onChangeText={setCurrentPassword}
                autoCapitalize="none"
                autoCorrect={false}
              />
            </View>
          }
        />
        <SettingsRow
          title="新密码"
          rightOnTitle
          right={
            <View style={{ width: 150 }}>
              <Field
                secureTextEntry
                placeholder="至少 6 位"
                value={newPassword}
                onChangeText={setNewPassword}
                autoCapitalize="none"
                autoCorrect={false}
              />
            </View>
          }
        />
        <SettingsRow
          title="确认新密码"
          description="修改后需重新登录，WebDAV、MCP、S3、Git 等访问凭证会保留。"
          rightOnTitle
          last
          right={
            <View style={{ width: 150 }}>
              <Field
                secureTextEntry
                placeholder="再次输入新密码"
                value={confirmPassword}
                onChangeText={setConfirmPassword}
                autoCapitalize="none"
                autoCorrect={false}
              />
            </View>
          }
        />
      </SettingsSection>
      <Button label="保存" disabled={busy} onPress={() => void changePassword()} />

      <SettingsSection title="登录会话与凭证" padded={false}>
        <SettingsRow
          title="登录会话"
          description="查看并管理登录会话与访问凭证"
          onPress={onOpenSessions ?? (() => setInternalSessions(true))}
          last
        />
      </SettingsSection>

      <Button
        danger
        label="退出登录"
        disabled={busy}
        onPress={() =>
          confirm('确认退出登录？', '仅退出当前设备的登录会话。', logoutCurrent)
        }
      />
    </SettingsPage>
  )
}

/** 登录会话与访问凭证子页面。 */
export function AccountSessions({ onBack }: { onBack?: () => void } = {}) {
  const sessionsSource = useData(async (api) => {
    const [devices, browsers, credentials] = await Promise.all([
      api<LoginSessionInfo[]>('/auth/device/sessions'),
      api<LoginSessionInfo[]>('/auth/browser/sessions'),
      api<AccessCredentialInfo[]>('/auth/credentials'),
    ])
    return [...devices, ...browsers, ...credentials]
  }, 'accounts-sessions')
  const { api, act, busy } = sessionsSource
  const access = useContext(Access) as {
    session: Session
    expired: () => void
    signOut?: () => void
  } | null
  const signOut = access?.signOut
  const expired = access?.expired

  const [tab, setTab] = useState('all')
  const [showHistory, setShowHistory] = useState(false)
  const [sortField, setSortField] = useState<SortField>('default')
  const [sortDirection, setSortDirection] = useState<Direction>('desc')

  /** 退出当前设备：优先使用 App 传入的 signOut，缺失时走设备登出接口。 */
  function logoutCurrent() {
    if (signOut) {
      signOut()
      return
    }
    void act(async () => {
      await api('/auth/device/logout', 'POST')
      expired?.()
    })
  }

  function revokeSession(session: AccessItem) {
    if ('kind' in session && session.is_current) {
      confirm('确认退出登录？', session.device_name, logoutCurrent)
      return
    }
    const credential = 'protocol' in session
    confirm(
      credential ? '确认吊销该凭证？' : '确认退出该登录会话？',
      accessName(session) + ' · ' + accessType(session),
      () =>
        void act(async () => {
          await api(accessPath(session), 'DELETE')
          sessionsSource.reload()
          Alert.alert(credential ? '访问凭证已吊销' : '登录会话已退出')
        }),
    )
  }

  function logoutOtherSessions() {
    confirm('确认退出其他全部登录会话？', '当前登录和所有访问凭证都会保留。', () => {
      void act(async () => {
        await Promise.all([
          api('/auth/device/sessions', 'DELETE'),
          api('/auth/browser/sessions', 'DELETE'),
        ])
        sessionsSource.reload()
        Alert.alert('其他登录会话已全部退出')
      })
    })
  }

  const all = sessionsSource.data ?? []
  const visible = all.filter((item) => showHistory || !accessStatus(item))
  const logins = visible.filter((item) => 'kind' in item)
  const matches = (item: AccessItem) =>
    tab === 'all' || (tab === 'login' ? 'kind' in item : 'protocol' in item)
  const sorted = sortSessions(visible.filter(matches), sortField, sortDirection)

  const { colors: c } = useTheme()
  const hasOtherLogins =
    tab !== 'credential' && logins.some((item) => !item.is_current && !accessStatus(item))

  return (
    <SettingsPage source={sessionsSource}>
      <View style={{ gap: 6 }}>
      <SettingsSection padded={false}>
        {onBack ? <SettingsRow title="返回账号与安全" onPress={onBack} /> : null}
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: 8,
            paddingHorizontal: 16,
            paddingVertical: 10,
          }}
        >
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={showHistory ? '隐藏历史' : '查看历史'}
            onPress={() => setShowHistory(!showHistory)}
            hitSlop={4}
            style={({ pressed }) => ({
              width: 36,
              height: 36,
              alignItems: 'center',
              justifyContent: 'center',
              borderRadius: 8,
              borderWidth: 1,
              borderColor: showHistory ? c.primary : c.border,
              backgroundColor: c.card,
              opacity: pressed ? 0.6 : 1,
            })}
          >
            <Ionicons
              name={showHistory ? 'time' : 'time-outline'}
              size={18}
              color={showHistory ? c.primary : c.text}
            />
          </Pressable>
          <SettingsSelect
            icon="funnel-outline"
            accessibilityLabel="类型筛选"
            items={[
              ['all', `全部 ${visible.length}`],
              ['login', `登录会话 ${logins.length}`],
              ['credential', `访问凭证 ${visible.length - logins.length}`],
            ]}
            value={tab}
            onChange={setTab}
          />
          <SettingsSelect
            icon="swap-vertical-outline"
            accessibilityLabel="排序"
            items={SORT_ITEMS}
            value={sortField}
            onChange={(value) => setSortField(value as SortField)}
            footer={
              sortField !== 'default' ? (
                <>
                  <View style={{ flexDirection: 'row', gap: 6 }}>
                    {[
                      ['desc', '降序'],
                      ['asc', '升序'],
                    ].map(([id, label]) => {
                      const active = sortDirection === id
                      return (
                        <Pressable
                          key={id}
                          accessibilityRole="radio"
                          accessibilityState={{ checked: active }}
                          onPress={() => setSortDirection(id as Direction)}
                          style={({ pressed }) => ({
                            flex: 1,
                            paddingVertical: 7,
                            alignItems: 'center',
                            borderRadius: 7,
                            borderWidth: 1,
                            borderColor: active ? c.primary : c.border,
                            backgroundColor: active ? c.primary : 'transparent',
                            opacity: pressed ? 0.7 : 1,
                          })}
                        >
                          <Text
                            style={{
                              fontSize: 13,
                              fontWeight: active ? '600' : '400',
                              color: active ? c.card : c.text,
                            }}
                          >
                            {label}
                          </Text>
                        </Pressable>
                      )
                    })}
                  </View>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="重置排序"
                    onPress={() => {
                      setSortField('default')
                      setSortDirection('desc')
                    }}
                    style={({ pressed }) => ({
                      paddingVertical: 7,
                      alignItems: 'center',
                      borderRadius: 7,
                      opacity: pressed ? 0.6 : 1,
                    })}
                  >
                    <Text style={{ fontSize: 13, color: c.primary, fontWeight: '600' }}>
                      重置排序
                    </Text>
                  </Pressable>
                </>
              ) : undefined
            }
          />
          {hasOtherLogins && (
            <>
              <View style={{ flex: 1 }} />
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="退出其他全部登录"
                disabled={busy}
                onPress={logoutOtherSessions}
                hitSlop={6}
                style={({ pressed }) => ({
                  paddingHorizontal: 4,
                  paddingVertical: 6,
                  opacity: busy ? 0.45 : pressed ? 0.6 : 1,
                })}
              >
                <Text style={{ color: c.notification, fontSize: 13, fontWeight: '600' }}>
                  退出其他全部登录
                </Text>
              </Pressable>
            </>
          )}
        </View>
      </SettingsSection>

      <View style={{ marginLeft: 4 }}>
        <SettingsHint>
          {(tab === 'all' ? '全部' : tab === 'login' ? '登录会话' : '访问凭证') +
            ' ' +
            sorted.length +
            ' 条' +
            (showHistory ? ' · 含历史' : '')}
        </SettingsHint>
      </View>
      </View>

      {sorted.length === 0 ? (
        <SettingsHint>{sessionsSource.loading ? '正在读取…' : '暂无记录'}</SettingsHint>
      ) : (
        <SettingsSection padded={false}>
          {sorted.map((session, index) => (
            <SessionCard
              key={accessPath(session)}
              session={session}
              busy={busy}
              onRevoke={revokeSession}
              last={index === sorted.length - 1}
            />
          ))}
        </SettingsSection>
      )}

    </SettingsPage>
  )
}
