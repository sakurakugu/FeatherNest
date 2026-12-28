import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  ActivityIndicator,
  AppState,
  Pressable,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native'
import { useTheme } from '@react-navigation/native'
import { Button } from '../ui'
import { Card, Label, useService } from '../parts'
import { Unauthorized } from '../cloud'
import type {
  HealthComponentStatus,
  SystemRequestAggregate,
  SystemRequestEvent,
  SystemRuntimeSnapshot,
  SystemStatus,
} from '../../../../packages/domain/src/system/types'

const CPU_ALERT_THRESHOLD = 85
const MEMORY_ALERT_THRESHOLD = 85
const DISK_ALERT_THRESHOLD = 90
const DETAIL_PREVIEW_LENGTH = 160
const MIN_SAMPLING_SECONDS = 5
const MAX_SAMPLING_SECONDS = 60
const MIN_REFRESH_MS = 450
const WARNING_COLOR = '#f0a020'
const DANGER_COLOR = '#d03050'

interface AlertItem {
  key: string
  title: string
  description: string
  type: 'warning' | 'error'
}

function wait(ms: number) {
  return new Promise<void>((resolve) => setTimeout(resolve, ms))
}

function pad(value: number) {
  return String(value).padStart(2, '0')
}

function formatPercent(value: number) {
  return Number(value.toFixed(1)) + '%'
}

function formatNumber(value: number) {
  return Number(value.toFixed(2)).toString()
}

function formatDuration(value: number) {
  return Number(value.toFixed(1)) + ' ms'
}

function formatDateTime(value: string | Date | null) {
  if (!value) return '未刷新'
  const date = value instanceof Date ? value : new Date(value)
  if (Number.isNaN(date.getTime())) return '时间无效'
  return (
    date.getFullYear() +
    '-' +
    pad(date.getMonth() + 1) +
    '-' +
    pad(date.getDate()) +
    ' ' +
    pad(date.getHours()) +
    ':' +
    pad(date.getMinutes()) +
    ':' +
    pad(date.getSeconds())
  )
}

function formatUptime(seconds: number) {
  const days = Math.floor(seconds / 86400)
  const hours = Math.floor((seconds % 86400) / 3600)
  const minutes = Math.floor((seconds % 3600) / 60)
  return days + '天 ' + hours + '小时 ' + minutes + '分'
}

function runtimeWindowLabel(runtime: SystemRuntimeSnapshot) {
  return '最近 ' + runtime.recent_window_minutes + ' 分钟'
}

function listDependencies(status: SystemStatus) {
  return [
    { key: 'database', label: '数据库', component: status.health.database },
    { key: 'redis', label: 'Redis', component: status.health.redis },
    { key: 'minio', label: 'MinIO', component: status.health.minio },
  ]
}

function dependencyStatusLabel(status: string) {
  if (status === 'healthy') return '正常'
  if (status === 'unhealthy') return '异常'
  return '未知'
}

function dependencyDescription(component: HealthComponentStatus) {
  if (component.status === 'healthy') return '最近一次探活通过'
  return component.detail || '最近一次探活失败'
}

function percentColor(percent: number, primary: string) {
  if (percent < 60) return primary
  if (percent < 85) return WARNING_COLOR
  return DANGER_COLOR
}

function shouldCollapseDetail(detail: string | null) {
  if (!detail) return false
  return detail.length > DETAIL_PREVIEW_LENGTH || detail.includes('\n')
}

function getDetailPreview(detail: string | null) {
  if (!detail) return ''
  if (!shouldCollapseDetail(detail)) return detail
  return detail.slice(0, DETAIL_PREVIEW_LENGTH).trimEnd() + '...'
}

function aggregateDetailKey(prefix: string, item: SystemRequestAggregate) {
  return prefix + '-' + item.method + '-' + item.path + '-' + item.last_happened_at
}

function eventDetailKey(prefix: string, item: SystemRequestEvent) {
  return (
    prefix +
    '-' +
    item.method +
    '-' +
    item.path +
    '-' +
    item.happened_at +
    '-' +
    item.status_code +
    '-' +
    item.duration_ms
  )
}

