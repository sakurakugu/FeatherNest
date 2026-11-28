<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import {
  ElAlert,
  ElButton,
  ElIcon,
  ElInputNumber,
  ElProgress,
  ElSkeleton,
  ElSwitch,
  ElMessage,
} from 'element-plus'
import {
  CircleCheckFilled,
  CircleCloseFilled,
  Collection,
  Cpu,
  FirstAidKit,
  Monitor,
  Timer,
  WarningFilled,
} from '@element-plus/icons-vue'
import { RefreshButton, 补足刷新时长 } from '@feathernest/ui'
import '@feathernest/ui/styles/manager.css'
import { 获取系统状态 } from '../../api'
import type { SystemRequestAggregate, SystemRequestEvent, SystemStatus } from '../../types'
import type { HealthComponentStatus } from '../../../../modules/系统/types'
import { 获取API错误消息 } from '../../../../shared/api'

interface AlertItem {
  key: string
  title: string
  description: string
  type: 'warning' | 'error'
}

const CPU_ALERT_THRESHOLD = 85
const MEMORY_ALERT_THRESHOLD = 85
const DISK_ALERT_THRESHOLD = 90
const DETAIL_PREVIEW_LENGTH = 160

const MIN_SAMPLING_SECONDS = 5
const MAX_SAMPLING_SECONDS = 60

const loading = ref(true)
const refreshing = ref(false)
const autoRefresh = ref(true)
const samplingSeconds = ref(15)
const errorMessage = ref('')
const requestDurationMs = ref<number | null>(null)
const lastRefreshAt = ref<Date | null>(null)
const pageHidden = ref(document.hidden)
const expandedDetailMap = ref<Record<string, boolean>>({})
let refreshTimer: number | undefined

const sys = ref<SystemStatus>({
  cpu_percent: 0,
  memory_total_gb: 0,
  memory_used_gb: 0,
  memory_percent: 0,
  disk_total_gb: 0,
  disk_used_gb: 0,
  disk_percent: 0,
  uptime_seconds: 0,
  health: {
    status: 'unknown',
    checked_at: '',
    database: { status: 'unknown', detail: null },
    redis: { status: 'unknown', detail: null },
    minio: { status: 'unknown', detail: null },
  },
  runtime: {
    recent_window_minutes: 30,
    slow_request_threshold_ms: 1000,
    error_count: 0,
    slow_request_count: 0,
    top_error_routes: [],
    top_slow_routes: [],
    recent_errors: [],
    recent_slow_requests: [],
  },
})

const dependencies = computed(() => [
  { key: 'database', label: '数据库', component: sys.value.health.database },
  { key: 'redis', label: 'Redis', component: sys.value.health.redis },
  { key: 'minio', label: 'MinIO', component: sys.value.health.minio },
])

const runtimeWindowLabel = computed(() => `最近 ${sys.value.runtime.recent_window_minutes} 分钟`)
const hasErrorRouteAggregates = computed(() => sys.value.runtime.top_error_routes.length > 0)
const hasRecentErrors = computed(() => sys.value.runtime.recent_errors.length > 0)
const hasErrorRuntimeContent = computed(() => hasErrorRouteAggregates.value || hasRecentErrors.value)
const hasSlowRouteAggregates = computed(() => sys.value.runtime.top_slow_routes.length > 0)
const hasRecentSlowRequests = computed(() => sys.value.runtime.recent_slow_requests.length > 0)
const hasSlowRuntimeContent = computed(() => hasSlowRouteAggregates.value || hasRecentSlowRequests.value)

