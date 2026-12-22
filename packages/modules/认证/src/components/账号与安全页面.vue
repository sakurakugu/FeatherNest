<script setup lang="ts">
import { ArrowLeftBold, CopyDocument, Delete, FolderOpened, Key } from '@element-plus/icons-vue'
import { 获取API错误消息, 解析当前API基地址 } from '@feathernest/api'
import type { LoginSessionInfo, WebDAVCredentialInfo } from '@feathernest/domain/auth'
import {
  使用认证存储,
  创建WebDAV凭证,
  更新WebDAV凭证,
  吊销WebDAV凭证,
  撤销所有浏览器会话,
  撤销所有设备会话,
  撤销浏览器会话,
  撤销设备会话,
  获取WebDAV凭证,
  获取全部登录会话,
} from '@feathernest/domain/auth'
import { AppIconButton, RefreshButton, SortDirectionIcon, 补足刷新时长 } from '@feathernest/ui'
import '@feathernest/ui/styles/manager.css'
import {
  ElAlert,
  ElButton,
  ElDialog,
  ElIcon,
  ElInput,
  ElMessage,
  ElPopconfirm,
  ElRadio,
  ElRadioGroup,
  ElSkeleton,
} from 'element-plus'
import { computed, onMounted, ref } from 'vue'
import { useRouter, type RouteLocationRaw } from 'vue-router'
import AccountProfilePanel from './账号资料面板.vue'
import FolderPickerDialog from '@feathernest/module-files/components/文件夹选择弹窗.vue'

type SessionTableItem = LoginSessionInfo

const props = withDefaults(
  defineProps<{
    infoTitle?: string
    showBack?: boolean
    backTo?: string
    sessionEndRedirect?: RouteLocationRaw
  }>(),
  {
    infoTitle:
      '这里同时管理浏览器 Cookie 登录与原生设备令牌会话。浏览器会话按当前账号的登录记录展示。',
    showBack: false,
    backTo: '/',
    sessionEndRedirect: () => ({ path: '/' }),
  },
)

const profilePanel = ref<InstanceType<typeof AccountProfilePanel> | null>(null)

const auth = 使用认证存储()
const router = useRouter()
const loading = ref(true)
const refreshing = ref(false)
const revokingSessionId = ref<string | null>(null)
const revokingAll = ref(false)
const 显示历史会话 = ref(false)
const sessions = ref<SessionTableItem[]>([])
const webdavCredentials = ref<WebDAVCredentialInfo[]>([])
const webdavUsernameInput = ref('')
const webdavRootFolderId = ref<string | null>(null)
const webdavRootFolderPath = ref('')
const webdavExposeRootFolder = ref(false)
const webdavFolderPickerVisible = ref(false)
const webdavTokenResult = ref<string | null>(null)
const webdavTokenUsername = ref<string | null>(null)
const webdavCreating = ref(false)
const webdavRevokingId = ref<string | null>(null)
const webdavEditVisible = ref(false)
const webdavEditingCredential = ref<WebDAVCredentialInfo | null>(null)
const webdavEditRootFolderId = ref<string | null>(null)
const webdavEditRootFolderPath = ref('')
const webdavEditExposed = ref(false)
const webdavEditFolderPickerVisible = ref(false)
const webdavUpdating = ref(false)
const sessionGridColumns = 'minmax(190px, 1.4fr) 120px minmax(150px, 1fr) 150px 150px 64px'
type SessionSortField = 'device_name' | 'scope' | 'platform' | 'last_used_at' | 'expires_at'
const 会话排序字段 = ref<SessionSortField | ''>('')
const 会话排序方向 = ref<'asc' | 'desc'>('desc')

const activeSessions = computed(() => sessions.value.filter(isActive))
const historicalSessions = computed(() => sessions.value.filter((session) => !isActive(session)))
const emit = defineEmits<{ 'active-device-count-change': [count: number] }>()

function formatDateTime(value: string | null): string {
  if (!value) {
    return '未记录'
  }
  return new Date(value).toLocaleString('zh-CN', { hour12: false })
}

function 切换会话排序(field: SessionSortField) {
  if (会话排序字段.value !== field) {
    会话排序字段.value = field
    会话排序方向.value = 'asc'
  } else if (会话排序方向.value === 'asc') {
    会话排序方向.value = 'desc'
  } else {
    会话排序字段.value = ''
    会话排序方向.value = 'desc'
  }
}

function 重置会话排序() {
  会话排序字段.value = ''
  会话排序方向.value = 'desc'
}

