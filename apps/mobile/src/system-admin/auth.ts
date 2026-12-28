import type { AuthSettings, AuthSettingsUpdatePayload, CaptchaProvider } from './types'

/** 认证设置编辑表单：密钥只保存本次输入，读取时始终为空。 */
export interface AuthForm {
  captcha_provider: CaptchaProvider
  turnstile_site_key: string
  turnstile_secret_key: string
  clear_turnstile_secret: boolean
  tencent_captcha_app_id: string
  tencent_captcha_app_secret_key: string
  clear_tencent_captcha_app_secret: boolean
  tencent_captcha_region: string
  aliyun_captcha_access_key_id: string
  aliyun_captcha_access_key_secret: string
  clear_aliyun_captcha_access_key_secret: boolean
  aliyun_captcha_scene_id: string
  aliyun_captcha_prefix: string
  aliyun_captcha_endpoint: string
  oidc_enabled: boolean
  oidc_issuer: string
  oidc_client_id: string
  oidc_client_secret: string
  clear_oidc_client_secret: boolean
  oidc_scopes: string
  oidc_provider_name: string
  oidc_allowed_emails: string
  oidc_allowed_subjects: string
  oidc_redirect_uri: string
  oidc_redirect_path: string
}

/** 云端只返回密钥是否已保存，校验时用它判断省略的密钥能否沿用。 */
export interface AuthSecretPresence {
  turnstile: boolean
  tencent: boolean
  aliyun: boolean
  oidc: boolean
}

export const CAPTCHA_PROVIDER_ITEMS: string[][] = [
  ['', '关闭'],
  ['turnstile', 'Cloudflare Turnstile'],
  ['tencent', '腾讯云验证码'],
  ['aliyun', '阿里云验证码 2.0'],
]

const CAPTCHA_PROVIDERS = ['', 'turnstile', 'tencent', 'aliyun']
const DEFAULT_REGION = 'ap-guangzhou'
const DEFAULT_ALIYUN_ENDPOINT = 'captcha.cn-shanghai.aliyuncs.com'
const DEFAULT_SCOPES = 'openid profile email'
const DEFAULT_PROVIDER_NAME = '统一身份认证'

function text(value: unknown): string {
  return typeof value === 'string' ? value : ''
}

function normalizeProvider(value: unknown): CaptchaProvider {
  if (typeof value === 'string' && CAPTCHA_PROVIDERS.indexOf(value) >= 0)
    return value as CaptchaProvider
  return ''
}

/** 从云端返回构建表单，密钥输入与清除勾选一律重置。 */
export function authFormFromSettings(data: AuthSettings): AuthForm {
  return {
    captcha_provider: normalizeProvider(data.captcha_provider),
    turnstile_site_key: text(data.turnstile_site_key),
    turnstile_secret_key: '',
    clear_turnstile_secret: false,
    tencent_captcha_app_id: text(data.tencent_captcha_app_id),
    tencent_captcha_app_secret_key: '',
    clear_tencent_captcha_app_secret: false,
    tencent_captcha_region: text(data.tencent_captcha_region) || DEFAULT_REGION,
    aliyun_captcha_access_key_id: text(data.aliyun_captcha_access_key_id),
    aliyun_captcha_access_key_secret: '',
    clear_aliyun_captcha_access_key_secret: false,
    aliyun_captcha_scene_id: text(data.aliyun_captcha_scene_id),
    aliyun_captcha_prefix: text(data.aliyun_captcha_prefix),
    aliyun_captcha_endpoint: text(data.aliyun_captcha_endpoint) || DEFAULT_ALIYUN_ENDPOINT,
    oidc_enabled: data.oidc_enabled === true,
    oidc_issuer: text(data.oidc_issuer),
    oidc_client_id: text(data.oidc_client_id),
    oidc_client_secret: '',
    clear_oidc_client_secret: false,
    oidc_scopes: text(data.oidc_scopes) || DEFAULT_SCOPES,
    oidc_provider_name: text(data.oidc_provider_name) || DEFAULT_PROVIDER_NAME,
    oidc_allowed_emails: text(data.oidc_allowed_emails),
    oidc_allowed_subjects: text(data.oidc_allowed_subjects),
    oidc_redirect_uri: text(data.oidc_redirect_uri),
    oidc_redirect_path: text(data.oidc_redirect_path) || '/',
  }
}

