<script setup lang="ts">
import { 解析当前API基地址 } from '@feathernest/api'
import { RefreshButton, SortDirectionIcon, 补足刷新时长 } from '@feathernest/ui'
import '@feathernest/ui/styles/manager.css'
import {
  ElAlert,
  ElButton,
  ElForm,
  ElFormItem,
  ElIcon,
  ElInput,
  ElInputNumber,
  ElMessage,
  ElOption,
  ElPagination,
  ElSelect,
  ElSwitch,
} from 'element-plus'
import { computed, onMounted, reactive, ref } from 'vue'
import { 获取API错误消息 } from '../../../../shared/api'
import {
  创建MCP令牌,
  更新AI密钥,
  更新AI设置,
  测试AI配置,
  获取AI设置,
  获取AI调用日志,
} from '../../api'
import type { AICallLog, AISettings, MCPScope, MCPTokenCreateResponse } from '../../types'

const loading = ref(true)
const saving = ref(false)
const secretSaving = ref(false)
const testing = ref(false)
const logsLoading = ref(false)
const mcpTokenGenerating = ref(false)
const secretInput = ref('')
const testMessage = ref('你好，请用一句话介绍当前 AI 对话配置是否可用。')
const testResult = ref('')
const testDuration = ref<number | null>(null)
const mcpDeviceName = ref('本机 MCP')
const mcpScope = ref<MCPScope>('mcp_full')
const mcpTokenResult = ref<MCPTokenCreateResponse | null>(null)
const mcpImportApps = ref<MCPImportApp[]>(['codex'])
const logs = ref<AICallLog[]>([])
const logTotal = ref(0)
const logPage = ref(1)
const logPageSize = ref(10)

type LogSortField =
  | 'created_at'
  | 'provider'
  | 'model'
  | 'status'
  | 'duration_ms'
  | 'message_count'
  | 'total_tokens'
const logSortField = ref<LogSortField | ''>('')
const logSortOrder = ref<'asc' | 'desc'>('desc')
const hasLogErrors = computed(() => logs.value.some((log) => Boolean(log.error_message)))
const 日志表格列 = computed(() =>
  hasLogErrors.value
    ? 'minmax(150px, 1.2fr) minmax(90px, 0.7fr) minmax(150px, 1.1fr) minmax(70px, 0.6fr) minmax(80px, 0.7fr) minmax(60px, 0.5fr) minmax(70px, 0.6fr) minmax(200px, 1.8fr)'
    : 'minmax(150px, 1.3fr) minmax(90px, 0.8fr) minmax(150px, 1.2fr) minmax(70px, 0.7fr) minmax(80px, 0.8fr) minmax(60px, 0.6fr) minmax(70px, 0.7fr)',
)

function 日志排序方向(field: LogSortField): 'asc' | 'desc' | '' {
  return logSortField.value === field ? logSortOrder.value : ''
}

function 排序提示(field: LogSortField, label: string): string {
  const direction = 日志排序方向(field)
  const 方向 = direction === 'asc' ? '升序' : direction === 'desc' ? '降序' : '默认排序'
  return label + '，' + 方向
}

function 切换日志排序(field: LogSortField) {
  if (logSortField.value !== field) {
    logSortField.value = field
    logSortOrder.value = 'asc'
  } else if (logSortOrder.value === 'asc') {
    logSortOrder.value = 'desc'
  } else {
    logSortField.value = ''
    logSortOrder.value = 'desc'
  }
  logPage.value = 1
  void loadLogs()
}

const form = reactive<AISettings>({
  enabled: false,
  access_policy: 'login',
  provider: 'openai_compatible',
  base_url: '',
  model: '',
  max_tokens: 1024,
  timeout_seconds: 30,
  system_prompt: '',
  allow_attachments: false,
  max_attachment_size_mb: 10,
  daily_limit_per_user: 100,
  has_secret: false,
  secret_updated_at: null,
  updated_at: null,
})

const providerOptions = [
  { label: 'OpenAI', value: 'openai' },
  { label: 'OpenAI 兼容接口', value: 'openai_compatible' },
  { label: '本地模型', value: 'local' },
]

type MCPImportApp = 'claude' | 'codex' | 'gemini' | 'opencode' | 'hermes'