function 会话排序已启用() {
  return Boolean(会话排序字段.value)
}

function 重置当前会话排序() {
  if (!会话排序字段.value) {
    return
  }
  重置会话排序()
}

function 会话排序图标(field: SessionSortField) {
  if (会话排序字段.value !== field) {
    return ''
  }
  return 会话排序方向.value
}

function 比较会话文本(left: string, right: string) {
  return left.localeCompare(right, 'zh-CN')
}

function 比较会话时间(left: string, right: string) {
  const leftTime = new Date(left).getTime()
  const rightTime = new Date(right).getTime()
  return leftTime - rightTime
}

const 排序后会话列表 = computed(() => {
  if (!会话排序字段.value) {
    return sessions.value
  }
  const direction = 会话排序方向.value === 'asc' ? 1 : -1
  return [...sessions.value].sort((left, right) => {
    let result = 0
    switch (会话排序字段.value) {
      case 'device_name':
        result = 比较会话文本(left.device_name, right.device_name)
        break
      case 'scope':
        result = 比较会话文本(formatScopeLabel(left), formatScopeLabel(right))
        break
      case 'platform':
        result = 比较会话文本(left.platform || '', right.platform || '')
        break
      case 'last_used_at':
        if (!left.last_used_at && !right.last_used_at) break
        if (!left.last_used_at) return 1
        if (!right.last_used_at) return -1
        result = 比较会话时间(left.last_used_at, right.last_used_at)
        break
      case 'expires_at':
        result = 比较会话时间(left.expires_at, right.expires_at)
        break
    }
    return (
      result * direction ||
      比较会话文本(left.device_name, right.device_name) * direction ||
      left.id.localeCompare(right.id)
    )
  })
})

function formatDeviceTypeLabel(deviceType: SessionTableItem['device_type']): string {
  if (deviceType === 'browser') {
    return '浏览器'
  }
  if (deviceType === 'desktop') {
    return '桌面端'
  }
  if (deviceType === 'phone') {
    return '手机端'
  }
  if (deviceType === 'mcp') {
    return 'MCP 令牌'
  }
  if (deviceType === 'webdav') {
    return 'WebDAV 同步'
  }
  return '其他设备'
}

function formatScopeLabel(session: SessionTableItem): string {
  if (session.kind === 'browser') {
    return '浏览器 Cookie'
  }
  if (session.device_type === 'webdav') {
    return 'WebDAV 完整读写'
  }
  if (session.scope === 'mcp_readonly') {
    return 'MCP 只读'
  }
  if (session.scope === 'mcp_full') {
    return 'MCP 读写'
  }
  return '完整客户端权限'
}

function formatPlatformDetail(session: SessionTableItem): string {
  if (session.kind === 'browser') {
    return session.last_ip || '未记录 IP'
  }
  return session.client_version || '未记录版本'
}

function isRevoked(session: SessionTableItem): boolean {
  return session.kind === 'device' && Boolean(session.revoked_at)
}

function isExpired(session: SessionTableItem): boolean {
  return session.kind === 'device' && new Date(session.expires_at).getTime() <= Date.now()
}

function isActive(session: SessionTableItem): boolean {
  if (session.kind === 'browser') {
    return new Date(session.expires_at).getTime() > Date.now()
  }
  return !session.revoked_at && !isExpired(session)
}

function canRevoke(session: SessionTableItem): boolean {
  return session.kind === 'browser' || !session.revoked_at
}

function 构建WebDAV地址(): string {
  const apiBase = 解析当前API基地址()
  if (/^https?:\/\//i.test(apiBase)) {
    try {
      const apiUrl = new URL(apiBase)
      // API 域有较小的请求体限制，WebDAV 统一走主域路径。
      if (apiUrl.hostname === 'api.sakurakugu.com' || apiUrl.hostname === 'api.sakurakugu.top') {
        return `${apiUrl.protocol}//www.sakurakugu.com/dav/`
      }
      return `${apiUrl.origin}/dav/`
    } catch {
      // 解析失败时回退到当前页面地址
    }
  }
  if (typeof window !== 'undefined') {
    return `${window.location.origin}/dav/`
  }
  return '/dav/'
}

const webdavEndpoint = computed(() => 构建WebDAV地址())
const webdavMasterUsername = computed(() => auth.user?.username || '主账号用户名')

