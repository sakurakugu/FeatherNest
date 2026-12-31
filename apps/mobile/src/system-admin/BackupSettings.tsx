import { useTheme } from '@react-navigation/native'
import { useCallback, useContext, useEffect, useRef, useState } from 'react'
import { Alert, Pressable, Text, View } from 'react-native'
import { Unauthorized } from '../cloud'
import { Access, Sheet, confirm, useService } from '../parts'
import {
  SettingsFieldRow,
  SettingsHint,
  SettingsPage,
  SettingsRow,
  SettingsSection,
  SettingsSegmented,
  SettingsSelect,
} from '../settings/ui'
import { Button, Field } from '../ui'
import {
  BACKUP_TARGET_ITEMS,
  R2_JURISDICTION_ITEMS,
  backupStatusLabel,
  formatBackupSize,
  r2DraftFromSummary,
  r2PayloadFromDraft,
  validateR2Draft,
} from './backup'
import { formatDateTime } from './format'
import type { BackupRecord, BackupTarget, R2Config, R2Jurisdiction, R2Summary } from './types'

/** 后台数据备份：选择保存位置、配置 R2、查看历史并管理记录。 */
export function BackupSettings() {
  const { colors: c, dark } = useTheme()
  const { api, act, busy, signedIn } = useService()
  const access = useContext(Access)
  const [records, setRecords] = useState<BackupRecord[] | null>(null)
  const [config, setConfig] = useState<R2Summary | null>(null)
  const [target, setTarget] = useState<BackupTarget>('local')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [configOpen, setConfigOpen] = useState(false)
  const [r2Draft, setR2Draft] = useState<R2Config | null>(null)
  const alive = useRef(true)

  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
    }
  }, [])

  const load = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true)
      try {
        const [nextRecords, nextConfig] = await Promise.all([
          api<BackupRecord[]>('/system/backups'),
          api<R2Summary | null>('/system/backups/r2'),
        ])
        if (!alive.current) return
        setRecords(Array.isArray(nextRecords) ? nextRecords : [])
        setConfig(nextConfig)
        setError('')
      } catch (err) {
        if (!alive.current) return
        if (err instanceof Unauthorized) {
          if (signedIn) access?.expired()
          else setError('登录后查看')
        } else {
          setError(err instanceof Error ? err.message : '读取失败')
        }
      } finally {
        if (alive.current && !silent) setLoading(false)
      }
    },
    [api, signedIn, access],
  )

  useEffect(() => {
    void load()
  }, [load])

  // 有备份任务进行中时定时静默刷新，关闭页面后任务仍由服务端继续执行。
  useEffect(() => {
    if (!records?.some((item) => item.status === 'running')) return
    const timer = setTimeout(() => void load(true), 2000)
    return () => clearTimeout(timer)
  }, [records, load])

  const running = records?.find((item) => item.status === 'running')
  const needConfig = target === 'r2' && !config?.has_secret

  function openConfig() {
    setR2Draft(r2DraftFromSummary(config))
    setConfigOpen(true)
  }

  function startBackup() {
    if (loading || busy || running) return
    if (needConfig) {
      openConfig()
      return
    }
    void act(async () => {
      const task = await api<BackupRecord>('/system/backups', 'POST', { target })
      setRecords((previous) => [task, ...(previous ?? []).filter((item) => item.id !== task.id)])
    })
  }

  function saveR2() {
    if (!r2Draft || busy) return
    const problems = validateR2Draft(r2Draft, !!config?.has_secret)
    if (problems.length) {
      Alert.alert(
        '无法保存 R2 配置',
        problems.length === 1
          ? problems[0]
          : problems[0] + '\n另有 ' + (problems.length - 1) + ' 项问题，请检查后重试。',
      )
      return
    }
    void act(async () => {
      await api('/system/backups/r2', 'PUT', r2PayloadFromDraft(r2Draft))
      const next = await api<R2Summary | null>('/system/backups/r2')
      setConfig(next)
      setConfigOpen(false)
      setR2Draft(null)
      Alert.alert('已保存 R2 配置')
    })
  }

  function clearR2() {
    confirm('清除 R2 配置？', '云端已上传的备份文件将保留，仅删除服务器保存的连接信息。', () => {
      void act(async () => {
        await api('/system/backups/r2', 'DELETE')
        setConfig(null)
        setTarget('local')
        setConfigOpen(false)
        setR2Draft(null)
        Alert.alert('已清除 R2 配置')
      })
    })
  }

  function removeRecord(item: BackupRecord) {
    const hasLocalFile = item.target === 'local' && item.status === 'success'
    const detail = hasLocalFile
      ? '将永久删除服务器上的这份备份和对应记录，确定继续？'
      : '仅移除这条历史记录，已上传的 R2 文件将保留。确定继续？'
    confirm('删除备份记录？', detail, () => {
      void act(async () => {
        await api('/system/backups/' + item.id, 'DELETE')
        setRecords((previous) => (previous ?? []).filter((row) => row.id !== item.id))
      })
    })
  }

  function changeR2Draft(patch: Partial<R2Config>) {
    setR2Draft((previous) => (previous ? { ...previous, ...patch } : previous))
  }

  const busyOrRunning = busy || !!running

  return (
    <SettingsPage source={{ loading, error, reload: () => void load() }}>
      <SettingsSection title="保存位置" padded={false}>
        <SettingsRow
          title="备份目标"
          description="服务器本地可下载到电脑，R2 会上传到独立的私有存储桶"
          rightOnTitle
          right={
            <SettingsSegmented
              accessibilityLabel="备份目标"
              items={BACKUP_TARGET_ITEMS}
              value={target}
              onChange={(value) => setTarget(value as BackupTarget)}
              disabled={busyOrRunning}
            />
          }
        />
        <SettingsRow
          title="Cloudflare R2 设置"
          icon="cloud-outline"
          description={
            config?.has_secret
              ? config.bucket + '/' + config.prefix
              : '首次使用需设置私有存储桶和访问密钥'
          }
          right={
            <Text style={{ color: config?.has_secret ? c.primary : c.text, fontSize: 13, opacity: config?.has_secret ? 1 : 0.5 }}>
              {config?.has_secret ? '已配置' : '未配置'}
            </Text>
          }
          onPress={openConfig}
          disabled={busyOrRunning}
          last
        />
      </SettingsSection>

      <Button
        label={
          busy
            ? '处理中…'
            : running
              ? '备份中…'
              : needConfig
                ? '配置 R2'
                : '立即备份'
        }
        disabled={busy || loading || !!running}
        onPress={startBackup}
      />

      <SettingsSection
        title="备份历史"
        padded={false}
        right={
          <Text style={{ color: c.text, fontSize: 13, opacity: 0.55 }}>
            {'共 ' + (records?.length ?? 0) + ' 条'}
          </Text>
        }
      >
        {!records && loading ? (
          <SettingsRow title="正在读取备份记录…" last />
        ) : records && records.length ? (
          records.map((item, index) => {
            const hasLocalFile = item.target === 'local' && item.status === 'success'
            const statusLabel = backupStatusLabel(item.status)
            const detail =
              item.message === statusLabel || item.message === '正在准备备份' ? '' : item.message
            const summary = [formatBackupSize(item.size), item.object_count + ' 个对象']
              .filter(Boolean)
              .join(' · ')
            const statusColor =
              item.status === 'failed' ? c.notification : item.status === 'success' ? c.primary : c.text
            return (
              <View
                key={item.id}
                style={{
                  paddingHorizontal: 16,
                  paddingTop: 13,
                  paddingBottom: 12,
                  gap: 5,
                  // 与保存位置内设置行之间的分割线保持一致，最后一条不画底边。
                  borderBottomWidth: index === records.length - 1 ? 0 : 1,
                  borderBottomColor: dark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.07)',
                }}
              >
                <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 10 }}>
                  <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                    <Text style={{ color: c.text, fontSize: 16, fontWeight: '600' }}>
                      {formatDateTime(item.started_at)}
                    </Text>
                    <Text style={{ color: c.text, fontSize: 13, lineHeight: 19, opacity: 0.6 }}>
                      {item.target === 'local' ? '服务器本地' : 'Cloudflare R2'}
                    </Text>
                  </View>
                  <Text style={{ color: statusColor, fontSize: 13, lineHeight: 19, fontWeight: '600', opacity: item.status === 'running' ? 0.75 : 1 }}>
                    {statusLabel}
                  </Text>
                </View>
                {item.status === 'success' ? (
                  <Text numberOfLines={1} style={{ color: c.text, fontSize: 12, lineHeight: 18, opacity: 0.5 }}>
                    {summary}
                  </Text>
                ) : item.status === 'running' ? (
                  detail ? (
                    <Text numberOfLines={1} style={{ color: c.text, fontSize: 12, lineHeight: 18, opacity: 0.6 }}>
                      {detail}
                    </Text>
                  ) : (
                    <View style={{ height: 18 }} />
                  )
                ) : (
                  <Text numberOfLines={1} style={{ color: c.notification, fontSize: 12, lineHeight: 18 }}>
                    {detail || statusLabel}
                  </Text>
                )}
                {item.status === 'success' ? (
                  item.location ? (
                    <Text numberOfLines={1} style={{ color: c.text, fontSize: 12, lineHeight: 18, opacity: 0.5 }}>
                      {item.location}
                    </Text>
                  ) : (
                    <View style={{ height: 18 }} />
                  )
                ) : item.status === 'running' ? (
                  <Text numberOfLines={1} style={{ color: c.text, fontSize: 12, lineHeight: 18, opacity: 0.5 }}>
                    已打包 {item.object_count} 个对象
                  </Text>
                ) : (
                  <View style={{ height: 18 }} />
                )}
                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 14, height: 20 }}>
                  {item.status === 'running' ? (
                    <Text numberOfLines={1} style={{ color: c.text, fontSize: 12, lineHeight: 18, opacity: 0.45 }}>
                      离开页面后任务仍会继续
                    </Text>
                  ) : (
                    <>
                      {hasLocalFile ? (
                        <Text numberOfLines={1} style={{ color: c.text, fontSize: 12, lineHeight: 18, opacity: 0.45 }}>
                          本地文件请在电脑端下载
                        </Text>
                      ) : null}
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={'删除备份记录 ' + formatDateTime(item.started_at)}
                        disabled={busy}
                        onPress={() => removeRecord(item)}
                        hitSlop={8}
                        style={{ opacity: busy ? 0.4 : 1 }}
                      >
                        <Text style={{ color: c.notification, fontSize: 14, lineHeight: 20, fontWeight: '600' }}>
                          {hasLocalFile ? '删除' : '移除记录'}
                        </Text>
                      </Pressable>
                    </>
                  )}
                </View>
              </View>
            )
          })
        ) : (
          <SettingsRow title="暂无备份" description="选择保存位置后点击「立即备份」" last />
        )}
      </SettingsSection>

      {configOpen ? (
        <Sheet
          title="Cloudflare R2 设置"
          busy={busy}
          action={{
            label: busy ? '保存中…' : '保存',
            onPress: saveR2,
            disabled: busy,
          }}
          close={() => {
            if (busy) return
            setConfigOpen(false)
            setR2Draft(null)
          }}
        >
          {r2Draft ? (
            <>
              <View style={{ marginHorizontal: -18, marginTop: -8, backgroundColor: c.card }}>
                <SettingsFieldRow title="账户 ID">
                  <Field
                    accessibilityLabel="Cloudflare 账户 ID"
                    autoCapitalize="none"
                    autoCorrect={false}
                    editable={!busy}
                    maxLength={32}
                    placeholder="Cloudflare 账户的 32 位 ID"
                    value={r2Draft.account_id}
                    onChangeText={(value) => changeR2Draft({ account_id: value })}
                  />
                </SettingsFieldRow>
                <SettingsFieldRow title="存储桶所在辖区">
                  <SettingsSelect
                    accessibilityLabel="存储桶所在辖区"
                    items={R2_JURISDICTION_ITEMS}
                    value={r2Draft.jurisdiction}
                    onChange={(value) => changeR2Draft({ jurisdiction: value as R2Jurisdiction })}
                    disabled={busy}
                  />
                </SettingsFieldRow>
                <SettingsFieldRow title="私有存储桶名称">
                  <Field
                    accessibilityLabel="私有存储桶名称"
                    autoCapitalize="none"
                    autoCorrect={false}
                    editable={!busy}
                    maxLength={63}
                    placeholder="使用独立的备份桶"
                    value={r2Draft.bucket}
                    onChangeText={(value) => changeR2Draft({ bucket: value })}
                  />
                </SettingsFieldRow>
                <SettingsFieldRow title="对象前缀">
                  <Field
                    accessibilityLabel="对象前缀"
                    autoCapitalize="none"
                    autoCorrect={false}
                    editable={!busy}
                    maxLength={180}
                    placeholder="留空保存到桶根目录"
                    value={r2Draft.prefix}
                    onChangeText={(value) => changeR2Draft({ prefix: value })}
                  />
                </SettingsFieldRow>
                <SettingsFieldRow title="访问密钥 ID（Access Key ID）">
                  <Field
                    accessibilityLabel="访问密钥 ID"
                    autoCapitalize="none"
                    autoCorrect={false}
                    editable={!busy}
                    maxLength={96}
                    value={r2Draft.access_key_id}
                    onChangeText={(value) => changeR2Draft({ access_key_id: value })}
                  />
                </SettingsFieldRow>
                <SettingsFieldRow
                  title="秘密密钥（Secret Access Key）"
                  description={config?.has_secret ? '已保存密钥，留空沿用' : undefined}
                  last
                >
                  <Field
                    accessibilityLabel="秘密密钥"
                    autoCapitalize="none"
                    autoCorrect={false}
                    secureTextEntry
                    editable={!busy}
                    maxLength={96}
                    placeholder={config?.has_secret ? '留空保留现有密钥' : '请填写 R2 秘密密钥'}
                    value={r2Draft.secret_access_key}
                    onChangeText={(value) => changeR2Draft({ secret_access_key: value })}
                  />
                </SettingsFieldRow>
              </View>

              {config ? (
                <Button
                  plain
                  danger
                  label="清除配置"
                  disabled={busy}
                  onPress={clearR2}
                />
              ) : null}
            </>
          ) : (
            <SettingsHint>正在读取 R2 配置…</SettingsHint>
          )}
        </Sheet>
      ) : null}
    </SettingsPage>
  )
}
