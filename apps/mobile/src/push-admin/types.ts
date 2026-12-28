/** 推送管理接口类型：字段与云端 notifications 接口保持一致。 */

export type PushProvider =
  | 'bark'
  | 'serverchan'
  | 'pushplus'
  | 'wxpusher'
  | 'ntfy'
  | 'phone'
  | 'wecom'
  | 'feishu'
  | 'dingtalk'
  | 'webhook'
  | 'resend'

export type ExternalPushProvider = Exclude<PushProvider, 'phone'>
export type PushSendMode = 'parallel' | 'sequential'
export type PushContentType = 'text' | 'markdown' | 'html'
export type PhonePushIcon = 'bell' | 'todo' | 'alert' | 'chat' | 'server' | 'mail'

export interface PushChannel {
  id: string
  name: string
  provider: PushProvider
  enabled: boolean
  has_config?: boolean
  created_at: string
  updated_at: string
}

export interface PushToken {
  id: string
  name: string
  channel_ids: string[]
  default_channel_ids: string[]
  send_mode: PushSendMode
  default_content_type: PushContentType
  enabled: boolean
  last_used_at: string | null
  created_at: string
}

/** 令牌列表行；internal 为友链每日汇总的虚拟内部令牌。 */
export interface PushTokenRow extends PushToken {
  internal: boolean
}

export interface PushTokenCreated extends PushToken {
  token: string
}

export interface PushResult {
  channel_id: string
  name: string
  success: boolean
  error?: string | null
}

export interface PushRecordChannel {
  id: string
  name: string
}

export interface PushRecord {
  id: string
  created_at: string
  finished_at: string | null
  interrupted: boolean
  source: string
  token_id: string | null
  token_name: string | null
  resend_of: string | null
  title: string
  content_type: PushContentType
  send_mode: PushSendMode
  channels: PushRecordChannel[]
  results: PushResult[]
}

export interface PushRecordDetail extends PushRecord {
  content: string
}

export interface PushRecordList {
  items: PushRecord[]
  total: number
}

export interface PhonePushDevice {
  session_id: string
  enabled: boolean
  note?: string
  device_name: string
  online: boolean
  created_at: string
}

export interface PhonePushConfig {
  icon: PhonePushIcon
  send_mode: PushSendMode
  default_enabled: boolean
  devices: PhonePushDevice[]
}

export interface PhonePushDeviceUpdate {
  session_id: string
  enabled: boolean
  note: string
}

/** 设备数组即发送优先级顺序。 */
export interface PhonePushUpdate {
  icon: PhonePushIcon
  send_mode: PushSendMode
  default_enabled: boolean
  devices: PhonePushDeviceUpdate[]
}

export interface FriendLinkChannelsConfig {
  send_mode: PushSendMode
  channel_ids: string[]
  default_channel_ids: string[]
}

export interface PushChannelCreatePayload {
  name: string
  provider: ExternalPushProvider
  config: Record<string, string>
}

export interface PushChannelUpdatePayload {
  name?: string
  config?: Record<string, string>
  enabled?: boolean
}

export interface PushTokenPayload {
  name: string
  channel_ids: string[]
  default_channel_ids: string[]
  send_mode: PushSendMode
  default_content_type: PushContentType
}

export interface PushTokenUpdatePayload {
  name?: string
  channel_ids?: string[]
  default_channel_ids?: string[]
  send_mode?: PushSendMode
  default_content_type?: PushContentType
  enabled?: boolean
}

export interface ChannelTestResult {
  success: boolean
  error: string | null
}

export type ChannelSortField = 'name' | 'provider' | 'id' | 'status' | 'created_at'
export type TokenSortField =
  | 'name'
  | 'channel_count'
  | 'default_channel_count'
  | 'default_content_type'
  | 'last_used_at'
  | 'status'

export type PushRecordStatus = 'success' | 'partial' | 'failed' | 'sending' | 'unknown'

/** 渠道编辑草稿：特殊平台使用独立字段，其余平台直接编辑配置 JSON。 */
export interface ChannelDraft {
  id: string
  name: string
  provider: ExternalPushProvider
  configText: string
  apiKey: string
  fromAddress: string
  to: string
  replyTo: string
  appToken: string
  uids: string
  topicIds: string
}

/** 调用令牌编辑草稿；default_channel_ids 的顺序就是顺序发送优先级。 */
export interface TokenDraft {
  id: string
  name: string
  channel_ids: string[]
  default_channel_ids: string[]
  send_mode: PushSendMode
  default_content_type: PushContentType
}

/** 手机推送设备的可编辑形态，保留服务端返回的只读展示字段。 */
export interface PhoneDeviceDraft extends PhonePushDevice {
  note: string
}

export interface PhonePushDraft {
  icon: PhonePushIcon
  send_mode: PushSendMode
  default_enabled: boolean
  devices: PhoneDeviceDraft[]
}