async function loadWebdavCredentials() {
  try {
    webdavCredentials.value = await 获取WebDAV凭证()
  } catch (error) {
    console.error('账号与安全：加载 WebDAV 访问密码失败', error)
    ElMessage.error(获取API错误消息(error, '加载 WebDAV 访问密码失败'))
  }
}

function 打开入口文件夹选择() {
  webdavFolderPickerVisible.value = true
}

function 处理入口文件夹选择(payload: { folderId: string | null, path: string }) {
  if (!payload.folderId) {
    ElMessage.warning('请选择一个具体文件夹作为入口文件夹')
    return
  }
  webdavRootFolderId.value = payload.folderId
  webdavRootFolderPath.value = payload.path
}

async function handleCreateWebdav() {
  const username = webdavUsernameInput.value.trim()
  if (!username) {
    ElMessage.warning('请输入 WebDAV 用户名')
    return
  }
  if (!webdavRootFolderId.value) {
    ElMessage.warning('请选择入口文件夹')
    return
  }
  webdavCreating.value = true
  try {
    const result = await 创建WebDAV凭证({
      username,
      root_folder_id: webdavRootFolderId.value,
      root_folder_exposed: webdavExposeRootFolder.value,
    })
    webdavTokenResult.value = result.token
    webdavTokenUsername.value = username
    ElMessage.success('WebDAV 访问密码已生成')
    webdavUsernameInput.value = ''
    webdavRootFolderId.value = null
    webdavRootFolderPath.value = ''
    webdavExposeRootFolder.value = false
    await Promise.all([loadWebdavCredentials(), loadSessions({ silent: true })])
  } catch (error) {
    ElMessage.error(获取API错误消息(error, '生成 WebDAV 访问密码失败'))
  } finally {
    webdavCreating.value = false
  }
}

function 构建凭证地址(credential: WebDAVCredentialInfo): string {
  if (!credential.root_folder_exposed || !credential.root_folder_name) {
    return webdavEndpoint.value
  }
  return `${webdavEndpoint.value}${encodeURIComponent(credential.root_folder_name)}/`
}

function 复制凭证地址(credential: WebDAVCredentialInfo) {
  return 复制文本(构建凭证地址(credential), '该凭证的 WebDAV 地址已复制')
}

function 路径方式文案(exposed: boolean): string {
  return exposed ? '暴露入口文件夹' : '不暴露入口文件夹'
}

function 打开编辑凭证(credential: WebDAVCredentialInfo) {
  webdavEditingCredential.value = credential
  webdavEditRootFolderId.value = credential.root_folder_id
  webdavEditRootFolderPath.value = credential.root_folder_path || credential.root_folder_name || ''
  webdavEditExposed.value = credential.root_folder_exposed
  webdavEditVisible.value = true
}

function 打开编辑入口选择() {
  webdavEditFolderPickerVisible.value = true
}

function 处理编辑入口文件夹选择(payload: { folderId: string | null, path: string }) {
  if (!payload.folderId) {
    ElMessage.warning('请选择一个具体文件夹作为入口文件夹')
    return
  }
  webdavEditRootFolderId.value = payload.folderId
  webdavEditRootFolderPath.value = payload.path
}

async function 提交编辑Webdav() {
  const credential = webdavEditingCredential.value
  if (!credential) return
  if (!webdavEditRootFolderId.value) {
    ElMessage.warning('请选择入口文件夹')
    return
  }
  webdavUpdating.value = true
  try {
    await 更新WebDAV凭证(credential.id, {
      root_folder_id: webdavEditRootFolderId.value,
      root_folder_exposed: webdavEditExposed.value,
    })
    ElMessage.success('WebDAV 设置已更新')
    webdavEditVisible.value = false
    await loadWebdavCredentials()
  } catch (error) {
    ElMessage.error(获取API错误消息(error, '修改 WebDAV 设置失败'))
  } finally {
    webdavUpdating.value = false
  }
}

async function handleRevokeWebdav(credential: WebDAVCredentialInfo) {
  webdavRevokingId.value = credential.id
  try {
    await 吊销WebDAV凭证(credential.id)
    ElMessage.success('WebDAV 访问密码已吊销')
    await Promise.all([loadWebdavCredentials(), loadSessions({ silent: true })])
  } catch (error) {
    ElMessage.error(获取API错误消息(error, '吊销 WebDAV 访问密码失败'))
  } finally {
    webdavRevokingId.value = null
  }
}

async function 复制文本(text: string, successMessage: string) {
  try {
    await navigator.clipboard.writeText(text)
    ElMessage.success(successMessage)
  } catch {
    ElMessage.error('复制失败，请手动选择文本复制')
  }
}

