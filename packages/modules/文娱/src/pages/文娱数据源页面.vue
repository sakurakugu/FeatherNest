<script setup lang="ts">
import { Back, Check, Refresh } from '@element-plus/icons-vue'
import { 获取API错误消息 } from '@feathernest/api'
import { 格式化完整时间 } from '@feathernest/ui'
import '@feathernest/ui/styles/manager.css'
import {
  ElAlert,
  ElButton,
  ElIcon,
  ElInput,
  ElInputNumber,
  ElMessage,
  ElSwitch,
  ElTag,
} from 'element-plus'
import { computed, onMounted, reactive, ref } from 'vue'
import { useRouter } from 'vue-router'
import { 获取文娱数据源设置, 测试文娱数据源, 更新文娱数据源设置 } from '../api'
import type {
  MediaSourceSettings,
  MediaSourceSettingsUpdate,
  MediaSourceTestPayload,
} from '../types'

type 数据源键 = 'tmdb' | 'rawg' | 'igdb'

interface 数据源面板 {
  key: 数据源键
  name: string
  mark: string
  subtitle: string
  placeholder: string
}

const providers: 数据源面板[] = [
  {
    key: 'tmdb',
    name: 'TMDB',
    mark: 'TM',
    subtitle: '电影 / 剧集 · 搜索、详情与海报',
    placeholder: '粘贴 TMDB v4 Read Access Token',
  },
  {
    key: 'rawg',
    name: 'RAWG',
    mark: 'RA',
    subtitle: '游戏 · 搜索、详情与封面',
    placeholder: '粘贴 RAWG API Key',
  },
  {
    key: 'igdb',
    name: 'IGDB',
    mark: 'IG',
    subtitle: '游戏 · 搜索与封面（Twitch 凭据）',
    placeholder: '粘贴 Twitch Access Token',
  },
]

const router = useRouter()
const loading = ref(true)
const loadError = ref(false)
const saving = ref(false)
const 最近保存 = ref<string | null>(null)
const 已保存快照 = ref('')

const form = reactive({
  tmdb_enabled: false,
  tmdb_token: '',
  rawg_enabled: false,
  rawg_api_key: '',
  igdb_enabled: false,
  igdb_client_id: '',
  igdb_access_token: '',
  proxy_url: '',
  request_timeout_seconds: 8,
  image_max_mb: 8,
  cache_ttl_minutes: 60,
})

const 已配置 = reactive<Record<数据源键, boolean>>({
  tmdb: false,
  rawg: false,
  igdb: false,
})

const 测试中 = reactive<Record<数据源键, boolean>>({
  tmdb: false,
  rawg: false,
  igdb: false,
})

function 当前快照(): string {
  return JSON.stringify({ ...form, 已配置: { ...已配置 } })
}

const 有未保存修改 = computed(() => (
  已保存快照.value !== '' && 当前快照() !== 已保存快照.value
))


function 是否启用(key: 数据源键): boolean {
  if (key === 'tmdb') return form.tmdb_enabled
  if (key === 'rawg') return form.rawg_enabled
  return form.igdb_enabled
}

function 设置启用(key: 数据源键, value: boolean): void {
  if (key === 'tmdb') form.tmdb_enabled = value
  else if (key === 'rawg') form.rawg_enabled = value
  else form.igdb_enabled = value
}

function 密钥占位(key: 数据源键, fallback: string): string {
  return 已配置[key] ? '留空保持不变' : fallback
}

function 应用设置(data: MediaSourceSettings): void {
  form.tmdb_enabled = data.tmdb_enabled
  form.tmdb_token = ''
  form.rawg_enabled = data.rawg_enabled
  form.rawg_api_key = ''
  form.igdb_enabled = data.igdb_enabled
  form.igdb_client_id = data.igdb_client_id
  form.igdb_access_token = ''
  form.proxy_url = data.proxy_url
  form.request_timeout_seconds = data.request_timeout_seconds
  form.image_max_mb = Math.max(1, Math.round(data.image_max_bytes / 1024 / 1024))
  form.cache_ttl_minutes = Math.max(0, Math.round(data.cache_ttl_seconds / 60))

  已配置.tmdb = data.tmdb_configured
  已配置.rawg = data.rawg_configured
  已配置.igdb = data.igdb_configured
  最近保存.value = data.updated_at
  已保存快照.value = 当前快照()
}

