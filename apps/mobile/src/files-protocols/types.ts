import type { components } from '../../../../packages/api/src/generated/system'
import type { WebDAVCredentialInfo } from '../../../../packages/domain/src/auth/types'

export type ProtocolSettings = components['schemas']['ProtocolSettingsRead']
export type S3Space = components['schemas']['SpaceRead']
export type S3Credential = components['schemas']['CredentialRead']
export type S3CredentialCreated = components['schemas']['CredentialCreated']
export type FileExplorer = components['schemas']['FileExplorerRead']

export type WebDAVCredential = WebDAVCredentialInfo

/** 页面四个分区，对应云端「文件协议设置」里的标签。 */
export type FileProtocolTab = 'overview' | 'webdav' | 's3' | 'git'

/** 明确选中的文件夹，根目录不能作为协议入口。 */
export type FolderPick = { folderId: string; path: string }

/** WebDAV 访问密码只在创建时返回一次。 */
export type WebDAVSecret = { username: string; token: string }

/** Git 访问令牌只在发放时返回一次。 */
export type GitSecret = { username: string; token: string }

/** 云端 Git 仓库列表项，字段与后端 /files/protocols/git 返回一致。 */
export interface GitRepository {
  id: string
  name: string
  root_folder_id: string | null
  path: string | null
  url: string
  enabled: boolean
  head: string | null
  pending: number
  tokens: { id: string; label: string; read_only: boolean }[]
}

/** main 分支的提交信息（后端最多返回最近 50 条）。 */
export interface GitCommit {
  oid: string
  date: string
  author: string
  message: string
}

/** 一次提交中的文件变化，version 是恢复该文件时应使用的提交。 */
export interface GitChange {
  name: string
  status: string
  version: string
}