function 复制WebDAV地址() {
  return 复制文本(webdavEndpoint.value, 'WebDAV 地址已复制')
}

function 复制WebDAV密码() {
  if (!webdavTokenResult.value) return
  return 复制文本(webdavTokenResult.value, '访问密码已复制')
}

async function 刷新账号数据() {
  await Promise.all([loadSessions({ silent: true }), loadWebdavCredentials()])
}

async function loadSessions(options: { silent?: boolean } = {}) {
  const { silent = false } = options
  const 开始时刻 = performance.now()
  if (silent) {
    refreshing.value = true
  } else {
    loading.value = true
  }

  try {
    const data = await 获取全部登录会话()
    sessions.value = data
    emit('active-device-count-change', data.filter(isActive).length)
  } catch (error) {
    ElMessage.error(获取API错误消息(error, '加载登录会话失败'))
  } finally {
    await 补足刷新时长(开始时刻)
    loading.value = false
    refreshing.value = false
  }
}

function handleBack() {
  if (props.showBack) {
    void router.push(props.backTo)
  }
}

async function handleRevoke(session: SessionTableItem) {
  revokingSessionId.value = session.id
  try {
    if (session.is_current) {
      if (session.kind === 'browser') {
        await auth.登出()
      } else {
        await 撤销设备会话(session.id)
        auth.清除会话()
      }
      ElMessage.success('当前登录已退出')
      await router.replace(props.sessionEndRedirect)
      return
    }
    if (session.kind === 'browser') {
      await 撤销浏览器会话(session.id)
    } else {
      await 撤销设备会话(session.id)
    }
    ElMessage.success(session.kind === 'browser' ? '浏览器会话已退出' : '设备会话已吊销')
    await loadSessions({ silent: true })
  } catch (error) {
    ElMessage.error(获取API错误消息(error, '退出登录会话失败'))
  } finally {
    revokingSessionId.value = null
  }
}

async function handleRevokeAll() {
  revokingAll.value = true
  try {
    await Promise.all([撤销所有设备会话(), 撤销所有浏览器会话()])
    ElMessage.success('其他登录会话已全部退出')
    await loadSessions({ silent: true })
  } catch (error) {
    ElMessage.error(获取API错误消息(error, '批量退出登录会话失败'))
  } finally {
    revokingAll.value = false
  }
}

onMounted(async () => {
  try {
    await auth.需要时恢复用户()
    profilePanel.value?.syncFormFromUser()
    await Promise.all([loadSessions(), loadWebdavCredentials()])
  } finally {
    loading.value = false
  }
})
</script>

