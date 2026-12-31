import { useTheme } from '@react-navigation/native'
import { useContext, useEffect, useRef, useState } from 'react'
import { Alert, Pressable, Text, View } from 'react-native'
import { Unauthorized } from './cloud'
import { Access, Choices, Label, confirm, useData } from './parts'
import {
  SettingsFieldRow,
  SettingsPage,
  SettingsRow,
  SettingsSection,
  SettingsSegmented,
  SettingsSelect,
  SettingsSwitchRow
} from './settings/ui'
import { setSiteAuthor } from './siteProfile'
import {
  SSG_INTERVAL_PRESETS,
  SSG_UPDATE_MODES,
  adminDraftFromSettings,
  type AdminDraft,
} from './system-admin/admin'
import {
  CAPTCHA_PROVIDER_ITEMS,
  authFormEquals,
  authFormFromSettings,
  authSecretPresence,
  buildAuthPayload,
  validateAuthPayload,
  type AuthForm,
} from './system-admin/auth'
import { BackupSettings } from './system-admin/BackupSettings'
import { ssgStatusDisplay, ssgSummary } from './system-admin/ssg'
import type {
  AdminSettings,
  AuthSettings,
  CaptchaProvider,
  SSGRebuildResponse,
  SSGStatus,
  SSGUpdateMode,
} from './system-admin/types'
import {
  ErrorList,
  SecretField,
  StatusTag,
  SwitchRow,
} from './system-admin/widgets'
import { Button, Field } from './ui'

type Tab = 'general' | 'ssg' | 'auth' | 'backup'
type SaveKey = '' | 'ssg'
type AdminSwitchPatch = Partial<
  Pick<
    AdminDraft,
    | 'comments_enabled'
    | 'comments_hidden'
    | 'comments_require_approval'
    | 'tools_enabled'
    | 'feed_show_unpublished'
    | 'ai_chat_enabled'
  >
>

const TABS: string[][] = [
  ['general', '全站与展示'],
  ['ssg', '静态生成'],
  ['auth', '认证与登录'],
  ['backup', '数据备份'],
]

function SectionPlaceholder({
  name,
  loading,
  error,
  onRetry,
}: {
  name: string
  loading: boolean
  error: string
  onRetry: () => void
}) {
  if (!error) return <Label>{'正在读取' + name + '…'}</Label>
  return (
    <>
      <Label>{name + '读取失败：' + error}</Label>
      <Button plain label="重试" disabled={loading} onPress={onRetry} />
    </>
  )
}

