<script setup lang="ts">
import { DEFAULT_SITE_AUTHOR, 使用设置存储 } from '@feathernest/domain/system'
import { MusicSettingsPage } from '@feathernest/module-music/admin'
import { RefreshButton, 补足刷新时长 } from '@feathernest/ui'
import '@feathernest/ui/styles/manager.css'
import {
  ElAlert,
  ElButton,
  ElCheckbox,
  ElInput,
  ElMessage,
  ElOption,
  ElRadioButton,
  ElRadioGroup,
  ElSelect,
  ElSwitch,
  ElTag,
} from 'element-plus'
import { computed, onMounted, reactive, ref } from 'vue'
import { 获取API错误消息 } from '../../../../shared/api'
import {
  更新管理设置,
  更新认证设置,
  获取SSG状态,
  获取管理设置,
  获取认证设置,
  触发SSG重建,
} from '../../api'
import type {
  AuthSettings,
  AuthSettingsUpdatePayload,
  CaptchaProvider,
  SSGStatus,
  SSGUpdateMode,
} from '../../types'
import BackupSettingsPanel from '../components/数据备份面板.vue'

const settingsStore = 使用设置存储()
const loading = ref(true)
const loadError = ref(false)
const saving = ref(false)
const rebuildingSsg = ref(false)
const commentsEnabled = ref(true)
const commentsHidden = ref(false)
const commentsRequireApproval = ref(true)
const toolsEnabled = ref(true)
const aiChatEnabled = ref(false)
const feedShowUnpublished = ref(false)
const siteAuthor = ref(DEFAULT_SITE_AUTHOR)
const siteAuthorDraft = ref(DEFAULT_SITE_AUTHOR)
const ssgUpdateMode = ref<SSGUpdateMode>('on_publish')
const ssgScheduleIntervalMinutes = ref(60)
const ssgStatus = ref<SSGStatus | null>(null)

interface 认证表单 {
  captcha_provider: CaptchaProvider
  turnstile_site_key: string
  turnstile_secret_key: string
  clear_turnstile_secret: boolean
  tencent_captcha_app_id: string
  tencent_captcha_app_secret_key: string
  clear_tencent_captcha_app_secret: boolean
  tencent_captcha_region: string
  aliyun_captcha_access_key_id: string
  aliyun_captcha_access_key_secret: string
  clear_aliyun_captcha_access_key_secret: boolean
  aliyun_captcha_scene_id: string
  aliyun_captcha_prefix: string
  aliyun_captcha_endpoint: string
  oidc_enabled: boolean
  oidc_issuer: string
  oidc_client_id: string
  oidc_client_secret: string
  clear_oidc_client_secret: boolean
  oidc_scopes: string
  oidc_provider_name: string
  oidc_allowed_emails: string
  oidc_allowed_subjects: string
  oidc_redirect_uri: string
  oidc_redirect_path: string
}

const 认证表单初始值: 认证表单 = {
  captcha_provider: '',
  turnstile_site_key: '',
  turnstile_secret_key: '',
  clear_turnstile_secret: false,
  tencent_captcha_app_id: '',
  tencent_captcha_app_secret_key: '',
  clear_tencent_captcha_app_secret: false,
  tencent_captcha_region: 'ap-guangzhou',
  aliyun_captcha_access_key_id: '',
  aliyun_captcha_access_key_secret: '',
  clear_aliyun_captcha_access_key_secret: false,
  aliyun_captcha_scene_id: '',
  aliyun_captcha_prefix: '',
  aliyun_captcha_endpoint: 'captcha.cn-shanghai.aliyuncs.com',
  oidc_enabled: false,
  oidc_issuer: '',
  oidc_client_id: '',
  oidc_client_secret: '',
  clear_oidc_client_secret: false,
  oidc_scopes: 'openid profile email',
  oidc_provider_name: '统一身份认证',
  oidc_allowed_emails: '',
  oidc_allowed_subjects: '',
  oidc_redirect_uri: '',
  oidc_redirect_path: '/',
}

const authForm = reactive<认证表单>({ ...认证表单初始值 })
const authSettings = ref<AuthSettings | null>(null)
const authLoading = ref(true)
const authError = ref(false)
const authSaving = ref(false)