async function 加载设置(): Promise<void> {
  loading.value = true
  try {
    const data = await 获取文娱数据源设置()
    应用设置(data)
    loadError.value = false
    console.info('[文娱数据源] 配置加载完成', { updated_at: data.updated_at })
  } catch (error) {
    loadError.value = true
    console.error('[文娱数据源] 配置加载失败', error)
    ElMessage.error(获取API错误消息(error, '数据源配置加载失败'))
  } finally {
    loading.value = false
  }
}

function 超时秒数(): number {
  return Math.min(120, Math.max(1, Number(form.request_timeout_seconds) || 8))
}

function 封面上限MB(): number {
  return Math.min(64, Math.max(1, Number(form.image_max_mb) || 8))
}

function 缓存分钟(): number {
  return Math.min(1440, Math.max(0, Number(form.cache_ttl_minutes) || 0))
}

async function 保存设置(): Promise<void> {
  saving.value = true
  try {
    const payload: MediaSourceSettingsUpdate = {
      tmdb_enabled: form.tmdb_enabled,
      rawg_enabled: form.rawg_enabled,
      igdb_enabled: form.igdb_enabled,
      igdb_client_id: form.igdb_client_id.trim(),
      proxy_url: form.proxy_url.trim(),
      request_timeout_seconds: 超时秒数(),
      image_max_bytes: Math.round(封面上限MB() * 1024 * 1024),
      cache_ttl_seconds: Math.round(缓存分钟() * 60),
    }
    if (form.tmdb_token.trim()) payload.tmdb_token = form.tmdb_token.trim()
    if (form.rawg_api_key.trim()) payload.rawg_api_key = form.rawg_api_key.trim()
    if (form.igdb_access_token.trim()) payload.igdb_access_token = form.igdb_access_token.trim()

    const data = await 更新文娱数据源设置(payload)
    应用设置(data)
    ElMessage.success('数据源配置已保存')
    console.info('[文娱数据源] 配置保存成功', { updated_at: data.updated_at })
  } catch (error) {
    console.error('[文娱数据源] 配置保存失败', error)
    ElMessage.error(获取API错误消息(error, '数据源配置保存失败'))
  } finally {
    saving.value = false
  }
}

async function 测试连接(key: 数据源键): Promise<void> {
  const provider = providers.find((item) => item.key === key)
  测试中[key] = true
  try {
    const payload: MediaSourceTestPayload = {
      proxy_url: form.proxy_url.trim(),
      request_timeout_seconds: 超时秒数(),
    }
    if (key === 'tmdb' && form.tmdb_token.trim()) payload.tmdb_token = form.tmdb_token.trim()
    if (key === 'rawg' && form.rawg_api_key.trim()) payload.rawg_api_key = form.rawg_api_key.trim()
    if (key === 'igdb') {
      payload.igdb_client_id = form.igdb_client_id.trim()
      if (form.igdb_access_token.trim()) payload.igdb_access_token = form.igdb_access_token.trim()
    }

    const result = await 测试文娱数据源(key, payload)
    if (result.ok) {
      ElMessage.success(`${provider?.name ?? key} 连接正常`)
    } else {
      ElMessage.warning(result.message)
    }
    console.info('[文娱数据源] 连通性测试完成', {
      provider: key,
      ok: result.ok,
      latency_ms: result.latency_ms,
    })
  } catch (error) {
    ElMessage.error(获取API错误消息(error, '测试失败'))
    console.error('[文娱数据源] 连通性测试失败', { provider: key, error })
  } finally {
    测试中[key] = false
  }
}

onMounted(加载设置)
</script>

