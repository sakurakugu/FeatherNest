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
import type { RouteLocationRaw } from 'vue-router'
import {
  获取设备会话列表,
  撤销所有设备会话,
  撤销设备会话,
  使用认证存储,
} from '@feathernest/domain/auth'
import type { DeviceSessionInfo } from '@feathernest/domain/auth'
import { 获取API错误消息 } from '@feathernest/api'
import { PageSectionShell, RefreshButton, 补足刷新时长 } from '@feathernest/ui'
import AccountProfilePanel from './账号资料面板.vue'

type DeviceSessionTableItem = DeviceSessionInfo & {
  is_current: boolean
}

const props = withDefaults(defineProps<{
  infoTitle?: string
  showBack?: boolean
  backTo?: string
  sessionEndRedirect?: RouteLocationRaw
}>(), {
  infoTitle: '这里管理的是原生设备令牌会话，当前浏览器 Cookie 登录不会出现在列表中。',
  showBack: false,
  backTo: '/',
  sessionEndRedirect: () => ({ path: '/' }),
})

const profilePanel = ref<InstanceType<typeof AccountProfilePanel> | null>(null)

const auth = 使用认证存储()
const loading = ref(true)
const refreshing = ref(false)
const revokingSessionId = ref<string | null>(null)
const revokingAll = ref(false)
const sessions = ref<DeviceSessionTableItem[]>([])

const activeSessions = computed(() => sessions.value.filter((item) => !item.revoked_at))
const emit = defineEmits<{ 'active-device-count-change': [count: number] }>()

function formatDateTime(value: string | null): string {
  if (!value) {
    return '未记录'
  }
  return new Date(value).toLocaleString('zh-CN', { hour12: false })
}

function formatDeviceTypeLabel(deviceType: DeviceSessionInfo['device_type']): string {
  if (deviceType === 'desktop') {
    return '桌面端'
  }
  if (deviceType === 'phone') {
    return '手机端'
  }
  return '其他设备'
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
    const data = await 获取设备会话列表()
    sessions.value = data.map((item) => ({
      ...item,
      is_current: Boolean(item.is_current),
    }))
    emit('active-device-count-change', data.filter((item) => !item.revoked_at).length)
  } catch (error) {
    ElMessage.error(获取API错误消息(error, '加载设备会话失败'))
  } finally {
    await 补足刷新时长(开始时刻)
    loading.value = false
    refreshing.value = false
  }
}

async function handleRevoke(sessionId: string) {
  revokingSessionId.value = sessionId
  try {
    await 撤销设备会话(sessionId)
    ElMessage.success('设备会话已吊销')
    await loadSessions({ silent: true })
  } catch (error) {
    ElMessage.error(获取API错误消息(error, '吊销设备会话失败'))
  } finally {
    revokingSessionId.value = null
  }
}

async function handleRevokeAll() {
  revokingAll.value = true
  try {
    await 撤销所有设备会话()
    ElMessage.success('全部原生设备会话已吊销')
    await loadSessions({ silent: true })
  } catch (error) {
    ElMessage.error(获取API错误消息(error, '批量吊销设备会话失败'))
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
                  <span>登录设备</span>
                  <ElText type="info">当前活跃 {{ activeSessions.length }} 台设备</ElText>
                </div>
                <ElPopconfirm
                  v-if="activeSessions.length > 0"
                  title="确认吊销全部原生设备会话？"
                  width="260"
                  @confirm="handleRevokeAll"
                >
                  <template #reference>
                    <ElButton type="danger" plain :loading="revokingAll">
                      <template #icon>
                        <ElIcon><Delete /></ElIcon>
                      </template>
                      <span>踢掉全部原生设备</span>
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

            <ElEmpty v-if="sessions.length === 0" description="暂无设备会话记录" />

            <ElTable v-else :data="sessions" border stripe class="sessions-table">
              <ElTableColumn label="设备" min-width="220">
                <template #default="{ row }">
                  <div class="device-cell">
                    <div class="device-name-row">
                      <strong>{{ row.device_name }}</strong>
                      <ElTag v-if="row.is_current" type="success" size="small">当前设备</ElTag>
                      <ElTag v-if="row.revoked_at" type="info" size="small">已吊销</ElTag>
                    </div>
                    <ElText type="info">{{ formatDeviceTypeLabel(row.device_type) }}</ElText>
                  </div>
                </template>
              </ElTableColumn>

              <ElTableColumn label="权限范围" min-width="160">
                <template #default>
                  <ElTag type="primary" effect="plain">
                    完整客户端权限
                  </ElTag>
                </template>
              </ElTableColumn>

              <ElTableColumn label="平台信息" min-width="180">
                <template #default="{ row }">
                  <div class="meta-stack">
                    <span>{{ row.platform || '未记录平台' }}</span>
                    <ElText type="info">{{ row.client_version || '未记录版本' }}</ElText>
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
                    v-if="!row.revoked_at"
                    title="确认吊销该设备会话？"
                    width="220"
                    @confirm="handleRevoke(row.id)"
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
                        <span>吊销</span>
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
