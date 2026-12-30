import React, { useState } from 'react'
import { Label } from './parts'
import { WebDAVPanel } from './files-protocols/WebDAVPanel'
import { S3Panel } from './files-protocols/S3Panel'
import { GitPanel } from './files-protocols/GitPanel'
import { SettingsSegmented } from './settings/ui'
import type { FileProtocolTab } from './files-protocols/types'

export type FilesProtocolsProps = { folderId?: string | null }

const tabs: string[][] = [
  ['webdav', 'WebDAV 同步'],
  ['s3', 'S3 连接'],
  ['git', 'Git 版本管理'],
]

/** 云端「文件协议设置」的手机端入口：WebDAV、S3 与 Git 版本管理。 */
export function FilesProtocols({ folderId = null }: FilesProtocolsProps = {}) {
  const [tab, setTab] = useState<FileProtocolTab>('webdav')
  const header = (
    <>
      <Label>管理 WebDAV 同步、S3 连接与 Git 版本管理的入口和访问凭证。</Label>
      <SettingsSegmented
        accessibilityLabel="文件协议分类"
        items={tabs}
        value={tab}
        onChange={(value) => setTab(value as FileProtocolTab)}
        equal
      />
    </>
  )
  switch (tab) {
    case 's3':
      return <S3Panel folderId={folderId} header={header} />
    case 'git':
      return <GitPanel folderId={folderId} header={header} />
    default:
      return <WebDAVPanel folderId={folderId} header={header} />
  }
}