const mcpImportAppOptions: Array<{ label: string; value: MCPImportApp }> = [
  { label: 'Claude', value: 'claude' },
  { label: 'Codex', value: 'codex' },
  { label: 'Gemini', value: 'gemini' },
  { label: 'OpenCode', value: 'opencode' },
  { label: 'Hermes', value: 'hermes' },
]

const mcpEndpoint = computed(() => {
  const apiBase = 解析当前API基地址()
  const normalizedBase = apiBase.replace(/\/+$/, '')
  if (/\/api\/v1$/.test(normalizedBase)) {
    return normalizedBase.replace(/\/api\/v1$/, '/mcp')
  }
  if (typeof window !== 'undefined') {
    return `${window.location.origin}/mcp`
  }
  return '/mcp'
})
const mcpClientConfig = computed(() => JSON.stringify({
  mcpServers: {
    'feathernest-cloud': {
      type: 'http',
      url: mcpEndpoint.value,
      headers: {
        Authorization: `Bearer ${mcpTokenResult.value?.token ?? '<token>'}`,
      },
    },
  },
}, null, 2))
const mcpCCSwitchDeepLink = computed(() => {
  const config = mcpClientConfig.value
  const encodedConfig = base64UrlEncode(config)
  const params = new globalThis.URLSearchParams({
    resource: 'mcp',
    apps: mcpImportApps.value.join(','),
    enabled: 'true',
    config: encodedConfig,
  })
  return `ccswitch://v1/import?${params.toString()}`
})