<template>
  <div class="manager-page source-page">
    <header class="manager-head">
      <div>
        <h1>
          文娱数据源
          <ElTag v-if="有未保存修改" type="warning" size="small">未保存</ElTag>
        </h1>
        <p>外部搜索、详情补全与封面抓取使用的凭据和网络参数；保存后新请求即生效。</p>
      </div>
      <div class="manager-head-actions">
        <ElButton class="manager-create" @click="router.push({ name: 'DashboardMedia' })">
          <ElIcon><Back /></ElIcon>
          <span>返回</span>
        </ElButton>
        <ElButton class="manager-create" :loading="loading" @click="加载设置">
          <ElIcon><Refresh /></ElIcon>
          <span>刷新</span>
        </ElButton>
        <ElButton type="primary" class="manager-create" :loading="saving" @click="保存设置">
          <ElIcon><Check /></ElIcon>
          <span>保存配置</span>
        </ElButton>
      </div>
    </header>

    <ElAlert
      v-if="loadError"
      class="source-alert"
      title="数据源配置加载失败，请点右上角「刷新」重试"
      type="error"
      :closable="false"
      show-icon
    />

    <div v-else v-loading="loading" class="source-grid">
      <div class="source-main">
        <section
          v-for="provider in providers"
          :key="provider.key"
          class="source-panel source-panel--provider"
        >
          <header>
            <i class="source-mark">{{ provider.mark }}</i>
            <div class="source-head-copy">
              <strong>{{ provider.name }}</strong>
              <small>{{ provider.subtitle }}</small>
            </div>
            <div class="source-head-actions">
              <ElSwitch
                :model-value="是否启用(provider.key)"
                @update:model-value="(value) => 设置启用(provider.key, Boolean(value))"
              />
            </div>
          </header>

          <template v-if="provider.key === 'tmdb'">
            <div class="source-field">
              <label for="tmdb-token">API Read Access Token</label>
              <div class="source-input-row">
                <ElInput
                  id="tmdb-token"
                  v-model="form.tmdb_token"
                  type="password"
                  show-password
                  :placeholder="密钥占位('tmdb', provider.placeholder)"
                  autocomplete="off"
                />
                <ElButton
                  class="source-test-button"
                  :loading="测试中.tmdb"
                  @click="测试连接('tmdb')"
                >
                  测试连接
                </ElButton>
              </div>
            </div>
          </template>

          <template v-else-if="provider.key === 'rawg'">
            <div class="source-field">
              <label for="rawg-key">API Key</label>
              <div class="source-input-row">
                <ElInput
                  id="rawg-key"
                  v-model="form.rawg_api_key"
                  type="password"
                  show-password
                  :placeholder="密钥占位('rawg', provider.placeholder)"
                  autocomplete="off"
                />
                <ElButton
                  class="source-test-button"
                  :loading="测试中.rawg"
                  @click="测试连接('rawg')"
                >
                  测试连接
                </ElButton>
              </div>
            </div>
          </template>

          <template v-else>
            <div class="source-field-row">
              <div class="source-field">
                <label for="igdb-client">Client ID</label>
                <ElInput
                  id="igdb-client"
                  v-model="form.igdb_client_id"
                  placeholder="Twitch 应用的 Client ID"
                  autocomplete="off"
                />
              </div>
              <div class="source-field">
                <label for="igdb-token">Access Token</label>
                <div class="source-input-row">
                  <ElInput
                    id="igdb-token"
                    v-model="form.igdb_access_token"
                    type="password"
                    show-password
                    :placeholder="密钥占位('igdb', provider.placeholder)"
                    autocomplete="off"
                  />
                  <ElButton
                    class="source-test-button"
                    :loading="测试中.igdb"
                    @click="测试连接('igdb')"
                  >
                    测试连接
                  </ElButton>
                </div>
              </div>
            </div>
          </template>

        </section>
      </div>

      <aside class="source-side">
        <section class="source-panel">
          <header>
            <strong>网络与缓存</strong>
            <span class="source-panel-meta">仅作用于外部请求</span>
          </header>

          <div class="source-field">
            <label for="source-proxy">HTTP 代理</label>
            <ElInput
              id="source-proxy"
              v-model="form.proxy_url"
              placeholder="留空则直连"
              autocomplete="off"
            />
          </div>

          <div class="source-field-row">
            <div class="source-field">
              <label for="source-timeout">请求超时</label>
              <div class="source-number">
                <ElInputNumber
                  id="source-timeout"
                  v-model="form.request_timeout_seconds"
                  :min="1"
                  :max="120"
                  controls-position="right"
                />
                <span>秒</span>
              </div>
            </div>
            <div class="source-field">
              <label for="source-max-size">封面大小上限</label>
              <div class="source-number">
                <ElInputNumber
                  id="source-max-size"
                  v-model="form.image_max_mb"
                  :min="1"
                  :max="64"
                  controls-position="right"
                />
                <span>MB</span>
              </div>
            </div>
          </div>

          <div class="source-field source-field--last">
            <label for="source-cache">搜索结果缓存</label>
            <div class="source-number">
              <ElInputNumber
                id="source-cache"
                v-model="form.cache_ttl_minutes"
                :min="0"
                :max="1440"
                controls-position="right"
              />
              <span>分钟</span>
            </div>
          </div>
        </section>

        <section class="source-panel">
          <header>
            <strong>生效情况</strong>
            <ElTag type="success" size="small">正常</ElTag>
          </header>
          <dl class="source-kv">
            <div>
              <dt>配置来源</dt>
              <dd>数据库</dd>
            </div>
            <div>
              <dt>生效方式</dt>
              <dd>保存后新请求</dd>
            </div>
            <div>
              <dt>最近保存</dt>
              <dd>{{ 最近保存 ? 格式化完整时间(最近保存) : '尚未保存' }}</dd>
            </div>
          </dl>
        </section>

      </aside>
    </div>
  </div>
