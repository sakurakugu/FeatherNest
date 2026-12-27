<script setup lang="ts">
import { Delete, Filter, Plus, RefreshLeft, Search, VideoPlay } from '@element-plus/icons-vue'
import { 解析当前API基地址 } from '@feathernest/api'
import { PencilEditIcon, SortDirectionIcon, 比较中文自然顺序, 补足刷新时长 } from '@feathernest/ui'
import '@feathernest/ui/styles/manager.css'
import {
  ElButton,
  ElDialog,
  ElForm,
  ElFormItem,
  ElIcon,
  ElInput,
  ElMessage,
  ElMessageBox,
  ElOption,
  ElSelect,
  ElPopover,
  ElSwitch,
} from 'element-plus'
import { computed, onMounted, reactive, ref } from 'vue'
import SendMode from '../components/发送模式设置.vue'
import PhonePushDialog from '../components/手机推送设置弹窗.vue'
import PushHistory from '../components/推送记录.vue'
import { 获取API错误消息 } from '../../../../shared/api'
import {
  创建推送渠道,
  创建推送令牌,
  删除推送渠道,
  删除推送令牌,
  获取推送渠道,
  获取友链推送渠道,
  保存友链推送渠道,
  获取推送令牌,
  重置推送令牌,
  测试推送渠道,
  更新推送渠道,
  更新推送令牌,
} from '../../api'
import type { PushChannel, PushContentType, PushProvider, PushSendMode, PushToken, PushTokenCreated } from '../../types'

const channels = ref<PushChannel[]>([])
const phoneDialog = ref(false)
const tokens = ref<PushToken[]>([])
const friendLinkChannels = ref<string[]>([])
const friendLinkDefaultChannels = ref<string[]>([])
const friendLinkMode = ref<PushSendMode>('parallel')
const friendLinkModeDraft = ref<PushSendMode>('parallel')
const tokenMode = ref<PushSendMode>('parallel')
const friendLinkSaving = ref(false)
const friendLinkDialog = ref(false)
const friendLinkDraft = ref<string[]>([])
const friendLinkDefaultDraft = ref<string[]>([])
const activeTab = ref<'channels' | 'tokens' | 'history'>('channels')
const searchKeyword = ref('')
const platformFilter = ref<PushProvider[]>([])
const statusFilter = ref<'all' | 'enabled' | 'disabled'>('all')
const sampleDialog = ref(false)
const tokenResultDialog = ref(false)

type ChannelSortField = 'name' | 'provider' | 'id' | 'status' | 'created_at'
const sortField = ref<ChannelSortField | ''>('')
const sortOrder = ref<'asc' | 'desc'>('desc')

function 排序图标方向(field: ChannelSortField): 'asc' | 'desc' | '' {
  return sortField.value === field ? sortOrder.value : ''
}

function 排序提示(field: ChannelSortField, label: string): string {
  const direction = 排序图标方向(field)
  const 方向 = direction === 'asc' ? '升序' : direction === 'desc' ? '降序' : '默认排序'
  return label + '，' + 方向
}

function 切换渠道排序(field: ChannelSortField) {
  if (sortField.value !== field) {
    sortField.value = field
    sortOrder.value = 'asc'
    return
  }
  if (sortOrder.value === 'asc') {
    sortOrder.value = 'desc'
    return
  }
  sortField.value = ''
  sortOrder.value = 'desc'
}

const 渠道排序选项: Array<{ value: ChannelSortField; label: string }> = [
  { value: 'name', label: '渠道名称' },
  { value: 'provider', label: '推送平台' },
  { value: 'id', label: '渠道 ID' },
  { value: 'status', label: '状态' },
  { value: 'created_at', label: '创建时间' },
]

type TokenSortField =
  | 'name'
  | 'channel_count'
  | 'default_channel_count'
  | 'default_content_type'
  | 'last_used_at'
  | 'status'
const tokenSortField = ref<TokenSortField | ''>('')
const tokenSortOrder = ref<'asc' | 'desc'>('desc')

const 令牌排序选项: Array<{ value: TokenSortField; label: string }> = [
  { value: 'name', label: '令牌名称' },
  { value: 'channel_count', label: '允许渠道' },
  { value: 'default_channel_count', label: '默认渠道' },
  { value: 'default_content_type', label: '默认类型' },
  { value: 'last_used_at', label: '最近调用' },
  { value: 'status', label: '状态' },
]

function 令牌排序图标方向(field: TokenSortField): 'asc' | 'desc' | '' {
  return tokenSortField.value === field ? tokenSortOrder.value : ''
}

function 令牌排序提示(field: TokenSortField, label: string): string {
  const direction = 令牌排序图标方向(field)
  const 方向 = direction === 'asc' ? '升序' : direction === 'desc' ? '降序' : '默认排序'
  return label + '，' + 方向
}

function 切换令牌排序(field: TokenSortField) {
  if (tokenSortField.value !== field) {
    tokenSortField.value = field
    tokenSortOrder.value = 'asc'
    return
  }
  if (tokenSortOrder.value === 'asc') {
    tokenSortOrder.value = 'desc'
    return
  }
  tokenSortField.value = ''
  tokenSortOrder.value = 'desc'
}

const tokenRows = computed(() => [{ id: "internal-friend-links", name: "友链每日汇总", send_mode: friendLinkMode.value, channel_ids: friendLinkChannels.value, default_channel_ids: friendLinkDefaultChannels.value, default_content_type: "text", last_used_at: null, enabled: true, internal: true }, ...tokens.value.map((token) => ({ ...token, internal: false }))])

const 当前状态计数 = computed(() => {
  const 列表 = activeTab.value === 'channels' ? channels.value : tokenRows.value
  return {
    all: 列表.length,
    enabled: 列表.filter((item) => item.enabled).length,
    disabled: 列表.filter((item) => !item.enabled).length,
  }
})

const filterCount = computed(() =>
  activeTab.value === 'channels' ? platformFilter.value.length : 0,
)

function 切换平台(provider: PushProvider) {
  const index = platformFilter.value.indexOf(provider)
  if (index >= 0) platformFilter.value.splice(index, 1)
  else platformFilter.value.push(provider)
}

const normalizedKeyword = computed(() => searchKeyword.value.trim().toLowerCase())

const filteredChannels = computed(() => {
  const keyword = normalizedKeyword.value
  const 筛选结果 = channels.value.filter((channel) => {
    if (platformFilter.value.length && !platformFilter.value.includes(channel.provider)) return false
    if (statusFilter.value === 'enabled' && !channel.enabled) return false
    if (statusFilter.value === 'disabled' && channel.enabled) return false
    if (!keyword) return true
    return [channel.name, channel.id, providerLabel(channel.provider)]
      .join(' ')
      .toLowerCase()
      .includes(keyword)
  })

  if (!sortField.value) return 筛选结果

  const 方向 = sortOrder.value === 'asc' ? 1 : -1
  return [...筛选结果].sort((left, right) => {
    let 结果: number
    if (sortField.value === 'name') {
      结果 = 比较中文自然顺序(left.name, right.name)
    } else if (sortField.value === 'provider') {
      结果 = providerLabel(left.provider).localeCompare(providerLabel(right.provider), 'zh-CN')
    } else if (sortField.value === 'id') {
      结果 = left.id.localeCompare(right.id)
    } else if (sortField.value === 'status') {
      结果 = Number(left.enabled) - Number(right.enabled)
    } else {
      结果 = new Date(left.created_at).getTime() - new Date(right.created_at).getTime()
    }
    return 结果 === 0 ? left.id.localeCompare(right.id) : 结果 * 方向
  })
})