const SSG定时间隔选项 = [
  { label: '每 15 分钟', value: 15 },
  { label: '每 30 分钟', value: 30 },
  { label: '每 1 小时', value: 60 },
  { label: '每 6 小时', value: 360 },
  { label: '每 12 小时', value: 720 },
  { label: '每 24 小时', value: 1440 },
]

const ssg状态标签 = computed<{ type: 'success' | 'warning' | 'info' | 'danger'; text: string }>(() => {
  const 状态 = ssgStatus.value
  if (!状态) return { type: 'info', text: '加载中' }
  if (!状态.configured) return { type: 'info', text: '未启用内网服务' }
  if (!状态.reachable) return { type: 'danger', text: '服务不可达' }
  if (状态.status === 'running') return { type: 'warning', text: '生成中' }
  if (状态.last_error) return { type: 'danger', text: '上次失败' }
  return { type: 'success', text: '就绪' }
})

const ssg摘要文案 = computed(() => {
  const 状态 = ssgStatus.value
  if (!状态) return '正在获取运行状态…'
  if (!状态.configured) return '当前未配置 SSG_SERVICE_URL'
  if (!状态.reachable) return `无法连接 SSG 服务：${状态.last_error || '请检查容器状态'}`
  if (状态.status === 'running') return `正在执行更新（${状态.last_reason || '增量生成'}）`
  if (状态.last_error) return `上次执行失败：${状态.last_error}`
  if (状态.last_result) {
    const 结果 = 状态.last_result
    const 时间 = 状态.last_finished_at ? new Date(状态.last_finished_at).toLocaleString() : ''
    if (!结果.changed) {
      return `上次检查（${时间}）无公开内容变更，已跳过渲染`
    }
    return `上次更新（${时间}）：渲染 ${结果.rendered_routes.length} 页，移除 ${结果.removed_routes.length} 页，耗时 ${(结果.duration_ms / 1000).toFixed(1)}s`
  }
  return '尚未执行运行期增量更新'
})

function 应用设置(data: Awaited<ReturnType<typeof 获取管理设置>>) {
  siteAuthor.value = data.site_author || DEFAULT_SITE_AUTHOR
  siteAuthorDraft.value = siteAuthor.value
  commentsEnabled.value = data.comments_enabled !== false
  commentsHidden.value = data.comments_hidden === true
  commentsRequireApproval.value = data.comments_require_approval !== false
  toolsEnabled.value = data.tools_enabled !== false
  aiChatEnabled.value = data.ai_chat_enabled !== false
  feedShowUnpublished.value = data.feed_show_unpublished === true
  ssgUpdateMode.value = data.ssg_update_mode === 'scheduled' ? 'scheduled' : 'on_publish'
  ssgScheduleIntervalMinutes.value = data.ssg_schedule_interval_minutes || 60
}

async function fetchSsgStatus() {
  try {
    ssgStatus.value = await 获取SSG状态()
  } catch (error) {
    console.error('系统设置：获取 SSG 状态失败', error)
  }
}

async function fetchSettings() {
  const 开始时刻 = performance.now()
  loading.value = true
  try {
    const [data] = await Promise.all([获取管理设置(), fetchSsgStatus()])
    应用设置(data)
    loadError.value = false
  } catch (error) {
    loadError.value = true
    console.error('系统设置：加载全站配置失败', error)
  } finally {
    await 补足刷新时长(开始时刻)
    loading.value = false
  }
}

async function saveSettings(payload: {
  site_author?: string
  comments_enabled?: boolean
  comments_hidden?: boolean
  comments_require_approval?: boolean
  tools_enabled?: boolean
  ai_chat_enabled?: boolean
  feed_show_unpublished?: boolean
  ssg_update_mode?: SSGUpdateMode
  ssg_schedule_interval_minutes?: number
}) {
  saving.value = true
  try {
    const data = await 更新管理设置(payload)
    应用设置(data)
    // 管理页保存后同步公开设置存储，避免当前应用继续使用旧值。
    await settingsStore.fetchPublicSettings()
    ElMessage.success('设置已保存')
  } catch (error) {
    console.error('系统设置：保存全站配置失败', error)
    ElMessage.error(获取API错误消息(error, '保存失败'))
  } finally {
    saving.value = false
  }
}

