/** 推送管理界面常量：与云端控制台文案保持一致。 */
import type {
  ExternalPushProvider,
  PhonePushIcon,
  PushContentType,
  PushProvider,
  PushRecordStatus,
} from './types'

export const HISTORY_PAGE_SIZE = 20
export const PHONE_AUTO_REFRESH_MS = 15000
export const INTERNAL_TOKEN_ID = 'internal-friend-links'
export const INTERNAL_TOKEN_NAME = '友链每日汇总'

export const PROVIDER_LABELS: Record<PushProvider, string> = {
  phone: '栖羽手机端',
  bark: 'Bark',
  serverchan: 'Server 酱',
  pushplus: 'PushPlus',
  wxpusher: 'WXPusher',
  ntfy: 'ntfy',
  resend: '邮件（Resend）',
  wecom: '企业微信机器人',
  feishu: '飞书机器人',
  dingtalk: '钉钉机器人',
  webhook: '通用 Webhook',
}

/** 平台选项的顺序与云端页面一致。 */
export const PROVIDER_OPTIONS: string[][] = [
  ['phone', '栖羽手机端'],
  ['bark', 'Bark'],
  ['serverchan', 'Server 酱'],
  ['pushplus', 'PushPlus'],
  ['wxpusher', 'WXPusher'],
  ['ntfy', 'ntfy'],
  ['resend', '邮件（Resend）'],
  ['wecom', '企业微信机器人'],
  ['feishu', '飞书机器人'],
  ['dingtalk', '钉钉机器人'],
  ['webhook', '通用 Webhook'],
]

export const EXTERNAL_PROVIDER_OPTIONS: string[][] = PROVIDER_OPTIONS.filter(
  ([value]) => value !== 'phone',
)

/** 各平台配置示例，新增外部渠道时默认填入。 */
export const CONFIG_EXAMPLES: Record<ExternalPushProvider, string> = {
  bark: '{\n  "device_key": "你的设备推送密钥",\n  "server_url": "https://api.day.app"\n}',
  serverchan: '{\n  "send_key": "你的 SendKey"\n}',
  pushplus: '{\n  "token": "你的 Token"\n}',
  wxpusher: '{\n  "app_token": "你的 AppToken",\n  "uids": "UID_xxx,UID_yyy",\n  "topic_ids": "123,456"\n}',
  ntfy: '{\n  "server_url": "https://ntfy.sh",\n  "topic": "feathernest-你的主题",\n  "token": "可选的 Bearer 令牌",\n  "priority": "default",\n  "tags": "bell"\n}',
  resend:
    '{\n  "api_key": "re_你的发送密钥",\n  "from_address": "FeatherNest <noreply@sakurakugu.com>",\n  "to": "你的收件邮箱",\n  "reply_to": "可选的回复邮箱"\n}',
  wecom: '{\n  "key": "企业微信机器人 Webhook 中的 key"\n}',
  feishu: '{\n  "webhook_url": "https://open.feishu.cn/open-apis/bot/v2/hook/..."\n}',
  dingtalk: '{\n  "webhook_url": "https://oapi.dingtalk.com/robot/send?access_token=...",\n  "secret": "可选的加签密钥"\n}',
  webhook: '{\n  "url": "https://example.com/notify",\n  "method": "POST",\n  "headers": "{}",\n  "body_template": "{\\"title\\":\\"{{title}}\\",\\"content\\":\\"{{content}}\\"}"\n}',
}

export const CONTENT_TYPE_OPTIONS: string[][] = [
  ['text', '纯文本'],
  ['markdown', 'Markdown'],
  ['html', 'HTML'],
]

export const CONTENT_TYPE_LABELS: Record<PushContentType, string> = {
  text: '纯文本',
  markdown: 'Markdown',
  html: 'HTML',
}

export const SEND_MODE_OPTIONS: string[][] = [
  ['parallel', '并发发送'],
  ['sequential', '顺序发送'],
]

export const SEND_MODE_LABELS: Record<'parallel' | 'sequential', string> = {
  parallel: '并发发送',
  sequential: '顺序发送',
}

export const PHONE_ICON_OPTIONS: string[][] = [
  ['bell', '通用铃铛'],
  ['todo', '待办'],
  ['alert', '告警'],
  ['chat', '消息'],
  ['server', '服务器'],
  ['mail', '邮件'],
]

export const PHONE_ICON_LABELS: Record<PhonePushIcon, string> = {
  bell: '通用铃铛',
  todo: '待办',
  alert: '告警',
  chat: '消息',
  server: '服务器',
  mail: '邮件',
}

export const CHANNEL_SORT_OPTIONS: string[][] = [
  ['', '默认排序'],
  ['name', '渠道名称'],
  ['provider', '推送平台'],
  ['id', '渠道 ID'],
  ['status', '状态'],
  ['created_at', '创建时间'],
]

export const TOKEN_SORT_OPTIONS: string[][] = [
  ['', '默认排序'],
  ['name', '令牌名称'],
  ['channel_count', '允许渠道'],
  ['default_channel_count', '默认渠道'],
  ['default_content_type', '默认类型'],
  ['last_used_at', '最近调用'],
  ['status', '状态'],
]

export const SORT_ORDER_OPTIONS: string[][] = [
  ['asc', '升序'],
  ['desc', '降序'],
]

export const HISTORY_STATUS_OPTIONS: string[][] = [
  ['all', '全部状态'],
  ['success', '成功'],
  ['partial', '部分成功'],
  ['failed', '失败'],
  ['sending', '发送中'],
  ['unknown', '结果未知'],
]

export const RECORD_STATUS_LABELS: Record<PushRecordStatus, string> = {
  success: '成功',
  partial: '部分成功',
  failed: '失败',
  sending: '发送中',
  unknown: '结果未知',
}

/** 与后端 _校验渠道配置 的必填键保持一致。 */
export const REQUIRED_CONFIG: Record<ExternalPushProvider, string[]> = {
  bark: ['device_key'],
  serverchan: ['send_key'],
  pushplus: ['token'],
  wxpusher: ['app_token'],
  ntfy: ['topic'],
  wecom: ['key'],
  feishu: ['webhook_url'],
  dingtalk: ['webhook_url'],
  webhook: ['url'],
  resend: ['api_key', 'from_address', 'to'],
}

export const NTFY_PRIORITIES = new Set([
  '1', '2', '3', '4', '5', 'min', 'low', 'default', 'high', 'max', 'urgent',
])

export const WEBHOOK_METHODS = new Set(['POST', 'PUT', 'PATCH', 'GET'])

export const SEND_ENDPOINT_PATH = '/notifications/send'
