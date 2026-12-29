import type { PublicSettings } from '../../../../packages/domain/src/system/types'

/** 人机验证方案，空字符串表示关闭。 */
export type CaptchaProvider = '' | 'turnstile' | 'tencent' | 'aliyun'

/** 静态页面生成的增量更新模式。 */
export type SSGUpdateMode = 'on_publish' | 'scheduled'

/** 后台系统设置：公开设置加上仅后台可见的审核、文章流与 SSG 配置。 */
export type AdminSettings = PublicSettings & {
  comments_require_approval: boolean
  feed_show_unpublished: boolean
  ssg_update_mode: SSGUpdateMode
  ssg_schedule_interval_minutes: number
}

/** 后台读取到的认证设置，密钥只返回是否已配置。 */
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

/** 保存认证设置的请求体：密钥字段省略表示沿用，空字符串表示清除。 */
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

/** SSG 服务返回的最近一次生成结果。 */
export interface SSGRebuildResult {
  mode?: string
  actual_mode?: string
  changed?: boolean
  rendered_routes?: string[]
  removed_routes?: string[]
  total_routes?: number
  duration_ms?: number
}

/** SSG 配置与运行状态。 */
export interface SSGStatus {
  configured: boolean
  reachable: boolean
  update_mode: SSGUpdateMode
  schedule_interval_minutes: number
  status: string
  pending?: boolean
  last_started_at?: string | null
  last_finished_at?: string | null
  last_reason?: string | null
  last_result?: SSGRebuildResult | null
  last_error?: string | null
}

/** 触发 SSG 重建的响应。 */
export interface SSGRebuildResponse {
  accepted: boolean
  status: string
  mode: string
}

/** 后台备份的保存目标。 */
export type BackupTarget = 'local' | 'r2'

/** 一条后台备份任务记录。 */
export interface BackupRecord {
  id: string
  target: BackupTarget
  started_at: string
  finished_at: string | null
  status: 'running' | 'success' | 'failed'
  message: string
  object_count: number
  size: number
  sha256: string
  location: string
}

/** R2 配置的脱敏摘要，密钥只返回是否已保存。 */
export interface R2Summary {
  account_id: string
  jurisdiction: R2Jurisdiction
  bucket: string
  prefix: string
  access_key_id: string
  has_secret: boolean
}

/** Cloudflare R2 数据所在辖区。 */
export type R2Jurisdiction = 'default' | 'eu' | 'fedramp'

/** 保存 R2 配置的请求体；秘密密钥留空表示沿用已保存值。 */
export interface R2Config {
  account_id: string
  jurisdiction: R2Jurisdiction
  bucket: string
  prefix: string
  access_key_id: string
  secret_access_key: string
}