<template>
  <div class="manager-page account-manager">
    <header class="manager-head">
      <div class="account-head-main">
        <AppIconButton v-if="showBack" class="account-back" label="返回上一层" @click="handleBack">
          <ArrowLeftBold />
        </AppIconButton>
        <div>
          <h1>账号与安全</h1>
          <p>
            资料、密码与登录会话 · {{ activeSessions.length }} 个有效，{{
              historicalSessions.length
            }}
            个历史
          </p>
        </div>
      </div>
      <div class="manager-head-actions">
        <RefreshButton :loading="refreshing" @click="刷新账号数据" />
      </div>
    </header>

    <div class="account-body">
      <ElSkeleton :loading="loading" animated class="account-skeleton">
        <div class="account-content">
          <AccountProfilePanel ref="profilePanel" :session-end-redirect="sessionEndRedirect" />

          <section class="manager-panel webdav-panel">
            <header class="sessions-header">
              <span>WebDAV 同步</span>
              <div class="sessions-actions">
                <span class="state-chip">
                  <i />{{ webdavCredentials.length }} 个有效访问密码
                </span>
              </div>
            </header>

            <p class="sessions-tip">
              使用支持 WebDAV 的软件（如 Obsidian Remotely Save、rclone、RaiDrive）连接下面的地址即可同步，上传的文件会直接出现在后台「文件」中。
            </p>

            <div class="webdav-info">
              <div class="webdav-info-row">
                <span class="webdav-info-label">服务器地址</span>
                <ElInput :model-value="webdavEndpoint" readonly size="small" />
                <ElButton size="small" plain @click="复制WebDAV地址">
                  <ElIcon><CopyDocument /></ElIcon>
                  <span>复制</span>
                </ElButton>
              </div>
              <div class="webdav-info-row">
                <span class="webdav-info-label">用户名</span>
                <span class="webdav-info-value">
                  每个 WebDAV 用户使用独立的用户名，只能访问绑定的入口文件夹；主账号 {{ webdavMasterUsername }} 使用登录密码时可访问全部文件
                </span>
              </div>
              <div class="webdav-info-row">
                <span class="webdav-info-label">密码</span>
                <span class="webdav-info-value">
                  填写下方为对应 WebDAV 用户生成的专用访问密码；也可以使用主账号密码直接访问全部文件
                </span>
              </div>
              <div class="webdav-info-row">
                <span class="webdav-info-label">路径方式</span>
                <span class="webdav-info-value">
                  不暴露入口文件夹：入口文件夹直接作为 WebDAV 根目录，适合 FlClash 等只能填写一个地址的客户端；暴露入口文件夹：根目录下多一层「/入口文件夹/」。
                </span>
              </div>
            </div>

            <div class="webdav-create-row">
              <ElInput
                v-model="webdavUsernameInput"
                size="small"
                maxlength="100"
                placeholder="WebDAV 用户名，例如 手机同步"
                @keyup.enter="handleCreateWebdav"
              />
              <ElButton size="small" plain @click="打开入口文件夹选择">
                <ElIcon><FolderOpened /></ElIcon>
                <span>{{ webdavRootFolderPath ? `入口：${webdavRootFolderPath}` : '选择入口文件夹' }}</span>
              </ElButton>
              <ElButton
                type="primary"
                size="small"
                :loading="webdavCreating"
                @click="handleCreateWebdav"
              >
                <ElIcon><Key /></ElIcon>
                <span>生成访问密码</span>
              </ElButton>
            </div>

            <div class="webdav-mode-row">
              <span class="webdav-info-label">路径方式</span>
              <ElRadioGroup v-model="webdavExposeRootFolder" size="small">
                <ElRadio :value="false">不暴露入口文件夹（入口文件夹即根目录）</ElRadio>
                <ElRadio :value="true">暴露入口文件夹（根目录下多一层入口文件夹）</ElRadio>
              </ElRadioGroup>
            </div>

            <FolderPickerDialog
              v-model="webdavFolderPickerVisible"
              :initial-folder-id="webdavRootFolderId"
              title="选择 WebDAV 入口文件夹"
              @confirm="处理入口文件夹选择"
            />

            <ElAlert
              v-if="webdavTokenResult"
              class="webdav-token-alert"
              type="success"
              :closable="false"
              show-icon
            >
              <template #title>
                用户 {{ webdavTokenUsername }} 的访问密码已生成，仅显示这一次，请立即复制保存
              </template>
              <div class="webdav-token-row">
                <ElInput :model-value="webdavTokenResult" readonly size="small" />
                <ElButton size="small" @click="复制WebDAV密码">
                  <ElIcon><CopyDocument /></ElIcon>
                  <span>复制密码</span>
                </ElButton>
              </div>
            </ElAlert>

            <div v-if="webdavCredentials.length" class="webdav-credentials">
              <div v-for="credential in webdavCredentials" :key="credential.id" class="webdav-credential-row">
                <div class="webdav-credential-copy">
                  <strong class="manager-truncate">{{ credential.username }}</strong>
                  <span class="manager-muted">
                    入口：{{ credential.root_folder_path || credential.root_folder_name || '未绑定' }} · 路径方式：{{ 路径方式文案(credential.root_folder_exposed) }}
                  </span>
                  <span class="manager-muted webdav-credential-address">
                    地址：{{ 构建凭证地址(credential) }}
                  </span>
                  <span class="manager-muted">
                    创建于 {{ formatDateTime(credential.created_at) }} · 最近使用
                    {{ formatDateTime(credential.last_used_at) }}
                  </span>
                </div>
                <div class="webdav-credential-actions">
                  <ElButton size="small" plain @click="复制凭证地址(credential)">
                    <ElIcon><CopyDocument /></ElIcon>
                    <span>复制地址</span>
                  </ElButton>
                  <ElButton size="small" plain @click="打开编辑凭证(credential)">
                    <span>编辑</span>
                  </ElButton>
                  <ElPopconfirm
                    title="确认吊销这个 WebDAV 访问密码？使用它的客户端将无法继续同步。"
                    width="260"
                    @confirm="handleRevokeWebdav(credential)"
                  >
                    <template #reference>
                      <ElButton
                        type="danger"
                        plain
                        size="small"
                        :loading="webdavRevokingId === credential.id"
                      >
                        <ElIcon><Delete /></ElIcon>
                        <span>吊销</span>
                      </ElButton>
                    </template>
                  </ElPopconfirm>
                </div>
              </div>
            </div>
            <div v-else class="manager-empty webdav-empty">
              暂无有效访问密码，请先生成一个
            </div>

            <ElDialog
              v-model="webdavEditVisible"
              title="修改 WebDAV 凭证"
              width="460px"
              append-to-body
            >
              <div class="webdav-edit-body">
                <div class="webdav-edit-row">
                  <span class="webdav-info-label">入口文件夹</span>
                  <ElButton size="small" plain @click="打开编辑入口选择">
                    <ElIcon><FolderOpened /></ElIcon>
                    <span>{{ webdavEditRootFolderPath ? `入口：${webdavEditRootFolderPath}` : '选择入口文件夹' }}</span>
                  </ElButton>
                </div>
                <div class="webdav-edit-row">
                  <span class="webdav-info-label">路径方式</span>
                  <ElRadioGroup v-model="webdavEditExposed" size="small">
                    <ElRadio :value="false">不暴露入口文件夹（入口文件夹即根目录）</ElRadio>
                    <ElRadio :value="true">暴露入口文件夹（根目录下多一层入口文件夹）</ElRadio>
                  </ElRadioGroup>
                </div>
              </div>
              <template #footer>
                <ElButton size="small" @click="webdavEditVisible = false">取消</ElButton>
                <ElButton type="primary" size="small" :loading="webdavUpdating" @click="提交编辑Webdav">
                  保存
                </ElButton>
              </template>
            </ElDialog>

            <FolderPickerDialog
              v-model="webdavEditFolderPickerVisible"
              :initial-folder-id="webdavEditRootFolderId"
              title="选择 WebDAV 入口文件夹"
              @confirm="处理编辑入口文件夹选择"
            />
          </section>

          <section class="manager-panel sessions-panel">
            <header class="sessions-header">
              <span>登录会话</span>
              <div class="sessions-actions">
                <span class="state-chip"> <i />当前有效 {{ activeSessions.length }} 个 </span>
                <ElButton text size="small" @click="显示历史会话 = !显示历史会话">
                  {{ 显示历史会话 ? '隐藏历史' : `查看历史 ${historicalSessions.length}` }}
                </ElButton>
                <ElButton v-if="会话排序已启用()" text size="small" @click="重置当前会话排序">
                  默认排序
                </ElButton>
                <ElPopconfirm
                  v-if="activeSessions.length > 0"
                  title="确认退出其他全部登录会话？当前会话会保留。"
                  width="280"
                  @confirm="handleRevokeAll"
                >
                  <template #reference>
                    <ElButton type="danger" plain size="small" :loading="revokingAll">
                      <ElIcon><Delete /></ElIcon>
                      <span>退出其他全部登录</span>
                    </ElButton>
                  </template>
                </ElPopconfirm>
              </div>
            </header>

            <p class="sessions-tip">{{ infoTitle }}</p>

            <div class="sessions-scroll">
              <div v-if="!sessions.length" class="manager-empty">暂无登录会话记录</div>
              <div v-else-if="!显示历史会话 && !activeSessions.length" class="manager-empty">
                暂无有效登录会话
              </div>
              <div v-else class="manager-table sessions-table">
                <div
                  class="manager-row manager-row-head"
                  :style="{ '--manager-grid-columns': sessionGridColumns }"
                >
                  <button
                    type="button"
                    class="manager-sort-heading"
                    :class="{ 'is-active': 会话排序字段 === 'device_name' }"
                    @click="切换会话排序('device_name')"
                  >
                    <span>设备</span>
                    <ElIcon><SortDirectionIcon :direction="会话排序图标('device_name')" /></ElIcon>
                  </button>
                  <button
                    type="button"
                    class="manager-sort-heading"
                    :class="{ 'is-active': 会话排序字段 === 'scope' }"
                    @click="切换会话排序('scope')"
                  >
                    <span>权限范围</span>
                    <ElIcon><SortDirectionIcon :direction="会话排序图标('scope')" /></ElIcon>
                  </button>
                  <button
                    type="button"
                    class="manager-sort-heading"
                    :class="{ 'is-active': 会话排序字段 === 'platform' }"
                    @click="切换会话排序('platform')"
                  >
                    <span>平台信息</span>
                    <ElIcon><SortDirectionIcon :direction="会话排序图标('platform')" /></ElIcon>
                  </button>
                  <button
                    type="button"
                    class="manager-sort-heading"
                    :class="{ 'is-active': 会话排序字段 === 'last_used_at' }"
                    @click="切换会话排序('last_used_at')"
                  >
                    <span>最近活跃</span>
                    <ElIcon><SortDirectionIcon :direction="会话排序图标('last_used_at')" /></ElIcon>
                  </button>
                  <button
                    type="button"
                    class="manager-sort-heading"
                    :class="{ 'is-active': 会话排序字段 === 'expires_at' }"
                    @click="切换会话排序('expires_at')"
                  >
                    <span>过期时间</span>
                    <ElIcon><SortDirectionIcon :direction="会话排序图标('expires_at')" /></ElIcon>
                  </button>
                  <div class="manager-fixed-actions"><span>操作</span></div>
                </div>

                <div
                  v-for="session in 排序后会话列表.filter((item) => 显示历史会话 || isActive(item))"
                  :key="session.id"
                  class="manager-row"
                  :style="{ '--manager-grid-columns': sessionGridColumns }"
                >
                  <div class="device-cell">
                    <div class="device-name-row">
                      <strong class="manager-truncate">{{ session.device_name }}</strong>
                      <span v-if="session.is_current" class="soft-tag is-success">当前</span>
                      <span v-if="isRevoked(session)" class="soft-tag is-muted">已吊销</span>
                      <span v-else-if="isExpired(session)" class="soft-tag is-warning">已过期</span>
                    </div>
                    <span class="device-meta">{{
                      formatDeviceTypeLabel(session.device_type)
                    }}</span>
                  </div>

                  <span
                    class="soft-tag"
                    :class="session.kind === 'browser' ? 'is-muted' : 'is-primary'"
                  >
                    {{ formatScopeLabel(session) }}
                  </span>

                  <div class="platform-line">
                    <span class="manager-truncate">{{ session.platform || '未记录平台' }}</span>
                    <span class="manager-muted">· {{ formatPlatformDetail(session) }}</span>
                  </div>

                  <span class="manager-date">{{ formatDateTime(session.last_used_at) }}</span>
                  <span class="manager-date">{{ formatDateTime(session.expires_at) }}</span>

                  <div class="manager-fixed-actions">
                    <div class="manager-ops">
                      <ElPopconfirm
                        v-if="canRevoke(session)"
                        :title="session.is_current ? '确认退出当前登录？' : '确认退出该登录会话？'"
                        width="240"
                        @confirm="handleRevoke(session)"
                      >
                        <template #reference>
                          <button
                            type="button"
                            class="manager-delete"
                            :title="session.is_current ? '退出当前登录' : '吊销该会话'"
                            :disabled="revokingSessionId === session.id"
                          >
                            <ElIcon><Delete /></ElIcon>
                          </button>
                        </template>
                      </ElPopconfirm>
                      <span v-else class="manager-muted">已失效</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </section>
        </div>
      </ElSkeleton>
    </div>
  </div>
