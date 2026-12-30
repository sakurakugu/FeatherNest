import Ionicons from '@expo/vector-icons/Ionicons'
import { useNavigation, useTheme } from '@react-navigation/native'
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import {
  ActivityIndicator,
  Alert,
  Clipboard,
  Dimensions,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  Text,
  View,
} from 'react-native'
import { Choices, confirm, Label, Pager, Sheet, useData, useService } from './parts'
import {
  createChannel,
  createToken,
  deleteChannel,
  deleteToken,
  getChannels,
  getFriendLinkChannels,
  getHistory,
  getHistoryDetail,
  getTokens,
  resendHistory,
  resetToken,
  saveFriendLinkChannels,
  testChannel,
  updateChannel,
  updateToken,
} from './push-admin/api'
import {
  CHANNEL_SORT_OPTIONS,
  CONFIG_EXAMPLES,
  CONTENT_TYPE_OPTIONS,
  EXTERNAL_PROVIDER_OPTIONS,
  HISTORY_PAGE_SIZE,
  HISTORY_STATUS_OPTIONS,
  PROVIDER_OPTIONS,
  SORT_ORDER_OPTIONS,
  TOKEN_SORT_OPTIONS,
} from './push-admin/constants'
import {
  buildChannelPayload,
  buildCurlExample,
  changeChannelProvider,
  channelName,
  contentTypeLabel,
  editChannelDraft,
  formatDateTime,
  historyStatusFilter,
  historyTotalPages,
  internalTokenRow,
  lastUsedLabel,
  newChannelDraft,
  newTokenDraft,
  providerLabel,
  pruneIds,
  recordOutcomes,
  recordStatus,
  recordStatusLabel,
  sendEndpoint,
  tokenDraftFromRow,
  toTokenRow,
  validateFriendLinkDraft,
  validateTokenDraft,
  visibleChannels,
  visibleTokenRows,
} from './push-admin/helpers'
import { PhonePushSettings } from './push-admin/PhonePushSettings'
import type {
  ChannelDraft,
  ChannelSortField,
  ExternalPushProvider,
  PushChannel,
  PushChannelCreatePayload,
  PushChannelUpdatePayload,
  PushContentType,
  PushProvider,
  PushRecord,
  PushRecordDetail,
  PushRecordStatus,
  PushTokenCreated,
  PushTokenPayload,
  PushTokenRow,
  TokenDraft,
  TokenSortField,
} from './push-admin/types'
import { SendModeSetting, StatusTag, ToggleChips } from './push-admin/widgets'
import {
  SettingsCard,
  SettingsHint,
  SettingsMultiSelect,
  SettingsPage,
  SettingsRow,
  SettingsSegmented,
  SettingsSelect,
  SettingsSwitchRow,
} from './settings/ui'
import { ToggleSwitch } from './ToggleSwitch'
import { Button, Field, styles as s } from './ui'

type Tab = 'channels' | 'tokens' | 'history'
type StatusFilter = 'all' | 'enabled' | 'disabled'

function historyTone(status: PushRecordStatus): 'success' | 'warning' | 'danger' | 'muted' {
  if (status === 'success') return 'success'
  if (status === 'partial' || status === 'unknown') return 'warning'
  if (status === 'failed') return 'danger'
  return 'muted'
}

function sortChoices(
  base: string[][],
  field: string,
  order: 'asc' | 'desc',
): string[][] {
  return base.map(([id, label]) => [
    id,
    id && field === id ? label + (order === 'asc' ? ' ↑' : ' ↓') : label,
  ])
}