function base64UrlEncode(value: string): string {
  const bytes = new globalThis.TextEncoder().encode(value)
  let binary = ''
  for (const byte of bytes) {
    binary += String.fromCharCode(byte)
  }
  return globalThis.btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function assignSettings(data: AISettings) {
  Object.assign(form, data)
}

function formatDateTime(value: string | null): string {
  if (!value) return '未记录'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '时间无效'
  return new Intl.DateTimeFormat('zh-CN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).format(date)
}

function statusType(status: string): 'success' | 'warning' | 'danger' | 'info' {
  if (status === 'success') return 'success'
  if (status === 'error') return 'danger'
  return 'info'
}

async function loadSettings() {
  assignSettings(await 获取AI设置())
}

async function loadLogs() {
  const 开始时刻 = performance.now()
  logsLoading.value = true
  try {
    const data = await 获取AI调用日志(
      logPage.value,
      logPageSize.value,
      logSortField.value || 'created_at',
      logSortField.value ? logSortOrder.value : 'desc',
    )
    logs.value = data.items
    logTotal.value = data.total
  } catch (error) {
    ElMessage.error(获取API错误消息(error, '调用日志加载失败'))
  } finally {
    await 补足刷新时长(开始时刻)
    logsLoading.value = false
  }
}

async function saveSettings() {
  saving.value = true
  try {
    const data = await 更新AI设置({
      enabled: form.enabled,
      access_policy: form.access_policy,
      provider: form.provider,
      base_url: form.base_url,
      model: form.model,
      max_tokens: form.max_tokens,
      timeout_seconds: form.timeout_seconds,
      system_prompt: form.system_prompt,
      allow_attachments: form.allow_attachments,
      max_attachment_size_mb: form.max_attachment_size_mb,
      daily_limit_per_user: form.daily_limit_per_user,
    })
    assignSettings(data)
    ElMessage.success('AI 设置已保存')
  } catch (error) {
    ElMessage.error(获取API错误消息(error, 'AI 设置保存失败'))
  } finally {
    saving.value = false
  }
}

async function saveSecret() {
  if (!secretInput.value.trim()) {
    ElMessage.warning('请输入密钥')
    return
  }
  secretSaving.value = true
  try {
    const data = await 更新AI密钥(secretInput.value.trim())
    assignSettings(data)
    secretInput.value = ''
    ElMessage.success('AI 密钥已更新')
  } catch (error) {
    ElMessage.error(获取API错误消息(error, 'AI 密钥保存失败'))
  } finally {
    secretSaving.value = false
  }
}

async function runTest() {
  if (!testMessage.value.trim()) {
    ElMessage.warning('请输入测试消息')
    return
  }
  testing.value = true
  testResult.value = ''
  testDuration.value = null
  try {
    const data = await 测试AI配置(testMessage.value.trim())
    testResult.value = data.content
    testDuration.value = data.duration_ms
    await loadLogs()
  } catch (error) {
    ElMessage.error(获取API错误消息(error, 'AI 测试失败'))
  } finally {
    testing.value = false
  }
}

async function copyText(text: string, successMessage: string) {
  try {
    await navigator.clipboard.writeText(text)
    ElMessage.success(successMessage)
  } catch {
    ElMessage.error('复制失败，请手动选择文本')
  }
}

function importToCCSwitch() {
  if (!mcpImportApps.value.length) {
    ElMessage.warning('请选择导入目标')
    return
  }
  window.location.href = mcpCCSwitchDeepLink.value
}

async function generateMCPToken() {
  if (!mcpDeviceName.value.trim()) {
    ElMessage.warning('请输入设备名称')
    return
  }
  mcpTokenGenerating.value = true
  try {
    mcpTokenResult.value = await 创建MCP令牌({
      device_name: mcpDeviceName.value.trim(),
      scope: mcpScope.value,
      platform: 'cloud-frontend',
      client_version: 'gui',
    })
    ElMessage.success('MCP 令牌已生成')
  } catch (error) {
    ElMessage.error(获取API错误消息(error, 'MCP 令牌生成失败'))
  } finally {
    mcpTokenGenerating.value = false
  }
}

async function refreshAll() {
  const 开始时刻 = performance.now()
  loading.value = true
  try {
    await Promise.all([loadSettings(), loadLogs()])
  } finally {
    await 补足刷新时长(开始时刻)
    loading.value = false
  }
}

function handleLogPageChange(page: number) {
  logPage.value = page
  void loadLogs()
}

onMounted(refreshAll)
</script>

<template>
  <div class="manager-page ai-manager">
    <header class="manager-head">
      <div>
        <h1>AI 管理</h1>
        <p>
          对话模型、密钥与 MCP 接入配置<template v-if="form.updated_at">
            · 更新于 {{ formatDateTime(form.updated_at) }}</template
          >
        </p>
      </div>
      <div class="manager-head-actions">
        <span class="state-chip" :class="form.enabled ? 'is-success' : 'is-muted'">
          <i />{{ form.enabled ? '已启用' : '已关闭' }}
        </span>
        <RefreshButton :loading="loading" label="刷新" size="small" @click="refreshAll" />
        <ElButton type="primary" size="small" :loading="saving" @click="saveSettings">
          保存配置
        </ElButton>
      </div>
    </header>

    <div class="ai-body">
      <ElAlert
        v-if="!form.has_secret"
        class="page-alert"
        type="warning"
        title="AI 密钥未配置"
        description="未配置密钥时，聊天接口和测试面板会返回配置错误。密钥只保存状态，不会回显明文。"
        show-icon
        :closable="false"
      />

      <div class="ai-grid">
        <section class="manager-panel config-panel">
          <header>
            <span>运行配置</span>
            <div class="panel-actions">
              <span class="manager-muted">
                {{ form.updated_at ? formatDateTime(form.updated_at) + ' 保存' : '尚未保存' }}
              </span>
            </div>
          </header>

          <ElForm label-position="top" :model="form" class="settings-form">
            <div class="form-grid">
              <ElFormItem label="启用 AI 对话">
                <ElSwitch v-model="form.enabled" />
              </ElFormItem>
              <ElFormItem label="供应商">
                <ElSelect v-model="form.provider" filterable allow-create style="width: 100%">
                  <ElOption
                    v-for="item in providerOptions"
                    :key="item.value"
                    :label="item.label"
                    :value="item.value"
                  />
                </ElSelect>
              </ElFormItem>
              <ElFormItem label="模型">
                <ElInput v-model="form.model" placeholder="gpt-4.1-mini" />
              </ElFormItem>
              <ElFormItem label="Base URL" class="span-2">
                <ElInput v-model="form.base_url" placeholder="https://api.openai.com/v1" />
              </ElFormItem>
              <ElFormItem label="Max Tokens">
                <ElInputNumber v-model="form.max_tokens" :min="1" :max="128000" :step="128" />
              </ElFormItem>
              <ElFormItem label="超时秒数">
                <ElInputNumber v-model="form.timeout_seconds" :min="1" :max="300" :step="1" />
              </ElFormItem>
              <ElFormItem label="系统提示词" class="span-2">
                <ElInput v-model="form.system_prompt" type="textarea" :rows="5" resize="vertical" />
              </ElFormItem>
              <ElFormItem label="允许附件">
                <ElSwitch v-model="form.allow_attachments" disabled />
              </ElFormItem>
              <ElFormItem label="附件上限 MB">
                <ElInputNumber v-model="form.max_attachment_size_mb" :min="1" :max="200" />
              </ElFormItem>
              <ElFormItem label="每日次数">
                <ElInputNumber v-model="form.daily_limit_per_user" :min="0" :max="100000" />
              </ElFormItem>
            </div>
          </ElForm>
        </section>

        <div class="ai-side">
          <section class="manager-panel side-panel">
            <header>
              <span>密钥状态</span>
              <div class="panel-actions">
                <span class="state-chip" :class="form.has_secret ? 'is-success' : 'is-warning'">
                  <i />{{ form.has_secret ? '已配置' : '未配置' }}
                </span>
              </div>
            </header>

            <dl class="meta-list">
              <div>
                <dt>密钥更新时间</dt>
                <dd>{{ formatDateTime(form.secret_updated_at) }}</dd>
              </div>
              <div>
                <dt>配置更新时间</dt>
                <dd>{{ formatDateTime(form.updated_at) }}</dd>
              </div>
            </dl>

            <div class="inline-form">
              <ElInput v-model="secretInput" type="password" show-password placeholder="输入新密钥" />
              <ElButton type="primary" :loading="secretSaving" @click="saveSecret">
                更新密钥
              </ElButton>
            </div>
          </section>

          <section class="manager-panel side-panel">
            <header>
              <span>测试面板</span>
              <div class="panel-actions">
                <span v-if="testDuration !== null" class="soft-chip is-success">
                  {{ testDuration }} ms
                </span>
              </div>
            </header>

            <div class="stack-form">
              <ElInput v-model="testMessage" type="textarea" :rows="4" resize="vertical" />
              <ElButton type="primary" :loading="testing" @click="runTest">发送测试</ElButton>
              <div v-if="testResult" class="test-result">{{ testResult }}</div>
            </div>
          </section>

          <section class="manager-panel side-panel">
            <header>
              <span>MCP 令牌</span>
              <div class="panel-actions">
                <span
                  class="state-chip"
                  :class="mcpScope === 'mcp_full' ? 'is-warning' : 'is-muted'"
                >
                  <i />{{ mcpScope === 'mcp_full' ? '可读写' : '只读' }}
                </span>
              </div>
            </header>

            <div class="stack-form">
              <ElForm label-position="top" class="mcp-form">
                <ElFormItem label="设备名称">
                  <ElInput v-model="mcpDeviceName" maxlength="100" />
                </ElFormItem>
                <ElFormItem label="权限范围">
                  <ElSelect v-model="mcpScope" style="width: 100%">
                    <ElOption label="只读" value="mcp_readonly" />
                    <ElOption label="读写" value="mcp_full" />
                  </ElSelect>
                </ElFormItem>
                <ElFormItem label="CC Switch 导入目标">
                  <ElSelect
                    v-model="mcpImportApps"
                    multiple
                    collapse-tags
                    collapse-tags-tooltip
                    style="width: 100%"
                  >
                    <ElOption
                      v-for="item in mcpImportAppOptions"
                      :key="item.value"
                      :label="item.label"
                      :value="item.value"
                    />
                  </ElSelect>
                </ElFormItem>
              </ElForm>

              <ElButton type="primary" :loading="mcpTokenGenerating" @click="generateMCPToken">
                生成令牌
              </ElButton>

              <div class="mcp-field">
                <div class="mcp-field__label">连接地址</div>
                <div class="mcp-field__value">{{ mcpEndpoint }}</div>
                <ElButton plain size="small" @click="copyText(mcpEndpoint, '连接地址已复制')">
                  复制地址
                </ElButton>
              </div>

              <template v-if="mcpTokenResult">
                <div class="mcp-warning">令牌只会在本次生成后显示</div>

                <div class="mcp-field">
                  <div class="mcp-field__label">Bearer Token</div>
                  <ElInput
                    :model-value="mcpTokenResult.token"
                    type="textarea"
                    :rows="4"
                    readonly
                  />
                  <ElButton
                    plain
                    size="small"
                    @click="copyText(mcpTokenResult.token, 'MCP 令牌已复制')"
                  >
                    复制令牌
                  </ElButton>
                </div>

                <div class="mcp-field">
                  <div class="mcp-field__label">客户端配置</div>
                  <ElInput :model-value="mcpClientConfig" type="textarea" :rows="8" readonly />
                  <div class="mcp-actions">
                    <ElButton
                      plain
                      size="small"
                      @click="copyText(mcpClientConfig, '客户端配置已复制')"
                    >
                      复制配置
                    </ElButton>
                    <ElButton
                      type="primary"
                      plain
                      size="small"
                      :disabled="!mcpImportApps.length"
                      @click="importToCCSwitch"
                    >
                      导入 CC Switch
                    </ElButton>
                    <ElButton
                      plain
                      size="small"
                      :disabled="!mcpImportApps.length"
                      @click="copyText(mcpCCSwitchDeepLink, 'CC Switch 导入链接已复制')"
                    >
                      复制导入链接
                    </ElButton>
                  </div>
                  <div class="mcp-field__hint">
                    如果 CC Switch 中已存在 feathernest-cloud，深链只会合并应用开关；需要更新令牌时请先删除旧项或手动编辑。
                  </div>
                </div>

                <dl class="meta-list">
                  <div>
                    <dt>过期时间</dt>
                    <dd>{{ formatDateTime(mcpTokenResult.expires_at) }}</dd>
                  </div>
                  <div>
                    <dt>会话 ID</dt>
                    <dd class="mono">{{ mcpTokenResult.session.id }}</dd>
                  </div>
                </dl>
              </template>
            </div>
          </section>
        </div>
      </div>

      <section class="manager-panel logs-panel">
        <header>
          <span>调用日志</span>
          <div class="panel-actions">
            <span class="manager-muted">共 {{ logTotal }} 条</span>
            <RefreshButton :loading="logsLoading" label="" title="刷新日志" size="small" @click="loadLogs" />
          </div>
        </header>

        <div class="log-scroll">
          <div class="log-table" :style="{ '--log-grid': 日志表格列 }">
            <div class="log-row log-row-head">
              <button
                class="manager-sort-heading"
                :class="{ 'is-active': logSortField === 'created_at' }"
                type="button"
                :title="排序提示('created_at', '时间')"
                :aria-label="排序提示('created_at', '时间')"
                @click="切换日志排序('created_at')"
              >
                <span>时间</span>
                <ElIcon><SortDirectionIcon :direction="日志排序方向('created_at')" /></ElIcon>
              </button>
              <button
                class="manager-sort-heading"
                :class="{ 'is-active': logSortField === 'provider' }"
                type="button"
                :title="排序提示('provider', '供应商')"
                :aria-label="排序提示('provider', '供应商')"
                @click="切换日志排序('provider')"
              >
                <span>供应商</span>
                <ElIcon><SortDirectionIcon :direction="日志排序方向('provider')" /></ElIcon>
              </button>
              <button
                class="manager-sort-heading"
                :class="{ 'is-active': logSortField === 'model' }"
                type="button"
                :title="排序提示('model', '模型')"
                :aria-label="排序提示('model', '模型')"
                @click="切换日志排序('model')"
              >
                <span>模型</span>
                <ElIcon><SortDirectionIcon :direction="日志排序方向('model')" /></ElIcon>
              </button>
              <button
                class="manager-sort-heading"
                :class="{ 'is-active': logSortField === 'status' }"
                type="button"
                :title="排序提示('status', '状态')"
                :aria-label="排序提示('status', '状态')"
                @click="切换日志排序('status')"
              >
                <span>状态</span>
                <ElIcon><SortDirectionIcon :direction="日志排序方向('status')" /></ElIcon>
              </button>
              <button
                class="manager-sort-heading"
                :class="{ 'is-active': logSortField === 'duration_ms' }"
                type="button"
                :title="排序提示('duration_ms', '耗时')"
                :aria-label="排序提示('duration_ms', '耗时')"
                @click="切换日志排序('duration_ms')"
              >
                <span>耗时</span>
                <ElIcon><SortDirectionIcon :direction="日志排序方向('duration_ms')" /></ElIcon>
              </button>
              <button
                class="manager-sort-heading"
                :class="{ 'is-active': logSortField === 'message_count' }"
                type="button"
                :title="排序提示('message_count', '消息数')"
                :aria-label="排序提示('message_count', '消息数')"
                @click="切换日志排序('message_count')"
              >
                <span>消息</span>
                <ElIcon><SortDirectionIcon :direction="日志排序方向('message_count')" /></ElIcon>
              </button>
              <button
                class="manager-sort-heading"
                :class="{ 'is-active': logSortField === 'total_tokens' }"
                type="button"
                :title="排序提示('total_tokens', 'Tokens')"
                :aria-label="排序提示('total_tokens', 'Tokens')"
                @click="切换日志排序('total_tokens')"
              >
                <span>Tokens</span>
                <ElIcon><SortDirectionIcon :direction="日志排序方向('total_tokens')" /></ElIcon>
              </button>
              <span v-if="hasLogErrors">错误摘要</span>
            </div>

            <div v-for="log in logs" :key="log.id" class="log-row">
              <span class="manager-date">{{ formatDateTime(log.created_at) }}</span>
              <span class="log-ellipsis">{{ log.provider }}</span>
              <span class="log-ellipsis" :title="log.model">{{ log.model }}</span>
              <span class="manager-status">
                <i :class="'manager-dot--' + statusType(log.status)" />
                {{ log.status }}
              </span>
              <span>{{ log.duration_ms }} ms</span>
              <span>{{ log.message_count }}</span>
              <span>{{ log.total_tokens }}</span>
              <span
                v-if="hasLogErrors"
                class="log-ellipsis"
                :title="log.error_message || ''"
              >
                {{ log.error_message || '—' }}
              </span>
            </div>

            <div v-if="!logs.length" class="manager-empty">
              {{ logsLoading ? '正在加载…' : '还没有调用记录' }}
            </div>
          </div>
        </div>

        <div class="pagination-row">
          <ElPagination
            layout="prev, pager, next, total"
            :total="logTotal"
            :page-size="logPageSize"
            :current-page="logPage"
            @current-change="handleLogPageChange"
          />
        </div>
      </section>
    </div>
  </div>
</template>
<style scoped>
@import '@feathernest/ui/styles/media.css';

.ai-manager .manager-head {
  flex-wrap: nowrap;
  align-items: flex-start;
}

.ai-manager .manager-head-actions {
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 8px;
}

.ai-manager .ai-body {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding-bottom: 24px;
}

.page-alert {
  margin-top: 14px;
}

.page-alert :deep(.el-alert__title) {
  font-size: 12.5px;
}

.page-alert :deep(.el-alert__description) {
  font-size: 11.5px;
  line-height: 1.6;
}

.ai-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.7fr) minmax(280px, 1fr);
  gap: 14px;
  align-items: start;
  padding-top: 16px;
}