</template>

<style scoped>
.account-manager {
  min-width: 0;
}

.account-head-main {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  min-width: 0;
}

.account-back {
  flex: none;
  margin-top: -2px;
}

.account-head-main > div {
  min-width: 0;
}

.account-body {
  flex: 1;
  min-height: 0;
  overflow: auto;
  padding: 16px 0 24px;
  scrollbar-gutter: stable;
}

.account-skeleton {
  width: 100%;
}

.account-content {
  display: grid;
  gap: 14px;
}

.manager-panel {
  min-width: 0;
  border: 1px solid var(--manager-line);
  border-radius: 7px;
}

.sessions-panel {
  padding: 14px 16px 8px;
}

.webdav-panel {
  display: grid;
  gap: 10px;
  padding: 14px 16px;
}

.webdav-info {
  display: grid;
  gap: 8px;
}

.webdav-info-row {
  display: grid;
  grid-template-columns: 76px minmax(0, 1fr) auto;
  align-items: center;
  gap: 8px;
}

.webdav-info-label {
  color: var(--manager-placeholder);
  font-size: 11px;
}

.webdav-info-value {
  color: var(--manager-ink-2);
  font-size: 11.5px;
  line-height: 1.5;
}

.webdav-create-row {
  display: grid;
  grid-template-columns: minmax(180px, 1fr) auto auto;
  gap: 8px;
}