async function saveSiteAuthor() {
  const 文本 = siteAuthorDraft.value.trim()
  if (!文本) {
    ElMessage.warning('站点作者名不能为空')
    return
  }
  if (文本 === siteAuthor.value) return
  await saveSettings({ site_author: 文本 })
}

function saveCommentsEnabled(value: string | number | boolean) {
  return saveSettings({ comments_enabled: Boolean(value) })
}

function saveCommentsHidden(value: string | number | boolean) {
  return saveSettings({ comments_hidden: Boolean(value) })
}

function saveCommentsRequireApproval(value: string | number | boolean) {
  return saveSettings({ comments_require_approval: Boolean(value) })
}

function saveToolsEnabled(value: string | number | boolean) {
  return saveSettings({ tools_enabled: Boolean(value) })
}

function saveAiChatEnabled(value: string | number | boolean) {
  return saveSettings({ ai_chat_enabled: Boolean(value) })
}

function saveFeedShowUnpublished(value: string | number | boolean) {
  return saveSettings({ feed_show_unpublished: Boolean(value) })
}

function saveSsgUpdateMode(value: string | number | boolean | undefined) {
  const mode: SSGUpdateMode = value === 'scheduled' ? 'scheduled' : 'on_publish'
  return saveSettings({ ssg_update_mode: mode })
}

function saveSsgScheduleInterval(value: number) {
  return saveSettings({ ssg_schedule_interval_minutes: value })
}

function 应用认证设置(data: AuthSettings) {
  authSettings.value = data
  authForm.captcha_provider = data.captcha_provider
  authForm.turnstile_site_key = data.turnstile_site_key
  authForm.turnstile_secret_key = ''
  authForm.clear_turnstile_secret = false
  authForm.tencent_captcha_app_id = data.tencent_captcha_app_id
  authForm.tencent_captcha_app_secret_key = ''
  authForm.clear_tencent_captcha_app_secret = false
  authForm.tencent_captcha_region = data.tencent_captcha_region || 'ap-guangzhou'
  authForm.aliyun_captcha_access_key_id = data.aliyun_captcha_access_key_id
  authForm.aliyun_captcha_access_key_secret = ''
  authForm.clear_aliyun_captcha_access_key_secret = false
  authForm.aliyun_captcha_scene_id = data.aliyun_captcha_scene_id
  authForm.aliyun_captcha_prefix = data.aliyun_captcha_prefix
  authForm.aliyun_captcha_endpoint =
    data.aliyun_captcha_endpoint || 'captcha.cn-shanghai.aliyuncs.com'
  authForm.oidc_enabled = data.oidc_enabled
  authForm.oidc_issuer = data.oidc_issuer
  authForm.oidc_client_id = data.oidc_client_id
  authForm.oidc_client_secret = ''
  authForm.clear_oidc_client_secret = false
  authForm.oidc_scopes = data.oidc_scopes || 'openid profile email'
  authForm.oidc_provider_name = data.oidc_provider_name || '统一身份认证'
  authForm.oidc_allowed_emails = data.oidc_allowed_emails
  authForm.oidc_allowed_subjects = data.oidc_allowed_subjects
  authForm.oidc_redirect_uri = data.oidc_redirect_uri
  authForm.oidc_redirect_path = data.oidc_redirect_path || '/'
}

async function fetchAuthSettings() {
  authLoading.value = true
  try {
    const data = await 获取认证设置()
    应用认证设置(data)
    authError.value = false
  } catch (error) {
    authError.value = true
    console.error('系统设置：加载认证配置失败', error)
  } finally {
    authLoading.value = false
  }
}

function 收集密钥输入(clear: boolean, value: string): string | undefined {
  if (clear) return ''
  const trimmed = value.trim()
  return trimmed || undefined
}