const alertItems = computed<AlertItem[]>(() => {
  if (loading.value && !lastRefreshAt.value) {
    return []
  }

  const items: AlertItem[] = []

  for (const dependency of dependencies.value) {
    if (dependency.component.status !== 'healthy') {
      items.push({
        key: `dependency-${dependency.key}`,
        title: `${dependency.label} 异常`,
        description: dependency.component.detail || `${dependency.label} 当前不可用`,
        type: 'error',
      })
    }
  }

  if (sys.value.runtime.error_count > 0) {
    items.push({
      key: 'recent-errors',
      title: '最近存在接口错误',
      description: `${runtimeWindowLabel.value} 内记录到 ${sys.value.runtime.error_count} 次 5xx 错误，请优先查看错误摘要。`,
      type: 'error',
    })
  }

  if (sys.value.runtime.slow_request_count > 0) {
    items.push({
      key: 'recent-slow-requests',
      title: '最近存在慢请求',
      description: `${runtimeWindowLabel.value} 内记录到 ${sys.value.runtime.slow_request_count} 次慢请求，当前阈值 ${formatDuration(sys.value.runtime.slow_request_threshold_ms)}。`,
      type: 'warning',
    })
  }

  if (sys.value.cpu_percent >= CPU_ALERT_THRESHOLD) {
    items.push({
      key: 'cpu-high',
      title: 'CPU 使用率偏高',
      description: `当前 ${formatPercent(sys.value.cpu_percent)}，建议检查是否存在异常任务或高负载请求。`,
      type: 'warning',
    })
  }

  if (sys.value.memory_percent >= MEMORY_ALERT_THRESHOLD) {
    items.push({
      key: 'memory-high',
      title: '内存使用率偏高',
      description: `当前 ${formatPercent(sys.value.memory_percent)}，建议观察是否存在缓存堆积或进程泄漏。`,
      type: 'warning',
    })
  }

  if (sys.value.disk_percent >= DISK_ALERT_THRESHOLD) {
    items.push({
      key: 'disk-high',
      title: '磁盘空间偏紧',
      description: `当前 ${formatPercent(sys.value.disk_percent)}，建议清理日志、备份或历史文件。`,
      type: 'warning',
    })
  }

  return items
})

const overallStatus = computed(() => {
  if (loading.value && !lastRefreshAt.value) {
    return {
      label: '正在检查',
      description: '正在拉取系统资源和依赖服务状态。',
      tagType: 'info' as const,
      icon: Monitor,
    }
  }

  if (dependencies.value.some((item) => item.component.status !== 'healthy')) {
    return {
      label: '依赖异常',
      description: '存在不可用依赖，建议优先处理数据库、缓存或对象存储连通性。',
      tagType: 'danger' as const,
      icon: CircleCloseFilled,
    }
  }

  if (sys.value.runtime.error_count > 0) {
    return {
      label: '最近有错误',
      description: '最近出现过 5xx 错误，建议查看错误摘要并结合日志排查。',
      tagType: 'danger' as const,
      icon: CircleCloseFilled,
    }
  }

  if (alertItems.value.length > 0) {
    return {
      label: '需要关注',
      description: '系统核心依赖可用，但最近出现了慢请求或资源告警。',
      tagType: 'warning' as const,
      icon: WarningFilled,
    }
  }

  return {
    label: '运行正常',
    description: '系统资源稳定，依赖服务检查全部通过。',
    tagType: 'success' as const,
    icon: CircleCheckFilled,
  }
})

function formatPercent(value: number): string {
  return `${Number(value.toFixed(1))}%`
}

function formatNumber(value: number): string {
  return Number(value.toFixed(2)).toString()
}

function formatDuration(value: number): string {
  return `${Number(value.toFixed(1))} ms`
}

function formatAggregateSubtitle(item: SystemRequestAggregate): string {
  return `共 ${item.count} 次，峰值 ${formatDuration(item.max_duration_ms)}，均值 ${formatDuration(item.avg_duration_ms)}`
}

function buildAggregateDetailKey(kind: string, item: SystemRequestAggregate): string {
  return `${kind}-${item.method}-${item.path}-${item.last_happened_at}`
}

function buildEventDetailKey(kind: string, item: SystemRequestEvent): string {
  return `${kind}-${item.method}-${item.path}-${item.happened_at}-${item.status_code}-${item.duration_ms}`
}

function shouldCollapseDetail(detail: string | null): boolean {
  if (!detail) return false
  return detail.length > DETAIL_PREVIEW_LENGTH || detail.includes('\n')
}

function isDetailExpanded(key: string): boolean {
  return expandedDetailMap.value[key] === true
}

function toggleDetail(key: string): void {
  expandedDetailMap.value[key] = !expandedDetailMap.value[key]
}

function getDetailPreview(detail: string | null): string {
  if (!detail) return ''
  if (!shouldCollapseDetail(detail)) return detail
  return `${detail.slice(0, DETAIL_PREVIEW_LENGTH).trimEnd()}...`
}

function formatUptime(seconds: number): string {
  const days = Math.floor(seconds / 86400)
  const hours = Math.floor((seconds % 86400) / 3600)
  const minutes = Math.floor((seconds % 3600) / 60)
  return `${days}天 ${hours}小时 ${minutes}分`
}

function readThemeColor(name: string, fallback: string): string {
  if (typeof window === 'undefined') {
    return fallback
  }

  return window.getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback
}