/** 推送管理：渠道、调用令牌、推送记录与手机设备设置的 React Native 页面。 */
export function PushManage() {
  const { colors: c, dark } = useTheme()
  const mono = Platform.select({ android: 'monospace', ios: 'Courier', default: 'Courier' })
  const navigation = useNavigation()
  const { api, act, busy, session } = useService()
  const [tab, setTab] = useState<Tab>('channels')
  const [searchKeyword, setSearchKeyword] = useState('')
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all')
  const [platformFilter, setPlatformFilter] = useState<PushProvider[]>([])
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [filterAnchor, setFilterAnchor] = useState<{
    x: number
    y: number
    width: number
    height: number
  } | null>(null)
  const filterTriggerRef = useRef<React.ComponentRef<typeof Pressable> | null>(null)
  const [channelSort, setChannelSort] = useState<ChannelSortField | ''>('')
  const [channelSortOrder, setChannelSortOrder] = useState<'asc' | 'desc'>('desc')
  const [tokenSort, setTokenSort] = useState<TokenSortField | ''>('')
  const [tokenSortOrder, setTokenSortOrder] = useState<'asc' | 'desc'>('desc')
  const [channelDraft, setChannelDraft] = useState<ChannelDraft | null>(null)
  const [tokenDraft, setTokenDraft] = useState<TokenDraft | null>(null)
  const [friendLinkDraft, setFriendLinkDraft] = useState<TokenDraft | null>(null)
  const [phoneOpen, setPhoneOpen] = useState(false)
  const [sampleOpen, setSampleOpen] = useState(false)
  const [createdToken, setCreatedToken] = useState<PushTokenCreated | null>(null)
  const [testingId, setTestingId] = useState('')
  const [historyPage, setHistoryPage] = useState(1)
  const [historySearchInput, setHistorySearchInput] = useState('')
  const [historyKeyword, setHistoryKeyword] = useState('')
  const [historyStatus, setHistoryStatus] = useState<PushRecordStatus | 'all'>('all')
  const [historyDetail, setHistoryDetail] = useState<PushRecordDetail | null>(null)
  const [detailLoadingId, setDetailLoadingId] = useState('')
  const [resending, setResending] = useState(false)

  const mainSource = useData(async (api) => {
    const [channels, tokens, friendLink] = await Promise.all([
      getChannels(api),
      getTokens(api),
      getFriendLinkChannels(api),
    ])
    return { channels, tokens, friendLink }
  }, 'push-admin-main')
  const { data, loading, reload: mainReload } = mainSource

  const historySource = useData(
    (request) => getHistory(request, historyPage, HISTORY_PAGE_SIZE, historyKeyword),
    JSON.stringify([historyPage, historyKeyword]),
  )
  const { reload: historyReload } = historySource
  const historyData = historySource.data
  const historyLoading = historySource.loading

  useEffect(() => {
    if (!historyData) return
    const last = historyTotalPages(historyData.total)
    if (historyPage > last) setHistoryPage(last)
  }, [historyData, historyPage])

  const channels = data?.channels ?? []
  const tokens = data?.tokens ?? []
  const tokenRows: PushTokenRow[] = [
    ...(data?.friendLink ? [internalTokenRow(data.friendLink)] : []),
    ...tokens.map(toTokenRow),
  ]
  const statusCounts = {
    all: tab === 'channels' ? channels.length : tokenRows.length,
    enabled:
      tab === 'channels'
        ? channels.filter((channel) => channel.enabled).length
        : tokenRows.filter((row) => row.enabled).length,
    disabled:
      tab === 'channels'
        ? channels.filter((channel) => !channel.enabled).length
        : tokenRows.filter((row) => !row.enabled).length,
  }
  const filteredChannels = visibleChannels(
    channels,
    searchKeyword,
    platformFilter,
    statusFilter,
    channelSort,
    channelSortOrder,
  )
  const filteredTokens = visibleTokenRows(
    tokenRows,
    searchKeyword,
    statusFilter,
    tokenSort,
    tokenSortOrder,
  )
  const channelSortItems = sortChoices(CHANNEL_SORT_OPTIONS, channelSort, channelSortOrder)
  const tokenSortItems = sortChoices(TOKEN_SORT_OPTIONS, tokenSort, tokenSortOrder)
  const filterCount =
    (tab === 'channels' ? platformFilter.length : 0) + (statusFilter !== 'all' ? 1 : 0)
  const activeSource = tab === 'history' ? historySource : mainSource
  const activeLoading = tab === 'history' ? historyLoading : loading

  const historyRows = historyStatusFilter(historyData?.items ?? [], historyStatus)
  const historyTotal = historyData?.total ?? 0
  const historyPages = historyTotalPages(historyTotal)

  function copyText(text: string, message: string) {
    try {
      Clipboard.setString(text)
      Alert.alert(message)
    } catch {
      Alert.alert('复制失败', '请手动长按选择文本复制')
    }
  }

  function changeTab(value: string) {
    const next = value as Tab
    if (next === tab) return
    setTab(next)
    if (next === 'history') historyReload()
    setFiltersOpen(false)
  }

  const refreshActive = useCallback(() => {
    if (tab === 'history') historyReload()
    else mainReload()
  }, [tab, historyReload, mainReload])

  const refreshing = activeLoading || busy

  // 刷新按钮放在顶部标题栏右侧，样式与「手机使用」一致。
  useLayoutEffect(() => {
    navigation.setOptions({
      headerRight: () => (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={refreshing ? '刷新中' : '刷新'}
          disabled={refreshing}
          onPress={refreshActive}
          hitSlop={10}
          style={{ paddingHorizontal: 6, paddingVertical: 4, opacity: refreshing ? 0.6 : 1 }}
        >
          {refreshing ? (
            <ActivityIndicator size="small" color={c.text} />
          ) : (
            <Ionicons name="refresh-outline" size={22} color={c.text} />
          )}
        </Pressable>
      ),
    })
  }, [navigation, refreshing, refreshActive, c.text])

  function changeChannelSort(value: string) {
    const field = value as ChannelSortField | ''
    if (field !== channelSort) {
      setChannelSort(field)
      if (field) setChannelSortOrder('asc')
    } else if (field) {
      if (channelSortOrder === 'asc') setChannelSortOrder('desc')
      else {
        setChannelSort('')
        setChannelSortOrder('desc')
      }
    }
  }

  function changeTokenSort(value: string) {
    const field = value as TokenSortField | ''
    if (field !== tokenSort) {
      setTokenSort(field)
      if (field) setTokenSortOrder('asc')
    } else if (field) {
      if (tokenSortOrder === 'asc') setTokenSortOrder('desc')
      else {
        setTokenSort('')
        setTokenSortOrder('desc')
      }
    }
  }

  // 筛选面板呈悬浮下拉，锚定在筛选按钮下方，不占用列表位置。
  function toggleFilters() {
    if (filtersOpen) {
      setFiltersOpen(false)
      return
    }
    const node = filterTriggerRef.current
    if (!node) {
      setFiltersOpen(true)
      return
    }
    node.measureInWindow((x, y, width, height) => {
      setFilterAnchor({ x, y, width, height })
      setFiltersOpen(true)
    })
  }

  function openCreateChannel() {
    setChannelDraft(newChannelDraft('bark'))
  }

  function openEditChannel(channel: PushChannel) {
    if (channel.provider === 'phone') {
      setPhoneOpen(true)
      return
    }
    setChannelDraft(editChannelDraft(channel))
  }

  function saveChannel() {
    if (!channelDraft || busy) return
    const draft = channelDraft
    const result = buildChannelPayload(draft)
    if (result.problems.length) {
      Alert.alert('请检查渠道配置', result.problems.join('\n'))
      return
    }
    void act(async () => {
      if (draft.id) {
        const payload: PushChannelUpdatePayload = { name: result.name }
        if (result.config) payload.config = result.config
        await updateChannel(api, draft.id, payload)
      } else {
        const payload: PushChannelCreatePayload = {
          name: result.name,
          provider: draft.provider,
          config: result.config ?? {},
        }
        await createChannel(api, payload)
      }
      setChannelDraft(null)
      mainReload()
    })
  }

  function toggleChannel(channel: PushChannel) {
    void act(async () => {
      await updateChannel(api, channel.id, { enabled: !channel.enabled })
      mainReload()
    })
  }

  function testChannelAction(channel: PushChannel) {
    if (testingId) return
    void act(async () => {
      setTestingId(channel.id)
      try {
        const result = await testChannel(session, channel.id)
        if (result.success) {
          const detail =
            channel.provider === 'phone'
              ? '测试消息已发送，请在手机上查看'
              : channel.provider === 'resend'
                ? 'Resend 已受理测试邮件，请检查收件箱及 Resend 日志'
                : '测试消息已发送到「' + channel.name + '」'
          Alert.alert('测试成功', detail)
        } else {
          Alert.alert('推送测试失败', result.error || '推送测试失败')
        }
      } finally {
        setTestingId('')
      }
    })
  }

  function removeChannel(channel: PushChannel) {
    confirm(
      '删除推送渠道？',
      channel.name + '\n删除后不可恢复，引用它的调用令牌会自动移除该渠道。',
      () => {
        void act(async () => {
          await deleteChannel(api, channel.id)
          mainReload()
        })
      },
    )
  }

  function openCreateToken() {
    setTokenDraft(newTokenDraft())
  }

  function openEditToken(row: PushTokenRow) {
    setTokenDraft(tokenDraftFromRow(row))
  }

  function saveToken() {
    if (!tokenDraft || busy) return
    const draft = tokenDraft
    const problems = validateTokenDraft(draft)
    const original = draft.id ? tokenRows.find((row) => row.id === draft.id) : undefined
    const unchanged =
      original &&
      original.channel_ids.length === draft.channel_ids.length &&
      original.channel_ids.every((id) => draft.channel_ids.includes(id))
    if (!unchanged) {
      for (const id of draft.channel_ids) {
        const channel = channels.find((item) => item.id === id)
        if (!channel) problems.push('包含不存在的推送渠道')
        else if (!channel.enabled) problems.push('不能选择已停用的推送渠道：' + channel.name)
      }
    }
    if (problems.length) {
      Alert.alert('无法保存令牌', problems.join('\n'))
      return
    }
    const payload: PushTokenPayload = {
      name: draft.name.trim(),
      channel_ids: draft.channel_ids,
      default_channel_ids: draft.default_channel_ids,
      send_mode: draft.send_mode,
      default_content_type: draft.default_content_type,
    }
    void act(async () => {
      if (draft.id) {
        await updateToken(api, draft.id, payload)
        setTokenDraft(null)
        mainReload()
      } else {
        const created = await createToken(api, payload)
        setTokenDraft(null)
        setCreatedToken(created)
        mainReload()
      }
    })
  }

  function toggleToken(row: PushTokenRow) {
    void act(async () => {
      await updateToken(api, row.id, { enabled: !row.enabled })
      mainReload()
    })
  }

  function resetTokenAction(row: PushTokenRow) {
    confirm(
      '重置调用令牌？',
      '重置后，' + row.name + ' 当前使用的令牌将立即失效。新令牌只显示一次，确定继续吗？',
      () => {
        void act(async () => {
          const created = await resetToken(api, row.id)
          setCreatedToken(created)
          mainReload()
        })
      },
    )
  }

  function removeToken(row: PushTokenRow) {
    confirm(
      '撤销推送令牌？',
      row.name + '\n撤销后，使用该令牌的脚本将立即无法发送推送，且不可恢复。',
      () => {
        void act(async () => {
          await deleteToken(api, row.id)
          mainReload()
        })
      },
    )
  }

  function openFriendLink(row: PushTokenRow) {
    setFriendLinkDraft({
      id: row.id,
      name: row.name,
      channel_ids: row.channel_ids.filter((id) => channels.some((channel) => channel.id === id)),
      default_channel_ids: row.default_channel_ids.filter((id) =>
        channels.some((channel) => channel.id === id),
      ),
      send_mode: row.send_mode,
      default_content_type: 'text',
    })
  }

  function saveFriendLink() {
    if (!friendLinkDraft || busy) return
    const draft = friendLinkDraft
    const problems = validateFriendLinkDraft(draft)
    if (problems.length) {
      Alert.alert('无法保存友链推送渠道', problems.join('\n'))
      return
    }
    void act(async () => {
      await saveFriendLinkChannels(api, {
        send_mode: draft.send_mode,
        channel_ids: draft.channel_ids,
        default_channel_ids: draft.default_channel_ids,
      })
      setFriendLinkDraft(null)
      mainReload()
    })
  }

  function applyHistorySearch() {
    const word = historySearchInput.trim()
    if (word === historyKeyword) {
      if (historyPage !== 1) setHistoryPage(1)
      else historyReload()
    } else {
      setHistoryKeyword(word)
      setHistoryPage(1)
    }
  }

  function clearHistorySearch() {
    setHistorySearchInput('')
    setHistoryStatus('all')
    if (historyKeyword) setHistoryKeyword('')
    if (historyPage !== 1) setHistoryPage(1)
    else historyReload()
  }

  function openDetail(row: PushRecord) {
    if (detailLoadingId || busy) return
    void act(async () => {
      setDetailLoadingId(row.id)
      try {
        const detail = await getHistoryDetail(api, row.id)
        setHistoryDetail(detail)
      } finally {
        setDetailLoadingId('')
      }
    })
  }

  function resend() {
    const detail = historyDetail
    if (!detail || resending || busy) return
    const mode =
      detail.send_mode === 'parallel'
        ? '并发发送至全部原渠道'
        : '按原顺序发送，首个成功后停止'
    confirm('确认重新推送？', mode + '。已成功的渠道可能再次收到消息。', () => {
      void act(async () => {
        setResending(true)
        try {
          const response = await resendHistory(session, detail.id)
          const results = response.results
          const success = results.filter((item) => item.success).length
          if (!success) Alert.alert('重发失败', '请查看最新记录中的失败原因')
          else if (detail.send_mode === 'parallel' && success < results.length)
            Alert.alert('部分渠道重发失败')
          else Alert.alert('重新推送成功')
          setHistoryDetail(null)
          setHistoryPage(1)
          historyReload()
        } finally {
          setResending(false)
        }
      })
    })
  }

  function outcomeColor(tone: 'success' | 'danger' | 'warning' | 'muted') {
    if (tone === 'success') return c.primary
    if (tone === 'danger') return c.notification
    if (tone === 'warning') return dark ? '#fbbf24' : '#b45309'
    return c.text
  }

  function renderChannel(channel: PushChannel) {
    const phone = channel.provider === 'phone'
    return (
      <SettingsCard key={channel.id} padded={false}>
        <SettingsRow
          title={channel.name}
          description={providerLabel(channel.provider) + (phone ? ' · 内部渠道' : '')}
          right={
            <ToggleSwitch
              label={'启用渠道 ' + channel.name}
              value={channel.enabled}
              disabled={busy}
              onValueChange={() => toggleChannel(channel)}
            />
          }
          last
        />
        <View style={{ paddingHorizontal: 16, paddingTop: 8, paddingBottom: 2, gap: 2 }}>
          <Text selectable style={{ color: c.text, fontSize: 13, opacity: 0.6 }}>
            {'ID：' + channel.id}
          </Text>
          <Text style={{ color: c.text, fontSize: 13, opacity: 0.6 }}>
            {'创建于 ' +
              formatDateTime(channel.created_at) +
              (typeof channel.has_config === 'boolean'
                ? ' · ' + (channel.has_config ? '配置已保存' : '尚未保存配置')
                : '')}
          </Text>
        </View>
        <View
          style={{
            flexDirection: 'row',
            flexWrap: 'wrap',
            gap: 4,
            paddingHorizontal: 8,
            paddingTop: 2,
            paddingBottom: 4,
          }}
        >
          <Button
            plain
            label="复制 ID"
            onPress={() => copyText(channel.id, '渠道 ID 已复制')}
          />
          <Button
            plain
            label={testingId === channel.id ? '测试中…' : '发送测试'}
            disabled={busy || !!testingId}
            onPress={() => testChannelAction(channel)}
          />
          <Button
            plain
            label={phone ? '手机推送设置' : '编辑'}
            disabled={busy}
            onPress={() => openEditChannel(channel)}
          />
          {!phone ? (
            <Button
              plain
              label="删除"
              disabled={busy}
              onPress={() => removeChannel(channel)}
            />
          ) : null}
        </View>
      </SettingsCard>
    )
  }

  function renderToken(row: PushTokenRow) {
    const allowed = row.channel_ids.map((id) => channelName(id, channels)).join('、') || '未选择'
    const defaults =
      row.default_channel_ids
        .map((id, index) =>
          (row.send_mode === 'sequential' ? index + 1 + '. ' : '') + channelName(id, channels),
        )
        .join('、') || '未选择'
    const mode = row.send_mode === 'sequential' ? '顺序发送' : '并发发送'
    return (
      <SettingsCard key={row.id} padded={false}>
        <SettingsRow
          title={row.name + (row.internal ? ' · 内部' : '')}
          description={
            contentTypeLabel(row.default_content_type) +
            ' · ' +
            mode +
            (row.internal ? '' : ' · 最近调用 ' + lastUsedLabel(row.last_used_at))
          }
        />
        <SettingsRow title="允许渠道" description={allowed} last />
        <SettingsRow title="默认渠道" description={defaults} last />
        {row.internal ? (
          <SettingsRow
            title="友链汇总"
            description={row.default_channel_ids.length ? '已配置' : '未配置'}
            last
          />
        ) : (
          <SettingsSwitchRow
            title="启用令牌"
            value={row.enabled}
            disabled={busy}
            onValueChange={() => toggleToken(row)}
            last
          />
        )}
        <View
          style={{
            flexDirection: 'row',
            flexWrap: 'wrap',
            gap: 4,
            paddingHorizontal: 8,
            paddingBottom: 8,
          }}
        >
          {row.internal ? (
            <Button
              plain
              label="编辑友链汇总"
              disabled={busy}
              onPress={() => openFriendLink(row)}
            />
          ) : (
            <>
              <Button
                plain
                label="编辑"
                disabled={busy}
                onPress={() => openEditToken(row)}
              />
              <Button
                plain
                label="重置令牌"
                disabled={busy}
                onPress={() => resetTokenAction(row)}
              />
              <Button
                plain
                label="撤销"
                disabled={busy}
                onPress={() => removeToken(row)}
              />
            </>
          )}
        </View>
      </SettingsCard>
    )
  }

  function renderHistory(row: PushRecord) {
    const status = recordStatus(row)
    return (
      <SettingsCard key={row.id} padded={false}>
        <SettingsRow
          title={row.title}
          description={formatDateTime(row.created_at)}
          right={<StatusTag text={recordStatusLabel(status)} tone={historyTone(status)} />}
          last
        />
        <SettingsRow
          title="来源"
          description={(row.source || '—') + (row.token_name ? ' · 令牌 ' + row.token_name : '')}
          last
        />
        <SettingsRow
          title="渠道"
          description={
            (row.channels.map((channel) => channel.name || channel.id).join('、') || '—') +
            ' · ' +
            contentTypeLabel(row.content_type)
          }
          last
        />
        <SettingsRow
          title={detailLoadingId === row.id ? '读取中…' : '查看详情'}
          onPress={() => openDetail(row)}
          disabled={busy || !!detailLoadingId}
          last
        />
      </SettingsCard>
    )
  }

  const editingChannel = Boolean(channelDraft?.id)
  const editingToken = Boolean(tokenDraft?.id)
  const channelChoicesForToken = tokenDraft
    ? channels.map((channel) => [
        channel.id,
        channel.name + (channel.enabled ? '' : '（已停用）'),
      ])
    : []
  const tokenDisabledChannels = tokenDraft
    ? channels
        .filter((channel) => !channel.enabled && !tokenDraft.channel_ids.includes(channel.id))
        .map((channel) => channel.id)
    : []
  const defaultChannelChoices = tokenDraft
    ? channels
        .filter((channel) => tokenDraft.channel_ids.includes(channel.id))
        .map((channel) => [
          channel.id,
          channel.name + (channel.enabled ? '' : '（已停用）'),
        ])
    : []
  const tokenDefaultDisabled = tokenDraft
    ? channels
        .filter(
          (channel) =>
            tokenDraft.channel_ids.includes(channel.id) &&
            !channel.enabled &&
            !tokenDraft.default_channel_ids.includes(channel.id),
        )
        .map((channel) => channel.id)
    : []

  const friendChannelChoices = friendLinkDraft
    ? channels.map((channel) => [
        channel.id,
        channel.name + (channel.enabled ? '' : '（已停用）'),
      ])
    : []
  const friendDisabledChannels = friendLinkDraft
    ? channels
        .filter(
          (channel) =>
            !channel.enabled && !friendLinkDraft.channel_ids.includes(channel.id),
        )
        .map((channel) => channel.id)
    : []
  const friendDefaultChoices = friendLinkDraft
    ? channels
        .filter((channel) => friendLinkDraft.channel_ids.includes(channel.id))
        .map((channel) => [
          channel.id,
          channel.name + (channel.enabled ? '' : '（已停用）'),
        ])
    : []
  const friendDefaultDisabled = friendLinkDraft
    ? channels
        .filter(
          (channel) =>
            friendLinkDraft.channel_ids.includes(channel.id) &&
            !channel.enabled &&
            !friendLinkDraft.default_channel_ids.includes(channel.id),
        )
        .map((channel) => channel.id)
    : []

  const curlExample = buildCurlExample(session.base)
  const quickFilters = [
    ['all', '全部 ' + statusCounts.all],
    ['enabled', '启用 ' + statusCounts.enabled],
    ['disabled', '停用 ' + statusCounts.disabled],
  ]

  return (
    <>
      <SettingsPage source={activeSource}>
        {busy ? <SettingsHint>正在等待云端确认…</SettingsHint> : null}
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <SettingsSegmented
              items={[
                ['channels', '推送渠道'],
                ['tokens', '调用令牌'],
                ['history', '推送记录'],
              ]}
              value={tab}
              onChange={changeTab}
              accessibilityLabel="推送管理分类"
              equal
            />
          </View>
          <Button
            outline
            compact
            label="调用示例"
            onPress={() => setSampleOpen(true)}
          />
          {tab === 'channels' ? (
            <Button
              compact
              label="添加渠道"
              disabled={busy || loading}
              onPress={openCreateChannel}
            />
          ) : null}
          {tab === 'tokens' ? (
            <Button
              compact
              label="创建令牌"
              disabled={busy || loading || channels.length === 0}
              onPress={openCreateToken}
            />
          ) : null}
        </View>
        {tab !== 'history' ? (
          <View style={s.row}>
            <Field
              style={{ flex: 1 }}
              value={searchKeyword}
              onChangeText={setSearchKeyword}
              placeholder={tab === 'tokens' ? '搜索令牌名称' : '搜索渠道名称或 ID'}
              maxLength={200}
              returnKeyType="search"
            />
            <Pressable
              ref={filterTriggerRef}
              accessibilityRole="button"
              accessibilityLabel={
                '筛选' + (filterCount ? '（已选 ' + filterCount + ' 项）' : '')
              }
              accessibilityState={{ expanded: filtersOpen }}
              onPress={toggleFilters}
              style={{
                width: 46,
                height: 46,
                alignItems: 'center',
                justifyContent: 'center',
                borderRadius: 10,
                borderWidth: 1,
                borderColor: filtersOpen || filterCount ? c.primary : c.border,
                backgroundColor: c.card,
              }}
            >
              <Ionicons
                name="funnel-outline"
                size={20}
                color={filtersOpen || filterCount ? c.primary : c.text}
              />
              {filterCount ? (
                <View
                  style={{
                    position: 'absolute',
                    top: 4,
                    right: 4,
                    minWidth: 16,
                    height: 16,
                    paddingHorizontal: 3,
                    borderRadius: 8,
                    alignItems: 'center',
                    justifyContent: 'center',
                    backgroundColor: c.primary,
                  }}
                >
                  <Text
                    style={{
                      fontSize: 10,
                      fontWeight: '700',
                      color: c.background,
                    }}
                  >
                    {filterCount}
                  </Text>
                </View>
              ) : null}
            </Pressable>
          </View>
        ) : null}
        <Modal
          transparent
          visible={filtersOpen && tab !== 'history'}
          animationType="fade"
          statusBarTranslucent
          onRequestClose={() => setFiltersOpen(false)}
        >
          <View style={{ flex: 1 }}>
            <Pressable
              accessibilityLabel="关闭筛选"
              onPress={() => setFiltersOpen(false)}
              style={{
                position: 'absolute',
                left: 0,
                top: 0,
                right: 0,
                bottom: 0,
                backgroundColor: 'transparent',
              }}
            />
            {filterAnchor &&
              (() => {
                const window = Dimensions.get('window')
                const width = Math.min(Math.max(filterAnchor.width, 300), window.width - 16)
                const left = Math.max(8, Math.min(window.width - width - 8, filterAnchor.x))
                const top = filterAnchor.y + filterAnchor.height + 4
                const maxHeight = Math.max(160, window.height - top - 16)
                return (
                  <View
                    style={{
                      position: 'absolute',
                      left,
                      top,
                      width,
                      maxWidth: '92%',
                      maxHeight,
                      borderWidth: 1,
                      borderColor: c.border,
                      borderRadius: 10,
                      overflow: 'hidden',
                      backgroundColor: c.card,
                      elevation: 10,
                      shadowColor: '#000',
                      shadowOpacity: 0.22,
                      shadowRadius: 8,
                      shadowOffset: { width: 0, height: 3 },
                    }}
                  >
                    <ScrollView
                      keyboardShouldPersistTaps="handled"
                      contentContainerStyle={{ padding: 12, gap: 10 }}
                    >
                      <Label bold>状态</Label>
                      <SettingsSegmented
                        accessibilityLabel="状态筛选"
                        items={quickFilters}
                        value={statusFilter}
                        onChange={(value) => setStatusFilter(value as StatusFilter)}
                        equal
                      />
                      {tab === 'channels' ? (
                        <>
                          <Label bold>推送平台（可多选）</Label>
                          <ToggleChips
                            items={PROVIDER_OPTIONS}
                            values={platformFilter}
                            onChange={(next) => setPlatformFilter(next as PushProvider[])}
                          />
                        </>
                      ) : null}
                      <Label bold>排序</Label>
                      <Choices
                        items={tab === 'channels' ? channelSortItems : tokenSortItems}
                        value={tab === 'channels' ? channelSort : tokenSort}
                        onChange={tab === 'channels' ? changeChannelSort : changeTokenSort}
                      />
                      {(tab === 'channels' ? channelSort : tokenSort) ? (
                        <>
                          <Label bold>排序方向</Label>
                          <SettingsSegmented
                            accessibilityLabel="排序方向"
                            items={SORT_ORDER_OPTIONS}
                            value={tab === 'channels' ? channelSortOrder : tokenSortOrder}
                            onChange={(value) => {
                              if (tab === 'channels')
                                setChannelSortOrder(value === 'asc' ? 'asc' : 'desc')
                              else setTokenSortOrder(value === 'asc' ? 'asc' : 'desc')
                            }}
                            equal
                          />
                        </>
                      ) : null}
                      <Label>
                        点按已选排序字段可在升序、降序与取消之间切换；未选择时按云端默认顺序显示。
                      </Label>
                      {filterCount > 0 ? (
                        <Button
                          plain
                          label="清除筛选"
                          onPress={() => {
                            setPlatformFilter([])
                            setStatusFilter('all')
                          }}
                        />
                      ) : null}
                    </ScrollView>
                  </View>
                )
              })()}
          </View>
        </Modal>

        {tab === 'channels' ? (
          <>
            {loading && !data ? <Label>正在读取推送配置…</Label> : null}
            {data && filteredChannels.length === 0 ? (
              <Label>
                {channels.length
                  ? '当前筛选条件下没有渠道，可清除筛选或更换关键词。'
                  : '还没有推送渠道，点按「添加渠道」开始配置。'}
              </Label>
            ) : null}
            {filteredChannels.map(renderChannel)}
          </>
        ) : null}

        {tab === 'tokens' ? (
          <>
            {loading && !data ? <Label>正在读取推送令牌…</Label> : null}
            {data && filteredTokens.length === 0 ? (
              <Label>
                {tokens.length ? '当前分类下没有令牌。' : '还没有脚本调用令牌。'}
              </Label>
            ) : null}
            {filteredTokens.map(renderToken)}
          </>
        ) : null}

        {tab === 'history' ? (
          <>
            <Label>
              {historyData ? '近 7 天 · ' + historyTotal + ' 条记录' : '正在读取近 7 天的推送记录…'}
            </Label>
            <View style={s.row}>
              <Field
                style={{ flex: 1 }}
                value={historySearchInput}
                onChangeText={setHistorySearchInput}
                placeholder="搜索标题、正文或令牌名称"
                maxLength={200}
                returnKeyType="search"
                onSubmitEditing={applyHistorySearch}
              />
              <Button
                label={historyLoading ? '搜索中…' : '搜索'}
                disabled={historyLoading || busy}
                onPress={applyHistorySearch}
              />
            </View>
            {historySearchInput.trim() || historyKeyword ? (
              <Button plain label="清除搜索" onPress={clearHistorySearch} />
            ) : null}
            <Label bold>状态筛选（仅筛选当前页）</Label>
            <SettingsSelect
              accessibilityLabel="状态筛选"
              items={HISTORY_STATUS_OPTIONS}
              value={historyStatus}
              onChange={(value) => setHistoryStatus(value as PushRecordStatus | 'all')}
            />
            {historyLoading && !historyData ? <Label>正在读取推送记录…</Label> : null}
            {historyData && historyRows.length === 0 ? (
              <Label>
                {historyStatus !== 'all'
                  ? '当前页没有符合状态筛选的记录，可翻页或改为全部状态。'
                  : historyKeyword
                    ? '没有匹配的推送记录'
                    : '近 7 天暂无推送记录'}
              </Label>
            ) : null}
            {historyRows.map(renderHistory)}
            <Pager page={historyPage} total={historyPages} set={setHistoryPage} />
            {historyData && historyRows.length > 0 ? (
              <Label>{'已显示第 ' + historyPage + ' / ' + historyPages + ' 页，共 ' + historyTotal + ' 条'}</Label>
            ) : null}
          </>
        ) : null}
      </SettingsPage>

      {channelDraft ? (
        <Sheet
          title={editingChannel ? '编辑推送渠道' : '添加推送渠道'}
          busy={busy}
          action={{
            label: busy ? '保存中…' : '保存',
            onPress: saveChannel,
            disabled: busy,
          }}
          close={() => setChannelDraft(null)}
        >
          <Label bold>渠道名称（必填）</Label>
          <Field
            value={channelDraft.name}
            onChangeText={(name) => setChannelDraft({ ...channelDraft, name })}
            maxLength={100}
            placeholder="例如：微信推送"
            editable={!busy}
          />
          {editingChannel ? (
            <Label>{'推送平台：' + providerLabel(channelDraft.provider) + '（创建后不可修改）'}</Label>
          ) : (
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 12,
              }}
            >
              <Label bold>推送平台</Label>
              <View style={{ minWidth: 160 }}>
                <SettingsSelect
                  accessibilityLabel="推送平台"
                  items={EXTERNAL_PROVIDER_OPTIONS}
                  value={channelDraft.provider}
                  onChange={(value) =>
                    setChannelDraft(
                      changeChannelProvider(channelDraft, value as ExternalPushProvider),
                    )
                  }
                  disabled={busy}
                />
              </View>
            </View>
          )}

          {channelDraft.provider === 'resend' ? (
            <>
              <Label bold>{'Resend API Key' + (editingChannel ? '（留空保留现有密钥）' : '（必填）')}</Label>
              <Field
                value={channelDraft.apiKey}
                onChangeText={(apiKey) => setChannelDraft({ ...channelDraft, apiKey })}
                secureTextEntry
                autoCapitalize="none"
                autoCorrect={false}
                placeholder={editingChannel ? '留空保留现有密钥' : 're_ 开头的发送密钥'}
                editable={!busy}
              />
              <Label bold>发件地址</Label>
              <Field
                value={channelDraft.fromAddress}
                onChangeText={(fromAddress) =>
                  setChannelDraft({ ...channelDraft, fromAddress })
                }
                placeholder={
                  editingChannel
                    ? '留空保留现有发件地址'
                    : 'FeatherNest <noreply@sakurakugu.com>'
                }
                autoCapitalize="none"
                autoCorrect={false}
                editable={!busy}
              />
              <Label bold>收件地址</Label>
              <Field
                value={channelDraft.to}
                onChangeText={(to) => setChannelDraft({ ...channelDraft, to })}
                placeholder={
                  editingChannel
                    ? '留空保留现有收件地址'
                    : '多个邮箱用英文逗号分隔，最多 50 个'
                }
                autoCapitalize="none"
                autoCorrect={false}
                editable={!busy}
              />
              <Label>回复地址</Label>
              <Field
                value={channelDraft.replyTo}
                onChangeText={(replyTo) => setChannelDraft({ ...channelDraft, replyTo })}
                placeholder={
                  editingChannel
                    ? '留空保留现有回复地址'
                    : '可选，填写已通过 Cloudflare 转发的收信地址'
                }
                autoCapitalize="none"
                autoCorrect={false}
                editable={!busy}
              />
              <Label>
                发件域名须在 Resend 验证。配置加密保存且不回显，编辑时仅更新填写的项目。收信继续使用 Cloudflare
                转发。多个收件人可能互相看到地址，需要隔离时请分别创建渠道。
              </Label>
            </>
          ) : null}

          {channelDraft.provider === 'wxpusher' ? (
            <>
              <Label bold>{'AppToken' + (editingChannel ? '（留空保留现有令牌）' : '（必填）')}</Label>
              <Field
                value={channelDraft.appToken}
                onChangeText={(appToken) => setChannelDraft({ ...channelDraft, appToken })}
                secureTextEntry
                autoCapitalize="none"
                autoCorrect={false}
                placeholder="WXPusher 应用令牌"
                editable={!busy}
              />
              <Label>UID</Label>
              <Field
                value={channelDraft.uids}
                onChangeText={(uids) => setChannelDraft({ ...channelDraft, uids })}
                placeholder={
                  editingChannel ? '填写以更新 UID；留空保留现有值' : 'UID_xxx,UID_yyy'
                }
                autoCapitalize="none"
                autoCorrect={false}
                editable={!busy}
              />
              <Label>主题 ID</Label>
              <Field
                value={channelDraft.topicIds}
                onChangeText={(topicIds) => setChannelDraft({ ...channelDraft, topicIds })}
                placeholder={
                  editingChannel
                    ? '填写以更新主题 ID；留空保留现有值'
                    : '多个 ID 用英文逗号分隔，例如 123,456'
                }
                autoCapitalize="none"
                autoCorrect={false}
                editable={!busy}
              />
              <Label>
                UID 和主题 ID 至少配置一种；每次最多 2000 个 UID 或 5 个主题 ID。编辑时仅更新填写的项目，留空保留原配置。
              </Label>
            </>
          ) : null}

          {channelDraft.provider !== 'resend' && channelDraft.provider !== 'wxpusher' ? (
            <>
              <Label bold>
                {editingChannel ? '替换配置（留空保留现有密钥）' : '平台配置（JSON 字符串键值）'}
              </Label>
              <Field
                value={channelDraft.configText}
                onChangeText={(configText) => setChannelDraft({ ...channelDraft, configText })}
                placeholder={CONFIG_EXAMPLES[channelDraft.provider]}
                autoCapitalize="none"
                autoCorrect={false}
                multiline
                editable={!busy}
                style={{ minHeight: 170, textAlignVertical: 'top', fontFamily: mono }}
              />
              <Button
                plain
                label="填入配置示例"
                disabled={busy}
                onPress={() =>
                  setChannelDraft({
                    ...channelDraft,
                    configText: CONFIG_EXAMPLES[channelDraft.provider],
                  })
                }
              />
            </>
          ) : null}

          <Label>编辑时仅更新填写的项目。</Label>
        </Sheet>
      ) : null}

      {tokenDraft ? (
        <Sheet
          title={editingToken ? '编辑调用令牌' : '创建调用令牌'}
          busy={busy}
          action={{
            label: busy ? '保存中…' : '保存',
            onPress: saveToken,
            disabled: busy,
          }}
          close={() => setTokenDraft(null)}
        >
          <Label bold>令牌名称（必填）</Label>
          <Field
            value={tokenDraft.name}
            onChangeText={(name) => setTokenDraft({ ...tokenDraft, name })}
            maxLength={100}
            placeholder="例如：备份脚本"
            editable={!busy}
          />
          <Label bold>允许渠道（必选，可多选）</Label>
          <SettingsMultiSelect
            accessibilityLabel="允许渠道"
            items={channelChoicesForToken}
            values={tokenDraft.channel_ids}
            disabled={busy}
            disabledValues={tokenDisabledChannels}
            placeholder="选择令牌可以使用的渠道"
            onChange={(channel_ids) =>
              setTokenDraft({
                ...tokenDraft,
                channel_ids,
                default_channel_ids: pruneIds(tokenDraft.default_channel_ids, channel_ids),
              })
            }
          />
          <Label bold>默认渠道（必选，只能从允许渠道中选择）</Label>
          {defaultChannelChoices.length ? (
            <SettingsMultiSelect
              accessibilityLabel="默认渠道"
              items={defaultChannelChoices}
              values={tokenDraft.default_channel_ids}
              disabled={busy}
              disabledValues={tokenDefaultDisabled}
              placeholder="从允许渠道中选择默认发送渠道"
              onChange={(default_channel_ids) =>
                setTokenDraft({ ...tokenDraft, default_channel_ids })
              }
            />
          ) : (
            <Label>请先选择允许渠道。</Label>
          )}
          <Label bold>发送模式</Label>
          <SendModeSetting
            mode={tokenDraft.send_mode}
            onChangeMode={(send_mode) => setTokenDraft({ ...tokenDraft, send_mode })}
            order={tokenDraft.default_channel_ids}
            onChangeOrder={(default_channel_ids) =>
              setTokenDraft({ ...tokenDraft, default_channel_ids })
            }
            channels={channels}
            disabled={busy}
          />
          <Label bold>默认文本类型（必选）</Label>
          <SettingsSegmented
            accessibilityLabel="默认文本类型"
            items={CONTENT_TYPE_OPTIONS}
            value={tokenDraft.default_content_type}
            onChange={(value) =>
              setTokenDraft({ ...tokenDraft, default_content_type: value as PushContentType })
            }
            disabled={busy}
            equal
          />
          <Label>
            调用方未指定渠道时使用默认渠道。传入 channel_ids 时按数组顺序使用指定的允许渠道。编辑后现有令牌继续有效。
          </Label>
          <Label>令牌只在创建或重置时显示一次。</Label>
        </Sheet>
      ) : null}

      {friendLinkDraft ? (
        <Sheet
          title="编辑友链每日汇总"
          busy={busy}
          action={{
            label: busy ? '保存中…' : '保存',
            onPress: saveFriendLink,
            disabled: busy,
          }}
          close={() => setFriendLinkDraft(null)}
        >
          <Label>令牌名称：友链每日汇总（内部令牌）</Label>
          <Label bold>允许渠道</Label>
          <SettingsMultiSelect
            accessibilityLabel="允许渠道"
            items={friendChannelChoices}
            values={friendLinkDraft.channel_ids}
            disabled={busy}
            disabledValues={friendDisabledChannels}
            placeholder="选择允许渠道"
            onChange={(channel_ids) =>
              setFriendLinkDraft({
                ...friendLinkDraft,
                channel_ids,
                default_channel_ids: pruneIds(friendLinkDraft.default_channel_ids, channel_ids),
              })
            }
          />
          <Label bold>默认渠道</Label>
          {friendDefaultChoices.length ? (
            <SettingsMultiSelect
              accessibilityLabel="默认渠道"
              items={friendDefaultChoices}
              values={friendLinkDraft.default_channel_ids}
              disabled={busy}
              disabledValues={friendDefaultDisabled}
              placeholder="从允许渠道中选择默认渠道"
              onChange={(default_channel_ids) =>
                setFriendLinkDraft({ ...friendLinkDraft, default_channel_ids })
              }
            />
          ) : (
            <Label>未选择允许渠道。</Label>
          )}
          <Label bold>发送模式</Label>
          <SendModeSetting
            mode={friendLinkDraft.send_mode}
            onChangeMode={(send_mode) => setFriendLinkDraft({ ...friendLinkDraft, send_mode })}
            order={friendLinkDraft.default_channel_ids}
            onChangeOrder={(default_channel_ids) =>
              setFriendLinkDraft({ ...friendLinkDraft, default_channel_ids })
            }
            channels={channels}
            disabled={busy}
          />
          <Label>默认文本类型：纯文本</Label>
          <Label>
            未选默认渠道时不发送。待补发消息沿用生成时的模式，仅尝试仍在默认列表中的可用渠道。
          </Label>
          <Label>每天 21 点汇总，失败后次日补发。</Label>
        </Sheet>
      ) : null}

      {phoneOpen ? (
        <PhonePushSettings close={() => setPhoneOpen(false)} onSaved={mainReload} />
      ) : null}

      {sampleOpen ? (
        <Sheet title="调用示例" busy={false} close={() => setSampleOpen(false)}>
          <Text selectable style={{ color: c.text, fontFamily: mono, fontSize: 13 }}>
            {'POST ' + sendEndpoint(session.base)}
          </Text>
          <Label>需要将“推送令牌”填入 Authorization Bearer。</Label>
          <Label>
            不传 channel_ids 时使用默认渠道，传入时按数组顺序选择允许渠道。并发模式同时发送，顺序模式在首个成功后停止。results
            只包含已尝试的渠道。content_type 可选 text（纯文本）、markdown、html，不传时使用令牌的默认文本类型。
          </Label>
          <Label>
            例如："channel_ids": ["渠道ID"], "content_type": "markdown"。WXPusher、PushPlus
            支持三种类型；企业微信、钉钉支持 Markdown；Bark、飞书按纯文本发送，HTML 在不支持的渠道转换为纯文本。
          </Label>
          <View style={[s.card, { backgroundColor: c.card }]}>
            <Text selectable style={{ color: c.text, fontFamily: mono, fontSize: 12, lineHeight: 20 }}>
              {curlExample}
            </Text>
          </View>
          <Button
            label="复制 cURL 示例"
            onPress={() => copyText(curlExample, 'cURL 示例已复制')}
          />
          <Label>需要推送令牌</Label>
        </Sheet>
      ) : null}

      {createdToken ? (
        <Sheet title="新令牌" busy={false} close={() => setCreatedToken(null)}>
          <Label>令牌只显示这一次，请立即复制并保存到脚本的密钥管理中。</Label>
          <View style={[s.card, { backgroundColor: c.card }]}>
            <Text selectable style={{ color: c.text, fontFamily: mono, fontSize: 13 }}>
              {createdToken.token}
            </Text>
          </View>
          <Button
            label="复制令牌"
            onPress={() => copyText(createdToken.token, '令牌已复制')}
          />
          <Label>关闭后将无法再次查看。</Label>
          <Button plain label="完成" onPress={() => setCreatedToken(null)} />
        </Sheet>
      ) : null}

      {historyDetail ? (
        <Sheet title="推送详情" busy={busy} close={() => setHistoryDetail(null)}>
          <Text selectable style={{ color: c.text, fontSize: 18, fontWeight: '600' }}>
            {historyDetail.title}
          </Text>
          <Label>
            {formatDateTime(historyDetail.created_at) +
              ' · ' +
              (historyDetail.source || '—') +
              ' · ' +
              contentTypeLabel(historyDetail.content_type)}
          </Label>
          {historyDetail.token_id ? (
            <Label>
              {'令牌 ' +
                (historyDetail.token_name || '—') +
                '（' +
                historyDetail.token_id +
                '）'}
            </Label>
          ) : null}
          {historyDetail.resend_of ? (
            <Text selectable style={[s.small, { color: c.text }]}>
              {'原记录 ' + historyDetail.resend_of}
            </Text>
          ) : null}
          <View style={[s.card, { backgroundColor: c.card }]}>
            <Text selectable style={{ color: c.text, lineHeight: 22 }}>
              {historyDetail.content || '（无正文）'}
            </Text>
          </View>
          <Label bold>
            {historyDetail.send_mode === 'parallel' ? '并发发送' : '顺序发送'}
          </Label>
          <Label>
            {'发送结果 · ' + recordStatusLabel(recordStatus(historyDetail))}
          </Label>
          {recordOutcomes(historyDetail).map((outcome) => (
            <View
              key={outcome.channel_id}
              style={[s.row, { justifyContent: 'space-between', alignItems: 'flex-start' }]}
            >
              <Text style={{ color: c.text, flexShrink: 1 }}>{outcome.name}</Text>
              <Text style={{ color: outcomeColor(outcome.tone), flexShrink: 1 }}>
                {outcome.text}
              </Text>
            </View>
          ))}
          {recordOutcomes(historyDetail).length === 0 ? <Label>没有渠道结果。</Label> : null}
          <Button
            label={resending ? '重新推送中…' : '重新推送'}
            disabled={busy || (!historyDetail.finished_at && !historyDetail.interrupted)}
            onPress={resend}
          />
          <Label>重新推送会再次发送给原渠道；已成功的渠道可能再次收到消息。</Label>
        </Sheet>
      ) : null}
    </>
  )
}

export default PushManage
