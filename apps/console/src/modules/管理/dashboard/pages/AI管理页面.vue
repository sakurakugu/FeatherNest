<script setup lang="ts">
import { 解析当前API基地址 } from '@feathernest/api'
import { RefreshButton, 补足刷新时长 } from '@feathernest/ui'
import '@feathernest/ui/styles/manager.css'
import {
  ElAlert,
  ElButton,
  ElForm,
  ElFormItem,
  ElInput,
  ElInputNumber,
  ElMessage,
  ElOption,
  ElPagination,
  ElPopconfirm,
  ElSelect,
  ElSwitch,
  ElTable,
  ElTableColumn,
} from 'element-plus'
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { 获取API错误消息 } from '../../../../shared/api'
import {
  吊销MCP令牌,
  创建MCP令牌,
  获取MCP令牌,
  更新AI设置,
  测试AI配置,
  获取AI设置,
  获取AI工具模块,
  获取AI调用日志,
  获取AI模型,
} from '../../api'
import type {
  AIConfig,
  AIConfigPayload,
  AICallLog,
  AIModel,
  AISettings,
  AITestResponse,
  AIToolModule,
  MCPScope,
  MCPTokenCreateResponse,
  MCPTokenInfo,
} from '../../types'

const activeTab = ref('config')
const tabs = [
  { id: 'config', label: '模型配置' },
  { id: 'logs', label: '调用日志' },
]
const loading = ref(true)
const loadError = ref('')
const saving = ref(false)
const testing = ref(false)
const modelsLoading = ref(false)
const logsLoading = ref(false)
const secretInput = ref('')
const clearSecret = ref(false)
const savedSettings = ref<AISettings | null>(null)
const savedSnapshot = ref('')
const form = reactive<AIConfig>({
  enabled: false,
  api_format: 'responses',
  base_url: 'https://api.openai.com/v1',
  model: '',
  max_output_tokens: null,
  timeout_seconds: 300,
  system_prompt: '你是栖羽，回答要简洁、准确，并优先帮助用户完成实际任务。',
  reasoning_effort: '',
  tool_scope: 'readonly',
  tool_modules: null,
  max_tool_rounds: 8,
})
const toolModules = ref<AIToolModule[]>([])
const models = ref<AIModel[]>([])
const selectedModel = computed(() => models.value.find((item) => item.id === form.model))
const reasoningOptions = computed(() =>
  selectedModel.value?.reasoning_levels.length
    ? selectedModel.value.reasoning_levels
    : ['none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max'],
)
const dirty = computed(
  () =>
    JSON.stringify(form) !== savedSnapshot.value || Boolean(secretInput.value) || clearSecret.value,
)
const modelWarning = computed(() => {
  const model = selectedModel.value
  if (!model) return ''
  if (
    model.max_output_tokens &&
    form.max_output_tokens &&
    form.max_output_tokens > model.max_output_tokens
  )
    return `该模型的输出上限为 ${model.max_output_tokens.toLocaleString()} tokens`
  const endpoint = form.api_format === 'responses' ? '/v1/responses' : '/v1/chat/completions'
  if (model.native_endpoints.length && !model.native_endpoints.includes(endpoint))
    return '所选协议未列入该模型的原生接口，请通过连接测试确认网关是否支持转换。'
  return ''
})
const testMessage = ref('请只回复一句话，确认模型连接正常。')
const testUseTools = ref(false)
const testResult = ref<AITestResponse | null>(null)
const testError = ref('')
const logs = ref<AICallLog[]>([])
const logTotal = ref(0)
const logPage = ref(1)
const logPageSize = ref(20)
const logSortField = ref('created_at')
const logSortOrder = ref<'asc' | 'desc'>('desc')
const logStatus = ref('')
const logSource = ref('')
let logRequest = 0
const statusLabels: Record<string, string> = {
  running: '进行中',
  success: '成功',
  error: '失败',
  cancelled: '已取消',
  incomplete: '未完成',
}
const sourceOptions = [
  { value: '聊天', label: '聊天' },
  { value: '配置测试', label: '配置测试' },
  { value: 'article_metadata_suggest', label: '文章元信息' },
  { value: 'article_content_polish', label: '文章润色' },
]
const mcpTokenGenerating = ref(false)
const mcpTokensLoading = ref(false)
const mcpRevokingId = ref('')
const mcpTokens = ref<MCPTokenInfo[]>([])
const mcpDeviceName = ref('本机 MCP')
const mcpScope = ref<MCPScope>('mcp_readonly')
const mcpModules = ref<string[]>([])
const mcpTokenResult = ref<MCPTokenCreateResponse | null>(null)
const mcpImportApps = ref<MCPImportApp[]>(['codex'])
const mcpClient = ref('magpie')
const mcpMagpieAgents = ref(['codex'])
const mcpMagpieAgentOptions = [
  'claude',
  'codex',
  'gemini',
  'opencode',
  'mimocode',
  'deveco',
  'pi',
  'goose',
  'cursor',
  'zed',
  'copilot',
  'crush',
  'aside',
]

