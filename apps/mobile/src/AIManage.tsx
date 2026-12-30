import React, { useEffect, useRef, useState } from 'react'
import { Alert, Clipboard, Linking, Platform, Text, View } from 'react-native'
import { useTheme } from '@react-navigation/native'
import { Unauthorized } from './cloud'
import { Button, Field, styles as s } from './ui'
import { SearchFilterRow, SearchInput } from './searchFilter'
import { Card, Choices, Label, Page, Pager, Sheet, confirm, useData, useService } from './parts'
import { ToggleSwitch } from './ToggleSwitch'
import { SettingsSegmented, SettingsSelect } from './settings/ui'
import { ErrorNote, Metrics, MultiChoices } from './ai-admin/widgets'
import {
  MCP_CLIENT_OPTIONS,
  MCP_IMPORT_APP_OPTIONS,
  MCP_MAGPIE_AGENT_OPTIONS,
  MCP_SCOPE_OPTIONS,
  PROTOCOL_OPTIONS,
  SORT_OPTIONS,
  SORT_ORDER_OPTIONS,
  SOURCE_OPTIONS,
  STATUS_OPTIONS,
  TOOL_SCOPE_OPTIONS,
  buildConfigPayload,
  draftFromConfig,
  errorText,
  filterLogs,
  formatDateTime,
  formatNumber,
  mcpCCSwitchDeepLink,
  mcpCodexConfig,
  mcpConfigJson,
  mcpEndpoint,
  mcpMagpieCommand,
  mcpMagpieUpdateCommand,
  mcpTokenPayload,
  modelWarning,
  protocolLabel,
  reasoningLevels,
  sourceLabel,
  statusLabel,
} from './ai-admin/model'
import type {
  AICallLog,
  AICallLogListResponse,
  AIConfig,
  AIConfigDraft,
  AILogSortField,
  AIModel,
  AISettings,
  AITestResponse,
  AIToolModule,
  MCPClient,
  MCPScope,
  MCPTokenCreateResponse,
  MCPTokenInfo,
} from './ai-admin/types'

type AdminTab = 'config' | 'logs' | 'mcp'
type ModelList = { baseUrl: string; items: AIModel[] }

const TABS: string[][] = [
  ['config', '模型配置'],
  ['logs', '调用日志'],
  ['mcp', 'MCP 接入'],
]
const STATUS_FILTERS: string[][] = [['', '全部状态'], ...STATUS_OPTIONS]
const SOURCE_FILTERS: string[][] = [['', '全部来源'], ...SOURCE_OPTIONS]
const LOG_PAGE_SIZE = 20