async function saveAuthSettings() {
  authSaving.value = true
  try {
    const payload: AuthSettingsUpdatePayload = {
      captcha_provider: authForm.captcha_provider,
      turnstile_site_key: authForm.turnstile_site_key.trim(),
      tencent_captcha_app_id: authForm.tencent_captcha_app_id.trim(),
      tencent_captcha_region: authForm.tencent_captcha_region.trim(),
      aliyun_captcha_access_key_id: authForm.aliyun_captcha_access_key_id.trim(),
      aliyun_captcha_scene_id: authForm.aliyun_captcha_scene_id.trim(),
      aliyun_captcha_prefix: authForm.aliyun_captcha_prefix.trim(),
      aliyun_captcha_endpoint: authForm.aliyun_captcha_endpoint.trim(),
      oidc_enabled: authForm.oidc_enabled,
      oidc_issuer: authForm.oidc_issuer.trim(),
      oidc_client_id: authForm.oidc_client_id.trim(),
      oidc_scopes: authForm.oidc_scopes.trim(),
      oidc_provider_name: authForm.oidc_provider_name.trim(),
      oidc_allowed_emails: authForm.oidc_allowed_emails.trim(),
      oidc_allowed_subjects: authForm.oidc_allowed_subjects.trim(),
      oidc_redirect_uri: authForm.oidc_redirect_uri.trim(),
      oidc_redirect_path: authForm.oidc_redirect_path.trim(),
    }
    const turnstileSecret = 收集密钥输入(
      authForm.clear_turnstile_secret,
      authForm.turnstile_secret_key,
    )
    if (turnstileSecret !== undefined) payload.turnstile_secret_key = turnstileSecret
    const tencentSecret = 收集密钥输入(
      authForm.clear_tencent_captcha_app_secret,
      authForm.tencent_captcha_app_secret_key,
    )
    if (tencentSecret !== undefined) payload.tencent_captcha_app_secret_key = tencentSecret
    const aliyunSecret = 收集密钥输入(
      authForm.clear_aliyun_captcha_access_key_secret,
      authForm.aliyun_captcha_access_key_secret,
    )
    if (aliyunSecret !== undefined) payload.aliyun_captcha_access_key_secret = aliyunSecret
    const oidcSecret = 收集密钥输入(
      authForm.clear_oidc_client_secret,
      authForm.oidc_client_secret,
    )
    if (oidcSecret !== undefined) payload.oidc_client_secret = oidcSecret
    const data = await 更新认证设置(payload)
    应用认证设置(data)
    ElMessage.success('认证配置已保存')
  } catch (error) {
    console.error('系统设置：保存认证配置失败', error)
    ElMessage.error(获取API错误消息(error, '认证配置保存失败'))
  } finally {
    authSaving.value = false
  }
}

async function handleRebuildSsg() {
  rebuildingSsg.value = true
  try {
    await 触发SSG重建('incremental')
    ElMessage.success('已提交增量更新任务')
    await fetchSsgStatus()
  } catch (error) {
    console.error('系统设置：触发 SSG 增量更新失败', error)
    ElMessage.error(获取API错误消息(error, '触发失败'))
  } finally {
    rebuildingSsg.value = false
  }
}

onMounted(() => {
  void fetchSettings()
  void fetchAuthSettings()
})
</script>