const filteredTokens = computed(() => {
  const keyword = normalizedKeyword.value
  const 筛选结果 = tokenRows.value.filter((row) => {
    if (statusFilter.value === 'enabled' && !row.enabled) return false
    if (statusFilter.value === 'disabled' && row.enabled) return false
    if (!keyword) return true
    return row.name.toLowerCase().includes(keyword)
  })

  if (!tokenSortField.value) return 筛选结果

  const 方向 = tokenSortOrder.value === 'asc' ? 1 : -1
  return [...筛选结果].sort((left, right) => {
    let 结果: number
    if (tokenSortField.value === 'name') {
      结果 = 比较中文自然顺序(left.name, right.name)
    } else if (tokenSortField.value === 'channel_count') {
      结果 = left.channel_ids.length - right.channel_ids.length
    } else if (tokenSortField.value === 'default_channel_count') {
      结果 = left.default_channel_ids.length - right.default_channel_ids.length
    } else if (tokenSortField.value === 'default_content_type') {
      结果 = left.default_content_type.localeCompare(right.default_content_type)
    } else if (tokenSortField.value === 'last_used_at') {
      const 左时间 = left.last_used_at ? new Date(left.last_used_at).getTime() : 0
      const 右时间 = right.last_used_at ? new Date(right.last_used_at).getTime() : 0
      结果 = 左时间 - 右时间
    } else {
      结果 = Number(left.enabled) - Number(right.enabled)
    }
    return 结果 === 0 ? left.id.localeCompare(right.id) : 结果 * 方向
  })
})

function resetFilters() {
  platformFilter.value = []
}

const loading = ref(true)
const saving = ref(false)
const channelDialog = ref(false)
const editingChannel = ref<PushChannel | null>(null)
const tokenDialog = ref(false)
const editingToken = ref<PushToken | null>(null)
const tokenContentType = ref<PushContentType>('text')
const contentTypeOptions: Array<{ label: string; value: PushContentType }> = [
  { label: '纯文本', value: 'text' },
  { label: 'Markdown', value: 'markdown' },
  { label: 'HTML', value: 'html' },
]
const tokenName = ref('')
const tokenChannelIds = ref<string[]>([])
const tokenDefaultChannelIds = ref<string[]>([])
const tokenSaving = ref(false)
const createdToken = ref<PushTokenCreated | null>(null)
const emit = defineEmits<{ 'push-count-change': [count: number] }>()
type ExternalProvider = Exclude<PushProvider, 'phone'>
const channelForm = reactive({ name: '', provider: 'bark' as ExternalProvider, configJson: '' })
const wxpusherForm = reactive({ appToken: '', uids: '', topicIds: '' })
const resendForm = reactive({ apiKey: '', fromAddress: '', to: '', replyTo: '' })

const providerOptions: Array<{ label: string; value: PushProvider }> = [
  { label: '栖羽手机端', value: 'phone' },
  { label: 'Bark', value: 'bark' },
  { label: 'Server 酱', value: 'serverchan' },
  { label: 'PushPlus', value: 'pushplus' },
  { label: 'WXPusher', value: 'wxpusher' },
  { label: 'ntfy', value: 'ntfy' },
  { label: '邮件（Resend）', value: 'resend' },
  { label: '企业微信机器人', value: 'wecom' },
  { label: '飞书机器人', value: 'feishu' },
  { label: '钉钉机器人', value: 'dingtalk' },
  { label: '通用 Webhook', value: 'webhook' },
]

const externalProviders = providerOptions.filter((item) => item.value !== 'phone')
const configExamples: Record<ExternalProvider, string> = {
  bark: '{\n  "device_key": "你的设备推送密钥",\n  "server_url": "https://api.day.app"\n}',
  serverchan: '{\n  "send_key": "你的 SendKey"\n}',
  pushplus: '{\n  "token": "你的 Token"\n}',
  wxpusher: '{\n  "app_token": "你的 AppToken",\n  "uids": "UID_xxx,UID_yyy",\n  "topic_ids": "123,456"\n}',
  ntfy: '{\n  "server_url": "https://ntfy.sh",\n  "topic": "feathernest-你的主题",\n  "token": "可选的 Bearer 令牌",\n  "priority": "default",\n  "tags": "bell"\n}',
  resend: '{\n  "api_key": "re_你的发送密钥",\n  "from_address": "FeatherNest <noreply@sakurakugu.com>",\n  "to": "你的收件邮箱",\n  "reply_to": "可选的回复邮箱"\n}',
  wecom: '{\n  "key": "企业微信机器人 Webhook 中的 key"\n}',
  feishu: '{\n  "webhook_url": "https://open.feishu.cn/open-apis/bot/v2/hook/..."\n}',
  dingtalk: '{\n  "webhook_url": "https://oapi.dingtalk.com/robot/send?access_token=...",\n  "secret": "可选的加签密钥"\n}',
  webhook: '{\n  "url": "https://example.com/notify",\n  "method": "POST",\n  "headers": "{}",\n  "body_template": "{\\"title\\":\\"{{title}}\\",\\"content\\":\\"{{content}}\\"}"\n}',
}

const sendEndpoint = computed(() => `${解析当前API基地址().replace(/\/+$/, '')}/notifications/send`)
const curlExample = computed(() => [
  `curl -X POST '${sendEndpoint.value}'`,
  "  -H 'Authorization: Bearer <推送令牌>'",
  "  -H 'Content-Type: application/json'",
  `  -d '{"title":"任务完成","content":"脚本已执行完成"}'`,
].join(' \\' + '\n'))

function providerLabel(provider: PushProvider): string {
  return providerOptions.find((item) => item.value === provider)?.label ?? provider
}

function formatDate(value: string | null): string {
  if (!value) return '从未调用'
  return new Intl.DateTimeFormat('zh-CN', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value))
}

async function reload() {
  const 开始时刻 = performance.now()
  loading.value = true
  try {
    const [channelData, tokenData, friendLinkData] = await Promise.all([获取推送渠道(), 获取推送令牌(), 获取友链推送渠道()])
    channels.value = channelData
    tokens.value = tokenData
    friendLinkMode.value = friendLinkData.send_mode
    friendLinkChannels.value = friendLinkData.channel_ids
    friendLinkDefaultChannels.value = friendLinkData.default_channel_ids
    emit('push-count-change', tokenData.length)
  } catch (error) {
    ElMessage.error(获取API错误消息(error, '推送配置加载失败'))
  } finally {
    await 补足刷新时长(开始时刻)
    loading.value = false
  }
}