type MCPImportApp =
  | 'claude'
  | 'codex'
  | 'gemini'
  | 'agy'
  | 'grokbuild'
  | 'opencode'
  | 'hermes'
  | 'pi'
  | 'mcode'
  | 'kimi'
  | 'dsh'
  | 'omp'
  | 'copilot'
  | 'workbuddy'
  | 'codebuddy'
  | 'zcode'
  | 'qoder'

const mcpImportAppOptions: Array<{ label: string; value: MCPImportApp }> = [
  { label: 'Claude', value: 'claude' },
  { label: 'Codex', value: 'codex' },
  { label: 'Gemini', value: 'gemini' },
  { label: 'Antigravity', value: 'agy' },
  { label: 'Grok Build', value: 'grokbuild' },
  { label: 'OpenCode', value: 'opencode' },
  { label: 'Hermes', value: 'hermes' },
  { label: 'Pi', value: 'pi' },
  { label: 'MCode', value: 'mcode' },
  { label: 'Kimi', value: 'kimi' },
  { label: 'DSH', value: 'dsh' },
  { label: 'Oh My Pi', value: 'omp' },
  { label: 'Copilot', value: 'copilot' },
  { label: 'WorkBuddy', value: 'workbuddy' },
  { label: 'CodeBuddy', value: 'codebuddy' },
  { label: 'ZCode', value: 'zcode' },
  { label: 'Qoder', value: 'qoder' },
]

const mcpEndpoint = computed(() => {
  const apiBase = 解析当前API基地址()
  const normalizedBase = apiBase.replace(/\/+$/, '')
  if (/\/api\/v1$/.test(normalizedBase)) {
    const endpoint = normalizedBase.replace(/\/api\/v1$/, '/mcp')
    return typeof window === 'undefined' ? endpoint : new URL(endpoint, window.location.origin).href
  }
  if (typeof window !== 'undefined') {
    return `${window.location.origin}/mcp`
  }
  return '/mcp'
})
const mcpClientConfig = computed(() =>
  JSON.stringify(
    {
      mcpServers: {
        'feathernest-cloud': {
          type: 'http',
          url: mcpEndpoint.value,
          headers: {
            Authorization: `Bearer ${mcpTokenResult.value?.token ?? '<token>'}`,
          },
        },
      },
    },
    null,
    2,
  ),
)
const mcpCCSwitchDeepLink = computed(() => {
  const config = mcpClientConfig.value
  const encodedConfig = base64UrlEncode(config)
  const params = new globalThis.URLSearchParams({
    resource: 'mcp',
    apps: mcpImportApps.value.join(','),
    config: encodedConfig,
  })
  return `ccswitch://v1/import?${params.toString()}`
})
const mcpCodexConfig = computed(() =>
  [
    '[mcp_servers.feathernest-cloud]',
    `url = ${JSON.stringify(mcpEndpoint.value)}`,
    `http_headers = { Authorization = ${JSON.stringify(`Bearer ${mcpTokenResult.value?.token ?? '<token>'}`)} }`,
  ].join('\n'),
)

function quotePowerShell(value: string): string {
  return "'" + value.replaceAll("'", "''") + "'"
}

const mcpMagpieHeader = computed(() =>
  quotePowerShell('header=Authorization=Bearer ' + (mcpTokenResult.value?.token ?? '<token>')),
)
const mcpMagpieCommand = computed(() =>
  [
    'magpie library mcp add feathernest-cloud',
    quotePowerShell(mcpEndpoint.value),
    mcpMagpieHeader.value,
    quotePowerShell('agents=' + (mcpMagpieAgents.value.join(',') || 'none')),
  ].join(' '),
)
const mcpMagpieUpdateCommand = computed(
  () => 'magpie library mcp set feathernest-cloud ' + mcpMagpieHeader.value,
)