export function AIManage() {
  const { colors: c } = useTheme()
  // useService 统一处理 api、act 与会话失效；useData 内部同样复用该服务。
  const { api, act, busy, session } = useService()
  const [tab, setTab] = useState<AdminTab>('config')

  const configSource = useData(async (client) => {
    const [settingsResult, modulesResult] = await Promise.allSettled([
      client<AISettings>('/ai/settings'),
      client<AIToolModule[]>('/ai/tool-modules'),
    ])
    if (settingsResult.status === 'rejected') throw settingsResult.reason
    return {
      settings: settingsResult.value,
      modules: modulesResult.status === 'fulfilled' ? modulesResult.value : [],
      modulesError:
        modulesResult.status === 'rejected'
          ? errorText(modulesResult.reason, '工具模块加载失败')
          : '',
    }
  }, 'ai-admin-config')
  const {
    data: configData,
    loading: configLoading,
    error: configError,
    reload: reloadConfig,
  } = configSource

  const [settings, setSettings] = useState<AISettings | null>(null)
  const [draft, setDraft] = useState<AIConfigDraft | null>(null)
  const [snapshot, setSnapshot] = useState('')
  const [secretInput, setSecretInput] = useState('')
  const [clearSecret, setClearSecret] = useState(false)
  const [saving, setSaving] = useState(false)
  const [models, setModels] = useState<ModelList | null>(null)
  const [modelsLoading, setModelsLoading] = useState(false)
  const [modelsError, setModelsError] = useState('')
  const [modelPickerOpen, setModelPickerOpen] = useState(false)
  const [modelQuery, setModelQuery] = useState('')
  const [advancedOpen, setAdvancedOpen] = useState(false)
  const [testMessage, setTestMessage] = useState('请只回复一句话，确认模型连接正常。')
  const [testUseTools, setTestUseTools] = useState(false)
  const [testing, setTesting] = useState(false)
  const [testResult, setTestResult] = useState<AITestResponse | null>(null)
  const [testError, setTestError] = useState('')

  const [logPage, setLogPage] = useState(1)
  const [logStatus, setLogStatus] = useState('')
  const [logSource, setLogSource] = useState('')
  const [logSortField, setLogSortField] = useState<AILogSortField>('created_at')
  const [logSortOrder, setLogSortOrder] = useState<'asc' | 'desc'>('desc')
  const [logKeywordInput, setLogKeywordInput] = useState('')
  const [logKeyword, setLogKeyword] = useState('')
  const [logDetail, setLogDetail] = useState<AICallLog | null>(null)

  const logParams = [
    'page=' + logPage,
    'page_size=' + LOG_PAGE_SIZE,
    'sort_by=' + logSortField,
    'sort_order=' + logSortOrder,
  ]
  if (logStatus) logParams.push('status=' + encodeURIComponent(logStatus))
  if (logSource) logParams.push('source=' + encodeURIComponent(logSource))
  const logsKey = JSON.stringify([
    logPage,
    LOG_PAGE_SIZE,
    logSortField,
    logSortOrder,
    logStatus,
    logSource,
  ])
  const logsSource = useData(
    (client) => client<AICallLogListResponse>('/ai/logs?' + logParams.join('&')),
    logsKey,
  )
  const { data: logsData, loading: logsLoading, error: logsError } = logsSource

  const [mcpDeviceName, setMcpDeviceName] = useState('本机 MCP')
  const [mcpScope, setMcpScope] = useState<MCPScope>('mcp_readonly')
  const [mcpModules, setMcpModules] = useState<string[]>([])
  const [mcpClient, setMcpClient] = useState<MCPClient>('magpie')
  const [mcpMagpieAgents, setMcpMagpieAgents] = useState<string[]>(['codex'])
  const [mcpImportApps, setMcpImportApps] = useState<string[]>(['codex'])
  const [mcpTokenLoading, setMcpTokenLoading] = useState(false)
  const [mcpTokenError, setMcpTokenError] = useState('')
  const [mcpTokenResult, setMcpTokenResult] = useState<MCPTokenCreateResponse | null>(null)
  const [mcpTokens, setMcpTokens] = useState<MCPTokenInfo[]>([])
  const [mcpTokensLoading, setMcpTokensLoading] = useState(false)
  const [mcpRevokingId, setMcpRevokingId] = useState('')

  const draftRef = useRef<AIConfigDraft | null>(null)
  draftRef.current = draft

  useEffect(() => {
    if (!configData) return
    applySettings(configData.settings)
  }, [configData])

  useEffect(() => {
    if (!logsData) return
    if (logsData.pages > 0 && logPage > logsData.pages) setLogPage(logsData.pages)
  }, [logsData, logPage])

  useEffect(() => {
    if (tab === 'mcp') void loadMcpTokens()
  }, [tab])

  const toolModules = configData?.modules ?? []
  const modulesError = configData?.modulesError ?? ''
  const configReady = !!configData && !!draft
  const activeModels = draft && models && models.baseUrl === draft.base_url ? models.items : []
  const selectedModel = draft ? activeModels.find((item) => item.id === draft.model) : undefined
  const levels = reasoningLevels(selectedModel)
  const warning = draft ? modelWarning(draft, selectedModel) : ''
  const dirty =
    !!draft && (JSON.stringify(draft) !== snapshot || secretInput.length > 0 || clearSecret)

  const logItems = logsData?.items ?? []
  const visibleLogs = filterLogs(logItems, logKeyword)
  const logPages = Math.max(1, logsData?.pages ?? 1)
  const logFilterCount =
    (logStatus ? 1 : 0) +
    (logSource ? 1 : 0) +
    (logSortField !== 'created_at' ? 1 : 0) +
    (logSortOrder !== 'desc' ? 1 : 0)

  const modelQueryText = modelQuery.trim().toLowerCase()
  const modelOptions = activeModels.filter(
    (model) =>
      !modelQueryText ||
      model.id.toLowerCase().includes(modelQueryText) ||
      model.name.toLowerCase().includes(modelQueryText),
  )

  const mcpUrl = mcpEndpoint(session.base)
  const mcpToken = mcpTokenResult?.token ?? null
  const mcpJson = mcpConfigJson(mcpUrl, mcpToken)
  const mcpCodex = mcpCodexConfig(mcpUrl, mcpToken)
  const mcpMagpieAdd = mcpMagpieCommand(mcpUrl, mcpToken, mcpMagpieAgents)
  const mcpMagpieUpdate = mcpMagpieUpdateCommand(mcpToken)
  const ccSwitchLink = mcpCCSwitchDeepLink(mcpUrl, mcpToken, mcpImportApps)

  const pageSource =
    tab === 'logs'
      ? { loading: logsLoading, error: logsError, reload: logsSource.reload }
      : { loading: configLoading, error: configError, reload: reloadSettings }

  function applySettings(next: AISettings) {
    const nextDraft = draftFromConfig(next)
    setSettings(next)
    setDraft(nextDraft)
    setSnapshot(JSON.stringify(nextDraft))
    setSecretInput('')
    setClearSecret(false)
  }

  /** 清空本地草稿后再重新读取，避免把上一会话或上一版本的配置短暂展示出来。 */
  function reloadSettingsNow() {
    setSettings(null)
    setDraft(null)
    setSnapshot('')
    setSecretInput('')
    setClearSecret(false)
    setModels(null)
    setModelsError('')
    setModelPickerOpen(false)
    setTestResult(null)
    setTestError('')
    reloadConfig()
  }

  function reloadSettings() {
    if (busy) return
    if (dirty) confirm('重新加载配置？', '当前未保存的修改将丢失。', reloadSettingsNow)
    else reloadSettingsNow()
  }

  function saveSettings() {
    if (!draft) return
    const current = draft
    const secret = secretInput
    const clear = clearSecret
    void act(async () => {
      setSaving(true)
      try {
        const payload = buildConfigPayload(current, secret, clear)
        const saved = await api<AISettings>('/ai/settings', 'PUT', payload)
        applySettings(saved)
        Alert.alert('已保存', 'AI 配置已保存')
      } finally {
        setSaving(false)
      }
    })
  }

  function discoverModels() {
    if (!draft) return
    const current = draft
    const requestedBase = current.base_url
    const secret = secretInput
    const clear = clearSecret
    void act(async () => {
      setModelsLoading(true)
      setModelsError('')
      try {
        const payload = buildConfigPayload(current, secret, clear)
        const body: { base_url: string; secret?: string } = { base_url: payload.base_url }
        if (payload.secret !== undefined) body.secret = payload.secret
        const items = await api<AIModel[]>('/ai/models', 'POST', body)
        if (draftRef.current?.base_url !== requestedBase) return
        setModels({ baseUrl: requestedBase, items })
        Alert.alert('已获取模型', '共 ' + items.length + ' 个模型')
      } catch (error) {
        if (error instanceof Unauthorized) throw error
        setModelsError(errorText(error, '模型列表获取失败'))
      } finally {
        setModelsLoading(false)
      }
    })
  }

  function runTest() {
    if (!draft) return
    if (!testMessage.trim()) {
      setTestError('请输入测试消息')
      return
    }
    const current = draft
    const secret = secretInput
    const clear = clearSecret
    const message = testMessage.trim()
    const useTools = testUseTools && current.tool_scope !== 'off'
    void act(async () => {
      setTesting(true)
      setTestResult(null)
      setTestError('')
      try {
        const payload = buildConfigPayload(current, secret, clear)
        const result = await api<AITestResponse>('/ai/test', 'POST', {
          message,
          config: payload,
          use_tools: useTools,
        })
        setTestResult(result)
      } catch (error) {
        if (error instanceof Unauthorized) throw error
        setTestError(errorText(error, 'AI 测试失败'))
      } finally {
        setTesting(false)
        logsSource.reload()
      }
    })
  }

  async function loadMcpTokens() {
    void act(async () => {
      setMcpTokensLoading(true)
      try {
        const list = await api<MCPTokenInfo[]>('/auth/mcp/token', 'GET')
        setMcpTokens(Array.isArray(list) ? list : [])
      } catch (error) {
        if (error instanceof Unauthorized) throw error
        setMcpTokenError(errorText(error, 'MCP 令牌列表加载失败'))
      } finally {
        setMcpTokensLoading(false)
      }
    })
  }

  function generateMcpToken() {
    if (!mcpDeviceName.trim()) {
      setMcpTokenError('请输入设备名称')
      return
    }
    const deviceName = mcpDeviceName
    const scope = mcpScope
    const modules = mcpModules
    void act(async () => {
      setMcpTokenLoading(true)
      setMcpTokenError('')
      try {
        const result = await api<MCPTokenCreateResponse>(
          '/auth/mcp/token',
          'POST',
          mcpTokenPayload(deviceName, scope, modules, Platform.OS, 'mobile'),
        )
        setMcpTokenResult(result)
        const list = await api<MCPTokenInfo[]>('/auth/mcp/token', 'GET')
        setMcpTokens(Array.isArray(list) ? list : [])
      } catch (error) {
        if (error instanceof Unauthorized) throw error
        setMcpTokenError(errorText(error, 'MCP 令牌生成失败'))
      } finally {
        setMcpTokenLoading(false)
      }
    })
  }

  function revokeMcpToken(item: MCPTokenInfo) {
    confirm('吊销 MCP 令牌？', `吊销后「${item.name}」将无法继续访问。`, () => {
      void act(async () => {
        setMcpRevokingId(item.id)
        try {
          await api('/auth/mcp/token/' + item.id, 'DELETE')
          if (mcpTokenResult?.credential.id === item.id) setMcpTokenResult(null)
          const list = await api<MCPTokenInfo[]>('/auth/mcp/token', 'GET')
          setMcpTokens(Array.isArray(list) ? list : [])
          Alert.alert('MCP 令牌已吊销')
        } catch (error) {
          if (error instanceof Unauthorized) throw error
          Alert.alert('吊销失败', errorText(error, 'MCP 令牌吊销失败'))
        } finally {
          setMcpRevokingId('')
        }
      })
    })
  }

  function copyText(text: string, message: string) {
    try {
      Clipboard.setString(text)
      Alert.alert(message)
    } catch {
      Alert.alert('复制失败', '请手动长按选择文本')
    }
  }

  function openCCSwitch(url: string) {
    void Linking.openURL(url).catch(() =>
      Alert.alert('无法打开 CC Switch', '请确认已安装 CC Switch，或复制导入链接后手动导入。'),
    )
  }

  function changeLogPage(next: number) {
    setLogPage(Math.max(1, next))
  }

  return (
    <Page source={pageSource}>
      {tab === 'logs' ? (
          <SearchFilterRow
            filter={{
              count: logFilterCount,
              children: (
                <>
                  <Label bold>状态筛选</Label>
                  <Choices
                    items={STATUS_FILTERS}
                    value={logStatus}
                    onChange={(value) => {
                      setLogStatus(value)
                      setLogPage(1)
                    }}
                  />
                  <Label bold>来源筛选</Label>
                  <Choices
                    items={SOURCE_FILTERS}
                    value={logSource}
                    onChange={(value) => {
                      setLogSource(value)
                      setLogPage(1)
                    }}
                  />
                  <Label bold>排序字段</Label>
                  <Choices
                    items={SORT_OPTIONS}
                    value={logSortField}
                    onChange={(value) => {
                      setLogSortField(value as AILogSortField)
                      setLogPage(1)
                    }}
                  />
                  <Choices
                    items={SORT_ORDER_OPTIONS}
                    value={logSortOrder}
                    onChange={(value) => {
                      setLogSortOrder(value as 'asc' | 'desc')
                      setLogPage(1)
                    }}
                  />
                </>
              ),
            }}
          >
            <SearchInput
                accessibilityLabel="搜索当前页调用日志"
                value={logKeywordInput}
                placeholder="模型、来源、状态或错误信息"
                autoCapitalize="none"
                autoCorrect={false}
                maxLength={100}
                onChangeText={setLogKeywordInput}
              
            onSubmit={() => setLogKeyword(logKeywordInput.trim())}
          />
          </SearchFilterRow>
      ) : null}
      <Label>
        {settings?.updated_at
          ? '更新于 ' + formatDateTime(settings.updated_at)
          : '配置模型连接、工具权限与 MCP 接入'}
      </Label>

      <View style={[s.row, { flexWrap: 'wrap' }]}>
        <View style={{ flex: 1, minWidth: 140 }}>
          <Button
            plain
            label={configLoading ? '正在重新加载…' : '重新加载配置'}
            disabled={configLoading || busy}
            onPress={reloadSettings}
          />
        </View>
        <View style={{ flex: 1, minWidth: 140 }}>
          <Button
            label={saving ? '正在保存…' : '保存配置'}
            disabled={configLoading || !!configError || busy || testing || !dirty}
            onPress={saveSettings}
          />
        </View>
      </View>
      {!!settings && <Label>{dirty ? '有未保存的修改' : '已保存'}</Label>}

      <SettingsSegmented
        accessibilityLabel="AI 管理分类"
        items={TABS}
        value={tab}
        onChange={(value) => setTab(value as AdminTab)}
        equal
      />

      {tab === 'config' && (
        <>
          {configLoading && <Label>正在加载 AI 配置…</Label>}
          {!configReady && !configLoading && !configError && <Label>正在读取 AI 配置…</Label>}
          {!!configError && <Button plain label="重试加载配置" onPress={reloadSettings} />}

          {configReady && draft && (
            <>
              <View style={[s.card, { backgroundColor: c.card }]}>
                <View style={[s.row, { justifyContent: 'space-between' }]}>
                  <Label bold>模型连接</Label>
                  <View style={s.row}>
                    <Label>启用 AI</Label>
                    <ToggleSwitch
                      label="启用 AI"
                      value={draft.enabled}
                      onValueChange={(enabled) => setDraft({ ...draft, enabled })}
                    />
                  </View>
                </View>

                <Label>接口协议</Label>
                <SettingsSelect
                  accessibilityLabel="接口协议"
                  items={PROTOCOL_OPTIONS}
                  value={draft.api_format}
                  onChange={(value) =>
                    setDraft({ ...draft, api_format: value as AIConfig['api_format'] })
                  }
                />

                <Label>接口根地址</Label>
                <Field
                  accessibilityLabel="接口根地址"
                  value={draft.base_url}
                  placeholder="http://127.0.0.1:3425/v1"
                  autoCapitalize="none"
                  autoCorrect={false}
                  keyboardType="url"
                  maxLength={1000}
                  onChangeText={(base_url) => {
                    setDraft({ ...draft, base_url })
                    if (base_url !== draft.base_url) setModels(null)
                  }}
                />
                <Label>
                  {'填写含 /v1 的根地址，请求会追加 ' +
                    (draft.api_format === 'responses' ? '/responses' : '/chat/completions') +
                    '。'}
                </Label>

                <Label>API 密钥</Label>
                <Field
                  accessibilityLabel="API 密钥"
                  value={secretInput}
                  placeholder={
                    settings?.has_secret ? '已保存密钥，留空沿用' : '可选，本地免认证服务可留空'
                  }
                  secureTextEntry
                  autoCapitalize="none"
                  autoCorrect={false}
                  autoComplete="new-password"
                  editable={!clearSecret}
                  maxLength={10000}
                  onChangeText={setSecretInput}
                />
                <Label>
                  {settings?.has_secret
                    ? '密钥更新于 ' + formatDateTime(settings.secret_updated_at)
                    : '当前未保存密钥'}
                </Label>
                {settings?.has_secret && (
                  <View style={[s.row, { justifyContent: 'space-between' }]}>
                    <Label>清除已保存密钥</Label>
                    <ToggleSwitch
                      label="清除已保存密钥"
                      value={clearSecret}
                      onValueChange={setClearSecret}
                    />
                  </View>
                )}
                {clearSecret && <Label>保存后将清除已保存的密钥。</Label>}

                <Label>模型</Label>
                <Field
                  accessibilityLabel="模型 ID"
                  value={draft.model}
                  placeholder="获取模型列表或输入模型 ID"
                  autoCapitalize="none"
                  autoCorrect={false}
                  maxLength={200}
                  onChangeText={(model) => setDraft({ ...draft, model })}
                />
                <View style={[s.row, { flexWrap: 'wrap' }]}>
                  <View style={{ flex: 1, minWidth: 130 }}>
                    <Button
                      plain
                      label={modelsLoading ? '正在获取模型…' : '获取模型'}
                      disabled={busy || configLoading}
                      onPress={discoverModels}
                    />
                  </View>
                  <View style={{ flex: 1, minWidth: 130 }}>
                    <Button
                      plain
                      label={
                        activeModels.length > 0
                          ? '选择模型（' + activeModels.length + '）'
                          : '选择模型'
                      }
                      disabled={!activeModels.length || busy}
                      onPress={() => {
                        setModelQuery('')
                        setModelPickerOpen(true)
                      }}
                    />
                  </View>
                </View>
                {!!modelsError && <ErrorNote>{modelsError}</ErrorNote>}
                {!!selectedModel && (
                  <Label>
                    {'上下文 ' +
                      formatNumber(selectedModel.context_window) +
                      ' · 最大输出 ' +
                      formatNumber(selectedModel.max_output_tokens) +
                      ' tokens'}
                  </Label>
                )}
                {!!warning && <ErrorNote>{warning}</ErrorNote>}
                {models && models.baseUrl === draft.base_url && models.items.length === 0 && (
                  <Label>没有获取到模型，可以直接填写模型 ID。</Label>
                )}

                <Label>系统提示词</Label>
                <Field
                  accessibilityLabel="系统提示词"
                  value={draft.system_prompt}
                  multiline
                  textAlignVertical="top"
                  maxLength={20000}
                  style={{ minHeight: 140 }}
                  onChangeText={(system_prompt) => setDraft({ ...draft, system_prompt })}
                />
              </View>

              <View style={[s.card, { backgroundColor: c.card }]}>
                <Label bold>推理与工具</Label>

                <Label>推理等级</Label>
                <SettingsSelect
                  accessibilityLabel="推理等级"
                  items={[['', '模型默认'], ...levels.map((level) => [level, level])]}
                  value={draft.reasoning_effort}
                  onChange={(value) => setDraft({ ...draft, reasoning_effort: value })}
                />
                <Field
                  accessibilityLabel="自定义推理等级"
                  value={draft.reasoning_effort}
                  placeholder="也可填写自定义等级，留空为模型默认"
                  autoCapitalize="none"
                  autoCorrect={false}
                  maxLength={32}
                  onChangeText={(reasoning_effort) => setDraft({ ...draft, reasoning_effort })}
                />

                <Label>内置 MCP 工具权限</Label>
                <SettingsSelect
                  accessibilityLabel="内置 MCP 工具权限"
                  items={TOOL_SCOPE_OPTIONS}
                  value={draft.tool_scope}
                  onChange={(value) =>
                    setDraft({ ...draft, tool_scope: value as AIConfig['tool_scope'] })
                  }
                />
                <Label>控制聊天模型可调用的栖羽工具，读写权限允许修改和删除数据。</Label>

                {draft.tool_scope !== 'off' && (
                  <>
                    <Label>启用工具模块</Label>
                    {toolModules.length > 0 ? (
                      <MultiChoices
                        items={toolModules.map((item) => [item.id, item.name])}
                        value={draft.tool_modules ?? []}
                        onChange={(ids) =>
                          setDraft({
                            ...draft,
                            tool_modules: ids.length ? ids : null,
                          })
                        }
                      />
                    ) : (
                      <Label>暂无可选工具模块</Label>
                    )}
                    {!!modulesError && <ErrorNote>{modulesError}</ErrorNote>}
                    <Label>
                      留空启用全部模块；只选部分时仅向模型下发所选模块的工具，减少上下文占用。
                    </Label>
                  </>
                )}

                <Button
                  plain
                  label={advancedOpen ? '收起高级设置' : '展开高级设置'}
                  onPress={() => setAdvancedOpen((value) => !value)}
                />
                {advancedOpen && (
                  <>
                    <Label>最大输出 tokens</Label>
                    <Field
                      accessibilityLabel="最大输出 tokens"
                      value={draft.max_output_tokens}
                      placeholder="模型默认"
                      keyboardType="number-pad"
                      maxLength={7}
                      onChangeText={(max_output_tokens) =>
                        setDraft({ ...draft, max_output_tokens })
                      }
                    />
                    <Label>留空由模型服务决定，包含推理消耗。长文生成可按需填写。</Label>

                    {draft.tool_scope !== 'off' && (
                      <>
                        <Label>工具调用轮数</Label>
                        <Field
                          accessibilityLabel="工具调用轮数"
                          value={draft.max_tool_rounds}
                          keyboardType="number-pad"
                          maxLength={2}
                          onChangeText={(max_tool_rounds) =>
                            setDraft({ ...draft, max_tool_rounds })
                          }
                        />
                        <Label>建议 8 轮，一轮可调用多个工具，达到上限后再生成最终回复。</Label>
                      </>
                    )}

                    <Label>总超时（秒）</Label>
                    <Field
                      accessibilityLabel="总超时秒数"
                      value={draft.timeout_seconds}
                      keyboardType="decimal-pad"
                      maxLength={6}
                      onChangeText={(timeout_seconds) => setDraft({ ...draft, timeout_seconds })}
                    />
                    <Label>覆盖模型生成和全部工具调用，建议 300 秒。</Label>
                  </>
                )}
              </View>

              <View style={[s.card, { backgroundColor: c.card }]}>
                <View style={[s.row, { justifyContent: 'space-between' }]}>
                  <Label bold>连接测试</Label>
                  <Label>使用当前表单配置</Label>
                </View>
                <Label>测试当前表单草稿，可直接验证工具调用。</Label>
                <Field
                  accessibilityLabel="测试消息"
                  value={testMessage}
                  multiline
                  textAlignVertical="top"
                  maxLength={4000}
                  editable={!testing}
                  style={{ minHeight: 80 }}
                  onChangeText={setTestMessage}
                />
                <View style={[s.row, { justifyContent: 'space-between' }]}>
                  <Label>启用工具测试</Label>
                  <ToggleSwitch
                    label="启用工具测试"
                    value={testUseTools}
                    disabled={testing || draft.tool_scope === 'off'}
                    onValueChange={setTestUseTools}
                  />
                </View>
                {testUseTools && draft.tool_scope === 'full' && (
                  <ErrorNote>本次测试可修改数据</ErrorNote>
                )}
                <Button
                  label={testing ? '正在测试…' : '发送测试'}
                  disabled={
                    configLoading || !!configError || !draft.model.trim() || busy || testing
                  }
                  onPress={runTest}
                />
                {!!testError && <ErrorNote>{testError}</ErrorNote>}
                {!!testResult && (
                  <>
                    {!['completed', 'stop'].includes(testResult.finish_reason) && (
                      <ErrorNote>{'响应提前结束 · ' + testResult.finish_reason}</ErrorNote>
                    )}
                    <Metrics
                      items={[
                        ['总耗时', testResult.duration_ms + ' ms'],
                        ['首字耗时', (testResult.first_token_ms ?? '—') + ' ms'],
                        [
                          '输入 / 输出',
                          formatNumber(testResult.prompt_tokens) +
                            ' / ' +
                            formatNumber(testResult.completion_tokens),
                        ],
                        [
                          '缓存 / 推理',
                          formatNumber(testResult.cached_tokens) +
                            ' / ' +
                            formatNumber(testResult.reasoning_tokens),
                        ],
                        ['工具调用', String(testResult.tool_calls)],
                        ['结束原因', testResult.finish_reason],
                      ]}
                    />
                    <Text selectable style={[s.small, { color: c.text }]}>
                      {testResult.content}
                    </Text>
                  </>
                )}
              </View>
            </>
          )}
        </>
      )}

      {tab === 'logs' && (
        <>
          {!!logKeyword && (
            <Button
              plain
              label="清空搜索"
              onPress={() => {
                setLogKeywordInput('')
                setLogKeyword('')
              }}
            />
          )}
          <Label>搜索仅筛选当前页已加载的记录；状态、来源筛选与排序由云端执行。</Label>
          <Label bold>调用日志</Label>
          {!!logsData && (
            <Label>
              {'共 ' +
                logsData.total +
                ' 条调用记录 · 第 ' +
                logPage +
                ' / ' +
                logPages +
                ' 页' +
                (logKeyword ? ' · 当前页匹配 ' + visibleLogs.length + ' 条' : '')}
            </Label>
          )}
          {logsLoading && <Label>正在加载调用日志…</Label>}
          {!logsLoading && !!logsData && logItems.length === 0 && <Label>暂无调用记录</Label>}
          {!logsLoading && !!logsData && logItems.length > 0 && visibleLogs.length === 0 && (
            <Label>{'当前页没有匹配“' + logKeyword + '”的记录'}</Label>
          )}

          {visibleLogs.map((log) => (
            <Card key={log.id} open={() => setLogDetail(log)}>
              <View style={[s.row, { justifyContent: 'space-between' }]}>
                <Label bold>{statusLabel(log.status)}</Label>
                <Label>{formatDateTime(log.created_at)}</Label>
              </View>
              <Label>{log.model || '未记录模型'}</Label>
              <Label>{sourceLabel(log.source) + ' · ' + protocolLabel(log.api_format)}</Label>
              <Label>
                {'耗时 ' +
                  log.duration_ms +
                  ' ms · 首字 ' +
                  (log.first_token_ms ?? '—') +
                  ' ms · 总 ' +
                  formatNumber(log.total_tokens) +
                  ' tokens'}
              </Label>
              {!!log.error_message && (
                <Text numberOfLines={2} style={[s.small, { color: c.notification }]}>
                  {(log.error_type ? log.error_type + ' · ' : '') + log.error_message}
                </Text>
              )}
            </Card>
          ))}

          {!!logsData && <Pager page={logPage} total={logPages} set={changeLogPage} />}
        </>
      )}

      {tab === 'mcp' && (
        <>
          <View style={[s.card, { backgroundColor: c.card }]}>
            <View style={[s.row, { justifyContent: 'space-between' }]}>
              <Label bold>MCP 客户端连接</Label>
              <Label>{mcpScope === 'mcp_full' ? '可读写' : '只读'}</Label>
            </View>
            <Label>为外部客户端签发令牌并生成导入配置。</Label>

            <Label>设备名称</Label>
            <Field
              accessibilityLabel="MCP 设备名称"
              value={mcpDeviceName}
              maxLength={100}
              placeholder="本机 MCP"
              onChangeText={setMcpDeviceName}
            />

            <Label>权限范围</Label>
            <Choices
              items={MCP_SCOPE_OPTIONS}
              value={mcpScope}
              onChange={(value) => setMcpScope(value as MCPScope)}
            />

            <Label>启用模块</Label>
            {toolModules.length > 0 ? (
              <MultiChoices
                items={toolModules.map((item) => [item.id, item.name])}
                value={mcpModules}
                onChange={setMcpModules}
              />
            ) : (
              <Label>暂无可选工具模块</Label>
            )}
            {!!modulesError && <ErrorNote>{modulesError}</ErrorNote>}
            <Label>留空表示该令牌可访问全部模块；也可只勾选需要的模块。</Label>

            <Label>客户端</Label>
            <Choices
              items={MCP_CLIENT_OPTIONS}
              value={mcpClient}
              onChange={(value) => setMcpClient(value as MCPClient)}
            />

            {mcpClient === 'magpie' && (
              <>
                <Label>Magpie 分发目标</Label>
                <MultiChoices
                  items={MCP_MAGPIE_AGENT_OPTIONS.map((agent) => [agent, agent])}
                  value={mcpMagpieAgents}
                  onChange={setMcpMagpieAgents}
                />
                <Label>留空时仅添加到 Magpie 资料库。</Label>
              </>
            )}

            {mcpClient === 'ccswitch' && (
              <>
                <Label>CC Switch 导入目标</Label>
                <MultiChoices
                  items={MCP_IMPORT_APP_OPTIONS}
                  value={mcpImportApps}
                  onChange={setMcpImportApps}
                />
              </>
            )}

            {!!mcpTokenError && <ErrorNote>{mcpTokenError}</ErrorNote>}
            <Button
              label={mcpTokenLoading ? '正在生成令牌…' : '生成令牌'}
              disabled={busy}
              onPress={generateMcpToken}
            />
          </View>

          <View style={[s.card, { backgroundColor: c.card }]}>
            <View style={[s.row, { justifyContent: 'space-between' }]}>
              <Label bold>已有令牌</Label>
              <Label>{mcpTokens.length + ' 个有效令牌'}</Label>
            </View>
            {mcpTokensLoading && !mcpTokens.length && <Label>正在加载…</Label>}
            {!mcpTokensLoading && !mcpTokens.length && <Label>暂无有效 MCP 令牌</Label>}
            {mcpTokens.map((item) => (
              <Card key={item.id}>
                <Label bold>{item.name}</Label>
                <Label>
                  {(item.scope === 'mcp_full' ? '可读写' : '只读') +
                    ' · ' +
                    (item.mcp_modules?.length ? item.mcp_modules.join('、') : '全部模块')}
                </Label>
                <Label>{'创建 ' + formatDateTime(item.created_at)}</Label>
                <Label>{'最近使用 ' + formatDateTime(item.last_used_at)}</Label>
                <Label>{'过期 ' + formatDateTime(item.expires_at)}</Label>
                <Button
                  plain
                  label={mcpRevokingId === item.id ? '正在吊销…' : '吊销令牌'}
                  disabled={busy || mcpRevokingId === item.id}
                  onPress={() => revokeMcpToken(item)}
                />
              </Card>
            ))}
          </View>

          <View style={[s.card, { backgroundColor: c.card }]}>
            <Label bold>连接地址</Label>
            <Text selectable style={[s.small, { color: c.text }]}>
              {mcpUrl}
            </Text>
            <Button plain label="复制地址" onPress={() => copyText(mcpUrl, '连接地址已复制')} />
          </View>

          {!!mcpTokenResult && (
            <>
              <ErrorNote>令牌只会在本次生成后显示</ErrorNote>
              <View style={[s.card, { backgroundColor: c.card }]}>
                <Label bold>Bearer Token</Label>
                <Text selectable style={[s.small, { color: c.text }]}>
                  {mcpTokenResult.token}
                </Text>
                <Button
                  plain
                  label="复制令牌"
                  onPress={() => copyText(mcpTokenResult.token, 'MCP 令牌已复制')}
                />
              </View>

              {mcpClient === 'magpie' && (
                <View style={[s.card, { backgroundColor: c.card }]}>
                  <Label bold>Magpie 添加命令（PowerShell）</Label>
                  <Text selectable style={[s.small, { color: c.text }]}>
                    {mcpMagpieAdd}
                  </Text>
                  <Button
                    plain
                    label="复制添加命令"
                    onPress={() => copyText(mcpMagpieAdd, 'Magpie 添加命令已复制')}
                  />
                  <Button
                    plain
                    label="复制令牌更新命令"
                    onPress={() => copyText(mcpMagpieUpdate, 'Magpie 令牌更新命令已复制')}
                  />
                  <Label>在 PowerShell 执行。已有同名服务时，使用令牌更新命令。</Label>
                </View>
              )}

              {(mcpClient === 'json' || mcpClient === 'ccswitch') && (
                <View style={[s.card, { backgroundColor: c.card }]}>
                  <Label bold>通用 JSON 配置</Label>
                  <Text selectable style={[s.small, { color: c.text }]}>
                    {mcpJson}
                  </Text>
                  <Button
                    plain
                    label="复制配置"
                    onPress={() => copyText(mcpJson, '客户端配置已复制')}
                  />
                  {mcpClient === 'ccswitch' && (
                    <>
                      <Button
                        label="导入 CC Switch"
                        disabled={!mcpImportApps.length}
                        onPress={() => openCCSwitch(ccSwitchLink)}
                      />
                      <Button
                        plain
                        label="复制导入链接"
                        disabled={!mcpImportApps.length}
                        onPress={() => copyText(ccSwitchLink, 'CC Switch 导入链接已复制')}
                      />
                      <Label>
                        如果 CC Switch 中已存在
                        feathernest-cloud，深链只会合并应用开关；需要更新令牌时请先删除旧项或手动编辑。
                      </Label>
                    </>
                  )}
                </View>
              )}

              {mcpClient === 'codex' && (
                <View style={[s.card, { backgroundColor: c.card }]}>
                  <Label bold>Codex 配置（config.toml）</Label>
                  <Text selectable style={[s.small, { color: c.text }]}>
                    {mcpCodex}
                  </Text>
                  <Button
                    plain
                    label="复制 Codex 配置"
                    onPress={() => copyText(mcpCodex, 'Codex 配置已复制')}
                  />
                </View>
              )}

              <View style={[s.card, { backgroundColor: c.card }]}>
                <Label>{'过期时间：' + formatDateTime(mcpTokenResult.expires_at)}</Label>
                <Label>令牌 ID</Label>
                <Text selectable style={[s.small, { color: c.text }]}>
                  {mcpTokenResult.credential.id}
                </Text>
              </View>
            </>
          )}

          {!mcpTokenResult && <Label>生成令牌后可查看并复制对应客户端的导入配置。</Label>}
        </>
      )}

      {modelPickerOpen && draft && (
        <Sheet title="选择模型" busy={false} close={() => setModelPickerOpen(false)}>
          <Field
            accessibilityLabel="筛选模型"
            value={modelQuery}
            placeholder="筛选模型名称或 ID"
            autoCapitalize="none"
            autoCorrect={false}
            onChangeText={setModelQuery}
          />
          {modelOptions.length === 0 && <Label>没有匹配的模型</Label>}
          {modelOptions.map((model) => (
            <Card
              key={model.id}
              open={() => {
                setDraft({ ...draft, model: model.id })
                setModelPickerOpen(false)
              }}
            >
              <Label bold>{model.name}</Label>
              <Label>{model.id}</Label>
              <Label>
                {'上下文 ' +
                  formatNumber(model.context_window) +
                  ' · 最大输出 ' +
                  formatNumber(model.max_output_tokens) +
                  ' tokens'}
              </Label>
            </Card>
          ))}
        </Sheet>
      )}

      {!!logDetail && (
        <Sheet title="调用详情" busy={false} close={() => setLogDetail(null)}>
          <View style={[s.row, { justifyContent: 'space-between' }]}>
            <Label bold>{statusLabel(logDetail.status)}</Label>
            <Label>{formatDateTime(logDetail.created_at)}</Label>
          </View>
          <Metrics
            items={[
              ['输入 tokens', formatNumber(logDetail.prompt_tokens)],
              ['输出 tokens', formatNumber(logDetail.completion_tokens)],
              ['缓存 tokens', formatNumber(logDetail.cached_tokens)],
              ['推理 tokens', formatNumber(logDetail.reasoning_tokens)],
              ['总 tokens', formatNumber(logDetail.total_tokens)],
              ['工具调用', String(logDetail.tool_calls)],
              ['耗时', logDetail.duration_ms + ' ms'],
              ['首字', (logDetail.first_token_ms ?? '—') + ' ms'],
              ['消息数', String(logDetail.message_count)],
              ['结束原因', logDetail.finish_reason || '—'],
            ]}
          />
          <Label>{'模型：' + (logDetail.model || '—')}</Label>
          <Label>{'来源：' + sourceLabel(logDetail.source)}</Label>
          <Label>{'协议：' + protocolLabel(logDetail.api_format)}</Label>
          {!!logDetail.error_type && <Label>{'错误类型：' + logDetail.error_type}</Label>}
          {!!logDetail.error_message && (
            <>
              <Label>错误信息</Label>
              <Text selectable style={[s.small, { color: c.notification }]}>
                {logDetail.error_message}
              </Text>
            </>
          )}
          <Label>调用 ID</Label>
          <Text selectable style={[s.small, { color: c.text }]}>
            {logDetail.id}
          </Text>
        </Sheet>
      )}
    </Page>
  )
}