function statusColor(percent: number): string {
  if (percent < 60) return readThemeColor('--el-color-primary', '#18a058')
  if (percent < 85) return '#f0a020'
  return '#d03050'
}

function formatDateTime(value: string | Date | null): string {
  if (!value) return '未刷新'
  const date = value instanceof Date ? value : new Date(value)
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

function dependencyStatusLabel(status: string): string {
  if (status === 'healthy') return '正常'
  if (status === 'unhealthy') return '异常'
  return '未知'
}

function dependencyDescription(component: HealthComponentStatus): string {
  if (component.status === 'healthy') return '最近一次探活通过'
  return component.detail || '最近一次探活失败'
}

async function loadSystemStatus(options: { silent?: boolean } = {}) {
  if (refreshing.value) {
    return
  }

  const startAt = window.performance.now()
  refreshing.value = true

  try {
    sys.value = await 获取系统状态()
    requestDurationMs.value = Math.round(window.performance.now() - startAt)
    lastRefreshAt.value = new Date()
    errorMessage.value = ''
  } catch (error) {
    errorMessage.value = 获取API错误消息(error, '系统状态加载失败')
    if (!options.silent) {
      ElMessage.error(errorMessage.value)
    }
  } finally {
    // 手动刷新时至少转一圈，自动轮询不额外拖延
    if (!options.silent) await 补足刷新时长(startAt)
    refreshing.value = false
    loading.value = false
  }
}

function stopTimer() {
  if (refreshTimer !== undefined) {
    window.clearInterval(refreshTimer)
    refreshTimer = undefined
  }
}

function startTimer() {
  stopTimer()
  if (!autoRefresh.value || pageHidden.value) return
  refreshTimer = window.setInterval(() => {
    void loadSystemStatus({ silent: true })
  }, samplingSeconds.value * 1000)
}

function handleVisibilityChange() {
  pageHidden.value = document.hidden
  if (pageHidden.value) {
    stopTimer()
    return
  }
  void loadSystemStatus({ silent: true })
  startTimer()
}

async function refreshNow() {
  await loadSystemStatus()
}

watch(samplingSeconds, (value) => {
  const normalized = Math.min(MAX_SAMPLING_SECONDS, Math.max(MIN_SAMPLING_SECONDS, value))
  if (normalized !== value) {
    samplingSeconds.value = normalized
    return
  }
  startTimer()
})

watch(autoRefresh, () => {
  startTimer()
})

onMounted(async () => {
  document.addEventListener('visibilitychange', handleVisibilityChange)
  await loadSystemStatus({ silent: true })
  startTimer()
})

onUnmounted(() => {
  document.removeEventListener('visibilitychange', handleVisibilityChange)
  stopTimer()
})
</script>

<template>
  <div class="manager-page system-page">
    <header class="manager-head">
      <div class="system-head-main">
        <h1>系统状态</h1>
      </div>
      <div class="manager-head-actions system-actions">
        <label class="system-toggle">
          <span>自动刷新</span>
          <ElSwitch v-model="autoRefresh" />
        </label>
        <label class="system-toggle">
          <span>间隔</span>
          <ElInputNumber
            v-model="samplingSeconds"
            :min="MIN_SAMPLING_SECONDS"
            :max="MAX_SAMPLING_SECONDS"
            :step="1"
            size="small"
            :controls="false"
            class="system-interval"
          />
          <span>秒</span>
        </label>
        <RefreshButton :loading="refreshing" label="刷新" @click="refreshNow" />
      </div>
    </header>

    <div class="system-subtitle">
      <span class="system-subtitle-text">系统资源、依赖服务与运行摘要</span>
      <span class="system-subtitle-time">
        {{ lastRefreshAt ? '更新于 ' + formatDateTime(lastRefreshAt) : '正在加载' }}
      </span>
    </div>

    <div class="system-body">
      <div v-if="errorMessage || alertItems.length" class="system-alerts">
        <ElAlert
          v-if="errorMessage"
          title="刷新失败"
          :description="errorMessage"
          type="error"
          show-icon
          :closable="false"
        />
        <ElAlert
          v-for="alert in alertItems"
          :key="alert.key"
          :title="alert.title"
          :description="alert.description"
          :type="alert.type"
          show-icon
          :closable="false"
        />
      </div>

      <ElSkeleton :loading="loading" animated>
        <div class="system-stack">
          <section class="manager-panel overview-panel">
            <header>
              <span>系统总览</span>
            </header>

            <div class="overview-body">
              <div class="overview-lead">
                <ElIcon class="overview-icon" :class="'is-' + overallStatus.tagType">
                  <component :is="overallStatus.icon" />
                </ElIcon>
                <div class="overview-copy">
                  <strong>{{ overallStatus.label }}</strong>
                  <p>{{ overallStatus.description }}</p>
                </div>
              </div>

              <dl class="overview-facts">
                <div>
                  <dt>最近刷新</dt>
                  <dd>{{ formatDateTime(lastRefreshAt) }}</dd>
                </div>
                <div>
                  <dt>健康检查</dt>
                  <dd>{{ formatDateTime(sys.health.checked_at || null) }}</dd>
                </div>
                <div>
                  <dt>请求耗时</dt>
                  <dd>{{ requestDurationMs === null ? '未记录' : requestDurationMs + ' ms' }}</dd>
                </div>
                <div>
                  <dt>自动刷新</dt>
                  <dd>
                    <template v-if="autoRefresh">
                      {{
                        pageHidden
                          ? '已暂停 · ' + samplingSeconds + ' 秒'
                          : '开启 · ' + samplingSeconds + ' 秒'
                      }}
                    </template>
                    <template v-else>已关闭</template>
                  </dd>
                </div>
              </dl>
            </div>

            <div class="overview-tags">
              <span class="soft-chip" :class="alertItems.length ? 'is-warning' : 'is-success'">
                {{ alertItems.length ? alertItems.length + ' 条待处理提醒' : '当前没有待处理告警' }}
              </span>
              <span v-if="sys.runtime.error_count" class="soft-chip is-danger">
                最近错误 {{ sys.runtime.error_count }}
              </span>
              <span v-if="sys.runtime.slow_request_count" class="soft-chip is-warning">
                慢请求 {{ sys.runtime.slow_request_count }}
              </span>
            </div>
          </section>

          <div class="metric-grid">
            <section class="manager-panel metric-panel">
              <div class="metric-head">
                <span><ElIcon><Cpu /></ElIcon>CPU</span>
                <span class="manager-muted">阈值 {{ CPU_ALERT_THRESHOLD }}%</span>
              </div>
              <div class="metric-main">
                <ElProgress
                  type="circle"
                  :percentage="Number(sys.cpu_percent.toFixed(1))"
                  :color="statusColor(sys.cpu_percent)"
                  :width="86"
                  :stroke-width="6"
                />
                <strong>{{ formatPercent(sys.cpu_percent) }}</strong>
              </div>
            </section>

            <section class="manager-panel metric-panel">
              <div class="metric-head">
                <span><ElIcon><Collection /></ElIcon>内存</span>
                <span class="manager-muted">阈值 {{ MEMORY_ALERT_THRESHOLD }}%</span>
              </div>
              <div class="metric-main">
                <ElProgress
                  type="circle"
                  :percentage="Number(sys.memory_percent.toFixed(1))"
                  :color="statusColor(sys.memory_percent)"
                  :width="86"
                  :stroke-width="6"
                />
                <strong>
                  {{ formatNumber(sys.memory_used_gb) }} / {{ formatNumber(sys.memory_total_gb) }} GB
                </strong>
              </div>
            </section>

            <section class="manager-panel metric-panel">
              <div class="metric-head">
                <span><ElIcon><FirstAidKit /></ElIcon>磁盘</span>
                <span class="manager-muted">阈值 {{ DISK_ALERT_THRESHOLD }}%</span>
              </div>
              <div class="metric-main">
                <ElProgress
                  type="circle"
                  :percentage="Number(sys.disk_percent.toFixed(1))"
                  :color="statusColor(sys.disk_percent)"
                  :width="86"
                  :stroke-width="6"
                />
                <strong>
                  {{ formatNumber(sys.disk_used_gb) }} / {{ formatNumber(sys.disk_total_gb) }} GB
                </strong>
              </div>
            </section>

            <section class="manager-panel metric-panel">
              <div class="metric-head">
                <span><ElIcon><Timer /></ElIcon>运行时间</span>
                <span class="manager-muted">Uptime</span>
              </div>
              <div class="uptime-main">
                <strong>{{ formatUptime(sys.uptime_seconds) }}</strong>
                <span class="manager-muted">系统启动后已连续运行</span>
              </div>
            </section>
          </div>

          <section class="manager-panel deps-panel">
            <header>
              <span>依赖服务</span>
              <div class="panel-actions">
                <span class="manager-muted">以最近一次健康检查为准</span>
              </div>
            </header>
            <div class="dep-list">
              <div v-for="dependency in dependencies" :key="dependency.key" class="dep-row">
                <div class="dep-name">
                  <i
                    class="dot"
                    :class="
                      dependency.component.status === 'healthy'
                        ? 'is-success'
                        : dependency.component.status === 'unhealthy'
                          ? 'is-danger'
                          : 'is-muted'
                    "
                  />
                  <strong>{{ dependency.label }}</strong>
                </div>
                <span class="dep-desc">{{ dependencyDescription(dependency.component) }}</span>
                <span class="manager-muted dep-time">
                  检查于 {{ formatDateTime(sys.health.checked_at || null) }}
                </span>
                <span
                  class="state-chip"
                  :class="
                    dependency.component.status === 'healthy'
                      ? 'is-success'
                      : dependency.component.status === 'unhealthy'
                        ? 'is-danger'
                        : 'is-muted'
                  "
                >
                  <i />{{ dependencyStatusLabel(dependency.component.status) }}
                </span>
              </div>
            </div>
          </section>

          <div class="runtime-grid">
            <section class="manager-panel runtime-panel">
              <header>
                <span>最近错误</span>
                <div class="panel-actions">
                  <span class="soft-chip" :class="sys.runtime.error_count ? 'is-danger' : ''">
                    {{ sys.runtime.error_count }} 条
                  </span>
                </div>
              </header>
              <p class="panel-note">
                展示最近出现的 5xx 错误，便于快速定位异常接口 · {{ runtimeWindowLabel }}
              </p>

              <template v-if="hasErrorRuntimeContent">
                <div class="runtime-block">
                  <div class="runtime-block-title">
                    错误接口 Top{{ sys.runtime.top_error_routes.length || 0 }}
                  </div>
                  <div v-if="hasErrorRouteAggregates" class="runtime-list">
                    <div
                      v-for="item in sys.runtime.top_error_routes"
                      :key="'error-top-' + item.method + item.path"
                      class="runtime-item is-error"
                    >
                      <div class="runtime-item-top">
                        <div class="runtime-path">
                          <span class="method">{{ item.method }}</span>
                          <code>{{ item.path }}</code>
                        </div>
                        <span class="runtime-count">{{ item.count }} 次</span>
                      </div>
                      <div class="runtime-meta">
                        <span>{{ formatAggregateSubtitle(item) }}</span>
                        <span>最近状态 {{ item.last_status_code }}</span>
                        <span>{{ formatDateTime(item.last_happened_at) }}</span>
                      </div>
                      <div v-if="item.detail" class="runtime-detail">
                        <div>
                          {{
                            isDetailExpanded(buildAggregateDetailKey('error-top', item))
                              ? item.detail
                              : getDetailPreview(item.detail)
                          }}
                        </div>
                        <ElButton
                          v-if="shouldCollapseDetail(item.detail)"
                          link
                          type="primary"
                          size="small"
                          class="detail-toggle"
                          @click="toggleDetail(buildAggregateDetailKey('error-top', item))"
                        >
                          {{
                            isDetailExpanded(buildAggregateDetailKey('error-top', item))
                              ? '收起详情'
                              : '展开详情'
                          }}
                        </ElButton>
                      </div>
                    </div>
                  </div>
                  <div v-else class="runtime-empty">最近没有异常接口聚合</div>
                </div>

                <div v-if="hasRecentErrors" class="runtime-block">
                  <div class="runtime-block-title">最近明细</div>
                  <div class="runtime-list">
                    <div
                      v-for="item in sys.runtime.recent_errors"
                      :key="item.happened_at + item.path + item.status_code"
                      class="runtime-item is-error"
                    >
                      <div class="runtime-item-top">
                        <div class="runtime-path">
                          <span class="method">{{ item.method }}</span>
                          <code>{{ item.path }}</code>
                        </div>
                        <span class="runtime-code is-danger">{{ item.status_code }}</span>
                      </div>
                      <div class="runtime-meta">
                        <span>{{ formatDuration(item.duration_ms) }}</span>
                        <span>{{ formatDateTime(item.happened_at) }}</span>
                      </div>
                      <div v-if="item.detail" class="runtime-detail">
                        <div>
                          {{
                            isDetailExpanded(buildEventDetailKey('error-detail', item))
                              ? item.detail
                              : getDetailPreview(item.detail)
                          }}
                        </div>
                        <ElButton
                          v-if="shouldCollapseDetail(item.detail)"
                          link
                          type="primary"
                          size="small"
                          class="detail-toggle"
                          @click="toggleDetail(buildEventDetailKey('error-detail', item))"
                        >
                          {{
                            isDetailExpanded(buildEventDetailKey('error-detail', item))
                              ? '收起详情'
                              : '展开详情'
                          }}
                        </ElButton>
                      </div>
                    </div>
                  </div>
                </div>
              </template>
              <div v-else class="runtime-empty">最近没有异常请求</div>
            </section>

            <section class="manager-panel runtime-panel">
              <header>
                <span>慢请求摘要</span>
                <div class="panel-actions">
                  <span class="soft-chip" :class="sys.runtime.slow_request_count ? 'is-warning' : ''">
                    {{ sys.runtime.slow_request_count }} 条
                  </span>
                </div>
              </header>
              <p class="panel-note">
                阈值 {{ formatDuration(sys.runtime.slow_request_threshold_ms) }}，用于观察接口抖动或性能退化
                · {{ runtimeWindowLabel }}
              </p>

              <template v-if="hasSlowRuntimeContent">
                <div class="runtime-block">
                  <div class="runtime-block-title">
                    慢请求接口 Top{{ sys.runtime.top_slow_routes.length || 0 }}
                  </div>
                  <div v-if="hasSlowRouteAggregates" class="runtime-list">
                    <div
                      v-for="item in sys.runtime.top_slow_routes"
                      :key="'slow-top-' + item.method + item.path"
                      class="runtime-item is-warning"
                    >
                      <div class="runtime-item-top">
                        <div class="runtime-path">
                          <span class="method">{{ item.method }}</span>
                          <code>{{ item.path }}</code>
                        </div>
                        <span class="runtime-count">{{ item.count }} 次</span>
                      </div>
                      <div class="runtime-meta">
                        <span>{{ formatAggregateSubtitle(item) }}</span>
                        <span>最近状态 {{ item.last_status_code }}</span>
                        <span>{{ formatDateTime(item.last_happened_at) }}</span>
                      </div>
                      <div v-if="item.detail" class="runtime-detail">
                        <div>
                          {{
                            isDetailExpanded(buildAggregateDetailKey('slow-top', item))
                              ? item.detail
                              : getDetailPreview(item.detail)
                          }}
                        </div>
                        <ElButton
                          v-if="shouldCollapseDetail(item.detail)"
                          link
                          type="primary"
                          size="small"
                          class="detail-toggle"
                          @click="toggleDetail(buildAggregateDetailKey('slow-top', item))"
                        >
                          {{
                            isDetailExpanded(buildAggregateDetailKey('slow-top', item))
                              ? '收起详情'
                              : '展开详情'
                          }}
                        </ElButton>
                      </div>
                    </div>
                  </div>
                  <div v-else class="runtime-empty">最近没有慢请求聚合</div>
                </div>

                <div v-if="hasRecentSlowRequests" class="runtime-block">
                  <div class="runtime-block-title">最近明细</div>
                  <div class="runtime-list">
                    <div
                      v-for="item in sys.runtime.recent_slow_requests"
                      :key="item.happened_at + item.path + item.duration_ms"
                      class="runtime-item is-warning"
                    >
                      <div class="runtime-item-top">
                        <div class="runtime-path">
                          <span class="method">{{ item.method }}</span>
                          <code>{{ item.path }}</code>
                        </div>
                        <span
                          class="runtime-code"
                          :class="item.status_code >= 500 ? 'is-danger' : 'is-warning'"
                        >
                          {{ item.status_code }}
                        </span>
                      </div>
                      <div class="runtime-meta">
                        <span>{{ formatDuration(item.duration_ms) }}</span>
                        <span>{{ formatDateTime(item.happened_at) }}</span>
                      </div>
                      <div v-if="item.detail" class="runtime-detail">
                        <div>
                          {{
                            isDetailExpanded(buildEventDetailKey('slow-detail', item))
                              ? item.detail
                              : getDetailPreview(item.detail)
                          }}
                        </div>
                        <ElButton
                          v-if="shouldCollapseDetail(item.detail)"
                          link
                          type="primary"
                          size="small"
                          class="detail-toggle"
                          @click="toggleDetail(buildEventDetailKey('slow-detail', item))"
                        >
                          {{
                            isDetailExpanded(buildEventDetailKey('slow-detail', item))
                              ? '收起详情'
                              : '展开详情'
                          }}
                        </ElButton>
                      </div>
                    </div>
                  </div>
                </div>
              </template>
              <div v-else class="runtime-empty">最近没有慢请求</div>
            </section>
          </div>
        </div>
      </ElSkeleton>
    </div>
  </div>
</template>
<style scoped>
@import '@feathernest/ui/styles/media.css';

.system-page .manager-head {
  flex-wrap: nowrap;
  align-items: flex-start;
}

.system-head-main {
  min-width: 0;
}

.system-subtitle {
  display: flex;
  flex: none;
  align-items: baseline;
  justify-content: space-between;
  gap: 12px;
  margin-top: 6px;
  color: var(--manager-muted);
  font-size: 12px;
  white-space: nowrap;
}

.system-subtitle-text {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
}

.system-subtitle-time {
  flex: none;
  color: var(--manager-placeholder);
}

.system-page .system-body {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding-bottom: 24px;
}

.system-actions {
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 4px;
  align-items: center;
  min-width: 0;
  margin-left: auto;
}

.system-toggle {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  color: var(--manager-muted);
  font-size: 12px;
}

.system-interval {
  width: 54px;
}

.system-interval :deep(.el-input__wrapper) {
  padding: 0 6px;
}

.system-interval :deep(.el-input__inner) {
  width: 100%;
  padding: 0;
  font-size: 12px;
  text-align: center;
}

.system-alerts {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding-top: 14px;
}

.system-alerts :deep(.el-alert) {
  padding: 8px 12px;
}

.system-alerts :deep(.el-alert__title) {
  font-size: 12.5px;
}

.system-alerts :deep(.el-alert__description) {
  margin: 2px 0 0;
  font-size: 11.5px;
  line-height: 1.6;
}

.system-stack {
  display: flex;
  flex-direction: column;
  gap: 14px;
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

.state-chip.is-danger {
  color: var(--manager-danger);
}

.state-chip.is-danger i {
  background: var(--manager-danger);
}

.state-chip.is-info,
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
  line-height: 1.5;
}

.soft-chip.is-success {
  color: var(--manager-success);
}

.soft-chip.is-warning {
  color: var(--manager-warning);
}

.soft-chip.is-danger {
  color: var(--manager-danger);
}

.overview-body {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(260px, 0.9fr);
  gap: 24px;
  align-items: center;
  padding: 14px 0 12px;
}

.overview-lead {
  display: flex;
  align-items: flex-start;
  gap: 12px;
  min-width: 0;
}

.overview-icon {
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 38px;
  height: 38px;
  border: 1px solid var(--manager-line);
  border-radius: 10px;
  color: var(--el-color-primary);
  font-size: 20px;
}

.overview-icon.is-success {
  color: var(--manager-success);
}

.overview-icon.is-warning {
  color: var(--manager-warning);
}

.overview-icon.is-danger {
  color: var(--manager-danger);
}

.overview-icon.is-info {
  color: var(--manager-muted);
}

.overview-copy strong {
  display: block;
  color: var(--manager-ink);
  font-size: 22px;
  font-weight: 600;
  line-height: 1.2;
}

.overview-copy p {
  margin: 5px 0 0;
  color: var(--manager-muted);
  font-size: 12px;
  line-height: 1.6;
}

.overview-facts {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px 18px;
  margin: 0;
}

.overview-facts > div {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 10px;
  padding-bottom: 6px;
  border-bottom: 1px dashed var(--manager-line-soft);
}

.overview-facts dt {
  flex: none;
  color: var(--manager-placeholder);
  font-size: 11.5px;
}

.overview-facts dd {
  margin: 0;
  min-width: 0;
  color: var(--manager-ink-2);
  font-size: 11.5px;
  text-align: right;
  word-break: break-all;
}

.overview-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  padding-top: 2px;
}