<template>
  <div class="manager-page settings-manager">
    <header class="manager-head">
      <div>
        <h1>系统设置</h1>
        <p>全站前台开关与运行策略，修改后立即保存，无需单独提交</p>
      </div>
      <div class="manager-head-actions">
        <RefreshButton :loading="loading" @click="fetchSettings" />
      </div>
    </header>

    <ElAlert
      v-if="loadError"
      class="settings-alert"
      title="全站配置加载失败，请点右上角「刷新」重试"
      type="error"
      :closable="false"
      show-icon
    />

    <div v-else v-loading="loading" class="settings-column">
      <section class="settings-panel">
        <header><span>站点展示</span></header>

        <div class="settings-row">
          <div class="settings-copy">
            <strong>站点作者名</strong>
          </div>
          <div class="site-author-edit">
            <ElInput
              v-model="siteAuthorDraft"
              maxlength="40"
              placeholder="输入站点作者名"
              class="site-author-input"
              @keyup.enter="saveSiteAuthor"
            />
            <ElButton
              type="primary"
              :loading="saving"
              :disabled="saving || !siteAuthorDraft.trim() || siteAuthorDraft.trim() === siteAuthor"
              @click="saveSiteAuthor"
            >
              保存
            </ElButton>
          </div>
        </div>
      </section>

      <section class="settings-panel">
        <header><span>评论区</span></header>

        <div class="settings-row">
          <div class="settings-copy">
            <strong>关闭评论区</strong>
            <span>关闭后博客会显示“评论区已关闭”</span>
          </div>
          <ElSwitch
            :model-value="commentsEnabled"
            :loading="saving"
            @update:model-value="saveCommentsEnabled"
          />
        </div>

        <div class="settings-row">
          <div class="settings-copy">
            <strong>隐藏评论区</strong>
            <span>优先级高于“关闭评论区”</span>
          </div>
          <ElSwitch
            :model-value="commentsHidden"
            :loading="saving"
            @update:model-value="saveCommentsHidden"
          />
        </div>

        <div class="settings-row">
          <div class="settings-copy">
            <strong>游客评论需审核</strong>
          </div>
          <ElSwitch
            :model-value="commentsRequireApproval"
            :loading="saving"
            @update:model-value="saveCommentsRequireApproval"
          />
        </div>
      </section>

      <section class="settings-panel">
        <header><span>工具页面</span></header>

        <div class="settings-row">
          <div class="settings-copy">
            <strong>显示工具页面</strong>
            <span>关闭后博客页面不显示工具入口</span>
          </div>
          <ElSwitch
            :model-value="toolsEnabled"
            :loading="saving"
            @update:model-value="saveToolsEnabled"
          />
        </div>
      </section>

      <section class="settings-panel">
        <header><span>文章流</span></header>

        <div class="settings-row">
          <div class="settings-copy">
            <strong>登录时显示未发布文章</strong>
          </div>
          <ElSwitch
            :model-value="feedShowUnpublished"
            :loading="saving"
            @update:model-value="saveFeedShowUnpublished"
          />
        </div>
      </section>

      <section class="settings-panel">
        <header><span>AI 对话</span></header>

        <div class="settings-row">
          <div class="settings-copy">
            <strong>显示 AI 对话挂件</strong>
            <span>仅影响博客首页是否显示</span>
          </div>
          <ElSwitch
            :model-value="aiChatEnabled"
            :loading="saving"
            @update:model-value="saveAiChatEnabled"
          />
        </div>
      </section>

      <section class="settings-panel">
        <header>
          <span>静态页面生成（SSG）</span>
          <ElTag
            class="ssg-status-tag"
            :type="ssg状态标签.type"
            size="small"
            effect="light"
          >
            {{ ssg状态标签.text }}
          </ElTag>
        </header>

        <div class="settings-row">
          <div class="settings-copy ssg-mode-copy">
            <div class="ssg-mode-head">
              <strong>更新方式</strong>
              <ElRadioGroup
                class="ssg-mode-switch"
                :model-value="ssgUpdateMode"
                :disabled="saving"
                size="small"
                @update:model-value="saveSsgUpdateMode"
              >
                <ElRadioButton value="on_publish">发布后更新</ElRadioButton>
                <ElRadioButton value="scheduled">定时更新</ElRadioButton>
              </ElRadioGroup>
            </div>
            <span>二选一：文章发布/更新/撤下后立即防抖更新，或按固定周期自动比对差异并增量生成</span>
          </div>
        </div>

        <div v-if="ssgUpdateMode === 'scheduled'" class="settings-row">
          <div class="settings-copy">
            <strong>定时检查间隔</strong>
            <span>按设定周期对比公开文章与动态指纹，无变更时不启动浏览器</span>
          </div>
          <ElSelect
            :model-value="ssgScheduleIntervalMinutes"
            :disabled="saving"
            size="small"
            class="ssg-interval-select"
            @update:model-value="saveSsgScheduleInterval"
          >
            <ElOption
              v-for="item in SSG定时间隔选项"
              :key="item.value"
              :label="item.label"
              :value="item.value"
            />
          </ElSelect>
        </div>

        <div class="settings-row">
          <div class="settings-copy">
            <strong>运行状态</strong>
            <span>{{ ssg摘要文案 }}</span>
          </div>
          <ElButton
            size="small"
            :loading="rebuildingSsg"
            :disabled="!ssgStatus?.configured || !ssgStatus?.reachable"
            @click="handleRebuildSsg"
          >
            立刻检查更新
          </ElButton>
        </div>
      </section>

      <BackupSettingsPanel />

      <MusicSettingsPage />

      <section class="settings-panel auth-settings-panel">
        <header class="auth-header">
          <span>认证与登录</span>
          <ElButton type="primary" size="small" :loading="authSaving" @click="saveAuthSettings">
            保存
          </ElButton>
        </header>

        <ElAlert
          v-if="authError"
          class="settings-alert"
          title="认证配置加载失败，请刷新页面重试"
          type="error"
          :closable="false"
          show-icon
        />

        <div v-else v-loading="authLoading" class="auth-settings-body">
          <div class="auth-group">
            <div class="settings-row">
              <div class="settings-copy">
                <strong>人机验证</strong>
                <span>留空关闭；仅在登录时要求完成验证</span>
              </div>
              <ElSelect
                v-model="authForm.captcha_provider"
                class="auth-control"
                aria-label="验证方案"
              >
                <ElOption label="关闭" value="" />
                <ElOption label="Cloudflare Turnstile" value="turnstile" />
                <ElOption label="腾讯云验证码" value="tencent" />
                <ElOption label="阿里云验证码 2.0" value="aliyun" />
              </ElSelect>
            </div>

            <div v-if="authForm.captcha_provider === 'turnstile'" class="auth-fields">
              <div class="auth-field">
                <label>Site Key</label>
                <ElInput v-model="authForm.turnstile_site_key" placeholder="Turnstile 站点密钥" />
              </div>
              <div class="auth-field">
                <label>Secret Key</label>
                <ElInput
                  v-model="authForm.turnstile_secret_key"
                  type="password"
                  show-password
                  :disabled="authForm.clear_turnstile_secret"
                  :placeholder="authSettings?.has_turnstile_secret ? '已保存密钥，留空沿用' : 'Turnstile 服务端密钥'"
                />
                <ElCheckbox
                  v-if="authSettings?.has_turnstile_secret"
                  v-model="authForm.clear_turnstile_secret"
                >
                  清除已保存密钥
                </ElCheckbox>
              </div>
            </div>

            <div v-if="authForm.captcha_provider === 'tencent'" class="auth-fields">
              <div class="auth-field">
                <label>CaptchaAppId</label>
                <ElInput v-model="authForm.tencent_captcha_app_id" placeholder="腾讯云验证码应用 ID" />
              </div>
              <div class="auth-field">
                <label>AppSecretKey</label>
                <ElInput
                  v-model="authForm.tencent_captcha_app_secret_key"
                  type="password"
                  show-password
                  :disabled="authForm.clear_tencent_captcha_app_secret"
                  :placeholder="authSettings?.has_tencent_captcha_app_secret ? '已保存密钥，留空沿用' : '腾讯云验证码应用密钥'"
                />
                <ElCheckbox
                  v-if="authSettings?.has_tencent_captcha_app_secret"
                  v-model="authForm.clear_tencent_captcha_app_secret"
                >
                  清除已保存密钥
                </ElCheckbox>
              </div>
              <div class="auth-field">
                <label>接口地域</label>
                <ElInput v-model="authForm.tencent_captcha_region" placeholder="ap-guangzhou" />
              </div>
            </div>

            <div v-if="authForm.captcha_provider === 'aliyun'" class="auth-fields">
              <div class="auth-field">
                <label>AccessKey ID</label>
                <ElInput v-model="authForm.aliyun_captcha_access_key_id" placeholder="阿里云 AccessKey ID" />
              </div>
              <div class="auth-field">
                <label>AccessKey Secret</label>
                <ElInput
                  v-model="authForm.aliyun_captcha_access_key_secret"
                  type="password"
                  show-password
                  :disabled="authForm.clear_aliyun_captcha_access_key_secret"
                  :placeholder="authSettings?.has_aliyun_captcha_access_key_secret ? '已保存密钥，留空沿用' : '阿里云 AccessKey Secret'"
                />
                <ElCheckbox
                  v-if="authSettings?.has_aliyun_captcha_access_key_secret"
                  v-model="authForm.clear_aliyun_captcha_access_key_secret"
                >
                  清除已保存密钥
                </ElCheckbox>
              </div>
              <div class="auth-field">
                <label>SceneId</label>
                <ElInput v-model="authForm.aliyun_captcha_scene_id" placeholder="验证码 2.0 场景 ID" />
              </div>
              <div class="auth-field">
                <label>Prefix</label>
                <ElInput v-model="authForm.aliyun_captcha_prefix" placeholder="验证码 2.0 前端 Prefix" />
              </div>
              <div class="auth-field">
                <label>接口端点</label>
                <ElInput
                  v-model="authForm.aliyun_captcha_endpoint"
                  placeholder="captcha.cn-shanghai.aliyuncs.com"
                />
              </div>
            </div>
          </div>

          <div class="auth-group">
            <div class="settings-row">
              <div class="settings-copy">
                <strong>通用 OIDC SSO</strong>
                <span>回调地址填当前域名下的 /api/v1/auth/oidc/callback</span>
              </div>
              <div class="auth-switch">
                <ElSwitch v-model="authForm.oidc_enabled" aria-label="启用统一身份认证登录" />
              </div>
            </div>

            <div v-if="authForm.oidc_enabled" class="auth-fields">
              <div class="auth-field">
                <label>Issuer</label>
                <ElInput v-model="authForm.oidc_issuer" placeholder="https://id.example.com/realms/main" />
              </div>
              <div class="auth-field">
                <label>Client ID</label>
                <ElInput v-model="authForm.oidc_client_id" placeholder="OIDC 客户端 ID" />
              </div>
              <div class="auth-field">
                <label>Client Secret</label>
                <ElInput
                  v-model="authForm.oidc_client_secret"
                  type="password"
                  show-password
                  :disabled="authForm.clear_oidc_client_secret"
                  :placeholder="authSettings?.has_oidc_client_secret ? '已保存密钥，留空沿用' : 'OIDC 客户端密钥'"
                />
                <ElCheckbox v-if="authSettings?.has_oidc_client_secret" v-model="authForm.clear_oidc_client_secret">
                  清除已保存密钥
                </ElCheckbox>
              </div>
              <div class="auth-field">
                <label>登录按钮名称</label>
                <ElInput v-model="authForm.oidc_provider_name" placeholder="统一身份认证" />
              </div>
              <div class="auth-field">
                <label>Scopes</label>
                <ElInput v-model="authForm.oidc_scopes" placeholder="openid profile email" />
              </div>
              <div class="auth-field">
                <label>允许登录邮箱（逗号分隔）</label>
                <ElInput v-model="authForm.oidc_allowed_emails" placeholder="留空表示首次登录自动绑定当前用户" />
              </div>
              <div class="auth-field">
                <label>允许登录 Subject（逗号分隔）</label>
                <ElInput v-model="authForm.oidc_allowed_subjects" placeholder="可选白名单" />
              </div>
              <div class="auth-field">
                <label>回调地址（可选）</label>
                <ElInput
                  v-model="authForm.oidc_redirect_uri"
                  placeholder="留空按请求站点地址自动推断"
                />
              </div>
              <div class="auth-field">
                <label>登录成功跳转路径</label>
                <ElInput v-model="authForm.oidc_redirect_path" placeholder="/" />
              </div>
            </div>
          </div>

        </div>
      </section>
    </div>
  </div>
