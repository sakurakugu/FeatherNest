import type { WebDAVCredentialInfo } from '../../../../packages/domain/src/auth/types'

/** API 域有较小的请求体限制，WebDAV 与 Git 统一走网页主域的路径。 */
const API_HOSTS = ['api.sakurakugu.com', 'api.sakurakugu.top']
const MAIN_HOST = 'www.sakurakugu.com'

/** 按云端规则生成 WebDAV 服务器地址，兼容本机与其他自定义接口地址。 */
export function buildWebDAVBase(base: string): string {
  try {
    const url = new URL(base)
    if (API_HOSTS.includes(url.hostname)) url.hostname = MAIN_HOST
    return url.origin + '/dav/'
  } catch {
    return '/dav/'
  }
}

/** 暴露入口文件夹时，在 WebDAV 根地址后追加一层入口文件夹名。 */
export function buildWebDAVCredentialURL(
  base: string,
  credential: Pick<WebDAVCredentialInfo, 'root_folder_exposed' | 'root_folder_name'>,
): string {
  const root = buildWebDAVBase(base)
  if (!credential.root_folder_exposed || !credential.root_folder_name) return root
  return root + encodeURIComponent(credential.root_folder_name) + '/'
}

/** Git 仓库地址 = 接口地址的 origin + 云端返回的 /git/xxx.git 路径。 */
export function buildGitRemoteURL(base: string, path: string): string {
  try {
    const url = new URL(base)
    if (API_HOSTS.includes(url.hostname)) url.hostname = MAIN_HOST
    return url.origin + path
  } catch {
    return path
  }
}

function pad(value: number) {
  return String(value).padStart(2, '0')
}

/** 把后端返回的时间显示为本地 YYYY-MM-DD HH:mm:ss，空值使用指定占位。 */
export function formatDateTime(value: string | null | undefined, fallback = '未记录'): string {
  if (!value) return fallback
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return (
    date.getFullYear() +
    '-' +
    pad(date.getMonth() + 1) +
    '-' +
    pad(date.getDate()) +
    ' ' +
    pad(date.getHours()) +
    ':' +
    pad(date.getMinutes()) +
    ':' +
    pad(date.getSeconds())
  )
}

/** WebDAV 用户名与 Git 令牌名称共用 Basic 认证约束。 */
export function validateBasicUsername(raw: string, label = '用户名'): string {
  const value = raw.trim()
  if (!value) return label === '用户名' ? '请输入用户名' : '请输入 ' + label
  if (value.length > 100) return label + '最多 100 个字符'
  if (value.includes(':')) return label + '不能包含冒号'
  for (const char of value) {
    const code = char.codePointAt(0) ?? 0
    if (code < 32 || code === 127) return label + '包含非法控制字符'
  }
  return ''
}

/** 按后端 SpaceCreate 的校验规则前置提示存储桶名称。 */
export function validateBucketName(raw: string): string {
  const value = raw.trim()
  if (!value) return '请填写存储桶名称'
  if (
    value.length < 3 ||
    value.length > 63 ||
    !/^[a-z0-9][a-z0-9.-]*[a-z0-9]$/.test(value) ||
    value.includes('..')
  )
    return '存储桶名称需要使用 3 至 63 位小写字母、数字、点或连字符'
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(value)) return '存储桶名称不能是 IP 地址'
  return ''
}

/** 按后端 GitCreate 的校验规则前置提示仓库名称。 */
export function validateRepoName(raw: string): string {
  const value = raw.trim()
  if (!value) return '请输入仓库名称'
  if (!/^[A-Za-z0-9][A-Za-z0-9_-]{0,62}$/.test(value))
    return '仓库名须以英文字母或数字开头，可含短横线和下划线，最多 63 个字符'
  return ''
}