async function saveFriendLinkChannels() {
  friendLinkSaving.value = true
  try {
    await 保存友链推送渠道({ send_mode: friendLinkModeDraft.value, channel_ids: friendLinkDraft.value, default_channel_ids: friendLinkDefaultDraft.value })
    friendLinkMode.value = friendLinkModeDraft.value
    friendLinkChannels.value = [...friendLinkDraft.value]
    friendLinkDefaultChannels.value = [...friendLinkDefaultDraft.value]
    friendLinkDialog.value = false
    ElMessage.success('友链推送渠道已保存')
  } catch (error) {
    ElMessage.error(获取API错误消息(error, '友链推送渠道保存失败'))
  } finally {
    friendLinkSaving.value = false
  }
}

function openCreateChannel() {
  editingChannel.value = null
  channelForm.name = ''
  channelForm.provider = 'bark'
  channelForm.configJson = configExamples.bark
  resetChannelForms()
  channelDialog.value = true
}

function openEditChannel(channel: PushChannel) {
  if (channel.provider === 'phone') {
    phoneDialog.value = true
    return
  }
  editingChannel.value = channel
  channelForm.name = channel.name
  channelForm.provider = channel.provider
  channelForm.configJson = ''
  resetChannelForms()
  channelDialog.value = true
}

function changeProvider(provider: ExternalProvider) {
  channelForm.configJson = configExamples[provider]
  resetChannelForms()
}

function resetChannelForms() {
  resendForm.apiKey = ''
  resendForm.fromAddress = ''
  resendForm.to = ''
  resendForm.replyTo = ''
  wxpusherForm.appToken = ''
  wxpusherForm.uids = ''
  wxpusherForm.topicIds = ''
}

async function saveChannel() {
  if (!channelForm.name.trim()) {
    ElMessage.warning('请填写渠道名称')
    return
  }
  let config: Record<string, string> | undefined
  if (channelForm.provider === 'resend') {
    const mailConfig: Record<string, string> = {}
    if (resendForm.apiKey.trim()) mailConfig.api_key = resendForm.apiKey.trim()
    if (resendForm.fromAddress.trim()) mailConfig.from_address = resendForm.fromAddress.trim()
    if (resendForm.to.trim()) mailConfig.to = resendForm.to.trim()
    if (resendForm.replyTo.trim()) mailConfig.reply_to = resendForm.replyTo.trim()
    if (Object.keys(mailConfig).length) config = mailConfig
    if (!editingChannel.value && (!mailConfig.api_key || !mailConfig.from_address || !mailConfig.to)) {
      ElMessage.warning('请填写 Resend 密钥、发件地址和收件地址')
      return
    }
  } else if (channelForm.provider === 'wxpusher') {
    const wxpusherConfig: Record<string, string> = {}
    if (wxpusherForm.appToken.trim()) wxpusherConfig.app_token = wxpusherForm.appToken.trim()
    if (wxpusherForm.uids.trim()) wxpusherConfig.uids = wxpusherForm.uids.trim()
    if (wxpusherForm.topicIds.trim()) wxpusherConfig.topic_ids = wxpusherForm.topicIds.trim()
    if (Object.keys(wxpusherConfig).length) {
      config = wxpusherConfig
    }
  } else if (channelForm.configJson.trim()) {
    try {
      config = JSON.parse(channelForm.configJson) as Record<string, string>
    } catch {
      ElMessage.warning('配置必须是有效的 JSON 对象')
      return
    }
    if (!config || Array.isArray(config) || typeof config !== 'object' || Object.values(config).some((value) => typeof value !== 'string')) {
      ElMessage.warning('配置必须是字符串键值组成的 JSON 对象')
      return
    }
  } else if (!editingChannel.value) {
    ElMessage.warning('请填写渠道配置')
    return
  }
  saving.value = true
  try {
    if (editingChannel.value) {
      await 更新推送渠道(editingChannel.value.id, {
        name: channelForm.name.trim(),
        ...(config ? { config } : {}),
      })
    } else {
      await 创建推送渠道({ name: channelForm.name.trim(), provider: channelForm.provider, config: config! })
    }
    channelDialog.value = false
    ElMessage.success('推送渠道已保存')
    await reload()
  } catch (error) {
    ElMessage.error(获取API错误消息(error, '推送渠道保存失败'))
  } finally {
    saving.value = false
  }
}

async function testChannel(channel: PushChannel) {
  try {
    const result = await 测试推送渠道(channel.id)
    if (result.success && channel.provider === 'phone') ElMessage.success('测试消息已发送，请在手机上查看')
    else if (result.success) ElMessage.success(channel.provider === 'resend' ? 'Resend 已受理测试邮件，请检查收件箱及 Resend 日志' : `测试消息已发送到「${channel.name}」`)
    else ElMessage.error(result.error || '推送测试失败')
  } catch (error) {
    ElMessage.error(获取API错误消息(error, '推送测试失败'))
  }
}

async function toggleChannel(channel: PushChannel, enabled: boolean) {
  try {
    await 更新推送渠道(channel.id, { enabled })
    await reload()
  } catch (error) {
    ElMessage.error(获取API错误消息(error, '渠道状态更新失败'))
    await reload()
  }
}

async function removeChannel(channel: PushChannel) {
  try {
    await 删除推送渠道(channel.id)
    ElMessage.success('推送渠道已删除')
    await reload()
  } catch (error) {
    ElMessage.error(获取API错误消息(error, '推送渠道删除失败'))
  }
}

function openTokenDialog(token: PushToken | null = null) {
  editingToken.value = token
  tokenName.value = token?.name ?? ''
  tokenChannelIds.value = token ? [...token.channel_ids] : []
  tokenDefaultChannelIds.value = token ? [...token.default_channel_ids] : []
  tokenMode.value = token?.send_mode ?? 'parallel'
  tokenContentType.value = token?.default_content_type ?? 'text'
  tokenDialog.value = true
}

function changeTokenChannels(ids: string[]) {
  tokenDefaultChannelIds.value = tokenDefaultChannelIds.value.filter((id) => ids.includes(id))
}

async function saveToken() {
  if (!tokenName.value.trim() || !tokenChannelIds.value.length || !tokenDefaultChannelIds.value.length) {
    ElMessage.warning('请填写令牌名称，并至少选择一个允许渠道和默认渠道')
    return
  }
  tokenSaving.value = true
  try {
    const payload = { name: tokenName.value.trim(), send_mode: tokenMode.value, channel_ids: tokenChannelIds.value, default_channel_ids: tokenDefaultChannelIds.value, default_content_type: tokenContentType.value }
    if (editingToken.value) {
      await 更新推送令牌(editingToken.value.id, payload)
      ElMessage.success('推送令牌已保存')
    } else {
      createdToken.value = await 创建推送令牌(payload)
      tokenResultDialog.value = true
    }
    tokenDialog.value = false
    await reload()
  } catch (error) {
    ElMessage.error(获取API错误消息(error, '推送令牌保存失败'))
  } finally {
    tokenSaving.value = false
  }
}