function base64UrlEncode(value: string): string {
  const bytes = new globalThis.TextEncoder().encode(value)
  let binary = ''
  for (const byte of bytes) {
    binary += String.fromCharCode(byte)
  }
  return globalThis.btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function assignSettings(data: AISettings) {
  for (const key of Object.keys(form) as Array<keyof AIConfig>) {
    Object.assign(form, { [key]: data[key] })
  }
  savedSettings.value = data
  savedSnapshot.value = JSON.stringify(form)
  secretInput.value = ''
  clearSecret.value = false
}

function configPayload(): AIConfigPayload {
  return { ...form, secret: clearSecret.value ? '' : secretInput.value.trim() || undefined }
}

function formatDateTime(value: string | null): string {
  return value ? new Date(value).toLocaleString('zh-CN', { hour12: false }) : '未记录'
}

function formatNumber(value: number | null): string {
  return value === null ? '—' : value.toLocaleString()
}

function protocolLabel(value: string): string {
  return value === 'responses' ? 'Responses' : 'Chat Completions'
}

function sourceLabel(value: string): string {
  return sourceOptions.find((item) => item.value === value)?.label ?? value
}

async function loadLogs() {
  const request = ++logRequest
  logsLoading.value = true
  try {
    const data = await 获取AI调用日志(
      logPage.value,
      logPageSize.value,
      logSortField.value,
      logSortOrder.value,
      logStatus.value,
      logSource.value,
    )
    if (request === logRequest) {
      logs.value = data.items
      logTotal.value = data.total
    }
  } catch (error) {
    ElMessage.error(获取API错误消息(error, '调用日志加载失败'))
  } finally {
    if (request === logRequest) logsLoading.value = false
  }
}

async function loadToolModules() {
  try {
    toolModules.value = await 获取AI工具模块()
  } catch (error) {
    ElMessage.error(获取API错误消息(error, '工具模块加载失败'))
  }
}

async function refreshSettings() {
  const started = performance.now()
  loading.value = true
  loadError.value = ''
  try {
    assignSettings(await 获取AI设置())
  } catch (error) {
    loadError.value = 获取API错误消息(error, 'AI 配置加载失败')
  } finally {
    await 补足刷新时长(started)
    loading.value = false
  }
}

async function saveSettings() {
  saving.value = true
  try {
    assignSettings(await 更新AI设置(configPayload()))
    ElMessage.success('AI 配置已保存')
  } catch (error) {
    ElMessage.error(获取API错误消息(error, 'AI 配置保存失败'))
  } finally {
    saving.value = false
  }
}

async function discoverModels() {
  const baseUrl = form.base_url
  modelsLoading.value = true
  try {
    const data = await 获取AI模型(baseUrl, configPayload().secret)
    if (baseUrl !== form.base_url) return
    models.value = data
    ElMessage.success(`已获取 ${models.value.length} 个模型`)
  } catch (error) {
    ElMessage.error(获取API错误消息(error, '模型列表获取失败'))
  } finally {
    modelsLoading.value = false
  }
}

async function runTest() {
  if (!testMessage.value.trim()) {
    ElMessage.warning('请输入测试消息')
    return
  }
  testing.value = true
  testResult.value = null
  testError.value = ''
  try {
    testResult.value = await 测试AI配置(
      testMessage.value.trim(),
      configPayload(),
      testUseTools.value && form.tool_scope !== 'off',
    )
  } catch (error) {
    testError.value = 获取API错误消息(error, 'AI 测试失败')
  } finally {
    testing.value = false
    await loadLogs()
  }
}

function changeLogSort({ prop, order }: { prop: string | null; order: string | null }) {
  logSortField.value = prop && order ? prop : 'created_at'
  logSortOrder.value = order === 'ascending' ? 'asc' : 'desc'
  logPage.value = 1
  void loadLogs()
}

function changeLogPage(page: number) {
  logPage.value = page
  void loadLogs()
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

async function loadMcpTokens() {
  mcpTokensLoading.value = true
  try {
    mcpTokens.value = await 获取MCP令牌()
  } catch (error) {
    ElMessage.error(获取API错误消息(error, 'MCP 令牌列表加载失败'))
  } finally {
    mcpTokensLoading.value = false
  }
}

async function generateMCPToken() {
  if (!mcpDeviceName.value.trim()) {
    ElMessage.warning('请输入设备名称')
    return
  }
  mcpTokenGenerating.value = true
  try {
    mcpTokenResult.value = await 创建MCP令牌({
      name: mcpDeviceName.value.trim(),
      scope: mcpScope.value,
      mcp_modules: mcpModules.value.length ? mcpModules.value : null,
      platform: 'cloud-frontend',
      client_version: 'gui',
    })
    ElMessage.success('MCP 令牌已生成')
    await loadMcpTokens()
  } catch (error) {
    ElMessage.error(获取API错误消息(error, 'MCP 令牌生成失败'))
  } finally {
    mcpTokenGenerating.value = false
  }
}

async function revokeMcpToken(item: MCPTokenInfo) {
  mcpRevokingId.value = item.id
  try {
    await 吊销MCP令牌(item.id)
    if (mcpTokenResult.value?.credential.id === item.id) {
      mcpTokenResult.value = null
    }
    ElMessage.success('MCP 令牌已吊销')
    await loadMcpTokens()
  } catch (error) {
    ElMessage.error(获取API错误消息(error, 'MCP 令牌吊销失败'))
  } finally {
    mcpRevokingId.value = ''
  }
}

watch(
  () => form.base_url,
  () => {
    models.value = []
  },
)
watch([logStatus, logSource], () => {
  logPage.value = 1
  void loadLogs()
})
watch(activeTab, (tab) => {
  if (tab === 'logs') void loadLogs()
})
onMounted(() => {
  void refreshSettings()
  void loadToolModules()
  void loadMcpTokens()
})
</script>

<template>
  <div class="manager-page ai-manager">
    <header class="manager-head">
      <div>
        <h1>AI 管理</h1>
        <p>
          {{
            savedSettings?.updated_at
              ? `更新于 ${formatDateTime(savedSettings.updated_at)}`
              : '配置模型连接、工具权限与 MCP 接入'
          }}
        </p>
      </div>
      <div class="manager-head-actions">
        <span v-if="savedSettings" class="manager-muted">{{
          dirty ? '有未保存的修改' : '已保存'
        }}</span>
        <RefreshButton
          :loading="loading"
          :disabled="saving || testing"
          label="重新加载配置"
          size="small"
          @click="refreshSettings"
        />
        <ElButton
          type="primary"
          size="small"
          :loading="saving"
          :disabled="loading || !!loadError || testing || !dirty"
          @click="saveSettings"
          >保存配置</ElButton
        >
      </div>
    </header>

    <nav class="ai-tabs" aria-label="AI 管理导航">
      <button
        v-for="tab in tabs"
        :key="tab.id"
        type="button"
        :class="{ 'is-active': activeTab === tab.id }"
        :aria-current="activeTab === tab.id ? 'page' : undefined"
        @click="activeTab = tab.id"
      >
        {{ tab.label }}
      </button>
    </nav>

    <div class="ai-body">
      <ElAlert v-if="loadError" :title="loadError" type="error" :closable="false" show-icon />
      <ElForm
        v-if="activeTab === 'config'"
        label-position="top"
        :model="form"
        :inert="loading || saving || testing || !!loadError"
        :aria-busy="loading || saving || testing"
        class="ai-grid settings-form"
      >
        <section class="manager-panel">
          <header>
            <h2>模型连接</h2>
            <ElSwitch v-model="form.enabled" active-text="启用 AI" />
          </header>
          <ElFormItem label="接口协议">
            <ElSelect v-model="form.api_format"
              ><ElOption label="Responses API" value="responses" /><ElOption
                label="Chat Completions API"
                value="chat_completions"
            /></ElSelect>
          </ElFormItem>
          <ElFormItem label="接口根地址">
            <ElInput v-model="form.base_url" placeholder="http://127.0.0.1:3425/v1" />
            <small class="field-hint"
              >填写含 /v1 的根地址，请求会追加
              {{ form.api_format === 'responses' ? '/responses' : '/chat/completions' }}。</small
            >
          </ElFormItem>
          <ElFormItem label="API 密钥">
            <ElInput
              v-model="secretInput"
              type="password"
              show-password
              autocomplete="new-password"
              :disabled="clearSecret"
              :placeholder="
                savedSettings?.has_secret ? '已保存密钥，留空沿用' : '可选，本地免认证服务可留空'
              "
            />
            <div class="secret-options">
              <small class="field-hint">{{
                savedSettings?.has_secret
                  ? `密钥更新于 ${formatDateTime(savedSettings.secret_updated_at)}`
                  : '当前未保存密钥'
              }}</small>
              <ElSwitch
                v-if="savedSettings?.has_secret"
                v-model="clearSecret"
                active-text="清除已保存密钥"
              />
            </div>
          </ElFormItem>
          <ElFormItem label="模型">
            <div class="model-picker">
              <ElSelect
                v-model="form.model"
                filterable
                allow-create
                default-first-option
                placeholder="获取模型列表或输入模型 ID"
              >
                <ElOption
                  v-for="model in models"
                  :key="model.id"
                  :label="model.name"
                  :value="model.id"
                  ><span>{{ model.name }}</span
                  ><small class="model-id">{{ model.id }}</small></ElOption
                >
              </ElSelect>
              <ElButton :loading="modelsLoading" @click="discoverModels">获取模型</ElButton>
            </div>
            <small v-if="selectedModel" class="field-hint"
              >上下文 {{ formatNumber(selectedModel.context_window) }} · 最大输出
              {{ formatNumber(selectedModel.max_output_tokens) }} tokens</small
            >
          </ElFormItem>
          <ElAlert
            v-if="modelWarning"
            :title="modelWarning"
            type="warning"
            show-icon
            :closable="false"
          />
          <ElFormItem label="系统提示词" class="prompt-field"
            ><ElInput v-model="form.system_prompt" type="textarea" :rows="6" resize="vertical"
          /></ElFormItem>
        </section>

        <div class="config-side">
          <section class="manager-panel">
            <header><h2>推理与工具</h2></header>
            <ElFormItem label="推理等级">
              <ElSelect v-model="form.reasoning_effort" filterable allow-create>
                <ElOption label="模型默认" value="" />
                <ElOption
                  v-for="level in reasoningOptions"
                  :key="level"
                  :label="level"
                  :value="level"
                />
              </ElSelect>
            </ElFormItem>
            <ElFormItem label="内置 MCP 工具权限">
              <ElSelect v-model="form.tool_scope">
                <ElOption label="关闭工具" value="off" />
                <ElOption label="只读" value="readonly" />
                <ElOption label="读写" value="full" />
              </ElSelect>
              <small class="field-hint"
                >控制聊天模型可调用的栖羽工具，读写权限允许修改和删除数据。</small
              >
            </ElFormItem>
            <ElFormItem v-if="form.tool_scope !== 'off'" label="启用工具模块">
              <ElSelect
                :model-value="form.tool_modules ?? []"
                multiple
                collapse-tags
                collapse-tags-tooltip
                placeholder="全部模块（留空不限制）"
                @update:model-value="form.tool_modules = $event.length ? $event : null"
              >
                <ElOption
                  v-for="item in toolModules"
                  :key="item.id"
                  :label="item.name"
                  :value="item.id"
                />
              </ElSelect>
              <small class="field-hint"
                >留空启用全部模块；只选部分时仅向模型下发所选模块的工具，减少上下文占用。</small
              >
            </ElFormItem>
            <details class="advanced-settings">
              <summary>高级设置</summary>
              <div class="form-grid">
                <ElFormItem label="最大输出 tokens" class="span-2">
                  <ElInputNumber
                    :model-value="form.max_output_tokens ?? undefined"
                    :min="1"
                    :max="1048576"
                    :step="1024"
                    controls-position="right"
                    placeholder="模型默认"
                    @update:model-value="form.max_output_tokens = $event ?? null"
                  />
                  <small class="field-hint"
                    >留空由模型服务决定，包含推理消耗。长文生成可按需填写。</small
                  >
                </ElFormItem>
                <ElFormItem v-if="form.tool_scope !== 'off'" label="工具调用轮数">
                  <ElInputNumber
                    v-model="form.max_tool_rounds"
                    :min="1"
                    :max="32"
                    controls-position="right"
                  />
                  <small class="field-hint"
                    >建议 8 轮，一轮可调用多个工具，达到上限后再生成最终回复。</small
                  >
                </ElFormItem>
                <ElFormItem label="总超时（秒）">
                  <ElInputNumber
                    v-model="form.timeout_seconds"
                    :min="1"
                    :max="600"
                    :step="30"
                    controls-position="right"
                  />
                  <small class="field-hint">覆盖模型生成和全部工具调用，建议 300 秒。</small>
                </ElFormItem>
              </div>
            </details>
          </section>
          <section class="manager-panel test-panel">
            <header>
              <h2>连接测试</h2>
              <span class="manager-muted">使用当前表单配置</span>
            </header>
            <p class="field-hint">测试当前表单草稿，可直接验证工具调用。</p>
            <ElInput
              v-model="testMessage"
              type="textarea"
              :rows="2"
              maxlength="4000"
              :disabled="testing"
              aria-label="测试消息"
            />
            <div class="test-actions">
              <ElSwitch
                v-model="testUseTools"
                active-text="启用工具测试"
                :disabled="testing || form.tool_scope === 'off'"
              />
              <span v-if="testUseTools && form.tool_scope === 'full'" class="field-hint"
                >本次测试可修改数据</span
              >
              <ElButton
                type="primary"
                :loading="testing"
                :disabled="loading || !!loadError || !form.model || saving"
                @click="runTest"
                >发送测试</ElButton
              >
            </div>
            <ElAlert v-if="testError" :title="testError" type="error" show-icon :closable="false" />
            <template v-if="testResult">
              <ElAlert
                v-if="!['completed', 'stop'].includes(testResult.finish_reason)"
                :title="`响应提前结束 · ${testResult.finish_reason}`"
                type="warning"
                :closable="false"
              />
              <dl class="result-metrics">
                <div>
                  <dt>总耗时</dt>
                  <dd>{{ testResult.duration_ms }} ms</dd>
                </div>
                <div>
                  <dt>首字耗时</dt>
                  <dd>{{ testResult.first_token_ms ?? '—' }} ms</dd>
                </div>
                <div>
                  <dt>输入 / 输出</dt>
                  <dd>
                    {{ formatNumber(testResult.prompt_tokens) }} /
                    {{ formatNumber(testResult.completion_tokens) }}
                  </dd>
                </div>
                <div>
                  <dt>缓存 / 推理</dt>
                  <dd>
                    {{ formatNumber(testResult.cached_tokens) }} /
                    {{ formatNumber(testResult.reasoning_tokens) }}
                  </dd>
                </div>
                <div>
                  <dt>工具调用</dt>
                  <dd>{{ testResult.tool_calls }}</dd>
                </div>
                <div>
                  <dt>结束原因</dt>
                  <dd>{{ testResult.finish_reason }}</dd>
                </div>
              </dl>
              <div class="test-result">{{ testResult.content }}</div>
            </template>
          </section>
        </div>
      </ElForm>

      <section v-if="activeTab === 'logs'" class="manager-panel logs-panel">
        <header>
          <h2>调用日志</h2>
          <RefreshButton :loading="logsLoading" size="small" label="刷新日志" @click="loadLogs" />
        </header>
        <div class="log-filters">
          <ElSelect v-model="logStatus" clearable placeholder="全部状态" aria-label="日志状态"
            ><ElOption
              v-for="(label, status) in statusLabels"
              :key="status"
              :label="label"
              :value="status"
          /></ElSelect>
          <ElSelect v-model="logSource" clearable placeholder="全部来源" aria-label="日志来源"
            ><ElOption
              v-for="source in sourceOptions"
              :key="source.value"
              :label="source.label"
              :value="source.value"
          /></ElSelect>
          <span class="manager-muted">展开记录查看用量和错误详情</span>
        </div>
        <ElTable
          :data="logs"
          row-key="id"
          :default-sort="{ prop: 'created_at', order: 'descending' }"
          empty-text="暂无调用记录"
          @sort-change="changeLogSort"
        >
          <ElTableColumn type="expand">
            <template #default="{ row }"
              ><div class="log-detail">
                <dl class="result-metrics">
                  <div>
                    <dt>输入 tokens</dt>
                    <dd>{{ formatNumber(row.prompt_tokens) }}</dd>
                  </div>
                  <div>
                    <dt>输出 tokens</dt>
                    <dd>{{ formatNumber(row.completion_tokens) }}</dd>
                  </div>
                  <div>
                    <dt>缓存 tokens</dt>
                    <dd>{{ formatNumber(row.cached_tokens) }}</dd>
                  </div>
                  <div>
                    <dt>推理 tokens</dt>
                    <dd>{{ formatNumber(row.reasoning_tokens) }}</dd>
                  </div>
                  <div>
                    <dt>工具调用</dt>
                    <dd>{{ row.tool_calls }}</dd>
                  </div>
                  <div>
                    <dt>结束原因</dt>
                    <dd>{{ row.finish_reason || '—' }}</dd>
                  </div>
                </dl>
                <p v-if="row.error_message" class="log-error">
                  {{ row.error_type }} · {{ row.error_message }}
                </p>
                <small class="field-hint"
                  >调用 ID {{ row.id }} · 消息数 {{ row.message_count }}</small
                >
              </div></template
            >
          </ElTableColumn>
          <ElTableColumn prop="created_at" label="时间" min-width="175" sortable="custom"
            ><template #default="{ row }">{{
              formatDateTime(row.created_at)
            }}</template></ElTableColumn
          >
          <ElTableColumn prop="source" label="来源" min-width="105"
            ><template #default="{ row }">{{ sourceLabel(row.source) }}</template></ElTableColumn
          >
          <ElTableColumn
            prop="model"
            label="模型"
            min-width="240"
            sortable="custom"
            show-overflow-tooltip
          />
          <ElTableColumn prop="api_format" label="协议" min-width="155"
            ><template #default="{ row }">{{
              protocolLabel(row.api_format)
            }}</template></ElTableColumn
          >
          <ElTableColumn prop="status" label="状态" width="95" sortable="custom"
            ><template #default="{ row }"
              ><span class="log-status" :class="`is-${row.status}`">{{
                statusLabels[row.status] || row.status
              }}</span></template
            ></ElTableColumn
          >
          <ElTableColumn prop="duration_ms" label="耗时 ms" width="115" sortable="custom" />
          <ElTableColumn prop="first_token_ms" label="首字 ms" width="115" sortable="custom"
            ><template #default="{ row }">{{ row.first_token_ms ?? '—' }}</template></ElTableColumn
          >
          <ElTableColumn prop="total_tokens" label="总 tokens" width="125" sortable="custom"
            ><template #default="{ row }">{{
              formatNumber(row.total_tokens)
            }}</template></ElTableColumn
          >
        </ElTable>
        <div class="pagination-row">
          <ElPagination
            layout="prev, pager, next, total"
            :total="logTotal"
            :page-size="logPageSize"
            :current-page="logPage"
            @current-change="changeLogPage"
          />
        </div>
      </section>

      <details v-if="activeTab === 'config'" class="manager-panel mcp-layout">
        <summary>MCP 接入</summary>
        <section class="mcp-content">
          <header>
            <h2>客户端连接</h2>
            <div class="panel-actions">
              <span class="state-chip" :class="mcpScope === 'mcp_full' ? 'is-warning' : 'is-muted'">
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
              <ElFormItem label="启用模块">
                <ElSelect
                  v-model="mcpModules"
                  multiple
                  collapse-tags
                  collapse-tags-tooltip
                  placeholder="全部模块（留空不限制）"
                  style="width: 100%"
                >
                  <ElOption
                    v-for="item in toolModules"
                    :key="item.id"
                    :label="item.name"
                    :value="item.id"
                  />
                </ElSelect>
                <small class="field-hint"
                  >留空表示该令牌可访问全部模块；也可只勾选需要的模块。</small
                >
              </ElFormItem>
              <ElFormItem label="客户端">
                <ElSelect v-model="mcpClient">
                  <ElOption label="Magpie" value="magpie" />
                  <ElOption label="CC Switch" value="ccswitch" />
                  <ElOption label="Codex" value="codex" />
                  <ElOption label="通用 JSON" value="json" />
                </ElSelect>
              </ElFormItem>
              <ElFormItem v-if="mcpClient === 'magpie'" label="Magpie 分发目标">
                <ElSelect v-model="mcpMagpieAgents" multiple collapse-tags collapse-tags-tooltip>
                  <ElOption
                    v-for="agent in mcpMagpieAgentOptions"
                    :key="agent"
                    :label="agent"
                    :value="agent"
                  />
                </ElSelect>
                <small class="field-hint">留空时仅添加到 Magpie 资料库。</small>
              </ElFormItem>
              <ElFormItem v-if="mcpClient === 'ccswitch'" label="CC Switch 导入目标">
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

            <section class="mcp-token-list">
              <header>
                <h2>已有令牌</h2>
                <span class="manager-muted">{{ mcpTokens.length }} 个有效令牌</span>
              </header>
              <div v-if="mcpTokensLoading && !mcpTokens.length" class="mcp-field__hint">
                正在加载…
              </div>
              <div v-else-if="!mcpTokens.length" class="mcp-field__hint">
                暂无有效 MCP 令牌
              </div>
              <div v-for="item in mcpTokens" :key="item.id" class="mcp-token-row">
                <div>
                  <strong>{{ item.name }}</strong>
                  <span class="mcp-field__hint">
                    {{ item.scope === 'mcp_full' ? '可读写' : '只读' }} ·
                    {{ item.mcp_modules?.length ? item.mcp_modules.join('、') : '全部模块' }}
                  </span>
                  <span class="mcp-field__hint">
                    创建 {{ formatDateTime(item.created_at) }} · 最近使用
                    {{ formatDateTime(item.last_used_at) }} · 过期
                    {{ formatDateTime(item.expires_at) }}
                  </span>
                </div>
                <ElPopconfirm
                  :title="`确认吊销「${item.name}」？使用该令牌的客户端将无法继续访问。`"
                  width="290"
                  @confirm="revokeMcpToken(item)"
                >
                  <template #reference>
                    <ElButton
                      type="danger"
                      plain
                      size="small"
                      :loading="mcpRevokingId === item.id"
                    >
                      吊销
                    </ElButton>
                  </template>
                </ElPopconfirm>
              </div>
            </section>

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
                <ElInput :model-value="mcpTokenResult.token" type="textarea" :rows="4" readonly />
                <ElButton
                  plain
                  size="small"
                  @click="copyText(mcpTokenResult.token, 'MCP 令牌已复制')"
                >
                  复制令牌
                </ElButton>
              </div>

              <div v-if="mcpClient === 'magpie'" class="mcp-field">
                <div class="mcp-field__label">Magpie 添加命令（PowerShell）</div>
                <ElInput :model-value="mcpMagpieCommand" type="textarea" :rows="4" readonly />
                <div class="mcp-actions">
                  <ElButton
                    plain
                    size="small"
                    @click="copyText(mcpMagpieCommand, 'Magpie 添加命令已复制')"
                    >复制添加命令</ElButton
                  >
                  <ElButton
                    plain
                    size="small"
                    @click="copyText(mcpMagpieUpdateCommand, 'Magpie 令牌更新命令已复制')"
                    >复制令牌更新命令</ElButton
                  >
                </div>
                <small class="field-hint"
                  >在 PowerShell 执行。已有同名服务时，使用令牌更新命令。</small
                >
              </div>

              <div v-if="mcpClient === 'json' || mcpClient === 'ccswitch'" class="mcp-field">
                <div class="mcp-field__label">通用 JSON 配置</div>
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
                    v-if="mcpClient === 'ccswitch'"
                    type="primary"
                    plain
                    size="small"
                    :disabled="!mcpImportApps.length"
                    @click="importToCCSwitch"
                  >
                    导入 CC Switch
                  </ElButton>
                  <ElButton
                    v-if="mcpClient === 'ccswitch'"
                    plain
                    size="small"
                    :disabled="!mcpImportApps.length"
                    @click="copyText(mcpCCSwitchDeepLink, 'CC Switch 导入链接已复制')"
                  >
                    复制导入链接
                  </ElButton>
                </div>
                <div v-if="mcpClient === 'ccswitch'" class="mcp-field__hint">
                  如果 CC Switch 中已存在
                  feathernest-cloud，深链只会合并应用开关；需要更新令牌时请先删除旧项或手动编辑。
                </div>
              </div>

              <div v-if="mcpClient === 'codex'" class="mcp-field">
                <div class="mcp-field__label">Codex 配置（config.toml）</div>
                <ElInput :model-value="mcpCodexConfig" type="textarea" :rows="5" readonly />
                <ElButton plain size="small" @click="copyText(mcpCodexConfig, 'Codex 配置已复制')">
                  复制 Codex 配置
                </ElButton>
              </div>

              <dl class="meta-list">
                <div>
                  <dt>过期时间</dt>
                  <dd>{{ formatDateTime(mcpTokenResult.expires_at) }}</dd>
                </div>
                <div>
                  <dt>令牌 ID</dt>
                  <dd class="mono">{{ mcpTokenResult.credential.id }}</dd>
                </div>
              </dl>
            </template>
          </div>
        </section>
      </details>
    </div>
  </div>