/** 提取已保存密钥的布尔标记，供提交校验使用。 */
export function authSecretPresence(data: AuthSettings): AuthSecretPresence {
  return {
    turnstile: data.has_turnstile_secret === true,
    tencent: data.has_tencent_captcha_app_secret === true,
    aliyun: data.has_aliyun_captcha_access_key_secret === true,
    oidc: data.has_oidc_client_secret === true,
  }
}

/** 比较两份认证表单是否一致（含密钥输入与清除勾选）。 */
export function authFormEquals(left: AuthForm, right: AuthForm): boolean {
  const keys = Object.keys(left) as (keyof AuthForm)[]
  if (keys.length !== Object.keys(right).length) return false
  return keys.every((key) => left[key] === right[key])
}

/** 密钥字段留空表示沿用（undefined），勾选清除时发送空字符串。 */
export function collectSecretInput(clear: boolean, value: string): string | undefined {
  if (clear) return ''
  const trimmed = value.trim()
  return trimmed || undefined
}

/** 组装保存认证设置的 PUT 请求体，普通字段按云端行为去除首尾空白。 */
export function buildAuthPayload(form: AuthForm): AuthSettingsUpdatePayload {
  const payload: AuthSettingsUpdatePayload = {
    captcha_provider: normalizeProvider(form.captcha_provider),
    turnstile_site_key: form.turnstile_site_key.trim(),
    tencent_captcha_app_id: form.tencent_captcha_app_id.trim(),
    tencent_captcha_region: form.tencent_captcha_region.trim(),
    aliyun_captcha_access_key_id: form.aliyun_captcha_access_key_id.trim(),
    aliyun_captcha_scene_id: form.aliyun_captcha_scene_id.trim(),
    aliyun_captcha_prefix: form.aliyun_captcha_prefix.trim(),
    aliyun_captcha_endpoint: form.aliyun_captcha_endpoint.trim(),
    oidc_enabled: form.oidc_enabled,
    oidc_issuer: form.oidc_issuer.trim(),
    oidc_client_id: form.oidc_client_id.trim(),
    oidc_scopes: form.oidc_scopes.trim(),
    oidc_provider_name: form.oidc_provider_name.trim(),
    oidc_allowed_emails: form.oidc_allowed_emails.trim(),
    oidc_allowed_subjects: form.oidc_allowed_subjects.trim(),
    oidc_redirect_uri: form.oidc_redirect_uri.trim(),
    oidc_redirect_path: form.oidc_redirect_path.trim(),
  }
  const turnstileSecret = collectSecretInput(form.clear_turnstile_secret, form.turnstile_secret_key)
  if (turnstileSecret !== undefined) payload.turnstile_secret_key = turnstileSecret
  const tencentSecret = collectSecretInput(
    form.clear_tencent_captcha_app_secret,
    form.tencent_captcha_app_secret_key,
  )
  if (tencentSecret !== undefined) payload.tencent_captcha_app_secret_key = tencentSecret
  const aliyunSecret = collectSecretInput(
    form.clear_aliyun_captcha_access_key_secret,
    form.aliyun_captcha_access_key_secret,
  )
  if (aliyunSecret !== undefined) payload.aliyun_captcha_access_key_secret = aliyunSecret
  const oidcSecret = collectSecretInput(form.clear_oidc_client_secret, form.oidc_client_secret)
  if (oidcSecret !== undefined) payload.oidc_client_secret = oidcSecret
  return payload
}

type StringField = Exclude<keyof AuthSettingsUpdatePayload, 'captcha_provider' | 'oidc_enabled'>

