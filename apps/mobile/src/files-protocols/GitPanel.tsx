import React, { useEffect, useRef, useState } from 'react'
import { Alert, Text, View } from 'react-native'
import { useTheme } from '@react-navigation/native'
import { Button, Field, styles as s } from '../ui'
import { Card, Choices, Label, Page, Sheet, confirm, useData } from '../parts'
import { SettingsSelect } from '../settings/ui'
import { FolderPickerSheet } from './FolderPickerSheet'
import { MonoText, Notice, copyText } from './parts'
import {
  buildGitRemoteURL,
  formatDateTime,
  validateBasicUsername,
  validateRepoName,
} from './helpers'
import { requestRaw } from './net'
import type {
  FolderPick,
  GitChange,
  GitCommit,
  GitRepository,
  GitSecret,
} from './types'

const historyTimeout = 180000

export function GitPanel({
  folderId = null,
  header,
}: {
  folderId?: string | null
  header?: React.ReactNode
}) {
  const { colors: c } = useTheme()
  const source = useData(
    (api) => api<GitRepository[]>('/files/protocols/git'),
    'file-protocols-git',
  )
  const { data, loading, error, api, act, busy, session, reload } = source
  const repositories = data ?? []

  const [selectedId, setSelectedId] = useState('')
  const pendingSelect = useRef('')
  const [name, setName] = useState('')
  const [rootFolder, setRootFolder] = useState<FolderPick | null>(null)
  const [pickerOpen, setPickerOpen] = useState(false)
  const [username, setUsername] = useState('')
  const [readOnly, setReadOnly] = useState(false)
  const [newToken, setNewToken] = useState<GitSecret | null>(null)
  const [history, setHistory] = useState<GitCommit[] | null>(null)
  const [expanded, setExpanded] = useState('')
  const [changes, setChanges] = useState<GitChange[]>([])
  const [diff, setDiff] = useState<{ file: string; text: string } | null>(null)
  const [loadingCommit, setLoadingCommit] = useState('')
  const [loadingFile, setLoadingFile] = useState('')
  const current = repositories.find((repo) => repo.id === selectedId) ?? null

  function resetRepoView() {
    setUsername('')
    setNewToken(null)
    setHistory(null)
    setExpanded('')
    setChanges([])
    setDiff(null)
    setLoadingCommit('')
    setLoadingFile('')
  }

  useEffect(() => {
    if (!data) return
    if (pendingSelect.current) {
      if (!data.some((repo) => repo.id === pendingSelect.current)) return
      pendingSelect.current = ''
      return
    }
    if (data.some((repo) => repo.id === selectedId)) return
    const preferred =
      (folderId ? data.find((repo) => repo.root_folder_id === folderId) : undefined) ??
      data[0]
    setSelectedId(preferred?.id ?? '')
    resetRepoView()
  }, [data, selectedId, folderId])

  function chooseRepo(id: string) {
    if (id === selectedId) return
    setSelectedId(id)
    resetRepoView()
  }

  function createRepo() {
    const repoName = name.trim()
    const invalid = validateRepoName(repoName)
    if (invalid) {
      Alert.alert('无法启用 Git', invalid)
      return
    }
    if (!rootFolder) {
      Alert.alert('无法启用 Git', '请选择文件夹')
      return
    }
    void act(async () => {
      const id = await requestRaw<string>(
        session,
        '/files/protocols/git',
        'json',
        {
          method: 'POST',
          body: { name: repoName, root_folder_id: rootFolder.folderId },
          timeoutMs: historyTimeout,
        },
      )
      if (!id) throw Error('云端没有返回仓库编号，请刷新确认结果')
      resetRepoView()
      pendingSelect.current = id
      setSelectedId(id)
      setName('')
      setRootFolder(null)
      reload()
      Alert.alert('已启用 Git 版本管理')
    })
  }

  function toggleEnabled(repo: GitRepository) {
    if (repo.enabled) {
      confirm(
        '停用 Git 版本管理？',
        '停用会吊销全部令牌并停止记录变更，保留已有文件和历史。继续？',
        () => {
          void act(async () => {
            await api('/files/protocols/git/' + repo.id + '/enabled?enabled=false', 'PUT')
            resetRepoView()
            reload()
          })
        },
      )
      return
    }
    if (!repo.path) return
    void act(async () => {
      await api('/files/protocols/git/' + repo.id + '/enabled?enabled=true', 'PUT')
      resetRepoView()
      reload()
    })
  }

  function issueToken(repo: GitRepository) {
    const label = username.trim()
    const invalid = validateBasicUsername(label, 'Git 用户名')
    if (invalid) {
      Alert.alert('无法生成令牌', invalid)
      return
    }
    void act(async () => {
      const token = (
        await requestRaw<string>(
          session,
          '/files/protocols/git/' + repo.id + '/tokens',
          'text',
          { method: 'POST', body: { label, read_only: readOnly } },
        )
      ).trim()
      if (!token) throw Error('云端没有返回令牌，请刷新后重试')
      setNewToken({ username: label, token })
      setUsername('')
      reload()
    })
  }

  function revokeToken(repo: GitRepository, tokenId: string) {
    confirm('吊销 Git 访问令牌？', '吊销后该设备将无法访问，继续？', () => {
      void act(async () => {
        await api('/files/protocols/git/' + repo.id + '/tokens/' + tokenId, 'DELETE')
        setNewToken(null)
        reload()
      })
    })
  }

  async function loadHistory(repoId: string) {
    const list = await requestRaw<GitCommit[]>(
      session,
      '/files/protocols/git/' + repoId + '/history',
      'json',
      { timeoutMs: historyTimeout },
    )
    if (!Array.isArray(list)) throw Error('云端返回的提交历史格式异常')
    setHistory(list)
    setExpanded('')
    setChanges([])
    setDiff(null)
    setLoadingCommit('')
    setLoadingFile('')
    reload()
  }

  function viewHistory() {
    if (!current) return
    const repoId = current.id
    void act(async () => {
      await loadHistory(repoId)
    })
  }

  function toggleCommit(commit: GitCommit) {
    if (!current) return
    if (expanded === commit.oid) {
      setExpanded('')
      return
    }
    const repoId = current.id
    void act(async () => {
      setLoadingCommit(commit.oid)
      try {
        const list = await api<GitChange[]>(
          '/files/protocols/git/' + repoId + '/changes',
          'POST',
          { commit: commit.oid },
        )
        if (!Array.isArray(list)) throw Error('云端返回的改动格式异常')
        setChanges(list)
        setDiff(null)
        setExpanded(commit.oid)
      } finally {
        setLoadingCommit('')
      }
    })
  }

  function toggleDiff(file: string) {
    if (!current || !expanded) return
    if (diff?.file === file) {
      setDiff(null)
      return
    }
    const repoId = current.id
    const commit = expanded
    void act(async () => {
      setLoadingFile(file)
      try {
        // 传入 file 时后端返回 text/plain 的补丁文本，不能走只解析 JSON 的共享请求层。
        const text = await requestRaw<string>(
          session,
          '/files/protocols/git/' + repoId + '/changes',
          'text',
          { method: 'POST', body: { commit, file }, timeoutMs: historyTimeout },
        )
        setDiff({ file, text: typeof text === 'string' ? text : String(text ?? '') })
      } finally {
        setLoadingFile('')
      }
    })
  }

  async function restore(repoId: string, commit: string, file?: string) {
    const head = history?.[0]?.oid
    if (!head) return
    await requestRaw<void>(
      session,
      '/files/protocols/git/' + repoId + '/restore',
      'json',
      {
        method: 'POST',
        body: { commit, file: file ?? null, head },
        timeoutMs: historyTimeout,
      },
    )
  }

  function restoreDirectory(item: GitCommit) {
    if (!current) return
    const repoId = current.id
    confirm(
      '将整个目录恢复到此版本？',
      '此后新增的文件会移入回收站。',
      () => {
        void act(async () => {
          await restore(repoId, item.oid)
          Alert.alert('目录已恢复', '原有提交仍保留。')
          await loadHistory(repoId)
        })
      },
    )
  }

  function restoreFile(entry: GitChange) {
    if (!current) return
    const repoId = current.id
    confirm(
      entry.status === '删除' ? '恢复删除前的文件内容？' : '恢复文件？',
      entry.status === '删除'
        ? '同名文件将被覆盖。'
        : '用这个版本覆盖当前文件？操作会生成新提交。',
      () => {
        void act(async () => {
          await restore(repoId, entry.version, entry.name)
          Alert.alert('文件已恢复', '其他笔记保持不变。')
          await loadHistory(repoId)
        })
      },
    )
  }

  const remoteURL = current ? buildGitRemoteURL(session.base, current.url) : ''

  return (
    <View style={{ flex: 1, backgroundColor: c.background }}>
      <Page source={source}>
        {header}
        <Card>
          <Label bold>为文件夹启用 Git</Label>
          <Field
            placeholder="仓库名称，例如 MyNotes"
            maxLength={63}
            value={name}
            editable={!busy}
            onChangeText={setName}
          />
          <Button
            plain
            label={rootFolder ? '更换文件夹' : '选择文件夹'}
            disabled={busy}
            onPress={() => setPickerOpen(true)}
          />
          {!!rootFolder && <Label>{rootFolder.path}</Label>}
          <Button label="启用 Git" disabled={busy} onPress={createRepo} />
          <Label>
            仓库名保留大小写，重名检查不区分大小写。已有文件会生成首次备份。网页、WebDAV 和 S3 的修改自动提交到 main，推送到 main 也会更新目录。单文件上限 100 MiB，不跟踪空目录。
          </Label>
        </Card>

        {loading && !data && <Label>正在读取 Git 仓库…</Label>}
        {!loading && !error && data && repositories.length === 0 && (
          <Label>暂无 Git 仓库</Label>
        )}

        {repositories.length > 0 && (
          <>
            <Label bold>选择仓库</Label>
            <SettingsSelect
              accessibilityLabel="选择仓库"
              items={repositories.map((repo) => [
                repo.id,
                repo.name + (repo.enabled ? '' : '（已停用）'),
              ])}
              value={selectedId}
              onChange={chooseRepo}
              disabled={busy}
            />
          </>
        )}
        {repositories.length > 0 && !current && <Label>请选择仓库</Label>}

        {!!current && (
          <>
            <Card>
              <Label bold>{current.name}</Label>
              <Label>{current.path ?? '原文件夹已删除'}</Label>
              <Label>{'状态：' + (current.enabled ? '已启用' : '已停用')}</Label>
              <Label>{'HEAD：' + (current.head ?? '暂无提交')}</Label>
              <Label>{'待提交：' + current.pending + ' 条变更等待归档'}</Label>
              {current.enabled ? (
                <Button
                  plain
                  label="停用"
                  disabled={busy}
                  onPress={() => toggleEnabled(current)}
                />
              ) : (
                <Button
                  plain
                  label="重新启用"
                  disabled={busy || !current.path}
                  onPress={() => toggleEnabled(current)}
                />
              )}
            </Card>

            {current.enabled && (
              <>
                <Card>
                  <Label bold>Git 仓库地址</Label>
                  <MonoText small value={remoteURL} />
                  <Button
                    plain
                    label="复制地址"
                    onPress={() => copyText(remoteURL, 'Git 仓库地址已复制')}
                  />
                  <Label>
                    在 Multi Backup 中选择「其他 Git」，用户名填下方的令牌名称，密码填对应令牌，分支填 main。需要双向同步时将它设为主同步端。
                  </Label>
                </Card>

                <Card>
                  <Label bold>访问令牌</Label>
                  <Label>令牌名称就是 Git 用户名。同一仓库内不能重名，登录时不区分大小写。</Label>
                  <Field
                    placeholder="Git 用户名，例如 Obsidian"
                    maxLength={100}
                    value={username}
                    editable={!busy}
                    onChangeText={setUsername}
                  />
                  <Label>权限</Label>
                  <Choices
                    items={[
                      ['0', '读写'],
                      ['1', '只读'],
                    ]}
                    value={readOnly ? '1' : '0'}
                    onChange={(value) => setReadOnly(value === '1')}
                  />
                  <Button
                    label="生成令牌"
                    disabled={busy || !username.trim()}
                    onPress={() => issueToken(current)}
                  />
                  {current.tokens.length === 0 && <Label>暂无访问令牌</Label>}
                  {current.tokens.map((token) => (
                    <View
                      key={token.id}
                      style={{
                        borderTopWidth: 1,
                        borderTopColor: c.border,
                        paddingTop: 10,
                        gap: 6,
                      }}
                    >
                      <Label bold>{token.label}</Label>
                      <Label>{'权限：' + (token.read_only ? '只读' : '读写')}</Label>
                      <View style={[s.row, { flexWrap: 'wrap' }]}>
                        <View style={{ flexGrow: 1, flexBasis: 120 }}>
                          <Button
                            plain
                            label="复制用户名"
                            onPress={() => copyText(token.label, 'Git 用户名已复制')}
                          />
                        </View>
                        <View style={{ flexGrow: 1, flexBasis: 120 }}>
                          <Button
                            plain
                            label="吊销"
                            disabled={busy}
                            onPress={() => revokeToken(current, token.id)}
                          />
                        </View>
                      </View>
                    </View>
                  ))}
                </Card>
              </>
            )}

            <View
              style={{
                borderTopWidth: 1,
                borderTopColor: c.border,
                paddingTop: 16,
                gap: 10,
              }}
            >
              <Label bold>main 提交历史</Label>
              <Button
                label={history ? '刷新历史' : '查看历史'}
                disabled={busy}
                onPress={viewHistory}
              />
              {history && (
                <Label>
                  {history.length
                    ? '显示主分支最近 50 条提交，恢复会新建一次提交。'
                    : '还没有提交。'}
                </Label>
              )}
              <Label>
                差异仅显示云端返回的内容；文件过大或为二进制文件时可能只有提示或截断后的文本。
              </Label>
              {history?.map((item, index) => (
                <Card key={item.oid}>
                  <Text style={{ color: c.text, fontSize: 16, fontWeight: '600' }}>
                    {item.message}
                  </Text>
                  <Text style={[s.small, { color: c.text }]}>
                    {item.oid.slice(0, 8) +
                      ' · ' +
                      item.author +
                      ' · ' +
                      formatDateTime(item.date)}
                  </Text>
                  <View style={[s.row, { flexWrap: 'wrap' }]}>
                    <Button
                      plain
                      label={
                        expanded === item.oid
                          ? '收起'
                          : loadingCommit === item.oid
                            ? '正在读取改动…'
                            : '改动'
                      }
                      disabled={busy}
                      onPress={() => toggleCommit(item)}
                    />
                    {index === 0 && <Label bold>当前</Label>}
                    {index !== 0 && current.enabled && (
                      <Button
                        plain
                        label="恢复目录"
                        disabled={busy}
                        onPress={() => restoreDirectory(item)}
                      />
                    )}
                  </View>

                  {expanded === item.oid && (
                    <View style={{ gap: 8 }}>
                      {changes.length === 0 ? (
                        <Label>没有文件内容变化</Label>
                      ) : (
                        changes.map((entry) => (
                          <View
                            key={entry.name}
                            style={{
                              borderTopWidth: 1,
                              borderTopColor: c.border,
                              paddingTop: 8,
                              gap: 6,
                            }}
                          >
                            <View style={[s.row, { flexWrap: 'wrap' }]}>
                              <Label>{entry.status}</Label>
                              <Text style={{ color: c.text, flexShrink: 1 }}>
                                {entry.name}
                              </Text>
                            </View>
                            <View style={[s.row, { flexWrap: 'wrap' }]}>
                              <Button
                                plain
                                label={
                                  diff?.file === entry.name
                                    ? '收起'
                                    : loadingFile === entry.name
                                      ? '正在读取差异…'
                                      : '差异'
                                }
                                disabled={busy}
                                onPress={() => toggleDiff(entry.name)}
                              />
                              {current.enabled &&
                                entry.version !== history?.[0]?.oid && (
                                  <Button
                                    plain
                                    label="恢复文件"
                                    disabled={busy}
                                    onPress={() => restoreFile(entry)}
                                  />
                                )}
                            </View>
                            {diff?.file === entry.name && (
                              <MonoText small value={diff.text} />
                            )}
                          </View>
                        ))
                      )}
                    </View>
                  )}
                </Card>
              ))}
            </View>

            <Notice tone="info">
              导出 Bundle：云端支持导出完整仓库的 Git Bundle，但当前手机端尚未安装文件保存与系统分享模块，暂不能在设备上保存文件。请在桌面端或电脑浏览器中导出。
            </Notice>
          </>
        )}
      </Page>

      {!!pickerOpen && (
        <FolderPickerSheet
          title="选择 Git 仓库文件夹"
          initialFolderId={rootFolder?.folderId ?? folderId ?? null}
          onClose={() => setPickerOpen(false)}
          onPick={(value) => {
            setRootFolder(value)
            setPickerOpen(false)
          }}
        />
      )}

      {!!newToken && !pickerOpen && (
        <Sheet
          title="Git 访问令牌已生成"
          busy={busy}
          close={() => setNewToken(null)}
        >
          <Notice tone="warn">
            {'用户名为 ' + newToken.username + '，令牌仅显示一次，请立即保存。关闭后无法再次查看。'}
          </Notice>
          <Label bold>Git 访问令牌</Label>
          <MonoText value={newToken.token} />
          <Button
            label="复制令牌"
            onPress={() => copyText(newToken.token, 'Git 访问令牌已复制')}
          />
          <Button plain label="我已保存，关闭" onPress={() => setNewToken(null)} />
        </Sheet>
      )}
    </View>
  )
}