async function toggleToken(token: PushToken, enabled: boolean) {
  try {
    await 更新推送令牌(token.id, { enabled })
    token.enabled = enabled
    ElMessage.success(enabled ? '令牌已启用' : '令牌已停用')
  } catch (error) {
    ElMessage.error(获取API错误消息(error, '令牌状态更新失败'))
    await reload()
  }
}

async function resetToken(token: PushToken) {
  try {
    await ElMessageBox.confirm(
      `重置后，${token.name} 当前使用的令牌将立即失效。新令牌只显示一次，确定继续吗？`,
      '重置调用令牌',
      { type: 'warning', confirmButtonText: '重置令牌', cancelButtonText: '取消' },
    )
    createdToken.value = await 重置推送令牌(token.id)
    tokenResultDialog.value = true
    await reload()
  } catch (error) {
    if (error === 'cancel' || error === 'close') return
    ElMessage.error(获取API错误消息(error, '推送令牌重置失败'))
  }
}

async function removeToken(token: PushToken) {
  try {
    await 删除推送令牌(token.id)
    ElMessage.success('推送令牌已撤销')
    await reload()
  } catch (error) {
    ElMessage.error(获取API错误消息(error, '推送令牌撤销失败'))
  }
}

async function copy(text: string) {
  try {
    await navigator.clipboard.writeText(text)
    ElMessage.success('已复制')
  } catch {
    ElMessage.error('复制失败，请手动选择')
  }
}

onMounted(reload)
</script>