/** 与云端系统状态面板相同的告警判定与文案。 */
function buildAlertItems(status: SystemStatus): AlertItem[] {
  const items: AlertItem[] = []
  const windowLabel = runtimeWindowLabel(status.runtime)
  for (const dependency of listDependencies(status)) {
    if (dependency.component.status !== 'healthy') {
      items.push({
        key: 'dependency-' + dependency.key,
        title: dependency.label + ' 异常',
        description: dependency.component.detail || dependency.label + ' 当前不可用',
        type: 'error',
      })
    }
  }
  if (status.runtime.error_count > 0) {
    items.push({
      key: 'recent-errors',
      title: '最近存在接口错误',
      description:
        windowLabel +
        ' 内记录到 ' +
        status.runtime.error_count +
        ' 次 5xx 错误，请优先查看错误摘要。',
      type: 'error',
    })
  }
  if (status.runtime.slow_request_count > 0) {
    items.push({
      key: 'recent-slow-requests',
      title: '最近存在慢请求',
      description:
        windowLabel +
        ' 内记录到 ' +
        status.runtime.slow_request_count +
        ' 次慢请求，当前阈值 ' +
        formatDuration(status.runtime.slow_request_threshold_ms) +
        '。',
      type: 'warning',
    })
  }
  if (status.cpu_percent >= CPU_ALERT_THRESHOLD) {
    items.push({
      key: 'cpu-high',
      title: 'CPU 使用率偏高',
      description:
        '当前 ' +
        formatPercent(status.cpu_percent) +
        '，建议检查是否存在异常任务或高负载请求。',
      type: 'warning',
    })
  }
  if (status.memory_percent >= MEMORY_ALERT_THRESHOLD) {
    items.push({
      key: 'memory-high',
      title: '内存使用率偏高',
      description:
        '当前 ' +
        formatPercent(status.memory_percent) +
        '，建议观察是否存在缓存堆积或进程泄漏。',
      type: 'warning',
    })
  }
  if (status.disk_percent >= DISK_ALERT_THRESHOLD) {
    items.push({
      key: 'disk-high',
      title: '磁盘空间偏紧',
      description:
        '当前 ' +
        formatPercent(status.disk_percent) +
        '，建议清理日志、备份或历史文件。',
      type: 'warning',
    })
  }
  return items
}

function resolveOverall(status: SystemStatus, alerts: AlertItem[]) {
  if (listDependencies(status).some((item) => item.component.status !== 'healthy')) {
    return {
      label: '依赖异常',
      description: '存在不可用依赖，建议优先处理数据库、缓存或对象存储连通性。',
      tone: 'danger' as const,
    }
  }
  if (status.runtime.error_count > 0) {
    return {
      label: '最近有错误',
      description: '最近出现过 5xx 错误，建议查看错误摘要并结合日志排查。',
      tone: 'danger' as const,
    }
  }
  if (alerts.length > 0) {
    return {
      label: '需要关注',
      description: '系统核心依赖可用，但最近出现了慢请求或资源告警。',
      tone: 'warning' as const,
    }
  }
  return {
    label: '运行正常',
    description: '系统资源稳定，依赖服务检查全部通过。',
    tone: 'success' as const,
  }
}

function Chip({ label, color }: { label: string; color: string }) {
  const { colors: c } = useTheme()
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 5,
        paddingHorizontal: 8,
        paddingVertical: 3,
        borderRadius: 999,
        borderWidth: 1,
        borderColor: c.border,
      }}
    >
      <View style={{ width: 5, height: 5, borderRadius: 3, backgroundColor: color }} />
      <Text style={{ fontSize: 11, color }}>{label}</Text>
    </View>
  )
}

