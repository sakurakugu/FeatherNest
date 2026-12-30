import React, { useEffect, useState } from 'react'
import { Alert, Text, View } from 'react-native'
import { useTheme } from '@react-navigation/native'
import { Button, Field, styles as s } from '../ui'
import { ToggleSwitch } from '../ToggleSwitch'
import { Label, Page, useData } from '../parts'
import { formatDateTime } from './shared'
import type {
  MediaSourceSettings,
  MediaSourceSettingsUpdate,
  MediaSourceTestPayload,
  MediaSourceTestResult,
} from '../../../../packages/modules/文娱/src/types'

type ProviderKey = 'tmdb' | 'rawg' | 'igdb'

type SourceForm = {
  tmdb_enabled: boolean
  tmdb_token: string
  rawg_enabled: boolean
  rawg_api_key: string
  igdb_enabled: boolean
  igdb_client_id: string
  igdb_access_token: string
  proxy_url: string
  request_timeout_seconds: string
  image_max_mb: string
  cache_ttl_minutes: string
}

type Configured = Record<ProviderKey, boolean>

const PROVIDERS: Array<{
  key: ProviderKey
  name: string
  mark: string
  subtitle: string
  placeholder: string
}> = [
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

function formFromSettings(data: MediaSourceSettings): SourceForm {
  return {
    tmdb_enabled: data.tmdb_enabled,
    tmdb_token: '',
    rawg_enabled: data.rawg_enabled,
    rawg_api_key: '',
    igdb_enabled: data.igdb_enabled,
    igdb_client_id: data.igdb_client_id,
    igdb_access_token: '',
    proxy_url: data.proxy_url,
    request_timeout_seconds: String(data.request_timeout_seconds),
    image_max_mb: String(Math.max(1, Math.round(data.image_max_bytes / 1024 / 1024))),
    cache_ttl_minutes: String(Math.max(0, Math.round(data.cache_ttl_seconds / 60))),
  }
}

function snapshotOf(form: SourceForm, configured: Configured) {
  return JSON.stringify({ form, configured })
}

function clampNumber(text: string, min: number, max: number, fallback: number) {
  const value = Number(text)
  const base = Number.isFinite(value) && value !== 0 ? value : fallback
  return Math.min(max, Math.max(min, Math.round(base)))
}

export type MediaSourcesProps = {
  /** 外层导航传入时展示返回入口；不传则依赖导航标题栏返回。 */
  onBack?: () => void
}

/** 文娱数据源配置：三家外部数据源凭据、连通性测试与网络缓存参数。 */
export function MediaSources({ onBack }: MediaSourcesProps = {}) {
  const { colors: c } = useTheme()
  const source = useData(
    (api) => api<MediaSourceSettings>('/media/sources'),
    'media:sources',
  )
  const { data, loading, error, api, act, busy, reload } = source
  const [form, setForm] = useState<SourceForm | null>(null)
  const [configured, setConfigured] = useState<Configured>({
    tmdb: false,
    rawg: false,
    igdb: false,
  })
  const [snapshot, setSnapshot] = useState('')
  const [updatedAt, setUpdatedAt] = useState<string | null>(null)
  const [testing, setTesting] = useState<Record<ProviderKey, boolean>>({
    tmdb: false,
    rawg: false,
    igdb: false,
  })
  const [testResults, setTestResults] = useState<
    Partial<Record<ProviderKey, MediaSourceTestResult>>
  >({})

  function applySettings(next: MediaSourceSettings) {
    const nextForm = formFromSettings(next)
    const nextConfigured: Configured = {
      tmdb: next.tmdb_configured,
      rawg: next.rawg_configured,
      igdb: next.igdb_configured,
    }
    setForm(nextForm)
    setConfigured(nextConfigured)
    setSnapshot(snapshotOf(nextForm, nextConfigured))
    setUpdatedAt(next.updated_at)
  }

  useEffect(() => {
    if (data) applySettings(data)
    // 只在云端返回新的配置对象时覆盖本地表单
  }, [data])

  const dirty = !!form && snapshot !== '' && snapshotOf(form, configured) !== snapshot

  function setEnabled(key: ProviderKey, value: boolean) {
    setForm((prev) =>
      !prev
        ? prev
        : key === 'tmdb'
          ? { ...prev, tmdb_enabled: value }
          : key === 'rawg'
            ? { ...prev, rawg_enabled: value }
            : { ...prev, igdb_enabled: value },
    )
  }

  function enabledOf(key: ProviderKey) {
    if (!form) return false
    if (key === 'tmdb') return form.tmdb_enabled
    if (key === 'rawg') return form.rawg_enabled
    return form.igdb_enabled
  }

  function secretPlaceholder(key: ProviderKey, fallback: string) {
    return configured[key] ? '已配置，留空保持不变' : fallback
  }

  function save() {
    if (!form) return
    const timeout = clampNumber(form.request_timeout_seconds, 1, 120, 8)
    const imageMb = clampNumber(form.image_max_mb, 1, 64, 8)
    const cacheMinutes = clampNumber(form.cache_ttl_minutes, 0, 1440, 0)
    const payload: MediaSourceSettingsUpdate = {
      tmdb_enabled: form.tmdb_enabled,
      rawg_enabled: form.rawg_enabled,
      igdb_enabled: form.igdb_enabled,
      igdb_client_id: form.igdb_client_id.trim(),
      proxy_url: form.proxy_url.trim(),
      request_timeout_seconds: timeout,
      image_max_bytes: Math.round(imageMb * 1024 * 1024),
      cache_ttl_seconds: Math.round(cacheMinutes * 60),
    }
    if (form.tmdb_token.trim()) payload.tmdb_token = form.tmdb_token.trim()
    if (form.rawg_api_key.trim()) payload.rawg_api_key = form.rawg_api_key.trim()
    if (form.igdb_access_token.trim()) payload.igdb_access_token = form.igdb_access_token.trim()
    void act(async () => {
      const updated = await api<MediaSourceSettings>('/media/sources', 'PATCH', payload)
      applySettings(updated)
      Alert.alert('已保存', '数据源配置已保存')
    })
  }

  function testProvider(key: ProviderKey) {
    if (!form) return
    const provider = PROVIDERS.find((item) => item.key === key)
    const name = provider?.name ?? key
    const timeout = clampNumber(form.request_timeout_seconds, 1, 120, 8)
    const payload: MediaSourceTestPayload = {
      proxy_url: form.proxy_url.trim(),
      request_timeout_seconds: timeout,
    }
    if (key === 'tmdb' && form.tmdb_token.trim()) payload.tmdb_token = form.tmdb_token.trim()
    if (key === 'rawg' && form.rawg_api_key.trim()) {
      payload.rawg_api_key = form.rawg_api_key.trim()
    }
    if (key === 'igdb') {
      payload.igdb_client_id = form.igdb_client_id.trim()
      if (form.igdb_access_token.trim()) {
        payload.igdb_access_token = form.igdb_access_token.trim()
      }
    }
    void act(async () => {
      setTesting((prev) => ({ ...prev, [key]: true }))
      try {
        const result = await api<MediaSourceTestResult>(
          '/media/sources/' + key + '/test',
          'POST',
          payload,
        )
        setTestResults((prev) => ({ ...prev, [key]: result }))
        Alert.alert(
          result.ok ? '连接正常' : '连接测试未通过',
          (result.ok ? name + ' 连接正常' : result.message) +
            '\n耗时 ' + result.latency_ms + ' ms',
        )
      } finally {
        setTesting((prev) => ({ ...prev, [key]: false }))
      }
    })
  }

  return (
    <Page source={source}>
      {onBack && <Button plain label="返回作品管理" onPress={onBack} />}
      <Text style={[s.heading, { color: c.text }]}>文娱数据源</Text>
      <Label>
        外部搜索、详情补全与封面抓取使用的凭据和网络参数；保存后新请求即生效。
      </Label>
      {!!error && <Button plain label="重新读取" onPress={reload} />}
      {!form && (
        <Label>
          {loading ? '正在读取数据源配置…' : '暂时没有读取到数据源配置，请下拉重试。'}
        </Label>
      )}
      {form && (
        <>
          <Label>{dirty ? '有未保存修改' : '配置已保存'}</Label>
          <Button
            label={busy ? '正在保存…' : '保存配置'}
            disabled={busy}
            onPress={save}
          />
          <Button plain label="刷新配置" disabled={busy} onPress={reload} />

          {PROVIDERS.map((provider) => (
            <View
              key={provider.key}
              style={[s.card, { backgroundColor: c.card }]}
            >
              <View style={[s.row, { justifyContent: 'space-between' }]}>
                <View style={{ flex: 1 }}>
                  <Text style={{ color: c.text, fontSize: 17, fontWeight: '600' }}>
                    {provider.mark} · {provider.name}
                  </Text>
                  <Label>{provider.subtitle}</Label>
                </View>
                <ToggleSwitch
                  label={provider.name + ' 启用'}
                  value={enabledOf(provider.key)}
                  onValueChange={(value) => setEnabled(provider.key, value)}
                />
              </View>
              <Label>{enabledOf(provider.key) ? '已启用' : '未启用'}</Label>

              {provider.key === 'tmdb' && (
                <>
                  <Label>API Read Access Token</Label>
                  <Field
                    value={form.tmdb_token}
                    secureTextEntry
                    autoCapitalize="none"
                    autoCorrect={false}
                    placeholder={secretPlaceholder('tmdb', provider.placeholder)}
                    onChangeText={(value) =>
                      setForm((prev) => (prev ? { ...prev, tmdb_token: value } : prev))
                    }
                  />
                </>
              )}
              {provider.key === 'rawg' && (
                <>
                  <Label>API Key</Label>
                  <Field
                    value={form.rawg_api_key}
                    secureTextEntry
                    autoCapitalize="none"
                    autoCorrect={false}
                    placeholder={secretPlaceholder('rawg', provider.placeholder)}
                    onChangeText={(value) =>
                      setForm((prev) => (prev ? { ...prev, rawg_api_key: value } : prev))
                    }
                  />
                </>
              )}
              {provider.key === 'igdb' && (
                <>
                  <Label>Client ID</Label>
                  <Field
                    value={form.igdb_client_id}
                    autoCapitalize="none"
                    autoCorrect={false}
                    placeholder="Twitch 应用的 Client ID"
                    onChangeText={(value) =>
                      setForm((prev) => (prev ? { ...prev, igdb_client_id: value } : prev))
                    }
                  />
                  <Label>Access Token</Label>
                  <Field
                    value={form.igdb_access_token}
                    secureTextEntry
                    autoCapitalize="none"
                    autoCorrect={false}
                    placeholder={secretPlaceholder('igdb', provider.placeholder)}
                    onChangeText={(value) =>
                      setForm((prev) => (prev ? { ...prev, igdb_access_token: value } : prev))
                    }
                  />
                </>
              )}

              <Button
                plain
                label={testing[provider.key] ? '正在测试连接…' : '测试连接'}
                disabled={busy || testing[provider.key]}
                onPress={() => testProvider(provider.key)}
              />
              {testResults[provider.key] && (
                <Label>
                  {testResults[provider.key]?.ok
                    ? '连接正常 · ' +
                      testResults[provider.key]?.latency_ms +
                      ' ms' +
                      (testResults[provider.key]?.message
                        ? ' · ' + testResults[provider.key]?.message
                        : '')
                    : '连接失败：' + testResults[provider.key]?.message}
                </Label>
              )}
            </View>
          ))}

          <View style={[s.card, { backgroundColor: c.card }]}>
            <Label bold>网络与缓存</Label>
            <Label>仅作用于外部请求</Label>
            <Label>HTTP 代理</Label>
            <Field
              value={form.proxy_url}
              autoCapitalize="none"
              autoCorrect={false}
              placeholder="留空则直连"
              onChangeText={(value) =>
                setForm((prev) => (prev ? { ...prev, proxy_url: value } : prev))
              }
            />
            <Label>请求超时（秒）</Label>
            <Field
              value={form.request_timeout_seconds}
              keyboardType="numeric"
              onChangeText={(value) =>
                setForm((prev) =>
                  prev ? { ...prev, request_timeout_seconds: value } : prev,
                )
              }
            />
            <Label>封面大小上限（MB）</Label>
            <Field
              value={form.image_max_mb}
              keyboardType="numeric"
              onChangeText={(value) =>
                setForm((prev) => (prev ? { ...prev, image_max_mb: value } : prev))
              }
            />
            <Label>搜索结果缓存（分钟）</Label>
            <Field
              value={form.cache_ttl_minutes}
              keyboardType="numeric"
              onChangeText={(value) =>
                setForm((prev) =>
                  prev ? { ...prev, cache_ttl_minutes: value } : prev,
                )
              }
            />
            <Label>
              保存时会限制在 1~120 秒、1~64 MB、0~1440 分钟。
            </Label>
          </View>

          <View style={[s.card, { backgroundColor: c.card }]}>
            <Label bold>生效情况</Label>
            <Label>配置来源：数据库</Label>
            <Label>生效方式：保存后新请求</Label>
            <Label>
              最近保存：{updatedAt ? formatDateTime(updatedAt) : '尚未保存'}
            </Label>
          </View>

          <Label>下拉页面可重新读取云端配置。</Label>
        </>
      )}
    </Page>
  )
}