<template>
  <div class="manager-page push-manager">
    <header class="manager-head">
      <div>
        <h1>推送管理</h1>
        <p>{{ channels.length }} 个渠道 · {{ tokenRows.length }} 个调用令牌</p>
      </div>
      <div class="manager-head-actions">
        <ElButton plain @click="sampleDialog = true">调用示例</ElButton>
        <ElButton
          v-if="activeTab === 'channels'"
          type="primary"
          @click="openCreateChannel"
        >
          <ElIcon><Plus /></ElIcon>
          <span>添加渠道</span>
        </ElButton>
        <ElButton
          v-else-if="activeTab === 'tokens'"
          type="primary"
          :disabled="!channels.length"
          @click="openTokenDialog()"
        >
          <ElIcon><Plus /></ElIcon>
          <span>创建令牌</span>
        </ElButton>
      </div>
    </header>

    <div class="manager-toolbar">
      <div class="manager-mode-nav" role="group" aria-label="推送管理视图">
        <button
          class="manager-mode-nav__item"
          :class="{ 'is-active': activeTab === 'channels' }"
          type="button"
          @click="activeTab = 'channels'"
        >
          推送渠道
        </button>
        <button
          class="manager-mode-nav__item"
          :class="{ 'is-active': activeTab === 'tokens' }"
          type="button"
          @click="activeTab = 'tokens'"
        >
          调用令牌
        </button>
        <button
          class="manager-mode-nav__item"
          :class="{ 'is-active': activeTab === 'history' }"
          type="button"
          @click="activeTab = 'history'"
        >
          推送记录
        </button>
      </div>

      <div v-if="activeTab !== 'history'" class="manager-filters">
        <ElPopover
          popper-class="manager-popover"
          placement="bottom-start"
          :width="300"
          trigger="click"
        >
          <template #reference>
            <button
              class="manager-filter-button"
              :class="{ 'is-active': filterCount > 0 }"
              type="button"
            >
              <ElIcon><Filter /></ElIcon>
              <span>筛选</span>
              <small v-if="filterCount">{{ filterCount }}</small>
            </button>
          </template>
          <div class="manager-filter-panel">
            <div v-if="activeTab === 'channels'" class="manager-filter-group">
              <label>推送平台</label>
              <div class="manager-filter-chips">
                <button
                  class="manager-filter-chip"
                  :class="{ 'is-active': !platformFilter.length }"
                  type="button"
                  @click="platformFilter = []"
                >
                  全部
                </button>
                <button
                  v-for="item in providerOptions"
                  :key="item.value"
                  class="manager-filter-chip"
                  :class="{ 'is-active': platformFilter.includes(item.value) }"
                  type="button"
                  @click="切换平台(item.value)"
                >
                  {{ item.label }}
                </button>
              </div>
            </div>

            <div class="manager-filter-group">
              <label>排序</label>
              <div class="manager-sort-options">
                <template v-if="activeTab === 'channels'">
                  <button
                    v-for="option in 渠道排序选项"
                    :key="option.value"
                    class="manager-filter-chip manager-sort-option"
                    :class="{ 'is-active': sortField === option.value }"
                    type="button"
                    @click="切换渠道排序(option.value)"
                  >
                    <span>{{ option.label }}</span>
                    <ElIcon><SortDirectionIcon :direction="排序图标方向(option.value)" /></ElIcon>
                  </button>
                </template>
                <template v-else>
                  <button
                    v-for="option in 令牌排序选项"
                    :key="option.value"
                    class="manager-filter-chip manager-sort-option"
                    :class="{ 'is-active': tokenSortField === option.value }"
                    type="button"
                    @click="切换令牌排序(option.value)"
                  >
                    <span>{{ option.label }}</span>
                    <ElIcon>
                      <SortDirectionIcon :direction="令牌排序图标方向(option.value)" />
                    </ElIcon>
                  </button>
                </template>
              </div>
            </div>

            <div v-if="activeTab === 'channels'" class="manager-filter-footer">
              <span>已选 {{ filterCount }} 个条件</span>
              <button class="text-btn" type="button" @click="resetFilters">清除筛选</button>
            </div>
          </div>
        </ElPopover>

        <label class="manager-search">
          <ElIcon><Search /></ElIcon>
          <input
            v-model="searchKeyword"
            type="search"
            :placeholder="activeTab === 'tokens' ? '搜索令牌名称' : '搜索渠道名称或 ID'"
          />
        </label>
      </div>
    </div>

    <PushHistory v-if="activeTab === 'history'" />
    <div v-else class="manager-tabs-row">
      <nav class="manager-tabs" aria-label="状态分类">
        <button
          class="manager-tab"
          :class="{ 'is-active': statusFilter === 'all' }"
          type="button"
          @click="statusFilter = 'all'"
        >
          全部<small>{{ 当前状态计数.all }}</small>
        </button>
        <button
          class="manager-tab"
          :class="{ 'is-active': statusFilter === 'enabled' }"
          type="button"
          @click="statusFilter = 'enabled'"
        >
          启用<small>{{ 当前状态计数.enabled }}</small>
        </button>
        <button
          class="manager-tab"
          :class="{ 'is-active': statusFilter === 'disabled' }"
          type="button"
          @click="statusFilter = 'disabled'"
        >
          停用<small>{{ 当前状态计数.disabled }}</small>
        </button>
      </nav>
    </div>

    <div v-show="activeTab === 'channels'" class="manager-list-body push-list">
      <div v-if="!filteredChannels.length" class="manager-empty">
        {{ channels.length ? '当前筛选条件下没有渠道' : '还没有推送渠道' }}
      </div>
      <div v-else class="manager-table push-channels-table">
        <div
          class="manager-row manager-row-head"
          :style="{
            '--manager-grid-columns':
              'minmax(150px, 1fr) 120px minmax(200px, 1.4fr) 90px 110px 140px',
          }"
        >
          <button
            class="manager-sort-heading"
            :class="{ 'is-active': sortField === 'name' }"
            type="button"
            :title="排序提示('name', '渠道名称')"
            :aria-label="排序提示('name', '渠道名称')"
            @click="切换渠道排序('name')"
          >
            <span>渠道名称</span>
            <ElIcon><SortDirectionIcon :direction="排序图标方向('name')" /></ElIcon>
          </button>
          <button
            class="manager-sort-heading"
            :class="{ 'is-active': sortField === 'provider' }"
            type="button"
            :title="排序提示('provider', '推送平台')"
            :aria-label="排序提示('provider', '推送平台')"
            @click="切换渠道排序('provider')"
          >
            <span>推送平台</span>
            <ElIcon><SortDirectionIcon :direction="排序图标方向('provider')" /></ElIcon>
          </button>
          <button
            class="manager-sort-heading"
            :class="{ 'is-active': sortField === 'id' }"
            type="button"
            :title="排序提示('id', '渠道 ID')"
            :aria-label="排序提示('id', '渠道 ID')"
            @click="切换渠道排序('id')"
          >
            <span>渠道 ID</span>
            <ElIcon><SortDirectionIcon :direction="排序图标方向('id')" /></ElIcon>
          </button>
          <button
            class="manager-sort-heading"
            :class="{ 'is-active': sortField === 'status' }"
            type="button"
            :title="排序提示('status', '状态')"
            :aria-label="排序提示('status', '状态')"
            @click="切换渠道排序('status')"
          >
            <span>状态</span>
            <ElIcon><SortDirectionIcon :direction="排序图标方向('status')" /></ElIcon>
          </button>
          <button
            class="manager-sort-heading"
            :class="{ 'is-active': sortField === 'created_at' }"
            type="button"
            :title="排序提示('created_at', '创建时间')"
            :aria-label="排序提示('created_at', '创建时间')"
            @click="切换渠道排序('created_at')"
          >
            <span>创建时间</span>
            <ElIcon><SortDirectionIcon :direction="排序图标方向('created_at')" /></ElIcon>
          </button>
          <div class="manager-fixed-actions"><span>操作</span></div>
        </div>

        <div
          v-for="channel in filteredChannels"
          :key="channel.id"
          class="manager-row"
          :style="{
            '--manager-grid-columns':
              'minmax(150px, 1fr) 120px minmax(200px, 1.4fr) 90px 110px 140px',
          }"
        >
          <div class="manager-stack">
            <div class="manager-title">
              <strong>{{ channel.name }}</strong>
              <small v-if="channel.provider === 'phone'">内部</small>
            </div>
          </div>
          <span class="platform">{{ providerLabel(channel.provider) }}</span>
          <div class="id-cell">
            <span class="manager-truncate d-code">{{ channel.id }}</span>
            <button class="mini-link" type="button" @click="copy(channel.id)">复制</button>
          </div>
          <span class="manager-status">
            <i :class="channel.enabled ? 'manager-dot--success' : 'manager-dot--muted'" />
            {{ channel.enabled ? '启用' : '停用' }}
          </span>
          <span class="manager-date" :title="formatDate(channel.created_at)">
            {{ formatDate(channel.created_at) }}
          </span>
          <div class="manager-fixed-actions">
            <div class="manager-ops">
              <button type="button" title="发送测试消息" @click="testChannel(channel)">
                <ElIcon><VideoPlay /></ElIcon>
              </button>
              <button type="button" title="编辑渠道" @click="openEditChannel(channel)">
                <ElIcon><PencilEditIcon /></ElIcon>
              </button>
              <button
                v-if="channel.provider !== 'phone'"
                type="button"
                class="manager-delete"
                title="删除渠道"
                @click="removeChannel(channel)"
              >
                <ElIcon><Delete /></ElIcon>
              </button>
              <ElSwitch
                :model-value="channel.enabled"
                size="small"
                @change="(value) => toggleChannel(channel, Boolean(value))"
              />
            </div>
          </div>
        </div>
      </div>
    </div>

    <div v-show="activeTab === 'tokens'" class="manager-list-body push-list">
      <div v-if="!filteredTokens.length" class="manager-empty">
        {{ tokenRows.length ? '当前分类下没有令牌' : '还没有脚本调用令牌' }}
      </div>
      <div v-else class="manager-table push-tokens-table">
        <div
          class="manager-row manager-row-head"
          :style="{
            '--manager-grid-columns':
              'minmax(150px, 1fr) minmax(180px, 1.2fr) minmax(150px, 1fr) 100px 120px 80px 140px',
          }"
        >
          <button
            class="manager-sort-heading"
            :class="{ 'is-active': tokenSortField === 'name' }"
            type="button"
            :title="令牌排序提示('name', '令牌名称')"
            :aria-label="令牌排序提示('name', '令牌名称')"
            @click="切换令牌排序('name')"
          >
            <span>令牌名称</span>
            <ElIcon><SortDirectionIcon :direction="令牌排序图标方向('name')" /></ElIcon>
          </button>
          <button
            class="manager-sort-heading"
            :class="{ 'is-active': tokenSortField === 'channel_count' }"
            type="button"
            :title="令牌排序提示('channel_count', '允许渠道')"
            :aria-label="令牌排序提示('channel_count', '允许渠道')"
            @click="切换令牌排序('channel_count')"
          >
            <span>允许渠道</span>
            <ElIcon>
              <SortDirectionIcon :direction="令牌排序图标方向('channel_count')" />
            </ElIcon>
          </button>
          <button
            class="manager-sort-heading"
            :class="{ 'is-active': tokenSortField === 'default_channel_count' }"
            type="button"
            :title="令牌排序提示('default_channel_count', '默认渠道')"
            :aria-label="令牌排序提示('default_channel_count', '默认渠道')"
            @click="切换令牌排序('default_channel_count')"
          >
            <span>默认渠道</span>
            <ElIcon>
              <SortDirectionIcon :direction="令牌排序图标方向('default_channel_count')" />
            </ElIcon>
          </button>
          <button
            class="manager-sort-heading"
            :class="{ 'is-active': tokenSortField === 'default_content_type' }"
            type="button"
            :title="令牌排序提示('default_content_type', '默认类型')"
            :aria-label="令牌排序提示('default_content_type', '默认类型')"
            @click="切换令牌排序('default_content_type')"
          >
            <span>默认类型</span>
            <ElIcon>
              <SortDirectionIcon :direction="令牌排序图标方向('default_content_type')" />
            </ElIcon>
          </button>
          <button
            class="manager-sort-heading"
            :class="{ 'is-active': tokenSortField === 'last_used_at' }"
            type="button"
            :title="令牌排序提示('last_used_at', '最近调用')"
            :aria-label="令牌排序提示('last_used_at', '最近调用')"
            @click="切换令牌排序('last_used_at')"
          >
            <span>最近调用</span>
            <ElIcon><SortDirectionIcon :direction="令牌排序图标方向('last_used_at')" /></ElIcon>
          </button>
          <button
            class="manager-sort-heading"
            :class="{ 'is-active': tokenSortField === 'status' }"
            type="button"
            :title="令牌排序提示('status', '状态')"
            :aria-label="令牌排序提示('status', '状态')"
            @click="切换令牌排序('status')"
          >
            <span>状态</span>
            <ElIcon><SortDirectionIcon :direction="令牌排序图标方向('status')" /></ElIcon>
          </button>
          <div class="manager-fixed-actions"><span>操作</span></div>
        </div>

        <div
          v-for="row in filteredTokens"
          :key="row.id"
          class="manager-row"
          :style="{
            '--manager-grid-columns':
              'minmax(150px, 1fr) minmax(180px, 1.2fr) minmax(150px, 1fr) 100px 120px 80px 140px',
          }"
        >
          <div class="manager-stack">
            <div class="manager-title">
              <strong>{{ row.name }}</strong>
              <small v-if="row.internal">内部</small>
            </div>
          </div>
          <div class="channel-tags">
            <span v-for="id in row.channel_ids" :key="id" class="d-tag">
              {{ channels.find((item) => item.id === id)?.name || '已删除渠道' }}
            </span>
            <span v-if="!row.channel_ids.length" class="manager-muted">未选择</span>
          </div>
          <div class="channel-tags">
            <small v-if="row.default_channel_ids.length" class="manager-muted">{{ row.send_mode === 'sequential' ? '顺序' : '并发' }}</small>
            <span v-for="(id, index) in row.default_channel_ids" :key="id" class="d-tag">
              {{ row.send_mode === 'sequential' ? (index + 1) + '. ' : '' }}
              {{ channels.find((item) => item.id === id)?.name || '已删除渠道' }}
            </span>
            <span v-if="!row.default_channel_ids.length" class="manager-muted">未选择</span>
          </div>
          <span class="manager-muted">
            {{ contentTypeOptions.find((item) => item.value === row.default_content_type)?.label }}
          </span>
          <span class="manager-date" :title="row.internal ? '内部令牌' : formatDate(row.last_used_at)">
            {{ row.internal ? '—' : formatDate(row.last_used_at) }}
          </span>
          <span v-if="row.internal" class="manager-status">
            <i class="manager-dot--primary" />
            {{ friendLinkDefaultChannels.length ? '已配置' : '未配置' }}
          </span>
          <ElSwitch
            v-else
            :model-value="row.enabled"
            size="small"
            @change="(value) => toggleToken(row as PushToken, Boolean(value))"
          />
          <div class="manager-fixed-actions">
            <div class="manager-ops">
              <button
                v-if="row.internal"
                type="button"
                title="编辑友链汇总"
                @click="
                  friendLinkModeDraft = friendLinkMode;
                  friendLinkDraft = [...friendLinkChannels];
                  friendLinkDefaultDraft = [...friendLinkDefaultChannels];
                  friendLinkDialog = true
                "
              >
                <ElIcon><PencilEditIcon /></ElIcon>
              </button>
              <button
                v-else
                type="button"
                title="编辑令牌"
                @click="openTokenDialog(row as PushToken)"
              >
                <ElIcon><PencilEditIcon /></ElIcon>
              </button>
              <button
                v-if="!row.internal"
                type="button"
                title="重置令牌"
                @click="resetToken(row as PushToken)"
              >
                <ElIcon><RefreshLeft /></ElIcon>
              </button>
              <button
                v-if="!row.internal"
                type="button"
                class="manager-delete"
                title="撤销令牌"
                @click="removeToken(row as PushToken)"
              >
                <ElIcon><Delete /></ElIcon>
              </button>
            </div>
          </div>
        </div>
      </div>

    </div>

    <ElDialog
      v-model="friendLinkDialog"
      class="manager-dialog"
      width="min(560px, 94vw)"
      destroy-on-close
    >
      <template #header>
        <div class="manager-dialog-header">
          <i />
          <strong>编辑友链每日汇总</strong>
        </div>
      </template>
      <div class="manager-dialog-form">
        <ElForm label-position="top">
        <ElFormItem label="令牌名称"><ElInput model-value="友链每日汇总" disabled /></ElFormItem>
        <ElFormItem label="允许渠道">
          <ElSelect
            v-model="friendLinkDraft"
            multiple
            placeholder="选择允许渠道"
            style="width: 100%"
            @change="friendLinkDefaultDraft = friendLinkDefaultDraft.filter((id) => friendLinkDraft.includes(id))"
          >
            <ElOption
              v-for="channel in channels"
              :key="channel.id"
              :label="channel.name"
              :value="channel.id"
              :disabled="!channel.enabled"
            />
          </ElSelect>
        </ElFormItem>
        <ElFormItem label="默认渠道">
          <ElSelect
            v-model="friendLinkDefaultDraft"
            multiple
            placeholder="从允许渠道中选择默认渠道"
            style="width: 100%"
          >
            <ElOption
              v-for="channel in channels.filter((item) => friendLinkDraft.includes(item.id))"
              :key="channel.id"
              :label="channel.name"
              :value="channel.id"
              :disabled="!channel.enabled"
            />
          </ElSelect>
        </ElFormItem>
        <ElFormItem label="发送模式">
          <SendMode v-model="friendLinkModeDraft" v-model:order="friendLinkDefaultDraft" :items="channels" />
        </ElFormItem>
        <ElFormItem label="默认文本类型"><ElInput model-value="纯文本" disabled /></ElFormItem>
        <p class="form-hint">
          未选默认渠道时不发送。待补发消息沿用生成时的模式，仅尝试仍在默认列表中的可用渠道。
        </p>
        </ElForm>
      </div>
      <template #footer>
        <div class="manager-dialog-footer">
          <span>每天 21 点汇总，失败后次日补发</span>
          <ElButton @click="friendLinkDialog = false">取消</ElButton>
          <ElButton type="primary" :loading="friendLinkSaving" @click="saveFriendLinkChannels">
            保存
          </ElButton>
        </div>
      </template>
    </ElDialog>

    <ElDialog
      v-model="tokenDialog"
      class="manager-dialog"
      width="min(560px, 94vw)"
      destroy-on-close
    >
      <template #header>
        <div class="manager-dialog-header">
          <i />
          <strong>{{ editingToken ? '编辑脚本调用令牌' : '创建脚本调用令牌' }}</strong>
        </div>
      </template>
      <div class="manager-dialog-form">
        <ElForm label-position="top">
        <ElFormItem label="令牌名称" required>
          <ElInput v-model="tokenName" placeholder="例如：备份脚本" maxlength="100" />
        </ElFormItem>
        <ElFormItem label="允许渠道" required>
          <ElSelect
            v-model="tokenChannelIds"
            multiple
            placeholder="选择令牌可以使用的渠道"
            style="width: 100%"
            @change="changeTokenChannels"
          >
            <ElOption
              v-for="channel in channels"
              :key="channel.id"
              :label="channel.name"
              :value="channel.id"
              :disabled="!channel.enabled"
            />
          </ElSelect>
        </ElFormItem>
        <ElFormItem label="默认渠道" required>
          <ElSelect
            v-model="tokenDefaultChannelIds"
            multiple
            placeholder="从允许渠道中选择默认发送渠道"
            style="width: 100%"
          >
            <ElOption
              v-for="channel in channels.filter((item) => tokenChannelIds.includes(item.id))"
              :key="channel.id"
              :label="channel.name"
              :value="channel.id"
              :disabled="!channel.enabled"
            />
          </ElSelect>
        </ElFormItem>
        <ElFormItem label="发送模式">
          <SendMode v-model="tokenMode" v-model:order="tokenDefaultChannelIds" :items="channels" />
        </ElFormItem>
        <ElFormItem label="默认文本类型" required>
          <div class="text-type-group" role="group" aria-label="默认文本类型">
            <button
              v-for="item in contentTypeOptions"
              :key="item.value"
              class="text-type-option"
              :class="{ 'is-active': tokenContentType === item.value }"
              type="button"
              :aria-pressed="tokenContentType === item.value"
              @click="tokenContentType = item.value"
            >
              {{ item.label }}
            </button>
          </div>
        </ElFormItem>
        <p class="form-hint">
          调用方未指定渠道时使用默认渠道。传入 channel_ids 时按数组顺序使用指定的允许渠道。编辑后现有令牌继续有效。
        </p>
        </ElForm>
      </div>
      <template #footer>
        <div class="manager-dialog-footer">
          <span>令牌只在创建或重置时显示一次</span>
          <ElButton @click="tokenDialog = false">取消</ElButton>
          <ElButton type="primary" :loading="tokenSaving" @click="saveToken">保存</ElButton>
        </div>
      </template>
    </ElDialog>

    <PhonePushDialog v-if="phoneDialog" @close="phoneDialog = false" />

    <ElDialog
      v-model="channelDialog"
      class="manager-dialog"
      width="min(620px, 94vw)"
      destroy-on-close
    >
      <template #header>
        <div class="manager-dialog-header">
          <i />
          <strong>{{ editingChannel ? '编辑推送渠道' : '添加推送渠道' }}</strong>
        </div>
      </template>
      <div class="manager-dialog-form">
        <ElForm label-position="top">
        <ElFormItem label="渠道名称" required>
          <ElInput v-model="channelForm.name" maxlength="100" placeholder="例如：微信推送" />
        </ElFormItem>
        <ElFormItem label="推送平台" required>
          <ElSelect
            v-model="channelForm.provider"
            :disabled="Boolean(editingChannel)"
            @change="changeProvider"
          >
            <ElOption
              v-for="item in externalProviders"
              :key="item.value"
              :label="item.label"
              :value="item.value"
            />
          </ElSelect>
        </ElFormItem>
        <template v-if="channelForm.provider === 'resend'">
          <ElFormItem label="Resend API Key" :required="!editingChannel">
            <ElInput
              v-model="resendForm.apiKey"
              type="password"
              show-password
              autocomplete="new-password"
              :placeholder="editingChannel ? '留空保留现有密钥' : 're_开头的发送密钥'"
            />
          </ElFormItem>
          <ElFormItem label="发件地址" :required="!editingChannel">
            <ElInput
              v-model="resendForm.fromAddress"
              :placeholder="editingChannel ? '留空保留现有发件地址' : 'FeatherNest <noreply@sakurakugu.com>'"
            />
          </ElFormItem>
          <ElFormItem label="收件地址" :required="!editingChannel">
            <ElInput
              v-model="resendForm.to"
              :placeholder="editingChannel ? '留空保留现有收件地址' : '多个邮箱用英文逗号分隔，最多 50 个'"
            />
          </ElFormItem>
          <ElFormItem label="回复地址">
            <ElInput
              v-model="resendForm.replyTo"
              :placeholder="editingChannel ? '留空保留现有回复地址' : '可选，填写已通过 Cloudflare 转发的收信地址'"
            />
          </ElFormItem>
          <p class="form-hint">
            发件域名须在 Resend 验证。配置加密保存且不回显，编辑时仅更新填写的项目。收信继续使用 Cloudflare
            转发。多个收件人可能互相看到地址，需要隔离时请分别创建渠道。
          </p>
        </template>
        <template v-else-if="channelForm.provider === 'wxpusher'">
          <ElFormItem label="AppToken" :required="!editingChannel">
            <ElInput
              v-model="wxpusherForm.appToken"
              type="password"
              show-password
              autocomplete="new-password"
              placeholder="WXPusher 应用令牌"
            />
          </ElFormItem>
          <ElFormItem label="UID">
            <ElInput
              v-model="wxpusherForm.uids"
              :placeholder="editingChannel ? '填写以更新 UID；留空保留现有值' : 'UID_xxx,UID_yyy'"
            />
          </ElFormItem>
          <ElFormItem label="主题 ID">
            <ElInput
              v-model="wxpusherForm.topicIds"
              :placeholder="editingChannel ? '填写以更新主题 ID；留空保留现有值' : '多个 ID 用英文逗号分隔，例如 123,456'"
            />
          </ElFormItem>
          <p class="form-hint">
            UID 和主题 ID 至少配置一种；每次最多 2000 个 UID 或 5 个主题 ID。编辑时仅更新填写的项目，留空保留原配置。
          </p>
        </template>
        <template v-else>
          <ElFormItem
            :label="editingChannel ? '替换配置（留空保留现有密钥）' : '平台配置'"
            required
          >
            <ElInput v-model="channelForm.configJson" :placeholder="configExamples[channelForm.provider]" />
          </ElFormItem>
          <p class="form-hint">
            配置以 JSON 字符串键值保存并加密。{{
              channelForm.provider === 'webhook' ||
              channelForm.provider === 'ntfy' ||
              channelForm.provider === 'feishu' ||
              channelForm.provider === 'dingtalk'
                ? 'Webhook 地址必须使用 HTTPS 且不能指向内网。'
                : ''
            }}
          </p>
        </template>
        </ElForm>
      </div>
      <template #footer>
        <div class="manager-dialog-footer">
          <span>配置会加密保存，编辑时仅更新填写的项目</span>
          <ElButton @click="channelDialog = false">取消</ElButton>
          <ElButton type="primary" :loading="saving" @click="saveChannel">保存</ElButton>
        </div>
      </template>
    </ElDialog>

    <ElDialog
      v-model="sampleDialog"
      class="manager-dialog"
      width="min(720px, 94vw)"
    >
      <template #header>
        <div class="manager-dialog-header">
          <i />
          <strong>调用示例</strong>
        </div>
      </template>
      <div class="sample-wrap">
        <p class="sample-endpoint">
          <span class="method">POST</span>
          <code>{{ sendEndpoint }}</code>
          <span class="soft-chip">需要令牌</span>
        </p>
        <p class="sample-hint">
          不传 channel_ids 时使用默认渠道，传入时按数组顺序选择允许渠道。并发模式同时发送，顺序模式在首个成功后停止。results 只包含已尝试的渠道。
          content_type 可选 text（纯文本）、markdown、html，不传时使用令牌的默认文本类型。
        </p>
        <p class="sample-hint">
          例如："channel_ids": ["渠道ID"], "content_type": "markdown"。WXPusher、PushPlus 支持三种类型；
          企业微信、钉钉支持 Markdown；Bark、飞书按纯文本发送，HTML 在不支持的渠道转换为纯文本。
        </p>
        <pre class="code-sample">{{ curlExample }}</pre>
        <div class="sample-actions">
          <ElButton size="small" @click="copy(curlExample)">复制 cURL 示例</ElButton>
        </div>
      </div>
      <template #footer>
        <div class="manager-dialog-footer">
          <span>需要推送令牌</span>
          <ElButton @click="sampleDialog = false">关闭</ElButton>
        </div>
      </template>
    </ElDialog>

    <ElDialog
      v-model="tokenResultDialog"
      class="manager-dialog"
      width="min(560px, 94vw)"
    >
      <template #header>
        <div class="manager-dialog-header">
          <i />
          <strong>新令牌</strong>
        </div>
      </template>
      <div class="token-result-body">
        <p class="token-result-tip">令牌只显示这一次，请立即复制并保存到脚本的密钥管理中。</p>
        <div class="token-result-value">
          <code>{{ createdToken?.token }}</code>
          <ElButton v-if="createdToken" size="small" @click="copy(createdToken.token)">
            复制令牌
          </ElButton>
        </div>
      </div>
      <template #footer>
        <div class="manager-dialog-footer">
          <span>关闭后将无法再次查看</span>
          <ElButton type="primary" @click="tokenResultDialog = false">完成</ElButton>
        </div>
      </template>
    </ElDialog>
  </div>