.metric-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 14px;
}

.metric-panel {
  padding: 12px 14px 14px;
}

.metric-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  font-size: 12px;
}

.metric-head > span:first-child {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-weight: 500;
}

.metric-head .el-icon {
  color: var(--manager-muted);
  font-size: 14px;
}

.metric-main {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 7px;
  padding-top: 10px;
}

.metric-main strong {
  color: var(--manager-ink);
  font-size: 15px;
  font-weight: 600;
}

.uptime-main {
  padding: 26px 0 20px;
  text-align: center;
}

.uptime-main strong {
  display: block;
  color: var(--manager-ink);
  font-size: 21px;
  font-weight: 600;
  line-height: 1.3;
}

.uptime-main span {
  display: block;
  margin-top: 6px;
}
.dep-list {
  display: flex;
  flex-direction: column;
}

.dep-row {
  display: grid;
  grid-template-columns: 110px minmax(0, 1fr) auto auto;
  align-items: center;
  gap: 12px;
  padding: 9px 0;
  border-bottom: 1px solid var(--manager-line-soft);
  font-size: 12px;
}

.dep-row:last-child {
  padding-bottom: 0;
  border-bottom: 0;
}

.dep-name {
  display: flex;
  align-items: center;
  gap: 7px;
}

.dep-name strong {
  font-size: 12px;
  font-weight: 500;
}