export function SystemSettings({ section }: { section?: Tab } = {}) {
  const { colors: c, dark } = useTheme()
  const [tab, setTab] = useState<Tab>(section ?? 'general')
  const settingsSource = useData((api) => api<AdminSettings>('/system/settings'), 'system-settings')
  const authSource = useData((api) => api<AuthSettings>('/auth/settings'), 'auth-settings')
  const ssgSource = useData((api) => api<SSGStatus>('/system/ssg/status'), 'ssg-status')
  const { api, act, busy, signedIn } = settingsSource
  const access = useContext(Access)

  const [adminRow, setAdminRow] = useState<AdminSettings | null>(null)
  const [adminDraft, setAdminDraft] = useState<AdminDraft | null>(null)
  const [authRow, setAuthRow] = useState<AuthSettings | null>(null)
  const [authDraft, setAuthDraft] = useState<AuthForm | null>(null)
  const [savingKey, setSavingKey] = useState<SaveKey>('')
  const [adminErrors, setAdminErrors] = useState<string[]>([])
  const [authErrors, setAuthErrors] = useState<string[]>([])

  const adminSavingRef = useRef(false)
  const adminPendingRef = useRef<Record<string, unknown> | null>(null)

  // 首次读取或下拉刷新：用云端结果重建本地编辑状态。
  useEffect(() => {
    if (!settingsSource.data) return
    setAdminRow(settingsSource.data)
    setAdminDraft(adminDraftFromSettings(settingsSource.data))
    setAdminErrors([])
  }, [settingsSource.data])

  useEffect(() => {
    if (!authSource.data) return
    setAuthRow(authSource.data)
    setAuthDraft(authFormFromSettings(authSource.data))
    setAuthErrors([])
  }, [authSource.data])

  const authDirty =
    !!authRow && !!authDraft && !authFormEquals(authDraft, authFormFromSettings(authRow))
  const adminLocked = busy || settingsSource.loading
  const authLocked = busy || authSource.loading
  const loading = settingsSource.loading || authSource.loading || ssgSource.loading
  const error = [
    settingsSource.error ? '全站设置：' + settingsSource.error : '',
    authSource.error ? '认证配置：' + authSource.error : '',
    ssgSource.error ? 'SSG 状态：' + ssgSource.error : '',
  ]
    .filter(Boolean)
    .join('；')
  const ssg = ssgSource.data
  const display = ssgStatusDisplay(ssg)
  const summary = ssgSummary(ssg)
  const ssgAvailable = !!ssg && ssg.configured && ssg.reachable

  function reloadAll() {
    if (busy) return
    settingsSource.reload()
    authSource.reload()
    ssgSource.reload()
  }

  function reportError(error: unknown) {
    const message = error instanceof Error ? error.message : '请检查连接'
    if (error instanceof Unauthorized) {
      if (signedIn) access?.expired()
      else Alert.alert('操作未完成', '请登录后重试')
    } else {
      Alert.alert('操作未完成', message)
    }
    return message
  }

  async function flushAdminQueue() {
    if (adminSavingRef.current) return
    const patch = adminPendingRef.current
    if (!patch) return
    adminPendingRef.current = null
    adminSavingRef.current = true
    try {
      const updated = await api<AdminSettings>('/system/settings', 'PATCH', patch)
      setAdminRow(updated)
      setSiteAuthor(updated.site_author)
    } catch (error) {
      reportError(error)
      if (adminRow) setAdminDraft(adminDraftFromSettings(adminRow))
    } finally {
      adminSavingRef.current = false
      if (adminPendingRef.current) void flushAdminQueue()
    }
  }

  function queueAdminPatch(patch: Record<string, unknown>) {
    adminPendingRef.current = { ...(adminPendingRef.current ?? {}), ...patch }
    void flushAdminQueue()
  }

  function changeAdmin(patch: Partial<AdminDraft>) {
    setAdminDraft((previous) => (previous ? { ...previous, ...patch } : previous))
    setAdminErrors([])
  }

  function updateAdminSwitch(patch: AdminSwitchPatch) {
    if (!adminDraft || !adminRow) return
    setAdminDraft({ ...adminDraft, ...patch })
    setAdminErrors([])
    queueAdminPatch(patch)
  }

  function saveIntervalValue(value: string) {
    const minutes = Number(value)
    if (!Number.isSafeInteger(minutes) || minutes < 5 || minutes > 1440) {
      setAdminErrors(['定时检查间隔需为 5 到 1440 之间的整数分钟'])
      return
    }
    setAdminErrors([])
    changeAdmin({ ssg_schedule_interval_minutes: value })
    queueAdminPatch({ ssg_schedule_interval_minutes: minutes })
  }

  function saveAuthorName() {
    if (!adminDraft || !adminRow) return
    const 作者名 = adminDraft.site_author.trim()
    if (!作者名) {
      setAdminErrors(['站点作者名不能为空'])
      return
    }
    if (作者名.length > 40) {
      setAdminErrors(['站点作者名不能超过 40 个字符'])
      return
    }
    if (作者名 === adminRow.site_author) return
    setAdminErrors([])
    setAdminDraft({ ...adminDraft, site_author: 作者名 })
    queueAdminPatch({ site_author: 作者名 })
  }

  function changeAuth(patch: Partial<AuthForm>) {
    setAuthDraft((previous) => (previous ? { ...previous, ...patch } : previous))
    setAuthErrors([])
  }

  async function saveAuth() {
    if (!authDraft || !authRow || authLocked) return
    if (!authDirty) return
    const payload = buildAuthPayload(authDraft)
    const problems = validateAuthPayload(payload, authSecretPresence(authRow))
    if (problems.length) {
      setAuthErrors(problems)
      Alert.alert(
        '无法保存认证配置',
        problems.length === 1
          ? problems[0]
          : problems[0] + '\n另有 ' + (problems.length - 1) + ' 项问题，请查看页面提示。',
      )
      return
    }
    setAuthErrors([])
    let saved = false
    try {
      await act(async () => {
        const updated = await api<AuthSettings>('/auth/settings', 'PUT', payload)
        saved = true
        setAuthRow(updated)
        setAuthDraft(authFormFromSettings(updated))
        Alert.alert('认证配置已保存')
      })
    } finally {
      if (!saved && authRow) setAuthDraft(authFormFromSettings(authRow))
    }
  }

  function askRebuild() {
    if (!ssg || !ssg.configured || !ssg.reachable || busy || ssgSource.loading) return
    confirm('立即增量更新静态页面？', '将向 SSG 服务提交一次增量生成任务。', () => {
      void (async () => {
        setSavingKey('ssg')
        try {
          await act(async () => {
            await api<SSGRebuildResponse>('/system/ssg/rebuild', 'POST', { mode: 'incremental' })
            ssgSource.reload()
            Alert.alert('已提交增量更新任务')
          })
        } finally {
          setSavingKey('')
        }
      })()
    })
  }

  const authSaveCard =
    authDraft && authRow ? (
      <View style={{ gap: 10 }}>
        <Button
          label={busy ? '保存中…' : '保存'}
          disabled={authLocked || !authDirty}
          onPress={() => void saveAuth()}
        />
        <ErrorList items={authErrors} />
      </View>
    ) : null

  if (tab === 'backup') return <BackupSettings />

  return (
    <SettingsPage source={{ loading, error, reload: reloadAll }}>
      {!section && (
        <>
          <Label>
            管理全站前台开关、静态页面生成与认证登录配置。全站与展示、静态生成修改后立即保存；认证与登录需填写完成后点击保存。
          </Label>
          <Label>下拉刷新会重新读取云端配置，并放弃认证配置中尚未保存的修改。</Label>
          <Choices items={TABS} value={tab} onChange={(value) => setTab(value as Tab)} />
        </>
      )}

      {tab === 'general' &&
        (adminRow && adminDraft ? (
          <>
            <SettingsSection title="站点展示" padded={false}>
              <View style={{ paddingHorizontal: 16, paddingVertical: 13, gap: 10 }}>
                <Label>站点作者名</Label>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <View style={{ flex: 1 }}>
                    <Field
                      value={adminDraft.site_author}
                      onChangeText={(value) => changeAdmin({ site_author: value.slice(0, 40) })}
                      placeholder="输入站点作者名"
                      maxLength={40}
                      editable={!adminLocked}
                    />
                  </View>
                  <Button
                    compact
                    label={adminLocked ? '保存中…' : '保存'}
                    disabled={
                      adminLocked ||
                      !adminDraft.site_author.trim() ||
                      adminDraft.site_author.trim() === adminRow.site_author
                    }
                    onPress={saveAuthorName}
                  />
                </View>
              </View>
            </SettingsSection>
            <SettingsSection title="评论区" padded={false}>
              <SwitchRow
                title="启用评论区"
                description="关闭后博客会显示“评论区已关闭”"
                value={adminDraft.comments_enabled}
                onValueChange={(value) => void updateAdminSwitch({ comments_enabled: value })}
                disabled={adminLocked}
              />
              <SwitchRow
                title="隐藏评论区"
                description="优先级高于“关闭评论区”"
                value={adminDraft.comments_hidden}
                onValueChange={(value) => void updateAdminSwitch({ comments_hidden: value })}
                disabled={adminLocked}
              />
              <SwitchRow
                title="游客评论需审核"
                value={adminDraft.comments_require_approval}
                onValueChange={(value) => void updateAdminSwitch({ comments_require_approval: value })}
                disabled={adminLocked}
                last
              />
            </SettingsSection>
            <SettingsSection title="工具页面" padded={false}>
              <SwitchRow
                title="显示工具页面"
                description="关闭后博客页面不显示工具入口"
                value={adminDraft.tools_enabled}
                onValueChange={(value) => void updateAdminSwitch({ tools_enabled: value })}
                disabled={adminLocked}
                last
              />
            </SettingsSection>
            <SettingsSection title="文章流" padded={false}>
              <SwitchRow
                title="登录时显示未发布文章"
                value={adminDraft.feed_show_unpublished}
                onValueChange={(value) => void updateAdminSwitch({ feed_show_unpublished: value })}
                disabled={adminLocked}
                last
              />
            </SettingsSection>
            <SettingsSection title="AI 对话" padded={false}>
              <SwitchRow
                title="显示 AI 对话挂件"
                description="仅影响博客首页是否显示"
                value={adminDraft.ai_chat_enabled}
                onValueChange={(value) => void updateAdminSwitch({ ai_chat_enabled: value })}
                disabled={adminLocked}
                last
              />
            </SettingsSection>
          </>
        ) : (
          <SectionPlaceholder
            name="全站设置"
            loading={settingsSource.loading}
            error={settingsSource.error}
            onRetry={settingsSource.reload}
          />
        ))}

      {tab === 'ssg' && (
        <>
          <SettingsSection
            title="静态页面生成（SSG）"
            padded={false}
            right={<StatusTag text={display.text} tone={display.tone} />}
          >
            <SettingsRow
              title="运行状态"
              description={summary}
              right={
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="立刻检查更新"
                  disabled={!ssgAvailable || busy || ssgSource.loading || savingKey === 'ssg'}
                  onPress={askRebuild}
                  style={{
                    paddingHorizontal: 10,
                    paddingVertical: 6,
                    borderRadius: 8,
                    borderWidth: 1,
                    borderColor: ssgAvailable ? c.primary : c.border,
                    backgroundColor: ssgAvailable ? c.primary : 'transparent',
                    opacity: !ssgAvailable || busy || ssgSource.loading || savingKey === 'ssg' ? 0.45 : 1,
                  }}
                >
                  <Text
                    style={{
                      color: ssgAvailable ? c.background : c.text,
                      fontSize: 13,
                      fontWeight: '600',
                    }}
                  >
                    {savingKey === 'ssg' ? '检查中…' : '立刻检查更新'}
                  </Text>
                </Pressable>
              }
              last={!ssgSource.error}
            />
            {!!ssgSource.error && (
              <SettingsRow
                title="重试读取 SSG 状态"
                onPress={ssgSource.reload}
                disabled={busy || ssgSource.loading}
                last
              />
            )}
          </SettingsSection>
          {adminRow && adminDraft ? (
            <SettingsSection title="增量更新方式" padded={false}>
              <View
                style={{
                  paddingHorizontal: 16,
                  paddingVertical: 13,
                  gap: 6,
                  borderBottomWidth: adminDraft.ssg_update_mode === 'scheduled' ? 1 : 0,
                  borderBottomColor: dark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.07)',
                }}
              >
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                  <Text style={{ flex: 1, color: c.text, fontSize: 16, fontWeight: '600' }}>
                    更新方式
                  </Text>
                  <SettingsSegmented
                    accessibilityLabel="更新方式"
                    items={SSG_UPDATE_MODES}
                    value={adminDraft.ssg_update_mode}
                    disabled={adminLocked}
                    onChange={(id) => {
                      changeAdmin({ ssg_update_mode: id as SSGUpdateMode })
                      queueAdminPatch({ ssg_update_mode: id })
                    }}
                  />
                </View>
              </View>
              {adminDraft.ssg_update_mode === 'scheduled' && (
                <SettingsRow
                  title="定时检查间隔"
                  rightOnTitle
                  right={
                    <View style={{ minWidth: 150 }}>
                      <SettingsSelect
                        accessibilityLabel="定时检查间隔"
                        items={SSG_INTERVAL_PRESETS}
                        value={adminDraft.ssg_schedule_interval_minutes.trim()}
                        onChange={saveIntervalValue}
                        disabled={adminLocked}
                      />
                    </View>
                  }
                  last
                />
              )}
            </SettingsSection>
          ) : (
            <SectionPlaceholder
              name="全站设置"
              loading={settingsSource.loading}
              error={settingsSource.error}
              onRetry={settingsSource.reload}
            />
          )}
        </>
      )}

      {tab === 'auth' &&
        (authRow && authDraft ? (
          <>
            <SettingsSection title="人机验证" padded={false}>
              <SettingsRow
                title="验证方案"
                description="仅在登录时要求完成验证"
                right={
                  <View style={{ minWidth: 150 }}>
                    <SettingsSelect
                      accessibilityLabel="人机验证方案"
                      items={CAPTCHA_PROVIDER_ITEMS}
                      value={authDraft.captcha_provider}
                      onChange={(value) =>
                        changeAuth({ captcha_provider: value as CaptchaProvider })
                      }
                      disabled={authLocked}
                    />
                  </View>
                }
                last={
                  authDraft.captcha_provider !== 'turnstile' &&
                  authDraft.captcha_provider !== 'tencent' &&
                  authDraft.captcha_provider !== 'aliyun'
                }
              />
              {authDraft.captcha_provider === 'turnstile' && (
                <>
                  <SettingsFieldRow title="Turnstile 站点密钥（Site Key）">
                    <Field
                      accessibilityLabel="Turnstile 站点密钥（Site Key）"
                      autoCapitalize="none"
                      autoCorrect={false}
                      editable={!authLocked}
                      maxLength={255}
                      placeholder="Turnstile 站点密钥"
                      value={authDraft.turnstile_site_key}
                      onChangeText={(value) => changeAuth({ turnstile_site_key: value })}
                    />
                  </SettingsFieldRow>
                  <SecretField
                    label="Turnstile 服务端密钥（Secret Key）"
                    value={authDraft.turnstile_secret_key}
                    onChangeText={(value) => changeAuth({ turnstile_secret_key: value })}
                    hasSecret={authRow.has_turnstile_secret}
                    clear={authDraft.clear_turnstile_secret}
                    onClearChange={(value) => changeAuth({ clear_turnstile_secret: value })}
                    placeholder="Turnstile 服务端密钥"
                    disabled={authLocked}
                    last
                  />
                </>
              )}
              {authDraft.captcha_provider === 'tencent' && (
                <>
                  <SettingsFieldRow title="应用 ID（CaptchaAppId）">
                    <Field
                      accessibilityLabel="腾讯云验证码应用 ID（CaptchaAppId）"
                      autoCapitalize="none"
                      autoCorrect={false}
                      editable={!authLocked}
                      maxLength={100}
                      placeholder="腾讯云验证码应用 ID"
                      value={authDraft.tencent_captcha_app_id}
                      onChangeText={(value) => changeAuth({ tencent_captcha_app_id: value })}
                    />
                  </SettingsFieldRow>
                  <SecretField
                    label="应用密钥（AppSecretKey）"
                    value={authDraft.tencent_captcha_app_secret_key}
                    onChangeText={(value) =>
                      changeAuth({ tencent_captcha_app_secret_key: value })
                    }
                    hasSecret={authRow.has_tencent_captcha_app_secret}
                    clear={authDraft.clear_tencent_captcha_app_secret}
                    onClearChange={(value) =>
                      changeAuth({ clear_tencent_captcha_app_secret: value })
                    }
                    placeholder="腾讯云验证码应用密钥"
                    disabled={authLocked}
                  />
                  <SettingsFieldRow title="接口地域" last>
                    <Field
                      accessibilityLabel="腾讯云验证码接口地域"
                      autoCapitalize="none"
                      autoCorrect={false}
                      editable={!authLocked}
                      maxLength={64}
                      placeholder="ap-guangzhou"
                      value={authDraft.tencent_captcha_region}
                      onChangeText={(value) => changeAuth({ tencent_captcha_region: value })}
                    />
                  </SettingsFieldRow>
                </>
              )}
              {authDraft.captcha_provider === 'aliyun' && (
                <>
                  <SettingsFieldRow title="AccessKey ID">
                    <Field
                      accessibilityLabel="阿里云 AccessKey ID"
                      autoCapitalize="none"
                      autoCorrect={false}
                      editable={!authLocked}
                      maxLength={255}
                      placeholder="阿里云 AccessKey ID"
                      value={authDraft.aliyun_captcha_access_key_id}
                      onChangeText={(value) =>
                        changeAuth({ aliyun_captcha_access_key_id: value })
                      }
                    />
                  </SettingsFieldRow>
                  <SecretField
                    label="AccessKey Secret"
                    value={authDraft.aliyun_captcha_access_key_secret}
                    onChangeText={(value) =>
                      changeAuth({ aliyun_captcha_access_key_secret: value })
                    }
                    hasSecret={authRow.has_aliyun_captcha_access_key_secret}
                    clear={authDraft.clear_aliyun_captcha_access_key_secret}
                    onClearChange={(value) =>
                      changeAuth({ clear_aliyun_captcha_access_key_secret: value })
                    }
                    placeholder="阿里云 AccessKey Secret"
                    disabled={authLocked}
                  />
                  <SettingsFieldRow title="场景 ID（SceneId）">
                    <Field
                      accessibilityLabel="阿里云验证码场景 ID（SceneId）"
                      autoCapitalize="none"
                      autoCorrect={false}
                      editable={!authLocked}
                      maxLength={100}
                      placeholder="验证码 2.0 场景 ID"
                      value={authDraft.aliyun_captcha_scene_id}
                      onChangeText={(value) =>
                        changeAuth({ aliyun_captcha_scene_id: value })
                      }
                    />
                  </SettingsFieldRow>
                  <SettingsFieldRow title="前端前缀（Prefix）">
                    <Field
                      accessibilityLabel="阿里云验证码前端前缀（Prefix）"
                      autoCapitalize="none"
                      autoCorrect={false}
                      editable={!authLocked}
                      maxLength={255}
                      placeholder="验证码 2.0 前端 Prefix"
                      value={authDraft.aliyun_captcha_prefix}
                      onChangeText={(value) => changeAuth({ aliyun_captcha_prefix: value })}
                    />
                  </SettingsFieldRow>
                  <SettingsFieldRow title="接口端点" last>
                    <Field
                      accessibilityLabel="阿里云验证码接口端点"
                      autoCapitalize="none"
                      autoCorrect={false}
                      editable={!authLocked}
                      maxLength={255}
                      placeholder="captcha.cn-shanghai.aliyuncs.com"
                      value={authDraft.aliyun_captcha_endpoint}
                      onChangeText={(value) => changeAuth({ aliyun_captcha_endpoint: value })}
                    />
                  </SettingsFieldRow>
                </>
              )}
            </SettingsSection>

            <SettingsSection title="通用 OIDC SSO" padded={false}>
              <SettingsSwitchRow
                title="启用统一身份认证登录"
                description="回调地址填当前域名下的 /api/v1/auth/oidc/callback"
                value={authDraft.oidc_enabled}
                onValueChange={(value) => changeAuth({ oidc_enabled: value })}
                disabled={authLocked}
                last={!authDraft.oidc_enabled}
                rightOnTitle
              />
              {authDraft.oidc_enabled && (
                <>
                  <SettingsFieldRow title="Issuer">
                    <Field
                      accessibilityLabel="OIDC Issuer"
                      autoCapitalize="none"
                      autoCorrect={false}
                      editable={!authLocked}
                      maxLength={500}
                      placeholder="https://id.example.com/realms/main"
                      value={authDraft.oidc_issuer}
                      onChangeText={(value) => changeAuth({ oidc_issuer: value })}
                    />
                  </SettingsFieldRow>
                  <SettingsFieldRow title="Client ID">
                    <Field
                      accessibilityLabel="OIDC Client ID"
                      autoCapitalize="none"
                      autoCorrect={false}
                      editable={!authLocked}
                      maxLength={255}
                      placeholder="OIDC 客户端 ID"
                      value={authDraft.oidc_client_id}
                      onChangeText={(value) => changeAuth({ oidc_client_id: value })}
                    />
                  </SettingsFieldRow>
                  <SecretField
                    label="Client Secret"
                    value={authDraft.oidc_client_secret}
                    onChangeText={(value) => changeAuth({ oidc_client_secret: value })}
                    hasSecret={authRow.has_oidc_client_secret}
                    clear={authDraft.clear_oidc_client_secret}
                    onClearChange={(value) => changeAuth({ clear_oidc_client_secret: value })}
                    placeholder="OIDC 客户端密钥"
                    disabled={authLocked}
                  />
                  <SettingsFieldRow title="登录按钮名称">
                    <Field
                      accessibilityLabel="OIDC 登录按钮名称"
                      editable={!authLocked}
                      maxLength={100}
                      placeholder="统一身份认证"
                      value={authDraft.oidc_provider_name}
                      onChangeText={(value) => changeAuth({ oidc_provider_name: value })}
                    />
                  </SettingsFieldRow>
                  <SettingsFieldRow title="Scopes">
                    <Field
                      accessibilityLabel="OIDC Scopes"
                      autoCapitalize="none"
                      autoCorrect={false}
                      editable={!authLocked}
                      maxLength={255}
                      placeholder="openid profile email"
                      value={authDraft.oidc_scopes}
                      onChangeText={(value) => changeAuth({ oidc_scopes: value })}
                    />
                  </SettingsFieldRow>
                  <SettingsFieldRow title="允许登录邮箱（逗号分隔）">
                    <Field
                      accessibilityLabel="OIDC 允许登录邮箱"
                      autoCapitalize="none"
                      autoCorrect={false}
                      editable={!authLocked}
                      maxLength={2000}
                      placeholder="留空表示首次登录自动绑定当前用户"
                      value={authDraft.oidc_allowed_emails}
                      onChangeText={(value) => changeAuth({ oidc_allowed_emails: value })}
                    />
                  </SettingsFieldRow>
                  <SettingsFieldRow title="允许登录 Subject（逗号分隔）">
                    <Field
                      accessibilityLabel="OIDC 允许登录 Subject"
                      autoCapitalize="none"
                      autoCorrect={false}
                      editable={!authLocked}
                      maxLength={2000}
                      placeholder="可选白名单"
                      value={authDraft.oidc_allowed_subjects}
                      onChangeText={(value) => changeAuth({ oidc_allowed_subjects: value })}
                    />
                  </SettingsFieldRow>
                  <SettingsFieldRow title="回调地址（可选）">
                    <Field
                      accessibilityLabel="OIDC 回调地址"
                      autoCapitalize="none"
                      autoCorrect={false}
                      editable={!authLocked}
                      maxLength={500}
                      placeholder="留空按请求站点地址自动推断"
                      value={authDraft.oidc_redirect_uri}
                      onChangeText={(value) => changeAuth({ oidc_redirect_uri: value })}
                    />
                  </SettingsFieldRow>
                  <SettingsFieldRow title="登录成功跳转路径" last>
                    <Field
                      accessibilityLabel="OIDC 登录成功跳转路径"
                      autoCapitalize="none"
                      autoCorrect={false}
                      editable={!authLocked}
                      maxLength={255}
                      placeholder="/"
                      value={authDraft.oidc_redirect_path}
                      onChangeText={(value) => changeAuth({ oidc_redirect_path: value })}
                    />
                  </SettingsFieldRow>
                </>
              )}
            </SettingsSection>
            {authSaveCard}
          </>
        ) : (
          <SectionPlaceholder
            name="认证配置"
            loading={authSource.loading}
            error={authSource.error}
            onRetry={authSource.reload}
          />
        ))}
    </SettingsPage>
  )
}