</template>

<style scoped>
.settings-manager {
  overflow-y: auto;
}

.settings-alert {
  margin-top: 18px;
}

/* 单栏：面板各管一组开关；限宽 980 并水平居中 */
.settings-column {
  display: flex;
  flex-direction: column;
  gap: 14px;
  width: 100%;
  max-width: 980px;
  margin: 18px auto 24px;
}

.settings-panel {
  padding: 15px 17px 16px;
  border: 1px solid var(--manager-line);
  border-radius: 7px;
}

.settings-panel > header {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-bottom: 6px;
  padding-bottom: 11px;
  /* 与数据统计页的面板标题线保持同一深浅 */
  border-bottom: 1px solid var(--manager-line);
}

.settings-panel > header > span {
  color: var(--manager-ink);
  font-size: 12.5px;
  font-weight: 500;
}

/* 行内文案在左、控件贴右；组内多行之间只留一条细线 */
.settings-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 7px 0;
}

.settings-row + .settings-row {
  border-top: 1px solid var(--manager-line-soft);
}

.settings-copy {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.settings-copy strong {
  color: var(--manager-ink);
  font-size: 12px;
  font-weight: 500;
}

.settings-copy span {
  color: var(--manager-placeholder);
  font-size: 11px;
  line-height: 1.5;
}

/* 站点作者名输入与保存按钮并排靠右，窄屏时输入框自适应宽度。 */
.site-author-edit {
  display: flex;
  align-items: center;
  flex-shrink: 0;
  gap: 8px;
}

.site-author-input {
  width: 200px;
}

.ssg-mode-copy {
  flex: 1;
}

.ssg-mode-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.ssg-mode-switch {
  flex-shrink: 0;
}

.ssg-mode-switch :deep(.el-radio-button__inner) {
  padding-right: 10px;
  padding-left: 10px;
}

.ssg-interval-select {
  width: 132px;
  flex-shrink: 0;
}

/*
 * 状态卡片：浅色模式使用带底色的浅色卡片（与深色模式的绿色底色卡片对应），
 * 文字取深一档的颜色保证对比度；深色模式由全局 .dark .el-tag--* 接管。
 */
.ssg-status-tag {
  margin-left: auto;
  font-weight: 500;
}

html:not(.dark) .ssg-status-tag.el-tag--success {
  color: var(--el-color-success-dark-2);
  border-color: var(--el-color-success-light-8);
}

html:not(.dark) .ssg-status-tag.el-tag--warning {
  color: var(--el-color-warning-dark-2);
  border-color: var(--el-color-warning-light-8);
}

html:not(.dark) .ssg-status-tag.el-tag--danger {
  color: var(--el-color-danger-dark-2);
  border-color: var(--el-color-danger-light-8);
}

html:not(.dark) .ssg-status-tag.el-tag--info {
  color: var(--el-text-color-regular);
  border-color: var(--el-border-color-light);
}

@media (max-width: 640px) {
  .settings-row {
    align-items: flex-start;
    flex-direction: column;
    gap: 8px;
  }

  .site-author-edit {
    width: 100%;
  }

  .site-author-input {
    flex: 1;
    width: auto;
  }
}
.auth-settings-panel > header .el-button {
  margin-left: auto;
}

.auth-settings-panel :deep(.el-tag) {
  margin-right: 4px;
}

.auth-settings-body {
  display: flex;
  flex-direction: column;
  gap: 16px;
  padding-top: 10px;
}

.auth-group {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding-bottom: 14px;
  border-bottom: 1px solid var(--manager-line-soft);
}

.auth-group:last-of-type {
  border-bottom: 0;
  padding-bottom: 0;
}

.auth-group__head {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.auth-group__head strong {
  color: var(--manager-ink);
  font-size: 12.5px;
  font-weight: 500;
}

.auth-group__head span {
  color: var(--manager-muted, var(--text-tertiary));
  font-size: 12px;
  line-height: 1.5;
}

.auth-fields {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px 16px;
}

.auth-field {
  display: flex;
  flex-direction: column;
  gap: 5px;
  min-width: 0;
}

.auth-field > label {
  color: var(--manager-ink);
  font-size: 12px;
  opacity: 0.85;
}

.auth-control {
  width: 220px;
  flex-shrink: 0;
}

.auth-switch {
  display: flex;
  align-items: center;
  flex-shrink: 0;
}

@media (max-width: 640px) {
  .auth-control {
    width: 100%;
  }
}

.auth-actions {
  display: flex;
  justify-content: flex-end;
  padding-top: 2px;
}

@media (max-width: 720px) {
  .auth-fields {
    grid-template-columns: 1fr;
  }
}
</style>