</template>

<style scoped>
.source-page {
  overflow-y: auto;
}

.source-page h1 {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px;
}

.source-alert {
  margin-bottom: 16px;
}

.source-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.65fr) minmax(300px, 1fr);
  gap: 16px;
  margin-top: 18px;
  padding-bottom: 20px;
}

.source-main,
.source-side {
  display: flex;
  flex-direction: column;
  gap: 14px;
  min-width: 0;
}

.source-panel {
  min-width: 0;
  padding: 15px 17px 16px;
  border: 1px solid var(--manager-line);
  border-radius: 7px;
}

.source-panel > header {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-bottom: 12px;
  padding-bottom: 11px;
  border-bottom: 1px solid var(--manager-line);
}

.source-panel > header > strong {
  color: var(--manager-ink);
  font-size: 12.5px;
  font-weight: 500;
}

.source-mark {
  display: grid;
  place-items: center;
  flex: none;
  width: 28px;
  height: 28px;
  border: 1px solid var(--manager-line-soft);
  border-radius: 7px;
  background: var(--manager-hover);
  color: var(--manager-ink-2);
  font-size: 9.5px;
  font-style: normal;
  font-weight: 600;
  letter-spacing: 0.02em;
}

.source-head-copy {
  display: flex;
  flex-direction: column;
  gap: 1px;
  min-width: 0;
}

.source-head-copy strong {
  color: var(--manager-ink);
  font-size: 12.5px;
  font-weight: 600;
}

.source-head-copy small {
  overflow: hidden;
  color: var(--manager-muted);
  font-size: 10.5px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.source-head-actions {
  display: flex;
  flex: none;
  align-items: center;
  gap: 10px;
  margin-left: auto;
}

.source-panel-meta {
  margin-left: auto;
  color: var(--manager-placeholder);
  font-size: 10.5px;
}

.source-field {
  display: flex;
  flex-direction: column;
  gap: 5px;
  min-width: 0;
  margin-bottom: 12px;
}

.source-field--last {
  margin-bottom: 0;
}

.source-field > label {
  color: var(--manager-ink-2);
  font-size: 11.5px;
}

.source-field-row {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(180px, 100%), 1fr));
  gap: 0 16px;
  margin-bottom: 8px;
}

.source-number {
  display: flex;
  align-items: center;
  gap: 8px;
}

.source-number > span {
  flex: none;
  color: var(--manager-muted);
  font-size: 10.5px;
}

.source-input-row {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.source-input-row > :deep(.el-input) {
  flex: 1;
  min-width: 0;
}

.source-test-button {
  flex: none;
}

.source-kv {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin: 0;
  padding: 0;
}

.source-kv > div {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 12px;
  padding-bottom: 8px;
  border-bottom: 1px solid var(--manager-line);
}

.source-kv > div:last-child {
  padding-bottom: 0;
  border-bottom: 0;
}

.source-kv dt {
  color: var(--manager-muted);
  font-size: 11.5px;
}

.source-kv dd {
  margin: 0;
  color: var(--manager-ink-2);
  font-size: 11.5px;
  font-variant-numeric: tabular-nums;
  text-align: right;
}

:deep(.el-input__wrapper),
:deep(.el-select__wrapper) {
  border-radius: 5px;
  font-size: 12px;
}

:deep(.el-input-number) {
  width: 100%;
}

:deep(.el-input-number .el-input__wrapper) {
  padding-left: 9px;
}

@media (max-width: 1180px) {
  .source-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}

@media (max-width: 720px) {
  .source-page .manager-head {
    flex-direction: column;
    gap: 12px;
  }

  .source-panel--provider > header {
    flex-wrap: wrap;
  }

  .source-head-copy {
    flex: 1;
  }
}
</style>
