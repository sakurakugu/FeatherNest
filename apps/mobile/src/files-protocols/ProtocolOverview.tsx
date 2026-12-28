import React from 'react'
import { Text } from 'react-native'
import { useTheme } from '@react-navigation/native'
import { Button } from '../ui'
import { Card, Label, Page, useData } from '../parts'
import { Unauthorized } from '../cloud'
import { buildWebDAVBase } from './helpers'
import { MonoText, Notice } from './parts'
import type {
  FileProtocolTab,
  GitRepository,
  ProtocolSettings,
  WebDAVCredential,
} from './types'

type OverviewData = {
  settings: ProtocolSettings | null
  webdav: WebDAVCredential[] | null
  git: GitRepository[] | null
  errors: string[]
}

function reason(error: unknown) {
  return error instanceof Error ? error.message : '读取失败'
}

export function ProtocolOverview({
  header,
  onNavigate,
}: {
  header?: React.ReactNode
  onNavigate: (tab: FileProtocolTab) => void
}) {
  const { colors: c } = useTheme()
  const source = useData(async (api) => {
    const results = await Promise.allSettled(
      [
        api<ProtocolSettings>('/files/protocols'),
        api<WebDAVCredential[]>('/auth/webdav/credentials'),
        api<GitRepository[]>('/files/protocols/git'),
      ] as const,
    )
    for (const result of results)
      if (result.status === 'rejected' && result.reason instanceof Unauthorized)
        throw result.reason
    const settings = results[0].status === 'fulfilled' ? results[0].value : null
    const webdav = results[1].status === 'fulfilled' ? results[1].value : null
    const git = results[2].status === 'fulfilled' ? results[2].value : null
    const errors: string[] = []
    if (results[0].status === 'rejected') errors.push('S3 设置：' + reason(results[0].reason))
    if (results[1].status === 'rejected')
      errors.push('WebDAV 凭证：' + reason(results[1].reason))
    if (results[2].status === 'rejected') errors.push('Git 仓库：' + reason(results[2].reason))
    return { settings, webdav, git, errors } satisfies OverviewData
  }, 'file-protocols-overview')
  const { data, loading, session } = source
  const davBase = buildWebDAVBase(session.base)
  const settings = data?.settings ?? null
  const webdav = data?.webdav ?? null
  const git = data?.git ?? null
  const credentialCount =
    settings?.spaces.reduce((total, space) => total + space.credentials.length, 0) ?? 0
  const enabledRepos = git?.filter((repo) => repo.enabled).length ?? 0

  return (
    <Page source={source}>
      {header}
      {loading && !data && <Label>正在读取协议总览…</Label>}
      {!!data && data.errors.length > 0 && (
        <Notice tone="danger">{data.errors.join('\n')}</Notice>
      )}
      {!!data && (
        <>
          <Card>
            <Label bold>WebDAV 同步</Label>
            <Label>服务器地址</Label>
            <MonoText small value={davBase} />
            <Label>
              {webdav === null
                ? '访问密码数量读取失败'
                : '已生成 ' + webdav.length + ' 个访问密码'}
            </Label>
            <Label>
              使用 WebDAV 客户端连接，为不同用户绑定入口文件夹并分别生成访问密码；主账号可使用登录密码访问全部文件。
            </Label>
            <Button
              plain
              label="管理 WebDAV 凭证"
              onPress={() => onNavigate('webdav')}
            />
          </Card>

          <Card>
            <Label bold>S3 连接</Label>
            {settings ? (
              <>
                <Label>Endpoint</Label>
                <MonoText small value={settings.endpoint} />
                <Label>
                  {'区域 ' +
                    settings.region +
                    ' · ' +
                    (settings.path_style === false ? '虚拟主机式' : 'path-style') +
                    ' · ' +
                    settings.spaces.length +
                    ' 个存储桶 · ' +
                    credentialCount +
                    ' 个访问密钥'}
                </Label>
              </>
            ) : (
              <Label>S3 协议设置读取失败</Label>
            )}
            <Label>
              对象键按原始 Key 精确保存，目录树可直接访问，冲突键使用扁平投影。删除进入文件回收站，七天未完成的分片上传会自动清理。
            </Label>
            <Button plain label="管理 S3 连接" onPress={() => onNavigate('s3')} />
          </Card>

          <Card>
            <Label bold>Git 版本管理</Label>
            <Label>
              {git === null
                ? 'Git 仓库数量读取失败'
                : '共 ' +
                  git.length +
                  ' 个仓库 · ' +
                  enabledRepos +
                  ' 个已启用 · ' +
                  git.reduce((total, repo) => total + repo.pending, 0) +
                  ' 条变更等待归档'}
            </Label>
            <Label>
              为文件夹启用 Git 后，网页、WebDAV 和 S3 的修改会自动提交到 main，也可推送到 main 更新目录。支持查看提交历史、差异，并恢复文件或目录到历史版本。
            </Label>
            <Button plain label="管理 Git 仓库" onPress={() => onNavigate('git')} />
          </Card>

          {settings && (
            <Card>
              <Label bold>S3 协议能力</Label>
              {settings.supported.map((item) => (
                <Text key={item} style={{ color: c.text, lineHeight: 22 }}>
                  {'· ' + item}
                </Text>
              ))}
              {settings.pending.length > 0 && (
                <>
                  <Label bold>待实现</Label>
                  {settings.pending.map((item) => (
                    <Text key={item} style={{ color: c.text, lineHeight: 22 }}>
                      {'· ' + item}
                    </Text>
                  ))}
                </>
              )}
            </Card>
          )}

          <Notice>
            协议入口与凭证按当前登录账号隔离；凭证的明文只在创建成功时展示一次，请立即保存。
          </Notice>
        </>
      )}
    </Page>
  )
}