function Fact({ label, value }: { label: string; value: string }) {
  const { colors: c } = useTheme()
  return (
    <View
      style={{
        flexGrow: 1,
        flexBasis: 130,
        backgroundColor: c.background,
        borderRadius: 12,
        padding: 10,
        gap: 2,
      }}
    >
      <Text style={{ fontSize: 11, color: c.text, opacity: 0.6 }}>{label}</Text>
      <Text style={{ fontSize: 13, fontWeight: '600', color: c.text }}>{value}</Text>
    </View>
  )
}

function pct(value: number): `${number}%` {
  return (Math.max(0, Math.min(100, value)) + '%') as `${number}%`
}

function ResourceTile({
  label,
  value,
  detail,
  threshold,
  percent,
  barColor,
}: {
  label: string
  value: string
  detail?: string
  threshold?: number
  percent?: number
  barColor?: string
}) {
  const { colors: c } = useTheme()
  const width = percent === undefined ? undefined : pct(percent)
  return (
    <View
      style={{
        flexGrow: 1,
        flexBasis: 140,
        backgroundColor: c.background,
        borderRadius: 14,
        padding: 12,
        gap: 4,
      }}
    >
      <View
        style={{
          flexDirection: 'row',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: 6,
        }}
      >
        <Text style={{ fontSize: 12, color: c.text, opacity: 0.65 }}>{label}</Text>
        {threshold !== undefined && (
          <Text style={{ fontSize: 10, color: c.text, opacity: 0.5 }}>
            阈值 {threshold}%
          </Text>
        )}
      </View>
      <Text style={{ fontSize: 20, fontWeight: '700', color: c.text }}>{value}</Text>
      {percent !== undefined && (
        <View
          style={{
            height: 6,
            borderRadius: 3,
            backgroundColor: c.border,
            overflow: 'hidden',
          }}
        >
          <View
            style={{
              width,
              height: 6,
              backgroundColor: barColor ?? c.primary,
            }}
          />
        </View>
      )}
      {!!detail && (
        <Text style={{ fontSize: 11, color: c.text, opacity: 0.55 }}>{detail}</Text>
      )}
    </View>
  )
}

function DetailBlock({
  detail,
  detailKey,
  expanded,
  onToggle,
}: {
  detail: string | null
  detailKey: string
  expanded: Record<string, boolean>
  onToggle: (key: string) => void
}) {
  const { colors: c } = useTheme()
  if (!detail) return null
  const collapse = shouldCollapseDetail(detail)
  const open = expanded[detailKey] === true
  return (
    <View style={{ gap: 4, marginTop: 4 }}>
      <Text style={{ fontSize: 12, lineHeight: 18, color: c.text, opacity: 0.8 }}>
        {open || !collapse ? detail : getDetailPreview(detail)}
      </Text>
      {collapse && (
        <Pressable
          accessibilityRole="button"
          hitSlop={6}
          onPress={() => onToggle(detailKey)}
        >
          <Text style={{ fontSize: 12, fontWeight: '600', color: c.primary }}>
            {open ? '收起详情' : '展开详情'}
          </Text>
        </Pressable>
      )}
    </View>
  )
}

