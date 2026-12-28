import React, { useState } from 'react'
import { Text } from 'react-native'
import { useTheme } from '@react-navigation/native'
import { styles as s } from './ui'
import { Choices, Label } from './parts'
import { ProtocolOverview } from './files-protocols/ProtocolOverview'
import { WebDAVPanel } from './files-protocols/WebDAVPanel'
import { S3Panel } from './files-protocols/S3Panel'
import { GitPanel } from './files-protocols/GitPanel'
import type { FileProtocolTab } from './files-protocols/types'

export type FilesProtocolsProps = { folderId?: string | null }

const tabs: string[][] = [
  ['overview', '协议总览'],
  ['webdav', 'WebDAV 同步'],
  ['s3', 'S3 连接'],
  ['git', 'Git 版本管理'],
]

/** 云端「文件协议设置」的手机端入口：总览、WebDAV、S3 与 Git 版本管理。 */
export function FilesProtocols({ folderId = null }: FilesProtocolsProps = {}) {
  const { colors: c } = useTheme()
  const [tab, setTab] = useState<FileProtocolTab>('overview')
  const header = (
    <>
      <Text style={[s.heading, { color: c.text }]}>文件协议设置</Text>
      <Label>管理 WebDAV 同步、S3 连接与 Git 版本管理的入口和访问凭证。</Label>
      <Choices items={tabs} value={tab} onChange={(value) => setTab(value as FileProtocolTab)} />
    </>
  )
  switch (tab) {
    case 'webdav':
      return <WebDAVPanel folderId={folderId} header={header} />
    case 's3':
      return <S3Panel folderId={folderId} header={header} />
    case 'git':
      return <GitPanel folderId={folderId} header={header} />
    default:
      return <ProtocolOverview header={header} onNavigate={setTab} />
  }
}