const TEXT_LIMITS: Array<[StringField, string, number]> = [
  ['turnstile_site_key', 'Turnstile 站点密钥', 255],
  ['turnstile_secret_key', 'Turnstile 服务端密钥', 10000],
  ['tencent_captcha_app_id', '腾讯云验证码应用 ID', 100],
  ['tencent_captcha_app_secret_key', '腾讯云验证码应用密钥', 10000],
  ['tencent_captcha_region', '腾讯云验证码接口地域', 64],
  ['aliyun_captcha_access_key_id', '阿里云 AccessKey ID', 255],
  ['aliyun_captcha_access_key_secret', '阿里云 AccessKey Secret', 10000],
  ['aliyun_captcha_scene_id', '阿里云验证码场景 ID', 100],
  ['aliyun_captcha_prefix', '阿里云验证码前端前缀', 255],
  ['aliyun_captcha_endpoint', '阿里云验证码接口端点', 255],
  ['oidc_issuer', 'OIDC Issuer', 500],
  ['oidc_client_id', 'OIDC Client ID', 255],
  ['oidc_client_secret', 'OIDC Client Secret', 10000],
  ['oidc_scopes', 'OIDC Scopes', 255],
  ['oidc_provider_name', 'OIDC 登录按钮名称', 100],
  ['oidc_allowed_emails', '允许登录邮箱', 2000],
  ['oidc_allowed_subjects', '允许登录 Subject', 2000],
  ['oidc_redirect_uri', 'OIDC 回调地址', 500],
  ['oidc_redirect_path', '登录成功跳转路径', 255],
]

function secretPresent(value: string | undefined, previous: boolean): boolean {
  return value === undefined ? previous : value.length > 0
}

/** 提交前校验：镜像后端认证配置的完整性、地址格式与字段长度限制。 */
export function validateAuthPayload(
  payload: AuthSettingsUpdatePayload,
  presence: AuthSecretPresence,
): string[] {
  const problems: string[] = []

  for (const [key, label, max] of TEXT_LIMITS) {
    const value = payload[key]
    if (typeof value === 'string' && value.length > max)
      problems.push(label + '不能超过 ' + max + ' 个字符')
  }

  const provider = payload.captcha_provider
  if (provider === 'turnstile') {
    const missing: string[] = []
    if (!payload.turnstile_site_key) missing.push('站点密钥（Site Key）')
    if (!secretPresent(payload.turnstile_secret_key, presence.turnstile))
      missing.push('服务端密钥（Secret Key）')
    if (missing.length)
      problems.push('启用 Cloudflare Turnstile 需要填写：' + missing.join('、'))
  } else if (provider === 'tencent') {
    const missing: string[] = []
    if (!payload.tencent_captcha_app_id) missing.push('应用 ID（CaptchaAppId）')
    if (!secretPresent(payload.tencent_captcha_app_secret_key, presence.tencent))
      missing.push('应用密钥（AppSecretKey）')
    if (missing.length) problems.push('启用腾讯云验证码需要填写：' + missing.join('、'))
  } else if (provider === 'aliyun') {
    const missing: string[] = []
    if (!payload.aliyun_captcha_access_key_id) missing.push('AccessKey ID')
    if (!secretPresent(payload.aliyun_captcha_access_key_secret, presence.aliyun))
      missing.push('AccessKey Secret')
    if (!payload.aliyun_captcha_scene_id) missing.push('场景 ID（SceneId）')
    if (!payload.aliyun_captcha_prefix) missing.push('前端前缀（Prefix）')
    if (missing.length) problems.push('启用阿里云验证码需要填写：' + missing.join('、'))
  } else if (provider !== '') {
    problems.push('人机验证方案无效，请重新选择')
  }

  if (payload.oidc_enabled) {
    const missing: string[] = []
    if (!payload.oidc_issuer) missing.push('Issuer')
    if (!payload.oidc_client_id) missing.push('Client ID')
    if (!secretPresent(payload.oidc_client_secret, presence.oidc))
      missing.push('Client Secret')
    if (missing.length) problems.push('启用 OIDC 需要同时填写：' + missing.join('、'))
    if (
      payload.oidc_issuer &&
      !payload.oidc_issuer.startsWith('http://') &&
      !payload.oidc_issuer.startsWith('https://')
    )
      problems.push('OIDC Issuer 必须是完整的 http(s) 地址')
  }

  // 后端会把空白的跳转路径回落为 /，此处保持一致。
  const redirectPath = payload.oidc_redirect_path || '/'
  if (!redirectPath.startsWith('/') || redirectPath.startsWith('//'))
    problems.push('OIDC 登录成功跳转路径必须是站内相对路径（以 / 开头，且不能以 // 开头）')

  return problems
}