</template>

<style scoped>
.ai-manager .manager-head {
  align-items: flex-start;
  gap: 16px;
}
.manager-head-actions {
  flex-wrap: wrap;
  justify-content: flex-end;
}
.ai-tabs {
  display: flex;
  gap: 24px;
  border-bottom: 1px solid var(--manager-line);
  margin: 12px 0 0;
}
.ai-tabs button {
  padding: 12px 0;
  border: 0;
  border-bottom: 2px solid transparent;
  color: var(--manager-muted);
  background: transparent;
  cursor: pointer;
  font: inherit;
  font-size: 13px;
}
.ai-tabs button.is-active {
  color: var(--el-color-primary);
  border-bottom-color: currentColor;
}
.ai-body {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 20px 0 24px;
}
.ai-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.15fr) minmax(0, 1fr);
  align-items: start;
  gap: 20px;
}
.manager-panel {
  min-width: 0;
  border: 1px solid var(--manager-line);
  border-radius: 8px;
  padding: 18px 20px;
}
.manager-panel > header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding-bottom: 14px;
  margin-bottom: 18px;
  border-bottom: 1px solid var(--manager-line);
}
h2 {
  margin: 0;
  font-size: 14px;
  font-weight: 600;
}
.form-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0 16px;
}
.span-2 {
  grid-column: 1 / -1;
}
.settings-form :deep(.el-input-number),
.settings-form :deep(.el-select) {
  width: 100%;
}
.settings-form :deep(.el-form-item__label) {
  font-size: 12px;
  color: var(--manager-ink-2);
}
.mcp-token-list {
  display: grid;
  gap: 8px;
  padding-top: 12px;
  border-top: 1px solid var(--manager-line);
}
.mcp-token-list > header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}
.mcp-token-row {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  padding: 10px 12px;
  border: 1px solid var(--manager-line);
  border-radius: 6px;
}
.mcp-token-row > div {
  display: grid;
  gap: 3px;
  min-width: 0;
}
.field-hint {
  display: block;
  margin-top: 6px;
  font-size: 12px;
  line-height: 1.6;
  color: var(--manager-muted);
  overflow-wrap: anywhere;
}
.secret-options {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  width: 100%;
  gap: 8px;
}
.model-picker {
  display: flex;
  gap: 8px;
  width: 100%;
}
.model-picker :deep(.el-select) {
  min-width: 0;
  flex: 1;
}
.model-id {
  color: var(--manager-muted);
  margin-left: 14px;
}
.prompt-field {
  margin-top: 18px;
  margin-bottom: 0;
}
.config-side {
  display: grid;
  gap: 20px;
  min-width: 0;
}
.advanced-settings > summary,
.mcp-layout > summary {
  cursor: pointer;
  color: var(--manager-ink-2);
  font-size: 13px;
  font-weight: 600;
}
.advanced-settings[open] > summary {
  margin-bottom: 18px;
}
.test-panel > .field-hint {
  margin-top: 0;
}
.test-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px;
  margin: 16px 0;
}
.test-actions :deep(.el-button) {
  margin-left: auto;
}
.result-metrics {
  display: flex;
  flex-wrap: wrap;
  gap: 16px 32px;
  margin: 20px 0;
}
.result-metrics dt {
  color: var(--manager-muted);
  font-size: 11px;
  margin-bottom: 5px;
}
.result-metrics dd {
  margin: 0;
  color: var(--manager-ink);
  font-size: 13px;
}
.test-result {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  padding: 18px;
  border-radius: 6px;
  background: var(--manager-hover);
  line-height: 1.8;
  font-size: 14px;
}
.log-filters {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px;
  margin-bottom: 16px;
}
.log-filters :deep(.el-select) {
  width: 160px;
}
.log-detail {
  padding: 0 24px 16px;
}
.log-error {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  color: var(--manager-danger);
  line-height: 1.6;
}
.log-status.is-success {
  color: var(--manager-success);
}
.log-status.is-error {
  color: var(--manager-danger);
}
.log-status.is-incomplete {
  color: var(--manager-warning);
}
.pagination-row {
  display: flex;
  justify-content: flex-end;
  margin-top: 16px;
}
.mcp-layout {
  margin-top: 20px;
}
.mcp-content {
  margin-top: 20px;
}
.mcp-content > header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 18px;
}
.mcp-form {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
  gap: 0 16px;
}
.mcp-form :deep(.el-select) {
  width: 100%;
}
.stack-form {
  display: flex;
  flex-direction: column;
  gap: 16px;
}
.panel-actions,
.mcp-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}
.mcp-field {
  display: grid;
  gap: 8px;
}
.mcp-field__label {
  font-size: 12px;
  color: var(--manager-muted);
}
.mcp-field__value {
  padding: 10px 12px;
  border: 1px solid var(--manager-line);
  border-radius: 4px;
  overflow-wrap: anywhere;
  font-family: monospace;
}
.mcp-field__hint,
.mcp-warning {
  font-size: 12px;
  color: var(--manager-muted);
  line-height: 1.6;
}
.mcp-warning {
  color: var(--manager-warning);
}
.meta-list {
  margin: 0;
}
.meta-list > div {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 8px;
  margin: 12px 0;
  font-size: 12px;
}
.meta-list dt {
  color: var(--manager-muted);
}
.meta-list dd {
  margin: 0;
  overflow-wrap: anywhere;
}
.state-chip {
  font-size: 12px;
  color: var(--manager-muted);
}
.state-chip.is-warning {
  color: var(--manager-warning);
}
@media (max-width: 1000px) {
  .ai-grid {
    grid-template-columns: 1fr;
  }
}
@media (max-width: 600px) {
  .manager-head {
    flex-wrap: wrap;
  }
  .manager-panel {
    padding: 14px;
  }
  .form-grid {
    grid-template-columns: 1fr;
  }
  .ai-tabs {
    gap: 20px;
  }
  .model-picker {
    flex-wrap: wrap;
  }
  .model-picker :deep(.el-select) {
    flex-basis: 100%;
  }
}
</style>
