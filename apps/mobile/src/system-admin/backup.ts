import type { R2Config, R2Jurisdiction, R2Summary } from './types'

/** 备份保存位置的可选项。 */
export const BACKUP_TARGET_ITEMS: string[][] = [
  ['local', '服务器本地'],
  ['r2', 'Cloudflare R2'],
]

/** Cloudflare R2 辖区选项。 */
export const R2_JURISDICTION_ITEMS: string[][] = [
  ['default', '默认'],
  ['eu', '欧盟'],
  ['fedramp', 'FedRAMP'],
]

/** 新建 R2 表单草稿，已保存的配置回填账号与桶信息，密钥留空等待重新输入。 */
export function r2DraftFromSummary(config: R2Summary | null): R2Config {
  return {
    account_id: config?.account_id ?? '',
    jurisdiction: config?.jurisdiction ?? 'default',
    bucket: config?.bucket ?? '',
    prefix: config?.prefix ?? 'feathernest',
    access_key_id: config?.access_key_id ?? '',
    secret_access_key: '',
  }
}

/** 镜像后端约束校验 R2 表单，返回可直接展示的问题列表。 */
export function validateR2Draft(draft: R2Config, hasSecret: boolean): string[] {
  const problems: string[] = []
  const accountId = draft.account_id.trim()
  if (!/^[a-f0-9]{32}$/.test(accountId)) problems.push('账户 ID 需为 32 位小写十六进制字符')
  const bucket = draft.bucket.trim()
  if (!/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/.test(bucket))
    problems.push('存储桶名称需为 3 到 63 位小写字母、数字或连字符')
  const prefix = draft.prefix.trim().replace(/^\/+|\/+$/g, '')
  if (prefix.length > 180) problems.push('对象前缀不能超过 180 个字符')
  if (
    prefix.includes('\\') ||
    prefix.split('/').some((part) => part === '.' || part === '..')
  )
    problems.push('请填写有效的对象前缀')
  const accessKeyId = draft.access_key_id.trim()
  if (!/^[A-Za-z0-9]{1,96}$/.test(accessKeyId))
    problems.push('访问密钥 ID 只能包含字母和数字，且不超过 96 位')
  if (!hasSecret && !draft.secret_access_key.trim()) problems.push('请填写 R2 秘密密钥')
  return problems
}

/** 将 R2 请求体的文本字段去掉首尾空白，并保留前端选择的辖区类型。 */
export function r2PayloadFromDraft(draft: R2Config): R2Config {
  const jurisdiction: R2Jurisdiction = draft.jurisdiction
  return {
    account_id: draft.account_id.trim(),
    jurisdiction,
    bucket: draft.bucket.trim(),
    prefix: draft.prefix.trim().replace(/^\/+|\/+$/g, ''),
    access_key_id: draft.access_key_id.trim(),
    secret_access_key: draft.secret_access_key.trim(),
  }
}

/** 将字节数格式化为易读的文件大小。 */
export function formatBackupSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B'
  const units = ['B', 'KB', 'MB', 'GB', 'TB']
  const index = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)))
  return (bytes / 1024 ** index).toFixed(index ? 1 : 0) + ' ' + units[index]
}

/** 备份状态对应的中文文案。 */
export function backupStatusLabel(status: BackupRecordStatus): string {
  if (status === 'success') return '备份完成'
  if (status === 'failed') return '备份失败'
  if (status === 'running') return '备份中'
  return status
}

type BackupRecordStatus = 'running' | 'success' | 'failed'