.dot {
  flex: none;
  width: 5px;
  height: 5px;
  border-radius: 50%;
  background: var(--manager-muted);
}

.dot.is-success {
  background: var(--manager-success);
}

.dot.is-danger {
  background: var(--manager-danger);
}

.dot.is-muted {
  background: var(--manager-muted);
}

.dep-desc {
  min-width: 0;
  overflow: hidden;
  color: var(--manager-muted);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.dep-time {
  white-space: nowrap;
}

.runtime-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 14px;
}

.panel-note {
  margin: 8px 0 12px;
  color: var(--manager-placeholder);
  font-size: 11px;
  line-height: 1.6;
}

.runtime-block + .runtime-block {
  margin-top: 14px;
}

.runtime-block-title {
  margin-bottom: 8px;
  color: var(--manager-placeholder);
  font-size: 11px;
}

.runtime-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.runtime-item {
  padding: 9px 11px;
  border: 1px solid var(--manager-line);
  border-left: 2px solid var(--manager-line);
  border-radius: 5px;
}

.runtime-item.is-error {
  border-left-color: var(--manager-danger);
}

.runtime-item.is-warning {
  border-left-color: var(--manager-warning);
}

.runtime-item-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

.runtime-path {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.method {
  flex: none;
  padding: 1px 5px;
  border-radius: 3px;
  background: var(--manager-hover);
  color: var(--manager-muted);
  font-size: 10.5px;
  line-height: 1.5;
}

.runtime-path code {
  overflow: hidden;
  color: var(--manager-ink-2);
  font-family: Consolas, 'Courier New', monospace;
  font-size: 11.5px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.runtime-count {
  flex: none;
  color: var(--manager-muted);
  font-size: 11px;
}

.runtime-code {
  flex: none;
  font-size: 11px;
  font-weight: 500;
}

.runtime-code.is-danger {
  color: var(--manager-danger);
}

.runtime-code.is-warning {
  color: var(--manager-warning);
}

.runtime-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  margin-top: 6px;
  color: var(--manager-placeholder);
  font-size: 10.5px;
}

.runtime-detail {
  margin-top: 6px;
  color: var(--manager-ink-2);
  font-size: 11px;
  line-height: 1.6;
  white-space: pre-wrap;
  word-break: break-word;
}

.detail-toggle {
  margin-top: 2px;
  font-size: 11px;
}

.runtime-empty {
  padding: 24px 0;
  color: var(--manager-placeholder);
  font-size: 11.5px;
  text-align: center;
}

@media (max-width: 1100px) {
  .metric-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 960px) {
  .runtime-grid {
    grid-template-columns: 1fr;
  }

  .overview-body {
    grid-template-columns: 1fr;
    gap: 14px;
  }
}

@media (max-width: 760px) {
  .system-page {
    padding: 20px 16px 0;
  }

  .dep-row {
    grid-template-columns: minmax(0, 1fr) auto;
    grid-template-areas:
      'name status'
      'desc time';
    row-gap: 6px;
  }

  .dep-name {
    grid-area: name;
  }

  .dep-desc {
    grid-area: desc;
    white-space: normal;
  }

  .dep-time {
    grid-area: time;
    text-align: right;
  }

  .dep-row > .state-chip {
    grid-area: status;
    justify-self: end;
  }
}

@media (max-width: 430px) {
  .system-page .manager-head {
    flex-wrap: wrap;
    gap: 10px;
  }

  .system-actions {
    width: 100%;
    justify-content: flex-start;
  }
}

@media (max-width: 520px) {
  .metric-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .overview-facts {
    grid-template-columns: 1fr;
  }
}
</style>