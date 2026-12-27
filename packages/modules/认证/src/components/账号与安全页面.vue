<script setup lang="ts">
import { ArrowLeftBold } from '@element-plus/icons-vue'
import { 获取API错误消息 } from '@feathernest/api'
import {
  使用认证存储,
  分类访问列表,
  吊销访问凭证,
  整理登录会话,
  整理访问凭证,
  访问状态,
  撤销所有浏览器会话,
  撤销所有设备会话,
  撤销浏览器会话,
  撤销设备会话,
  获取全部登录会话,
  获取访问凭证,
  type 访问分类,
  type 账号访问项,
} from '@feathernest/domain/auth'
import {
  AppIconButton,
  RefreshButton,
  SortDirectionIcon,
  比较中文自然顺序,
  补足刷新时长,
} from '@feathernest/ui'
import '@feathernest/ui/styles/manager.css'
import { ElButton, ElIcon, ElMessage, ElPopconfirm, ElSkeleton } from 'element-plus'
import { computed, onMounted, ref } from 'vue'
import { useRouter, type RouteLocationRaw } from 'vue-router'
import AccountProfilePanel from './账号资料面板.vue'

const props = withDefaults(
  defineProps<{
    showBack?: boolean
    backTo?: string
    sessionEndRedirect?: RouteLocationRaw
  }>(),
  {
    showBack: false,
    backTo: '/',
    sessionEndRedirect: () => ({ path: '/' }),
  },
)
const emit = defineEmits<{ 'active-device-count-change': [count: number] }>()
const profilePanel = ref<InstanceType<typeof AccountProfilePanel> | null>(null)
const auth = 使用认证存储()
const router = useRouter()
const loading = ref(true)
const refreshing = ref(false)
const 操作中 = ref('')
const 显示历史 = ref(false)
const 当前分类 = ref<访问分类>('all')
const 记录 = ref<账号访问项[]>([])
const 列表 = computed(() => 分类访问列表(记录.value, 当前分类.value, 显示历史.value))
const 其他登录数 = computed(() => 列表.value.activeLogins.filter((row) => !row.current).length)
const 列定义 = [
  { key: 'name', label: '名称' },
  { key: 'scope', label: '权限范围' },
  { key: 'client', label: '客户端与 IP' },
  { key: 'last_used_at', label: '最近使用' },
  { key: 'expires_at', label: '过期时间' },
] as const
type 排序字段 = (typeof 列定义)[number]['key']
const 排序 = ref<{ key: 排序字段; direction: 'asc' | 'desc' } | null>(null)

function 切换排序(key: 排序字段) {
  if (排序.value?.key !== key) 排序.value = { key, direction: 'asc' }
  else if (排序.value.direction === 'asc') 排序.value.direction = 'desc'
  else 排序.value = null
}

const 排序后列表 = computed(() => {
  const { key, direction } = 排序.value ?? { key: 'last_used_at', direction: 'desc' }
  const factor = direction === 'asc' ? 1 : -1
  return [...列表.value.rows].sort((a, b) => {
    let diff = 0
    if (key === 'last_used_at' || key === 'expires_at') {
      const left = a.source[key]
      const right = b.source[key]
      if (left && right) diff = Date.parse(left) - Date.parse(right)
      else if (left || right) return left ? -1 : 1
    } else {
      diff = 比较中文自然顺序(a[key] ?? '', b[key] ?? '')
    }
    return diff * factor || Date.parse(b.source.created_at) - Date.parse(a.source.created_at)
  })
})

function 格式化时间(value: string) {
  return new Date(value).toLocaleString('zh-CN', { hour12: false })
}

async function 加载列表() {
  const start = performance.now()
  refreshing.value = !loading.value
  try {
    const [logins, credentials] = await Promise.all([获取全部登录会话(), 获取访问凭证()])
    记录.value = [...logins.map(整理登录会话), ...credentials.map(整理访问凭证)]
    emit('active-device-count-change', 列表.value.activeLogins.length)
  } catch (error) {
    ElMessage.error(获取API错误消息(error, '加载登录会话和访问凭证失败'))
  } finally {
    await 补足刷新时长(start)
    loading.value = false
    refreshing.value = false
  }
}

function 确认提示(row: 账号访问项) {
  if (row.category === 'credential')
    return `确认吊销「${row.name}」？使用该凭证的客户端将无法继续访问。`
  return row.current ? '确认退出当前登录？' : `确认退出「${row.name}」的登录？`
}

