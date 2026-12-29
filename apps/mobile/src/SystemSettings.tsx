import React, { useEffect, useState } from 'react'
import { Alert, Text, View } from 'react-native'
import { useTheme } from '@react-navigation/native'
import { Button, Field, styles as s } from './ui'
import { Choices, Label, confirm, useData } from './parts'
import type {
  AdminSettings,
  AuthSettings,
  CaptchaProvider,
  SSGStatus,
  SSGUpdateMode,
  SSGRebuildResponse,
} from './system-admin/types'
import {
  SSG_INTERVAL_PRESETS,
  SSG_UPDATE_MODES,
  adminDraftEquals,
  adminDraftFromSettings,
  buildAdminPayload,
  validateAdminDraft,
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
import { ssgStatusDisplay, ssgSummary } from './system-admin/ssg'
import { formatDateTime } from './system-admin/format'
import { SettingsCard, SettingsPage, SettingsSection } from './settings/ui'
import {
  ErrorList,
  Lockable,
  Notice,
  SecretField,
  StatusTag,
  SwitchRow,
} from './system-admin/widgets'

type Tab = 'general' | 'ssg' | 'auth'
type SaveKey = '' | 'admin' | 'auth' | 'ssg'

const TABS: string[][] = [
  ['general', '全站与展示'],
  ['ssg', '静态生成'],
  ['auth', '认证与登录'],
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
  const { colors: c } = useTheme()
  const [tab, setTab] = useState<Tab>(section ?? 'general')
  const settingsSource = useData((api) => api<AdminSettings>('/system/settings'), 'system-settings')
  const authSource = useData((api) => api<AuthSettings>('/auth/settings'), 'auth-settings')
  const ssgSource = useData((api) => api<SSGStatus>('/system/ssg/status'), 'ssg-status')
  const { api, act, busy } = settingsSource

  const [adminRow, setAdminRow] = useState<AdminSettings | null>(null)
  const [adminDraft, setAdminDraft] = useState<AdminDraft | null>(null)
  const [authRow, setAuthRow] = useState<AuthSettings | null>(null)
  const [authDraft, setAuthDraft] = useState<AuthForm | null>(null)
  const [savingKey, setSavingKey] = useState<SaveKey>('')
  const [adminNotice, setAdminNotice] = useState('')
  const [adminErrors, setAdminErrors] = useState<string[]>([])
  const [authNotice, setAuthNotice] = useState('')
  const [authErrors, setAuthErrors] = useState<string[]>([])

  // 首次读取、下拉刷新或保存后的重新读取：用云端结果重建草稿。
  useEffect(() => {
    if (!settingsSource.data) return
    setAdminRow(settingsSource.data)
    setAdminDraft(adminDraftFromSettings(settingsSource.data))
    setAdminErrors([])
    setAdminNotice('')
  }, [settingsSource.data])

  useEffect(() => {
    if (!authSource.data) return
    setAuthRow(authSource.data)
    setAuthDraft(authFormFromSettings(authSource.data))
    setAuthErrors([])
    setAuthNotice('')
  }, [authSource.data])

  const adminDirty =
    !!adminRow && !!adminDraft && !adminDraftEquals(adminDraft, adminDraftFromSettings(adminRow))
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
  const saveLabel = tab === 'ssg' ? '保存静态生成设置' : '保存全站设置'

  function reloadAll() {
    if (busy) return
    settingsSource.reload()
    authSource.reload()
    ssgSource.reload()
  }

  function changeAdmin(patch: Partial<AdminDraft>) {
    setAdminDraft((prev) => (prev ? { ...prev, ...patch } : prev))
    setAdminErrors([])
    setAdminNotice('')
  }

  function changeAuth(patch: Partial<AuthForm>) {
    setAuthDraft((prev) => (prev ? { ...prev, ...patch } : prev))
    setAuthErrors([])
    setAuthNotice('')
  }

  function resetAdmin() {
    if (!adminRow || adminLocked) return
    setAdminDraft(adminDraftFromSettings(adminRow))
    setAdminErrors([])
    setAdminNotice('已撤销未保存的修改')
  }

  function resetAuth() {
    if (!authRow || authLocked) return
    setAuthDraft(authFormFromSettings(authRow))
    setAuthErrors([])
    setAuthNotice('已撤销未保存的修改')
  }

  async function saveAdmin() {
    if (!adminDraft || !adminRow || adminLocked) return
    const problems = validateAdminDraft(adminDraft)
    if (problems.length) {
      setAdminErrors(problems)
      setAdminNotice('')
      Alert.alert('无法保存全站设置', problems.join('\n'))
      return
    }
    if (!adminDirty) return
    const payload = buildAdminPayload(adminDraft)
    setAdminErrors([])
    setAdminNotice('')
    setSavingKey('admin')
    try {
      await act(async () => {
        const updated = await api<AdminSettings>('/system/settings', 'PATCH', payload)
        setAdminRow(updated)
        setAdminDraft(adminDraftFromSettings(updated))
        Alert.alert('全站设置已保存')
        settingsSource.reload()
      })
    } finally {
      setSavingKey('')
    }
  }

  async function saveAuth() {
    if (!authDraft || !authRow || authLocked) return
    if (!authDirty) return
    const payload = buildAuthPayload(authDraft)
    const problems = validateAuthPayload(payload, authSecretPresence(authRow))
    if (problems.length) {
      setAuthErrors(problems)
      setAuthNotice('')
      Alert.alert(
        '无法保存认证配置',
        problems.length === 1
          ? problems[0]
          : problems[0] + '\n另有 ' + (problems.length - 1) + ' 项问题，请查看页面提示。',
      )
      return
    }
    setAuthErrors([])
    setAuthNotice('')
    setSavingKey('auth')
    try {
      await act(async () => {
        const updated = await api<AuthSettings>('/auth/settings', 'PUT', payload)
        setAuthRow(updated)
        setAuthDraft(authFormFromSettings(updated))
        Alert.alert('认证配置已保存')
        authSource.reload()
      })
    } finally {
      setSavingKey('')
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

  const adminSaveCard =
    adminDraft && adminRow ? (
      <SettingsCard>
        <Label bold>{saveLabel}</Label>
        <Label>
          修改先保存在本页草稿，点按保存后统一写入云端；切换页签不会丢失草稿。
        </Label>
        <Button
          label={savingKey === 'admin' ? '保存中…' : saveLabel}
          disabled={adminLocked || !adminDirty}
          onPress={() => void saveAdmin()}
        />
        <Button
          plain
          label="撤销未保存修改"
          disabled={adminLocked || !adminDirty}
          onPress={resetAdmin}
        />
        {!!adminNotice && <Notice text={adminNotice} />}
        <ErrorList items={adminErrors} />
      </SettingsCard>
    ) : null

  const authSaveCard =
    authDraft && authRow ? (
      <SettingsCard>
        <Label bold>保存认证配置</Label>
        <Label>
          密钥字段留空表示沿用已保存的密钥；勾选“清除已保存密钥”并保存会清空该密钥。
        </Label>
        <Button
          label={savingKey === 'auth' ? '保存中…' : '保存认证配置'}
          disabled={authLocked || !authDirty}
          onPress={() => void saveAuth()}
        />
        <Button
          plain
          label="撤销未保存修改"
          disabled={authLocked || !authDirty}
          onPress={resetAuth}
        />
        {!!authNotice && <Notice text={authNotice} />}
        <ErrorList items={authErrors} />
      </SettingsCard>
    ) : null

  return (
    <SettingsPage source={{ loading, error, reload: reloadAll }}>
      {!section && (
        <>
          <Label>
            管理全站前台开关、静态页面生成与认证登录配置。修改先保存在本页草稿，点按对应区域的保存按钮后才会写入云端。
          </Label>
          <Label>下拉刷新会重新读取云端配置，并放弃尚未保存的修改。</Label>
          <Choices items={TABS} value={tab} onChange={(value) => setTab(value as Tab)} />
        </>
      )}
      {(adminDirty || authDirty) && (
        <Text accessibilityLiveRegion="polite" style={{ color: c.primary, fontSize: 14 }}>
          有未保存的修改
        </Text>
      )}

      {tab === 'general' &&
        (adminRow && adminDraft ? (
          <>
            <SettingsSection title="评论区">
              <SwitchRow
                title="启用评论区"
                description="关闭后前台仍保留评论卡片，但会显示“评论区已关闭”。"
                value={adminDraft.comments_enabled}
                onValueChange={(value) => changeAdmin({ comments_enabled: value })}
                disabled={adminLocked}
              />
              <SwitchRow
                title="隐藏评论区"
                description="隐藏后前台不渲染评论区卡片，优先级高于“关闭评论区”。"
                value={adminDraft.comments_hidden}
                onValueChange={(value) => changeAdmin({ comments_hidden: value })}
                disabled={adminLocked}
              />
              <SwitchRow
                title="游客评论需审核"
                description="开启后，游客新评论需在「评论管理」里审核通过才显示；站长评论始终直接显示。"
                value={adminDraft.comments_require_approval}
                onValueChange={(value) => changeAdmin({ comments_require_approval: value })}
                disabled={adminLocked}
              />
            </SettingsSection>
            <SettingsSection title="工具页面">
              <SwitchRow
                title="显示工具页面"
                description="关闭后前台导航和工具路由均不可见，已打开的 /admin/tools 链接会跳回博客首页。"
                value={adminDraft.tools_enabled}
                onValueChange={(value) => changeAdmin({ tools_enabled: value })}
                disabled={adminLocked}
              />
            </SettingsSection>
            <SettingsSection title="文章流">
              <SwitchRow
                title="登录时显示未发布文章"
                description="开启后，已登录访问者在博客首页「全部」与「文章」流中也能看到未发布或已撤下的文章，并标记为「未发布」；游客始终看不到这些文章。"
                value={adminDraft.feed_show_unpublished}
                onValueChange={(value) => changeAdmin({ feed_show_unpublished: value })}
                disabled={adminLocked}
              />
            </SettingsSection>
            <SettingsSection title="AI 对话">
              <SwitchRow
                title="显示 AI 对话挂件"
                description="仅控制前台是否渲染挂件，不影响后台「AI 管理」中的启用状态与调用配置。"
                value={adminDraft.ai_chat_enabled}
                onValueChange={(value) => changeAdmin({ ai_chat_enabled: value })}
                disabled={adminLocked}
              />
            </SettingsSection>
            {adminSaveCard}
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
          <SettingsSection title="静态页面生成（SSG）">
            <View style={[s.row, { justifyContent: 'space-between', alignItems: 'flex-start' }]}>
              <StatusTag text={display.text} tone={display.tone} />
            </View>
            <Label>{summary}</Label>
            {!!ssgSource.error && (
              <Button
                plain
                label="重试读取 SSG 状态"
                disabled={busy || ssgSource.loading}
                onPress={ssgSource.reload}
              />
            )}
            <Button
              label={savingKey === 'ssg' ? '正在提交…' : '立即增量更新'}
              disabled={
                !ssg ||
                !ssg.configured ||
                !ssg.reachable ||
                busy ||
                ssgSource.loading ||
                savingKey === 'ssg'
              }
              onPress={askRebuild}
            />
            <Label>
              {ssg && ssg.configured && ssg.reachable
                ? '向 SSG 服务提交一次增量生成任务。'
                : '需要先在部署环境配置可连接的 SSG 服务后才能手动更新。'}
            </Label>
          </SettingsSection>
          {adminRow && adminDraft ? (
            <>
              <SettingsSection title="增量更新方式">
                <Lockable locked={adminLocked}>
                  <Choices
                    items={SSG_UPDATE_MODES}
                    value={adminDraft.ssg_update_mode}
                    onChange={(value) =>
                      changeAdmin({ ssg_update_mode: value as SSGUpdateMode })
                    }
                  />
                </Lockable>
                <Label>
                  二选一：文章发布/更新/撤下后立即防抖更新，或按固定周期自动比对差异并增量生成。
                </Label>
              </SettingsSection>
              <SettingsSection title="定时检查间隔">
                <Label>仅「定时更新」模式生效；按周期对比公开文章与动态指纹，无变更时不启动浏览器。</Label>
                <Label>间隔（分钟，5 到 1440）</Label>
                <Field
                  accessibilityLabel="定时检查间隔（分钟）"
                  keyboardType="number-pad"
                  maxLength={4}
                  editable={!adminLocked}
                  placeholder="60"
                  value={adminDraft.ssg_schedule_interval_minutes}
                  onChangeText={(value) =>
                    changeAdmin({ ssg_schedule_interval_minutes: value })
                  }
                />
                <Label>常用间隔</Label>
                <Lockable locked={adminLocked}>
                  <Choices
                    items={SSG_INTERVAL_PRESETS}
                    value={adminDraft.ssg_schedule_interval_minutes.trim()}
                    onChange={(value) =>
                      changeAdmin({ ssg_schedule_interval_minutes: value })
                    }
                  />
                </Lockable>
              </SettingsSection>
              {adminSaveCard}
            </>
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
            <SettingsSection title="配置状态">
              <View style={[s.row, { flexWrap: 'wrap' }]}>
                <Label>人机验证</Label>
                <StatusTag
                  text={
                    authRow.captcha_provider === ''
                      ? '已关闭'
                      : authRow.captcha_ready
                        ? '配置可用'
                        : '配置不完整'
                  }
                  tone={
                    authRow.captcha_provider === ''
                      ? 'info'
                      : authRow.captcha_ready
                        ? 'success'
                        : 'warning'
                  }
                />
              </View>
              <View style={[s.row, { flexWrap: 'wrap' }]}>
                <Label>统一身份认证</Label>
                <StatusTag
                  text={
                    !authRow.oidc_enabled
                      ? '未启用'
                      : authRow.oidc_ready
                        ? '已启用'
                        : '配置不完整'
                  }
                  tone={
                    !authRow.oidc_enabled ? 'info' : authRow.oidc_ready ? 'success' : 'warning'
                  }
                />
              </View>
              <Label>{'最近保存：' + (formatDateTime(authRow.updated_at) || '未记录')}</Label>
              <Label>以下配置修改后需要点按“保存认证配置”才会生效。</Label>
            </SettingsSection>

            <SettingsSection title="人机验证">
              <Label>留空关闭；配置后仅在输入密码登录时要求完成验证，可随时切换方案。</Label>
              <Lockable locked={authLocked}>
                <Choices
                  items={CAPTCHA_PROVIDER_ITEMS}
                  value={authDraft.captcha_provider}
                  onChange={(value) =>
                    changeAuth({ captcha_provider: value as CaptchaProvider })
                  }
                />
              </Lockable>
              {authDraft.captcha_provider === 'turnstile' && (
                <>
                  <Label>Turnstile 站点密钥（Site Key）</Label>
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
                  <SecretField
                    label="Turnstile 服务端密钥（Secret Key）"
                    value={authDraft.turnstile_secret_key}
                    onChangeText={(value) => changeAuth({ turnstile_secret_key: value })}
                    hasSecret={authRow.has_turnstile_secret}
                    clear={authDraft.clear_turnstile_secret}
                    onClearChange={(value) => changeAuth({ clear_turnstile_secret: value })}
                    placeholder="Turnstile 服务端密钥"
                    disabled={authLocked}
                  />
                </>
              )}
              {authDraft.captcha_provider === 'tencent' && (
                <>
                  <Label>应用 ID（CaptchaAppId）</Label>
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
                  <Label>接口地域</Label>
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
                </>
              )}
              {authDraft.captcha_provider === 'aliyun' && (
                <>
                  <Label>AccessKey ID</Label>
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
                  <Label>场景 ID（SceneId）</Label>
                  <Field
                    accessibilityLabel="阿里云验证码场景 ID（SceneId）"
                    autoCapitalize="none"
                    autoCorrect={false}
                    editable={!authLocked}
                    maxLength={100}
                    placeholder="验证码 2.0 场景 ID"
                    value={authDraft.aliyun_captcha_scene_id}
                    onChangeText={(value) => changeAuth({ aliyun_captcha_scene_id: value })}
                  />
                  <Label>前端前缀（Prefix）</Label>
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
                  <Label>接口端点</Label>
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
                </>
              )}
            </SettingsSection>

            <SettingsSection title="通用 OIDC SSO">
              <SwitchRow
                title="启用统一身份认证登录"
                description="开启后网页登录页显示统一身份认证登录入口；回调地址填当前域名下的 /api/v1/auth/oidc/callback。"
                value={authDraft.oidc_enabled}
                onValueChange={(value) => changeAuth({ oidc_enabled: value })}
                disabled={authLocked}
              />
              {authDraft.oidc_enabled && (
                <>
                  <Label>Issuer</Label>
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
                  <Label>Client ID</Label>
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
                  <Label>登录按钮名称</Label>
                  <Field
                    accessibilityLabel="OIDC 登录按钮名称"
                    editable={!authLocked}
                    maxLength={100}
                    placeholder="统一身份认证"
                    value={authDraft.oidc_provider_name}
                    onChangeText={(value) => changeAuth({ oidc_provider_name: value })}
                  />
                  <Label>Scopes</Label>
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
                  <Label>允许登录邮箱（逗号分隔）</Label>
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
                  <Label>允许登录 Subject（逗号分隔）</Label>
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
                  <Label>回调地址（可选）</Label>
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
                  <Label>登录成功跳转路径</Label>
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