.webdav-token-alert {
  padding: 10px 12px;
}

.webdav-token-row {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 8px;
}

.webdav-credentials {
  display: grid;
  gap: 4px;
}

.webdav-credential-row {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px 0;
  border-top: 1px solid var(--manager-line);
}

.webdav-credential-copy {
  display: grid;
  flex: 1;
  gap: 2px;
  min-width: 0;
  font-size: 11px;
}

.webdav-credential-address {
  word-break: break-all;
}

.webdav-credential-actions {
  display: flex;
  flex: none;
  flex-wrap: wrap;
  align-items: center;
  justify-content: flex-end;
  gap: 6px;
}

.webdav-mode-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.webdav-edit-body {
  display: grid;
  gap: 12px;
}

.webdav-edit-row {
  display: grid;
  gap: 6px;
}

.webdav-empty {
  padding: 2px 0;
}

@media (max-width: 640px) {
  .webdav-info-row {
    grid-template-columns: 1fr;
  }

  .webdav-create-row {
    grid-template-columns: 1fr;
  }

  .webdav-credential-row {
    flex-wrap: wrap;
  }

  .webdav-credential-actions {
    width: 100%;
    justify-content: flex-start;
  }
}

.sessions-header {
  display: flex;
  align-items: center;
  gap: 10px;
  padding-bottom: 10px;
  border-bottom: 1px solid var(--manager-line);
}