</template>

<style scoped>
@import '@feathernest/ui/styles/media.css';

.push-manager .manager-head {
  flex-wrap: nowrap;
  align-items: flex-start;
}

.push-manager .manager-head-actions {
  flex-wrap: wrap;
  justify-content: flex-end;
}

.push-manager .manager-date {
  overflow: hidden;
  text-overflow: ellipsis;
}

.push-manager .push-list {
  flex: 1;
  min-height: 0;
  overflow: auto;
  padding-bottom: 24px;
}

.push-channels-table {
  min-width: 940px;
}

.push-tokens-table {
  min-width: 1080px;
}

.manager-stack {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.manager-stack strong {
  overflow: hidden;
  color: var(--manager-ink);
  font-size: 12.5px;
  font-weight: 500;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.manager-title {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}

.manager-title small {
  flex: none;
  padding: 1px 5px;
  border: 1px solid var(--manager-line);
  border-radius: 3px;
  color: var(--manager-muted);
  font-size: 9.5px;
  font-weight: 400;
  line-height: 1.5;
}

.platform {
  color: var(--manager-ink-2);
  font-size: 12px;
}

.id-cell {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}

.d-code {
  color: var(--manager-ink-2);
  font-family: Consolas, 'Courier New', monospace;
  font-size: 11px;
}

.mini-link {
  flex: none;
  color: var(--el-color-primary);
  font-size: 11.5px;
  white-space: nowrap;
}

.mini-link:hover {
  text-decoration: underline;
  text-underline-offset: 3px;
}

.channel-tags {
  display: flex;
  flex-wrap: nowrap;
  gap: 4px;
  min-width: 0;
  overflow: hidden;
}

.d-tag {
  display: inline-flex;
  align-items: center;
  max-width: 100%;
  padding: 1px 6px;
  border: 1px solid var(--manager-line);
  border-radius: 3px;
  background: var(--manager-hover);
  color: var(--manager-ink-2);
  font-size: 10.5px;
  line-height: 1.6;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.token-result-body {
  padding: 16px 20px 4px;
}

.token-result-tip {
  margin: 0 0 12px;
  color: var(--manager-muted);
  font-size: 11.5px;
  line-height: 1.7;
}

.token-result-value {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 10px 12px;
  border: 1px solid var(--manager-line);
  border-radius: 5px;
  background: var(--manager-hover);
}

.token-result-value code {
  min-width: 0;
  overflow-wrap: anywhere;
  color: var(--manager-ink-2);
  font-family: Consolas, 'Courier New', monospace;
  font-size: 11.5px;
}

.manager-dialog .sample-wrap {
  max-width: none;
  padding: 16px 20px 4px;
}

.sample-wrap {
  max-width: 780px;
  padding-top: 20px;
  padding-bottom: 24px;
}

.sample-endpoint {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  margin: 0 0 10px;
  color: var(--manager-ink);
  font-family: Consolas, 'Courier New', monospace;
  font-size: 12px;
}

.sample-endpoint code {
  min-width: 0;
  overflow-wrap: anywhere;
}

.method {
  padding: 2px 6px;
  border-radius: 4px;
  background: var(--el-color-primary-light-9);
  color: var(--el-color-primary-dark-2);
  font-size: 10.5px;
}

.soft-chip {
  display: inline-flex;
  align-items: center;
  padding: 2px 6px;
  border: 1px solid var(--manager-line);
  border-radius: 3px;
  color: var(--manager-muted);
  font-family: inherit;
  font-size: 10px;
  line-height: 1.5;
}

.sample-hint {
  margin: 0 0 14px;
  color: var(--manager-muted);
  font-size: 11.5px;
  line-height: 1.9;
}

.code-sample {
  overflow-x: auto;
  margin: 0;
  padding: 12px 14px;
  border: 1px solid var(--manager-line);
  border-radius: 5px;
  background: var(--manager-hover);
  color: var(--manager-ink-2);
  font-family: Consolas, 'Courier New', monospace;
  font-size: 11px;
  line-height: 1.65;
  white-space: pre;
}

.sample-actions {
  display: flex;
  gap: 8px;
  margin-top: 12px;
}

.text-btn {
  color: var(--manager-muted);
  font-size: 11px;
}

.text-btn:hover {
  color: var(--el-color-primary);
}

.text-type-group {
  display: flex;
  gap: 6px;
  width: 100%;
}

.text-type-option {
  flex: 1;
  height: 30px;
  border: 1px solid var(--manager-line);
  border-radius: 4px;
  background: var(--manager-bg);
  color: var(--manager-ink-2);
  font: inherit;
  font-size: 12px;
  cursor: pointer;
  transition:
    border-color 0.14s,
    background 0.14s,
    color 0.14s;
}

.text-type-option:hover {
  border-color: var(--el-border-color-dark, #d4d7de);
  color: var(--manager-ink);
}

.text-type-option.is-active {
  border-color: var(--el-color-primary);
  background: var(--el-color-primary-light-9);
  color: var(--el-color-primary);
}

.form-hint {
  margin: 0;
  color: var(--manager-muted);
  font-size: 11.5px;
  line-height: 1.65;
}

.manager-dialog :deep(.el-form-item__label) {
  color: var(--manager-muted);
  font-size: 12px;
}

@media (max-width: 760px) {
  .push-manager {
    padding: 20px 16px 0;
  }

  .push-manager .manager-head {
    gap: 10px;
  }

  .token-result-value {
    align-items: flex-start;
    flex-direction: column;
  }
}
</style>
