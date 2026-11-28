<script setup lang="ts">
import { Delete, User } from '@element-plus/icons-vue'
import {
  ElAlert,
  ElButton,
  ElCard,
  ElEmpty,
  ElIcon,
  ElMessage,
  ElPopconfirm,
  ElSkeleton,
  ElSpace,
  ElTable,
  ElTableColumn,
  ElTag,
  ElText,
} from 'element-plus'
import { computed, onMounted, ref } from 'vue'
import { useRouter, type RouteLocationRaw } from 'vue-router'
import {
  获取全部登录会话,
  撤销所有浏览器会话,
  撤销所有设备会话,
  撤销浏览器会话,
  撤销设备会话,
  使用认证存储,
} from '@feathernest/domain/auth'
import type { LoginSessionInfo } from '@feathernest/domain/auth'
import { 获取API错误消息 } from '@feathernest/api'
import { PageSectionShell, RefreshButton, 补足刷新时长 } from '@feathernest/ui'
import AccountProfilePanel from './账号资料面板.vue'

type SessionTableItem = LoginSessionInfo

const props = withDefaults(defineProps<{
  infoTitle?: string
  showBack?: boolean
  backTo?: string
  sessionEndRedirect?: RouteLocationRaw
}>(), {
  infoTitle: '这里同时管理浏览器 Cookie 登录与原生设备令牌会话。浏览器会话按当前账号的登录记录展示。',
  showBack: false,
  backTo: '/',
  sessionEndRedirect: () => ({ path: '/' }),
})

const profilePanel = ref<InstanceType<typeof AccountProfilePanel> | null>(null)

const auth = 使用认证存储()
const router = useRouter()
const loading = ref(true)
const refreshing = ref(false)
const revokingSessionId = ref<string | null>(null)
const revokingAll = ref(false)
const sessions = ref<SessionTableItem[]>([])

const activeSessions = computed(() => sessions.value.filter(isActive))
const emit = defineEmits<{ 'active-device-count-change': [count: number] }>()

function formatDateTime(value: string | null): string {
  if (!value) {
    return '未记录'
  }
  return new Date(value).toLocaleString('zh-CN', { hour12: false })
}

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
  return '其他设备'
}

function formatScopeLabel(session: SessionTableItem): string {
  if (session.kind === 'browser') {
    return '浏览器 Cookie'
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
  return session.kind === 'browser' || (!session.revoked_at && !isExpired(session))
}

function canRevoke(session: SessionTableItem): boolean {
  return session.kind === 'browser' || !session.revoked_at
}

function asSession(row: unknown): SessionTableItem {
  return row as SessionTableItem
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
    await loadSessions()
  } finally {
    loading.value = false
  }
})
</script>

<template>
  <div class="page-container">
    <PageSectionShell
      title="账号与安全"
      :icon="User"
      title-tag="h2"
      :show-back="showBack"
      :to="backTo"
    >
      <template #header-extra>
        <RefreshButton :loading="refreshing" @click="loadSessions({ silent: true })" />
      </template>

      <ElSkeleton :loading="loading" animated>
        <ElSpace direction="vertical" fill :size="16">
          <AccountProfilePanel ref="profilePanel" :session-end-redirect="sessionEndRedirect" />

          <ElCard>
            <template #header>
              <div class="card-header">
                <div class="card-header-title">
                  <span>登录会话</span>
                  <ElText type="info">当前活跃 {{ activeSessions.length }} 个会话</ElText>
                </div>
                <ElPopconfirm
                  v-if="activeSessions.length > 0"
                  title="确认退出其他全部登录会话？当前会话会保留。"
                  width="280"
                  @confirm="handleRevokeAll"
                >
                  <template #reference>
                    <ElButton type="danger" plain :loading="revokingAll">
                      <template #icon>
                        <ElIcon><Delete /></ElIcon>
                      </template>
                      <span>退出其他全部登录</span>
                    </ElButton>
                  </template>
                </ElPopconfirm>
              </div>
            </template>

            <ElAlert
              type="info"
              :closable="false"
              :title="infoTitle"
              class="sessions-tip"
            />

            <ElEmpty v-if="sessions.length === 0" description="暂无登录会话记录" />

            <ElTable v-else :data="sessions" border stripe class="sessions-table">
              <ElTableColumn label="设备" min-width="220">
                <template #default="{ row }">
                  <div class="device-cell">
                    <div class="device-name-row">
                      <strong>{{ row.device_name }}</strong>
                      <ElTag v-if="row.is_current" type="success" size="small">当前会话</ElTag>
                      <ElTag v-if="isRevoked(asSession(row))" type="info" size="small">已吊销</ElTag>
                      <ElTag v-else-if="isExpired(asSession(row))" type="warning" size="small">已过期</ElTag>
                    </div>
                    <ElText type="info">{{ formatDeviceTypeLabel(row.device_type) }}</ElText>
                  </div>
                </template>
              </ElTableColumn>

              <ElTableColumn label="权限范围" min-width="160">
                <template #default="{ row }">
                  <ElTag :type="row.kind === 'browser' ? 'info' : 'primary'" effect="plain">
                    {{ formatScopeLabel(asSession(row)) }}
                  </ElTag>
                </template>
              </ElTableColumn>

              <ElTableColumn label="平台信息" min-width="180">
                <template #default="{ row }">
                  <div class="meta-stack">
                    <span>{{ row.platform || '未记录平台' }}</span>
                    <ElText type="info">{{ formatPlatformDetail(asSession(row)) }}</ElText>
                  </div>
                </template>
              </ElTableColumn>

              <ElTableColumn label="最近活跃" min-width="180">
                <template #default="{ row }">
                  {{ formatDateTime(row.last_used_at) }}
                </template>
              </ElTableColumn>

              <ElTableColumn label="过期时间" min-width="180">
                <template #default="{ row }">
                  {{ formatDateTime(row.expires_at) }}
                </template>
              </ElTableColumn>

              <ElTableColumn label="操作" width="120" fixed="right">
                <template #default="{ row }">
                  <ElPopconfirm
                    v-if="canRevoke(asSession(row))"
                    :title="row.is_current ? '确认退出当前登录？' : '确认退出该登录会话？'"
                    width="240"
                    @confirm="handleRevoke(asSession(row))"
                  >
                    <template #reference>
                      <ElButton
                        type="danger"
                        text
                        :loading="revokingSessionId === row.id"
                      >
                        <template #icon>
                          <ElIcon><Delete /></ElIcon>
                        </template>
                        <span>{{ row.is_current ? '退出' : '吊销' }}</span>
                      </ElButton>
                    </template>
                  </ElPopconfirm>
                  <ElText v-else type="info">已失效</ElText>
                </template>
              </ElTableColumn>
            </ElTable>
          </ElCard>
        </ElSpace>
      </ElSkeleton>
    </PageSectionShell>
  </div>
</template>

<style scoped>
.page-container {
  height: 100%;
  overflow-y: auto;
  padding: 24px;
  box-sizing: border-box;
}

.card-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
}

.card-header-title {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
}

.sessions-tip {
  margin-bottom: 12px;
}

.sessions-table {
  width: 100%;
}

.device-cell {
  display: grid;
  gap: 4px;
}

.device-name-row {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.meta-stack {
  display: grid;
  gap: 4px;
}

@media (max-width: 767px) {
  .page-container :deep(.page-header-shell__header) {
    align-items: flex-start;
    flex-direction: column;
  }
}
</style>
