import type { PublicSettings } from '../../modules/系统/types'

export type SSGUpdateMode = 'on_publish' | 'scheduled'

/** 站点运营内容：后台可维护的高频运营配置。 */
export interface 站点备案项 {
  domain: string
  icp: string
  police_number: string
  police_code: string
}

export interface 站点社交链接 {
  name: string
  icon: string
  url: string
}

export interface 站点书签项 {
  title: string
  url: string
  desc: string
  icon: string
  weight: number
  enabled: boolean
}

export interface 站点书签分组 {
  id: string
  name: string
  icon: string
  desc: string
  weight: number
  enabled: boolean
  items: 站点书签项[]
}

export interface 站点项目外链 {
  label: string
  icon: string
  url: string
}

export interface 站点项目项 {
  id: string
  title: string
  description: string
  image: string
  status: string
  tags: string[]
  published: string
  weight: number
  link: 站点项目外链[]
}

export interface 站点内容 {
  title: string
  description: string
  footer: {
    copyright_holder: string
    icp: string
    beian_list: 站点备案项[]
    started_at: string
  }
  profile: {
    avatar: string
    bio: string
    email: string
    links: 站点社交链接[]
  }
  banner: {
    title: string
    typewriter_texts: string[]
  }
  license: {
    name: string
    url: string
  }
  bookmarks: {
    page: {
      title: string
      description: string
      favicon_enabled: boolean
      favicon_api: string
    }
    groups: 站点书签分组[]
  }
  projects: {
    items: 站点项目项[]
  }
}

/** 后台管理设置：在公开设置基础上增加仅后台可见的开关与运维配置 */
export type AdminSettings = PublicSettings & {
  comments_require_approval: boolean
  feed_show_unpublished: boolean
  ssg_update_mode: SSGUpdateMode
  ssg_schedule_interval_minutes: number
}

export interface SSGRebuildResult {
  mode: string
  actual_mode: string
  changed: boolean
  rendered_routes: string[]
  removed_routes: string[]
  total_routes: number
  duration_ms: number
}

export interface SSGStatus {
  configured: boolean
  reachable: boolean
  update_mode: SSGUpdateMode
  schedule_interval_minutes: number
  status: string
  pending: boolean
  last_started_at: string | null
  last_finished_at: string | null
  last_reason: string | null
  last_result: SSGRebuildResult | null
  last_error: string | null
}

export interface SSGRebuildResponse {
  accepted: boolean
  status: string
  mode: string
}

export interface AnnouncementRecord {
  id: string
  title: string
  content: string
  is_active: boolean
  is_deleted: boolean
  deleted_at: string | null
  created_at: string
  updated_at: string
}

export interface AnnouncementListResponse {
  items: AnnouncementRecord[]
  total: number
  page: number
  page_size: number
  pages: number
  active_total: number
  inactive_total: number
  trash_total: number
}

export interface AnnouncementListQuery {
  page: number
  pageSize: number
  isDeleted?: boolean
  isActive?: boolean
  search?: string
  contentState?: 'all' | 'has' | 'empty'
  sortBy?: 'created_at' | 'updated_at' | 'title' | 'deleted_at'
  sortOrder?: 'asc' | 'desc'
}

export interface AnnouncementPayload {
  title: string
  content: string
  is_active: boolean
}

export type 评论状态 = 'pending' | 'approved' | 'rejected'

/** 筛选值：'trash' 表示回收站（已删除的评论） */
export type 评论筛选状态 = 评论状态 | 'trash'

export type 评论排序字段 = 'created_at' | 'like_count' | 'nickname' | 'target_title'

export type 评论排序方向 = 'asc' | 'desc'

export type 评论批量操作 = 'approve' | 'reject' | 'delete'

/** 评论管理排序选项（界面值） */
export type 评论排序选项值 = 'newest' | 'oldest' | 'hot'

export interface 评论路径统计 {
  path: string
  title: string | null
  count: number
}

export interface 评论统计信息 {
  total: number
  pending: number
  approved: number
  rejected: number
  trash: number
  paths: 评论路径统计[]
}

export interface 评论管理信息 {
  id: string
  parent_id: string | null
  reply_to_id: string | null
  reply_to_nickname: string | null
  nickname: string
  avatar: string | null
  content: string
  is_admin: boolean
  status: 评论状态
  like_count: number
  liked: boolean
  created_at: string
  /** 管理列表为平铺结构，该字段恒为空数组 */
  replies: 评论管理信息[]
  target_path: string
  target_title: string | null
  email: string | null
  ip_address: string | null
  user_agent: string | null
  is_deleted: boolean
  deleted_at: string | null
  updated_at: string
}

export interface 评论管理列表响应 {
  items: 评论管理信息[]
  total: number
  page: number
  page_size: number
  pages: number
  counts: 评论统计信息
}

export interface 评论管理列表查询 {
  page: number
  pageSize: number
  status?: 评论状态
  isDeleted?: boolean
  path?: string
  search?: string
  sortBy?: 评论排序字段
  sortOrder?: 评论排序方向
}

export interface 评论批量操作结果 {
  updated: number
}

export interface AIConfig {
  enabled: boolean
  api_format: 'responses' | 'chat_completions'
  base_url: string
  model: string
  max_output_tokens: number | null
  timeout_seconds: number
  system_prompt: string
  reasoning_effort: string
  tool_scope: 'off' | 'readonly' | 'full'
  tool_modules: string[] | null
  max_tool_rounds: number
}