.sessions-header > span:first-child {
  color: var(--manager-ink);
  font-size: 12.5px;
  font-weight: 500;
}

.sessions-actions {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  flex-wrap: wrap;
  gap: 8px;
  margin-left: auto;
  min-width: 0;
}

.sessions-actions :deep(.el-button) {
  border-radius: 5px;
  font-size: 11.5px;
}

.state-chip {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 2px 7px;
  border: 1px solid var(--manager-line);
  border-radius: 999px;
  color: var(--manager-ink-2);
  font-size: 10.5px;
  white-space: nowrap;
}

.state-chip i {
  flex: none;
  width: 5px;
  height: 5px;
  border-radius: 50%;
  background: var(--manager-muted);
}

.state-chip.is-success {
  color: var(--manager-success);
}

.state-chip.is-success i {
  background: var(--manager-success);
}

.sessions-tip {
  margin: 9px 0 0;
  color: var(--manager-placeholder);
  font-size: 10.5px;
  line-height: 1.6;
}

.sessions-scroll {
  max-height: 440px;
  overflow: auto;
  margin-top: 4px;
  scrollbar-gutter: stable;
}

.sessions-table {
  min-width: 900px;
}

.device-cell {
  display: grid;
  gap: 2px;
  min-width: 0;
}

.device-name-row {
  display: flex;
  align-items: center;
  gap: 5px;
  min-width: 0;
}

.device-name-row strong {
  overflow: hidden;
  color: var(--manager-ink);
  font-size: 12px;
  font-weight: 500;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.device-meta {
  overflow: hidden;
  color: var(--manager-muted);
  font-size: 10.5px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.soft-tag {
  display: inline-flex;
  align-items: center;
  justify-self: start;
  min-height: 20px;
  padding: 0 6px;
  border: 1px solid var(--manager-line);
  border-radius: 4px;
  color: var(--manager-ink-2);
  font-size: 10.5px;
  white-space: nowrap;
}

.soft-tag.is-success {
  border-color: color-mix(in srgb, var(--manager-success) 28%, transparent);
  color: var(--manager-success);
}

.soft-tag.is-warning {
  border-color: color-mix(in srgb, var(--manager-warning) 30%, transparent);
  color: var(--manager-warning);
}

.soft-tag.is-muted {
  color: var(--manager-muted);
}

.soft-tag.is-primary {
  border-color: color-mix(in srgb, var(--el-color-primary) 26%, transparent);
  color: var(--el-color-primary);
}

.platform-line {
  display: flex;
  align-items: center;
  gap: 4px;
  min-width: 0;
  color: var(--manager-ink-2);
  font-size: 11.5px;
  white-space: nowrap;
}

.platform-line > span:last-child {
  flex: none;
}

@media (max-width: 760px) {
  .manager-head {
    flex-wrap: wrap;
    gap: 10px;
  }

  .account-head-main {
    align-items: flex-start;
    width: 100%;
  }

  .account-head-main h1 {
    font-size: 20px;
  }

  .account-manager .manager-head-actions {
    width: 100%;
    justify-content: flex-start;
  }

  .sessions-panel {
    padding: 12px;
  }

  .sessions-header {
    align-items: flex-start;
    flex-wrap: wrap;
  }

  .sessions-actions {
    width: 100%;
    margin-left: 0;
    justify-content: flex-start;
  }
}
</style>