async function 撤销记录(row: 账号访问项) {
  操作中.value = row.key
  try {
    if (row.category === 'credential') {
      await 吊销访问凭证(row.source)
      ElMessage.success('访问凭证已吊销')
    } else {
      const session = row.source
      if (session.kind === 'browser') {
        if (row.current) await auth.登出()
        else await 撤销浏览器会话(session.id)
      } else {
        await 撤销设备会话(session.id)
        if (row.current) auth.清除会话()
      }
      ElMessage.success(row.current ? '当前登录已退出' : '登录会话已退出')
      if (row.current) {
        await router.replace(props.sessionEndRedirect)
        return
      }
    }
    await 加载列表()
  } catch (error) {
    ElMessage.error(
      获取API错误消息(error, row.category === 'credential' ? '吊销凭证失败' : '退出登录失败'),
    )
  } finally {
    操作中.value = ''
  }
}

async function 退出其他登录() {
  操作中.value = 'all'
  try {
    const results = await Promise.allSettled([撤销所有设备会话(), 撤销所有浏览器会话()])
    const failed = results.find((result) => result.status === 'rejected')
    if (failed) ElMessage.error(获取API错误消息(failed.reason, '部分登录未能退出，请刷新核对'))
    else ElMessage.success('其他登录会话已全部退出')
    await 加载列表()
  } finally {
    操作中.value = ''
  }
}

onMounted(async () => {
  try {
    await auth.需要时恢复用户()
    profilePanel.value?.syncFormFromUser()
    await 加载列表()
  } finally {
    loading.value = false
  }
})
</script>

<template>
  <div class="manager-page account-manager">
    <header class="manager-head">
      <div class="account-head-main">
        <AppIconButton
          v-if="showBack"
          class="account-back"
          label="返回上一层"
          @click="router.push(backTo)"
        >
          <ArrowLeftBold />
        </AppIconButton>
        <div>
          <h1>账号与安全</h1>
          <p>
            当前有效 · {{ 列表.activeLogins.length }} 个登录会话 ·
            {{ 列表.activeCredentials.length }} 个访问凭证
          </p>
        </div>
      </div>
      <div class="manager-head-actions">
        <RefreshButton :loading="refreshing" @click="加载列表" />
      </div>
    </header>
    <div class="account-body">
      <ElSkeleton :loading="loading" animated class="account-skeleton">
        <div class="account-content">
          <AccountProfilePanel ref="profilePanel" :session-end-redirect="sessionEndRedirect" />
          <section class="manager-panel sessions-panel">
            <header class="manager-tabs-row sessions-header">
              <nav class="manager-tabs" aria-label="登录会话和访问凭证">
                <button
                  v-for="tab in 列表.tabs"
                  :key="tab.value"
                  type="button"
                  class="manager-tab"
                  :class="{ 'is-active': 当前分类 === tab.value }"
                  :aria-pressed="当前分类 === tab.value"
                  @click="当前分类 = tab.value"
                >
                  {{ tab.label }} <small>{{ tab.count }}</small>
                </button>
              </nav>
              <div class="sessions-actions">
                <ElButton
                  text
                  size="small"
                  :disabled="!显示历史 && !列表.historicalCount"
                  @click="显示历史 = !显示历史"
                >
                  {{ 显示历史 ? '隐藏历史' : `查看历史 ${列表.historicalCount}` }}
                </ElButton>
                <ElButton v-if="排序" text size="small" @click="排序 = null">默认排序</ElButton>
                <ElPopconfirm
                  v-if="当前分类 !== 'credential' && 其他登录数"
                  :title="`确认退出其他 ${其他登录数} 个登录会话？当前登录和所有访问凭证都会保留。`"
                  width="290"
                  @confirm="退出其他登录"
                >
                  <template #reference>
                    <ElButton
                      type="danger"
                      plain
                      size="small"
                      :disabled="!!操作中"
                      :loading="操作中 === 'all'"
                    >
                      退出其他登录
                    </ElButton>
                  </template>
                </ElPopconfirm>
              </div>
            </header>
            <div class="sessions-scroll">
              <div v-if="!排序后列表.length" class="manager-empty">
                暂无{{ 显示历史 ? '' : '有效'
                }}{{
                  当前分类 === 'credential'
                    ? '访问凭证'
                    : 当前分类 === 'login'
                      ? '登录会话'
                      : '记录'
                }}
              </div>
              <div v-else class="manager-table sessions-table">
                <div class="manager-row manager-row-head">
                  <button
                    v-for="column in 列定义"
                    :key="column.key"
                    type="button"
                    class="manager-sort-heading"
                    :class="{ 'is-active': 排序?.key === column.key }"
                    @click="切换排序(column.key)"
                  >
                    <span>{{ column.label }}</span>
                    <ElIcon
                      ><SortDirectionIcon
                        :direction="排序?.key === column.key ? 排序.direction : ''"
                    /></ElIcon>
                  </button>
                  <div class="manager-fixed-actions"><span>操作</span></div>
                </div>
                <div v-for="row in 排序后列表" :key="row.key" class="manager-row">
                  <div class="device-cell">
                    <div class="device-name-row">
                      <strong class="manager-truncate" :title="row.name">{{ row.name }}</strong>
                      <span v-if="row.current" class="soft-tag is-success">当前</span>
                      <span
                        v-if="访问状态(row) !== '有效'"
                        class="soft-tag"
                        :class="row.revoked ? 'is-muted' : 'is-warning'"
                        >{{ 访问状态(row) }}</span
                      >
                    </div>
                    <span class="device-meta" :title="row.type">{{ row.type }}</span>
                  </div>
                  <div class="access-detail">
                    <span class="manager-truncate" :title="row.scope">{{ row.scope }}</span>
                  </div>
                  <div
                    class="access-detail client-detail"
                    :class="{ 'is-empty': !row.client && !row.source.last_ip }"
                  >
                    <span class="manager-truncate" :title="row.client || undefined">{{
                      row.client || '—'
                    }}</span>
                    <span v-if="row.source.last_ip" class="manager-muted manager-truncate">{{
                      row.source.last_ip
                    }}</span>
                  </div>
                  <span class="manager-date" data-label="最近使用">{{
                    row.source.last_used_at ? 格式化时间(row.source.last_used_at) : '暂无记录'
                  }}</span>
                  <span class="manager-date" data-label="过期时间">{{
                    row.source.expires_at ? 格式化时间(row.source.expires_at) : '长期有效'
                  }}</span>
                  <div class="manager-fixed-actions">
                    <ElPopconfirm
                      v-if="访问状态(row) === '有效'"
                      :title="确认提示(row)"
                      width="280"
                      @confirm="撤销记录(row)"
                    >
                      <template #reference>
                        <button type="button" class="access-action" :disabled="!!操作中">
                          {{ row.category === 'credential' ? '吊销' : '退出' }}
                        </button>
                      </template>
                    </ElPopconfirm>
                    <span v-else class="manager-muted">已失效</span>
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
  container-type: inline-size;
}