.manager-panel {
  min-width: 0;
  padding: 14px 16px 15px;
  border: 1px solid var(--manager-line);
  border-radius: 7px;
}

.manager-panel > header {
  display: flex;
  align-items: center;
  gap: 10px;
  padding-bottom: 10px;
  border-bottom: 1px solid var(--manager-line);
}

.manager-panel > header > span {
  color: var(--manager-ink);
  font-size: 12.5px;
  font-weight: 500;
}

.panel-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-left: auto;
  min-width: 0;
}

.state-chip {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 2px 7px;
  border: 1px solid var(--manager-line);
  border-radius: 999px;
  color: var(--manager-ink-2);
  font-size: 11px;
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

.state-chip.is-warning {
  color: var(--manager-warning);
}

.state-chip.is-warning i {
  background: var(--manager-warning);
}

.state-chip.is-muted {
  color: var(--manager-muted);
}

.soft-chip {
  display: inline-flex;
  align-items: center;
  padding: 2px 7px;
  border: 1px solid var(--manager-line);
  border-radius: 4px;
  background: var(--manager-hover);
  color: var(--manager-muted);
  font-size: 10.5px;
}

.soft-chip.is-success {
  color: var(--manager-success);
}

.settings-form {
  padding-top: 12px;
}

.form-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0 16px;
}

