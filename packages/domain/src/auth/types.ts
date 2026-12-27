import type { paths } from '@feathernest/api/generated/system'

export type AccessCredentialInfo =
  paths['/auth/credentials']['get']['responses'][200]['content']['application/json'][number]

export interface AuthUser {
  id: string
  username: string
  about: string | null
  created_at: string
}

export interface AuthCaptchaProof {
  captcha_token?: string
  captcha_randstr?: string
}

export interface LoginPayload extends AuthCaptchaProof {
  username: string
  password: string
}

export type AuthCaptchaProvider = 'turnstile' | 'tencent' | 'aliyun'

export interface AuthCaptchaConfig {
  provider: AuthCaptchaProvider
  site_key?: string | null
  app_id?: string | null
  scene_id?: string | null
  prefix?: string | null
}

export interface AuthOidcConfig {
  provider_name: string
  authorize_path: string
}

export interface AuthQrLoginConfig {
  scheme_prefix: string
}

export interface AuthCapabilities {
  captcha: AuthCaptchaConfig | null
  oidc: AuthOidcConfig | null
  qr_login: AuthQrLoginConfig
}

export const DEFAULT_AUTH_CAPABILITIES: AuthCapabilities = {
  captcha: null,
  oidc: null,
  qr_login: { scheme_prefix: 'feathernest://qr-login?token=' },
}

export interface QrLoginStartResponse {
  qr_id: string
  poll_secret: string
  qr_content: string
}

export interface QrLoginPollResponse {
  status: 'pending' | 'confirmed'
}

export interface QrLoginTicketInfo {
  status: 'pending' | 'confirmed'
  created_at: string | null
  scanned_at: string | null
  requester_device: string | null
  requester_platform: string | null
  requester_ip: string | null
}

export type AuthSessionMode = 'browser-session' | 'device-token'
export type DeviceSessionType = 'desktop' | 'phone' | 'mcp' | 'webdav' | 'other'
export type DeviceSessionScope = 'full_client' | 'mcp_readonly' | 'mcp_full'

export interface DeviceSessionInfo {
  id: string
  device_name: string
  device_type: DeviceSessionType
  scope: DeviceSessionScope
  client_version: string | null
  platform: string | null
  last_ip: string | null
  last_user_agent: string | null
  expires_at: string
  last_used_at: string
  created_at: string
  revoked_at: string | null
}

export interface DeviceLoginPayload extends LoginPayload {
  device_name: string
  client_device_id: string
  device_type: DeviceSessionType
  scope: 'full_client'
  client_version?: string
  platform?: string
}

export interface DeviceSessionListItem extends DeviceSessionInfo {
  device_type: Exclude<DeviceSessionType, 'webdav' | 'mcp'>
  kind: 'device'
  is_current: boolean
}

export interface BrowserSessionInfo {
  id: string
  kind: 'browser'
  device_name: string
  device_type: 'browser'
  platform: string | null
  last_ip: string | null
  last_user_agent: string | null
  expires_at: string
  last_used_at: string
  created_at: string
  is_current: boolean
}

export type LoginSessionInfo = DeviceSessionListItem | BrowserSessionInfo

export interface DeviceLoginResponse {
  token: string
  expires_at: string
  session: DeviceSessionInfo
  user: AuthUser
}

export interface WebDAVCredentialInfo {
  id: string
  username: string
  root_folder_id: string | null
  root_folder_name: string | null
  root_folder_path: string | null
  /** 是否在 WebDAV 根目录下暴露入口文件夹这一层 */
  root_folder_exposed: boolean
  created_at: string
  last_used_at: string
  last_ip: string | null
  expires_at: string
  revoked_at: string | null
}

export interface WebDAVCredentialCreatePayload {
  username: string
  root_folder_id: string
  root_folder_exposed: boolean
}

export interface WebDAVCredentialUpdatePayload {
  root_folder_id: string
  root_folder_exposed: boolean
}

export interface WebDAVCredentialCreateResponse {
  token: string
  expires_at: string
  session: DeviceSessionInfo
}

export interface AuthSessionDriver {
  mode: AuthSessionMode
  登录: (payload: LoginPayload) => Promise<AuthUser | null | void>
  登出: () => Promise<void>
  获取当前用户: () => Promise<AuthUser>
  清除会话?: () => void | Promise<void>
}

export interface ProfileUpdatePayload {
  username?: string
  about?: string | null
}