.sessions-header {
  margin-top: 0;
  flex-wrap: wrap;
  row-gap: 4px;
}

.sessions-header .manager-tabs {
  flex: 1 0 230px;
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

.sessions-scroll {
  max-height: 440px;
  overflow: auto;
  margin-top: 4px;
  scrollbar-gutter: stable;
}

.sessions-table {
  --manager-grid-columns: minmax(155px, 1.1fr) minmax(165px, 1.25fr) minmax(127px, 1fr) 142px 142px
    50px;
  min-width: 890px;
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

.access-detail {
  display: grid;
  gap: 3px;
  min-width: 0;
  font-size: 11.5px;
  color: var(--manager-ink-2);
}

.access-detail .manager-muted {
  font-size: 10.5px;
}

.access-action {
  padding: 4px;
  border: none;
  background: transparent;
  color: var(--manager-danger, var(--el-color-danger));
  font: inherit;
  font-size: 12px;
  cursor: pointer;
}

.access-action:disabled {
  opacity: 0.5;
  cursor: default;
}

@container (max-width: 640px) {
  .sessions-table {
    min-width: 0;
  }

  .sessions-table .manager-row {
    grid-template-columns: minmax(0, 1fr) auto;
    gap: 5px 8px;
    padding: 12px 0;
  }

  .sessions-table .manager-row-head {
    display: flex;
    flex-wrap: wrap;
    padding: 4px 0;
  }

  .sessions-table .manager-row-head .manager-fixed-actions,
  .client-detail.is-empty {
    display: none;
  }

  .sessions-table .manager-fixed-actions {
    position: static;
    grid-column: 2;
    grid-row: 1;
    box-shadow: none;
  }

  .access-detail,
  .sessions-table .manager-date {
    grid-column: 1 / -1;
  }

  .access-detail .manager-truncate {
    white-space: normal;
    overflow-wrap: anywhere;
  }

  .client-detail,
  .sessions-table .manager-date {
    font-size: 11px;
    color: var(--manager-muted);
  }

  .sessions-table .manager-date::before {
    content: attr(data-label);
    margin-right: 8px;
  }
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
    padding-bottom: 6px;
  }

  .sessions-header .manager-tabs {
    flex-basis: 100%;
    gap: 15px;
  }

  .sessions-actions {
    width: 100%;
    margin-left: 0;
    justify-content: flex-start;
  }
}
</style>