.span-2 {
  grid-column: 1 / -1;
}

.settings-form :deep(.el-form-item) {
  margin-bottom: 14px;
}

.settings-form :deep(.el-form-item__label) {
  padding-bottom: 4px;
  color: var(--manager-muted);
  font-size: 11.5px;
  line-height: 1.5;
}

.settings-form :deep(.el-input-number) {
  width: 100%;
}

.ai-side {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.side-panel {
  padding-bottom: 14px;
}

.meta-list {
  margin: 10px 0 0;
}

.meta-list > div {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 12px;
  padding: 6px 0;
  border-bottom: 1px dashed var(--manager-line-soft);
}

.meta-list > div:last-child {
  border-bottom: 0;
}

.meta-list dt {
  flex: none;
  color: var(--manager-placeholder);
  font-size: 11.5px;
}

.meta-list dd {
  margin: 0;
  min-width: 0;
  color: var(--manager-ink-2);
  font-size: 11.5px;
  text-align: right;
  word-break: break-all;
}

.meta-list dd.mono {
  font-family: Consolas, 'Courier New', monospace;
  font-size: 10.5px;
}

.inline-form {
  display: flex;
  gap: 8px;
  margin-top: 12px;
}

.inline-form :deep(.el-input) {
  flex: 1;
  min-width: 0;
}

.stack-form {
  display: flex;
  flex-direction: column;
  gap: 10px;
  margin-top: 12px;
}

.stack-form :deep(.el-button) {
  font-size: 12px;
}

.test-result {
  padding: 10px 12px;
  border: 1px solid var(--manager-line);
  border-radius: 5px;
  background: var(--manager-hover);
  color: var(--manager-ink-2);
  font-size: 11.5px;
  line-height: 1.65;
  white-space: pre-wrap;
  word-break: break-word;
}

.mcp-form :deep(.el-form-item) {
  margin-bottom: 10px;
}

.mcp-form :deep(.el-form-item__label) {
  padding-bottom: 4px;
  color: var(--manager-muted);
  font-size: 11.5px;
  line-height: 1.5;
}

.mcp-field {
  display: grid;
  gap: 6px;
}

.mcp-field__label {
  color: var(--manager-muted);
  font-size: 11.5px;
}

.mcp-field__hint {
  color: var(--manager-placeholder);
  font-size: 10.5px;
  line-height: 1.6;
}

.mcp-field__value {
  overflow-wrap: anywhere;
  padding: 8px 10px;
  border: 1px solid var(--manager-line);
  border-radius: 5px;
  background: var(--manager-hover);
  color: var(--manager-ink-2);
  font-family: Consolas, 'Courier New', monospace;
  font-size: 11px;
}

.mcp-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.mcp-warning {
  padding: 7px 10px;
  border: 1px solid var(--manager-line);
  border-left: 2px solid var(--manager-warning);
  border-radius: 4px;
  color: var(--manager-warning);
  font-size: 11px;
}

.logs-panel {
  margin-top: 14px;
}

.logs-panel :deep(.refresh-button) {
  width: 24px;
  height: 24px;
  margin-right: -6px;
  padding: 0;
  border: 0;
  background: transparent;
}

.logs-panel :deep(.refresh-button:hover) {
  background: var(--manager-hover);
  color: var(--el-color-primary);
}

.log-scroll {
  max-height: min(440px, 46vh);
  overflow: auto;
}

.log-table {
  min-width: 920px;
  margin-top: 2px;
}

.log-row {
  display: grid;
  grid-template-columns: var(--log-grid);
  align-items: center;
  gap: 14px;
  min-height: 42px;
  border-bottom: 1px solid var(--manager-line-soft);
  color: var(--manager-ink-2);
  font-size: 11.5px;
}

.log-row:last-child {
  border-bottom: 0;
}

.log-row:not(.log-row-head):hover {
  background: var(--manager-hover);
}

.log-row-head {
  position: sticky;
  top: 0;
  z-index: 2;
  min-height: 32px;
  border-bottom-color: var(--manager-line);
  background: var(--manager-bg);
  color: var(--manager-placeholder);
  font-size: 11px;
}

.log-ellipsis {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.pagination-row {
  display: flex;
  justify-content: flex-end;
  padding-top: 12px;
}

@media (max-width: 1180px) {
  .ai-grid {
    grid-template-columns: 1fr;
  }
}

@media (max-width: 720px) {
  .ai-manager {
    padding: 20px 16px 0;
  }

  .ai-manager .manager-head-actions .state-chip {
    display: none;
  }

  .manager-panel {
    padding: 12px;
  }

  .form-grid {
    grid-template-columns: 1fr;
  }

  .span-2 {
    grid-column: auto;
  }

  .inline-form {
    align-items: stretch;
    flex-direction: column;
  }
}
</style>