export interface AIToolModule {
  id: string
  name: string
  description: string
}

export type AIConfigPayload = AIConfig & { secret?: string }

export interface AISettings extends AIConfig {
  has_secret: boolean
  secret_updated_at: string | null
  updated_at: string | null
}

export interface AIModel {
  id: string
  name: string
  context_window: number | null
  max_output_tokens: number | null
  reasoning_levels: string[]
  native_endpoints: string[]
}

export interface AITestResponse {
  content: string
  duration_ms: number
  first_token_ms: number | null
  prompt_tokens: number | null
  completion_tokens: number | null
  total_tokens: number | null
  cached_tokens: number | null
  reasoning_tokens: number | null
  tool_calls: number
  finish_reason: string
}

export interface AICallLog extends Omit<AITestResponse, 'content' | 'finish_reason'> {
  id: string
  api_format: string
  model: string
  source: string
  status: string
  finish_reason: string | null
  message_count: number
  error_type: string | null
  error_message: string | null
  created_at: string
}

export interface AICallLogListResponse {
  items: AICallLog[]
  total: number
  page: number
  page_size: number
  pages: number
}

export type MCPScope = 'mcp_readonly' | 'mcp_full'

export interface MCPTokenCreatePayload {
  name: string
  scope: MCPScope
  mcp_modules?: string[] | null
  client_version?: string | null
  platform?: string | null
}

export interface MCPTokenInfo {
  id: string
  name: string
  scope: MCPScope
  mcp_modules: string[] | null
  client_version: string | null
  platform: string | null
  last_ip: string | null
  last_user_agent: string | null
  expires_at: string
  last_used_at: string
  created_at: string
  revoked_at: string | null
}

export interface MCPTokenCreateResponse {
  token: string
  expires_at: string
  credential: MCPTokenInfo
}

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

export interface PushChannel {
  id: string
  name: string
  provider: PushProvider
  enabled: boolean
  has_config: boolean
  created_at: string
  updated_at: string
}

export type PushSendMode = 'parallel' | 'sequential'

export interface PushToken {
  id: string
  name: string
  channel_ids: string[]
  send_mode: PushSendMode
  default_channel_ids: string[]
  default_content_type: PushContentType
  enabled: boolean
  last_used_at: string | null
  created_at: string
}

export type PushContentType = 'text' | 'markdown' | 'html'

export interface PushResult {
  channel_id: string
  name: string
  success: boolean
  error: string | null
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
  channels: { id: string; name: string }[]
  results: PushResult[]
}

export interface PushTokenCreated extends PushToken {
  token: string
}

/** 访客访问记录：相同 IP、设备标识与路径合并为一条并累计次数 */
export interface 访客访问记录 {
  id: string
  ip: string
  user_agent: string
  path: string
  visit_count: number
  first_visited_at: string
  last_visited_at: string
}

/** 访客访问记录查询参数 */
export interface 访客访问列表查询 {
  page: number
  pageSize: number
  keyword?: string
  sortBy?: 'last_visited_at' | 'first_visited_at' | 'visit_count'
  sortOrder?: 'asc' | 'desc'
}

/** 访客访问记录分页响应 */
export interface 访客访问列表响应 {
  items: 访客访问记录[]
  total: number
  page: number
  page_size: number
  pages: number
  total_visits: number
  unique_visitors: number
}

export type CaptchaProvider = '' | 'turnstile' | 'tencent' | 'aliyun'

/** 后台认证扩展配置（人机验证 / OIDC） */
export interface AuthSettings {
  captcha_provider: CaptchaProvider
  turnstile_site_key: string
  has_turnstile_secret: boolean
  tencent_captcha_app_id: string
  has_tencent_captcha_app_secret: boolean
  tencent_captcha_region: string
  aliyun_captcha_access_key_id: string
  has_aliyun_captcha_access_key_secret: boolean
  aliyun_captcha_scene_id: string
  aliyun_captcha_prefix: string
  aliyun_captcha_endpoint: string
  oidc_enabled: boolean
  oidc_issuer: string
  oidc_client_id: string
  has_oidc_client_secret: boolean
  oidc_scopes: string
  oidc_provider_name: string
  oidc_allowed_emails: string
  oidc_allowed_subjects: string
  oidc_redirect_uri: string
  oidc_redirect_path: string
  captcha_ready: boolean
  oidc_ready: boolean
  updated_at: string | null
}

/** 保存认证配置：密钥字段省略表示沿用，空字符串表示清除 */
export interface AuthSettingsUpdatePayload {
  captcha_provider: CaptchaProvider
  turnstile_site_key: string
  turnstile_secret_key?: string
  tencent_captcha_app_id: string
  tencent_captcha_app_secret_key?: string
  tencent_captcha_region: string
  aliyun_captcha_access_key_id: string
  aliyun_captcha_access_key_secret?: string
  aliyun_captcha_scene_id: string
  aliyun_captcha_prefix: string
  aliyun_captcha_endpoint: string
  oidc_enabled: boolean
  oidc_issuer: string
  oidc_client_id: string
  oidc_client_secret?: string
  oidc_scopes: string
  oidc_provider_name: string
  oidc_allowed_emails: string
  oidc_allowed_subjects: string
  oidc_redirect_uri: string
  oidc_redirect_path: string
}