function AggregateItem({
  item,
  prefix,
  expanded,
  onToggle,
}: {
  item: SystemRequestAggregate
  prefix: string
  expanded: Record<string, boolean>
  onToggle: (key: string) => void
}) {
  const { colors: c } = useTheme()
  return (
    <View
      style={{
        backgroundColor: c.background,
        borderRadius: 14,
        padding: 12,
        gap: 4,
      }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
        <Text style={{ fontSize: 11, fontWeight: '700', color: c.primary }}>
          {item.method}
        </Text>
        <Text
          numberOfLines={1}
          style={{ flex: 1, fontSize: 13, fontWeight: '600', color: c.text }}
        >
          {item.path}
        </Text>
        <Text style={{ fontSize: 12, color: c.text, opacity: 0.65 }}>
          {item.count} 次
        </Text>
      </View>
      <Label>
        共 {item.count} 次，峰值 {formatDuration(item.max_duration_ms)}，均值{' '}
        {formatDuration(item.avg_duration_ms)}
      </Label>
      <Label>
        最近状态 {item.last_status_code} · {formatDateTime(item.last_happened_at)}
      </Label>
      <DetailBlock
        detail={item.detail}
        detailKey={aggregateDetailKey(prefix, item)}
        expanded={expanded}
        onToggle={onToggle}
      />
    </View>
  )
}

function EventItem({
  item,
  prefix,
  expanded,
  onToggle,
  isError,
}: {
  item: SystemRequestEvent
  prefix: string
  expanded: Record<string, boolean>
  onToggle: (key: string) => void
  isError: boolean
}) {
  const { colors: c } = useTheme()
  const statusColor = isError || item.status_code >= 500 ? DANGER_COLOR : WARNING_COLOR
  return (
    <View
      style={{
        backgroundColor: c.background,
        borderRadius: 14,
        padding: 12,
        gap: 4,
      }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
        <Text style={{ fontSize: 11, fontWeight: '700', color: c.primary }}>
          {item.method}
        </Text>
        <Text
          numberOfLines={1}
          style={{ flex: 1, fontSize: 13, fontWeight: '600', color: c.text }}
        >
          {item.path}
        </Text>
        <Text style={{ fontSize: 12, fontWeight: '700', color: statusColor }}>
          {item.status_code}
        </Text>
      </View>
      <Label>
        {formatDuration(item.duration_ms)} · {formatDateTime(item.happened_at)}
      </Label>
      <DetailBlock
        detail={item.detail}
        detailKey={eventDetailKey(prefix, item)}
        expanded={expanded}
        onToggle={onToggle}
      />
    </View>
  )
}

function RuntimePanel({
  kind,
  runtime,
  expanded,
  onToggle,
}: {
  kind: 'error' | 'slow'
  runtime: SystemRuntimeSnapshot
  expanded: Record<string, boolean>
  onToggle: (key: string) => void
}) {
  const { colors: c } = useTheme()
  const isError = kind === 'error'
  const count = isError ? runtime.error_count : runtime.slow_request_count
  const routes = isError ? runtime.top_error_routes : runtime.top_slow_routes
  const events = isError ? runtime.recent_errors : runtime.recent_slow_requests
  const windowLabel = runtimeWindowLabel(runtime)
  const hasContent = routes.length > 0 || events.length > 0
  const countColor = count > 0 ? (isError ? DANGER_COLOR : WARNING_COLOR) : c.text
  return (
    <Card>
      <View
        style={{
          flexDirection: 'row',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: 8,
        }}
      >
        <Label bold>{isError ? '最近错误' : '慢请求摘要'}</Label>
        <Chip label={count + ' 条'} color={countColor} />
      </View>
      <Label>
        {isError
          ? '展示最近出现的 5xx 错误，便于快速定位异常接口 · ' + windowLabel
          : '阈值 ' +
            formatDuration(runtime.slow_request_threshold_ms) +
            '，用于观察接口抖动或性能退化 · ' +
            windowLabel}
      </Label>
      {hasContent ? (
        <>
          <Label bold>
            {(isError ? '错误接口 Top' : '慢请求接口 Top') + routes.length}
          </Label>
          {routes.length > 0 ? (
            routes.map((item) => (
              <AggregateItem
                key={item.method + item.path}
                item={item}
                prefix={isError ? 'error-top' : 'slow-top'}
                expanded={expanded}
                onToggle={onToggle}
              />
            ))
          ) : (
            <Label>{isError ? '最近没有异常接口聚合' : '最近没有慢请求聚合'}</Label>
          )}
          {events.length > 0 && (
            <>
              <Label bold>最近明细</Label>
              {events.map((item, index) => (
                <EventItem
                  key={item.happened_at + item.path + item.status_code + ':' + index}
                  item={item}
                  prefix={isError ? 'error-detail' : 'slow-detail'}
                  expanded={expanded}
                  onToggle={onToggle}
                  isError={isError}
                />
              ))}
            </>
          )}
        </>
      ) : (
        <Label>{isError ? '最近没有异常请求' : '最近没有慢请求'}</Label>
      )}
    </Card>
  )
}

/**
 * 系统状态面板：系统资源、依赖服务健康度与最近错误 / 慢请求摘要。
 * 独立于统计数据加载，支持自动轮询、手动刷新和 App 回到前台时重新获取。
 */
export function SystemStatusPanel({ refreshSignal }: { refreshSignal: number }) {
  const { colors: c } = useTheme()
  const service = useService()
  const serviceRef = useRef(service)
  serviceRef.current = service
  const sessionKey =
    service.session.base + '|' + service.session.user.id + '|' + service.session.id
  const [status, setStatus] = useState<SystemStatus | null>(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [autoRefresh, setAutoRefresh] = useState(true)
  const [samplingSeconds, setSamplingSeconds] = useState(15)
  const [samplingInput, setSamplingInput] = useState('15')
  const [lastRefreshAt, setLastRefreshAt] = useState<Date | null>(null)
  const [requestDurationMs, setRequestDurationMs] = useState<number | null>(null)
  const [pageHidden, setPageHidden] = useState(() => {
    const state = AppState.currentState
    return state === 'background' || state === 'inactive'
  })
  const [expanded, setExpanded] = useState<Record<string, boolean>>({})
  const lockRef = useRef(false)
  const mountedRef = useRef(true)
  const hiddenRef = useRef(pageHidden)
  hiddenRef.current = pageHidden

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
    }
  }, [])

  const loadStatus = useCallback(async (silent: boolean) => {
    if (lockRef.current) return
    lockRef.current = true
    const startedAt = Date.now()
    setRefreshing(true)
    try {
      const next = await serviceRef.current.api<SystemStatus>('/system/status')
      if (!mountedRef.current) return
      setStatus(next)
      setRequestDurationMs(Math.round(Date.now() - startedAt))
      setLastRefreshAt(new Date())
      setError('')
    } catch (reason) {
      if (!mountedRef.current) return
      if (reason instanceof Unauthorized) {
        void serviceRef.current.act(async () => {
          throw reason
        })
      } else {
        setError(
          reason instanceof Error && reason.message ? reason.message : '系统状态加载失败',
        )
      }
    } finally {
      if (!silent) {
        const rest = MIN_REFRESH_MS - (Date.now() - startedAt)
        if (rest > 0) await wait(rest)
      }
      if (mountedRef.current) {
        setRefreshing(false)
        setLoading(false)
      }
      lockRef.current = false
    }
  }, [])

  // 页面刷新按钮或下拉刷新会让 refreshSignal 变化，这里静默同步系统状态。
  useEffect(() => {
    void loadStatus(true)
  }, [refreshSignal, sessionKey, loadStatus])

  useEffect(() => {
    if (!autoRefresh || pageHidden) return
    const timer = setInterval(() => {
      void loadStatus(true)
    }, samplingSeconds * 1000)
    return () => clearInterval(timer)
  }, [autoRefresh, pageHidden, samplingSeconds, loadStatus])

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      const hidden = state === 'background' || state === 'inactive'
      const wasHidden = hiddenRef.current
      hiddenRef.current = hidden
      setPageHidden(hidden)
      if (wasHidden && !hidden) void loadStatus(true)
    })
    return () => subscription.remove()
  }, [loadStatus])

  const toggleDetail = useCallback((key: string) => {
    setExpanded((previous) => ({ ...previous, [key]: !previous[key] }))
  }, [])

  function commitSampling() {
    const parsed = Number(samplingInput)
    const normalized =
      samplingInput.trim() !== '' && Number.isFinite(parsed)
        ? Math.min(MAX_SAMPLING_SECONDS, Math.max(MIN_SAMPLING_SECONDS, Math.round(parsed)))
        : samplingSeconds
    setSamplingSeconds(normalized)
    setSamplingInput(String(normalized))
  }

  const dependencies = status ? listDependencies(status) : []
  const alertItems = useMemo(() => (status ? buildAlertItems(status) : []), [status])
  const overall = status ? resolveOverall(status, alertItems) : null
  const overallColor = overall
    ? overall.tone === 'danger'
      ? DANGER_COLOR
      : overall.tone === 'warning'
        ? WARNING_COLOR
        : c.primary
    : c.text

  return (
    <View style={{ gap: 12 }}>
      <View style={{ gap: 2 }}>
        <Label bold>系统状态</Label>
        <Label>系统资源、依赖服务与运行摘要</Label>
        <Label>
          {lastRefreshAt
            ? '更新于 ' + formatDateTime(lastRefreshAt)
            : loading
              ? '正在加载'
              : '尚未刷新'}
        </Label>
      </View>

      <View
        style={{
          flexDirection: 'row',
          flexWrap: 'wrap',
          alignItems: 'center',
          gap: 10,
        }}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <Switch
            value={autoRefresh}
            onValueChange={setAutoRefresh}
            trackColor={{ false: c.border, true: c.primary }}
            thumbColor={c.background}
            ios_backgroundColor={c.border}
            accessibilityLabel="自动刷新系统状态"
          />
          <Text style={{ fontSize: 13, color: c.text }}>自动刷新</Text>
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <Text style={{ fontSize: 13, color: c.text }}>间隔</Text>
          <TextInput
            value={samplingInput}
            onChangeText={(value) =>
              setSamplingInput(value.replace(/[^0-9]/g, '').slice(0, 3))
            }
            onEndEditing={commitSampling}
            onSubmitEditing={commitSampling}
            keyboardType="number-pad"
            maxLength={3}
            accessibilityLabel="自动刷新间隔秒数"
            style={{
              width: 46,
              textAlign: 'center',
              paddingVertical: 6,
              paddingHorizontal: 4,
              borderRadius: 10,
              borderWidth: 1,
              borderColor: c.border,
              backgroundColor: c.background,
              color: c.text,
              fontSize: 14,
            }}
          />
          <Text style={{ fontSize: 13, color: c.text }}>秒</Text>
        </View>
        <Button
          plain
          label={refreshing ? '刷新中…' : '刷新'}
          disabled={refreshing || service.busy}
          onPress={() => {
            void loadStatus(false)
          }}
        />
      </View>

      {!!error && (
        <Card>
          <View
            style={{
              gap: 4,
              borderLeftWidth: 3,
              borderLeftColor: DANGER_COLOR,
              paddingLeft: 10,
            }}
          >
            <Label bold>刷新失败</Label>
            <Label>{error}</Label>
          </View>
          <Button
            plain
            label="重新获取系统状态"
            disabled={refreshing}
            onPress={() => {
              void loadStatus(false)
            }}
          />
        </Card>
      )}

      {alertItems.length > 0 && (
        <Card>
          {alertItems.map((alert, index) => (
            <View
              key={alert.key}
              style={{
                gap: 3,
                borderLeftWidth: 3,
                borderLeftColor: alert.type === 'error' ? DANGER_COLOR : WARNING_COLOR,
                paddingLeft: 10,
                marginTop: index > 0 ? 8 : 0,
              }}
            >
              <Label bold>{alert.title}</Label>
              <Label>{alert.description}</Label>
            </View>
          ))}
        </Card>
      )}

      {!status && loading && (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <ActivityIndicator color={c.primary} />
          <Label>正在读取系统状态…</Label>
        </View>
      )}
      {!status && !loading && !error && <Label>暂无系统状态数据</Label>}

      {status && overall && (
        <>
          <Card>
            <Label bold>系统总览</Label>
            <Text style={{ fontSize: 24, fontWeight: '700', color: overallColor }}>
              {overall.label}
            </Text>
            <Label>{overall.description}</Label>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              <Fact label="最近刷新" value={formatDateTime(lastRefreshAt)} />
              <Fact
                label="健康检查"
                value={formatDateTime(status.health.checked_at || null)}
              />
              <Fact
                label="请求耗时"
                value={requestDurationMs === null ? '未记录' : requestDurationMs + ' ms'}
              />
              <Fact
                label="自动刷新"
                value={
                  autoRefresh
                    ? pageHidden
                      ? '已暂停 · ' + samplingSeconds + ' 秒'
                      : '开启 · ' + samplingSeconds + ' 秒'
                    : '已关闭'
                }
              />
            </View>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
              <Chip
                label={
                  alertItems.length > 0
                    ? alertItems.length + ' 条待处理提醒'
                    : '当前没有待处理告警'
                }
                color={alertItems.length > 0 ? WARNING_COLOR : c.primary}
              />
              {status.runtime.error_count > 0 && (
                <Chip
                  label={'最近错误 ' + status.runtime.error_count}
                  color={DANGER_COLOR}
                />
              )}
              {status.runtime.slow_request_count > 0 && (
                <Chip
                  label={'慢请求 ' + status.runtime.slow_request_count}
                  color={WARNING_COLOR}
                />
              )}
            </View>
          </Card>

          <Card>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              <ResourceTile
                label="CPU"
                value={formatPercent(status.cpu_percent)}
                threshold={CPU_ALERT_THRESHOLD}
                percent={status.cpu_percent}
                barColor={percentColor(status.cpu_percent, c.primary)}
              />
              <ResourceTile
                label="内存"
                value={formatPercent(status.memory_percent)}
                detail={
                  formatNumber(status.memory_used_gb) +
                  ' / ' +
                  formatNumber(status.memory_total_gb) +
                  ' GB'
                }
                threshold={MEMORY_ALERT_THRESHOLD}
                percent={status.memory_percent}
                barColor={percentColor(status.memory_percent, c.primary)}
              />
              <ResourceTile
                label="磁盘"
                value={formatPercent(status.disk_percent)}
                detail={
                  formatNumber(status.disk_used_gb) +
                  ' / ' +
                  formatNumber(status.disk_total_gb) +
                  ' GB'
                }
                threshold={DISK_ALERT_THRESHOLD}
                percent={status.disk_percent}
                barColor={percentColor(status.disk_percent, c.primary)}
              />
              <ResourceTile
                label="运行时间"
                value={formatUptime(status.uptime_seconds)}
                detail="Uptime · 系统启动后已连续运行"
              />
            </View>
          </Card>

          <Card>
            <View
              style={{
                flexDirection: 'row',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: 6,
              }}
            >
              <Label bold>依赖服务</Label>
              <Label>以最近一次健康检查为准</Label>
            </View>
            {dependencies.map((dependency, index) => {
              const component = dependency.component
              const chipColor =
                component.status === 'healthy'
                  ? c.primary
                  : component.status === 'unhealthy'
                    ? DANGER_COLOR
                    : c.text
              return (
                <View
                  key={dependency.key}
                  style={{
                    gap: 4,
                    marginTop: index > 0 ? 8 : 0,
                    paddingTop: index > 0 ? 8 : 0,
                    borderTopWidth: index > 0 ? 1 : 0,
                    borderTopColor: c.border,
                  }}
                >
                  <View
                    style={{
                      flexDirection: 'row',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: 8,
                    }}
                  >
                    <Text style={{ fontSize: 15, fontWeight: '600', color: c.text }}>
                      {dependency.label}
                    </Text>
                    <Chip
                      label={dependencyStatusLabel(component.status)}
                      color={chipColor}
                    />
                  </View>
                  <Label>{dependencyDescription(component)}</Label>
                  <Label>检查于 {formatDateTime(status.health.checked_at || null)}</Label>
                </View>
              )
            })}
          </Card>

          <RuntimePanel
            kind="error"
            runtime={status.runtime}
            expanded={expanded}
            onToggle={toggleDetail}
          />
          <RuntimePanel
            kind="slow"
            runtime={status.runtime}
            expanded={expanded}
            onToggle={toggleDetail}
          />
        </>
      )}
    </View>
  )
}
