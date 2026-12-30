import React, { useState } from 'react'
import { Alert, Text, View } from 'react-native'
import { useTheme } from '@react-navigation/native'
import { Button, Field, styles as s } from '../ui'
import { Card, Label, Page, Sheet, confirm, useData } from '../parts'
import { SettingsSelect } from '../settings/ui'
import { FolderPickerSheet } from './FolderPickerSheet'
import { MonoText, Notice, copyText } from './parts'
import {
  buildWebDAVBase,
  buildWebDAVCredentialURL,
  formatDateTime,
  validateBasicUsername,
} from './helpers'
import type { FolderPick, WebDAVCredential, WebDAVSecret } from './types'
import type { WebDAVCredentialCreateResponse } from '../../../../packages/domain/src/auth/types'

const modeChoices: string[][] = [
  ['0', '不暴露入口文件夹（入口文件夹即根目录）'],
  ['1', '暴露入口文件夹（根目录下多一层入口文件夹）'],
]

type Editing = {
  credential: WebDAVCredential
  folderId: string
  folderPath: string
  exposed: boolean
}

export function WebDAVPanel({
  folderId = null,
  header,
}: {
  folderId?: string | null
  header?: React.ReactNode
}) {
  const { colors: c } = useTheme()
  const source = useData(
    (api) => api<WebDAVCredential[]>('/auth/webdav/credentials'),
    'file-protocols-webdav',
  )
  const { data, loading, error, api, act, busy, session, reload } = source
  const credentials = data ?? []
  const davBase = buildWebDAVBase(session.base)
  const mainName = session.user.username

  const [username, setUsername] = useState('')
  const [entry, setEntry] = useState<FolderPick | null>(null)
  const [exposed, setExposed] = useState(false)
  const [picker, setPicker] = useState<'create' | 'edit' | null>(null)
  const [created, setCreated] = useState<WebDAVSecret | null>(null)
  const [editing, setEditing] = useState<Editing | null>(null)
  const [revokingId, setRevokingId] = useState('')

  function createCredential() {
    const name = username.trim()
    const invalid = validateBasicUsername(name, 'WebDAV 用户名')
    if (invalid) {
      Alert.alert('无法生成访问密码', invalid)
      return
    }
    if (name.toLowerCase() === mainName.trim().toLowerCase()) {
      Alert.alert('无法生成访问密码', '用户名不能与主账号用户名相同')
      return
    }
    if (!entry) {
      Alert.alert('无法生成访问密码', '请选择入口文件夹')
      return
    }
    void act(async () => {
      const result = await api<WebDAVCredentialCreateResponse>('/auth/webdav/credentials', 'POST', {
        username: name,
        root_folder_id: entry.folderId,
        root_folder_exposed: exposed,
      })
      if (!result?.token) throw Error('云端没有返回访问密码，请刷新后重试')
      setCreated({ username: name, token: result.token })
      setUsername('')
      setEntry(null)
      setExposed(false)
      reload()
    })
  }

  function openEdit(item: WebDAVCredential) {
    setEditing({
      credential: item,
      folderId: item.root_folder_id ?? '',
      folderPath: item.root_folder_path || item.root_folder_name || '',
      exposed: item.root_folder_exposed,
    })
  }

  function saveEdit() {
    if (!editing) return
    if (!editing.folderId) {
      Alert.alert('无法保存', '请选择入口文件夹')
      return
    }
    const id = editing.credential.id
    const body = { root_folder_id: editing.folderId, root_folder_exposed: editing.exposed }
    void act(async () => {
      await api('/auth/webdav/credentials/' + id, 'PATCH', body)
      setEditing(null)
      reload()
    })
  }

  function revokeCredential(item: WebDAVCredential) {
    confirm(
      '吊销 WebDAV 访问密码？',
      '确认吊销这个 WebDAV 访问密码？使用它的客户端将无法继续同步。',
      () => {
        void act(async () => {
          setRevokingId(item.id)
          try {
            await api('/auth/webdav/credentials/' + item.id, 'DELETE')
            if (created?.username === item.username) setCreated(null)
            if (editing?.credential.id === item.id) setEditing(null)
            reload()
            Alert.alert('WebDAV 访问密码已吊销')
          } finally {
            setRevokingId('')
          }
        })
      },
    )
  }

  const pickerInitial =
    picker === 'edit' ? editing?.folderId || folderId || null : entry?.folderId || folderId || null

  return (
    <View style={{ flex: 1, backgroundColor: c.background }}>
      <Page source={source}>
        {header}
        <Notice>
          使用支持 WebDAV 的软件（如 Obsidian Remotely Save、rclone、RaiDrive）连接下面的地址即可同步，上传的文件会直接出现在「文件」中。
        </Notice>

        <Card>
          <Label bold>服务器地址</Label>
          <MonoText value={davBase} />
          <Button
            plain
            label="复制服务器地址"
            onPress={() => copyText(davBase, 'WebDAV 地址已复制')}
          />
          <Label>
            {'每个 WebDAV 用户使用独立的用户名，只能访问绑定的入口文件夹；主账号 ' +
              mainName +
              ' 使用登录密码时可访问全部文件。'}
          </Label>
          <Label>
            密码填写下方为对应 WebDAV 用户生成的专用访问密码；也可以使用主账号密码直接访问全部文件。
          </Label>
          <Label>
            路径方式：不暴露入口文件夹时，入口文件夹直接作为 WebDAV 根目录，适合只能填写一个地址的客户端；暴露入口文件夹时，根目录下会多一层入口文件夹。
          </Label>
        </Card>

        <Card>
          <Label bold>生成访问密码</Label>
          <Field
            placeholder="WebDAV 用户名，例如 手机同步"
            maxLength={100}
            value={username}
            editable={!busy}
            onChangeText={setUsername}
          />
          <Button
            plain
            label={entry ? '更换入口文件夹' : '选择入口文件夹'}
            disabled={busy}
            onPress={() => setPicker('create')}
          />
          {!!entry && <Label>{'入口：' + entry.path}</Label>}
          <Label>路径方式</Label>
          <SettingsSelect
            accessibilityLabel="路径方式"
            items={modeChoices}
            value={exposed ? '1' : '0'}
            onChange={(value) => setExposed(value === '1')}
            disabled={busy}
          />
          <Button label="生成访问密码" disabled={busy} onPress={createCredential} />
        </Card>

        <Label bold>{'访问密码（' + credentials.length + '）'}</Label>
        {loading && !data && <Label>正在读取 WebDAV 访问密码…</Label>}
        {!loading && !error && data && credentials.length === 0 && (
          <Label>暂无有效访问密码，请先生成一个</Label>
        )}
        {credentials.map((item) => (
          <Card key={item.id}>
            <Label bold>{item.username}</Label>
            <Label>
              {'入口：' + (item.root_folder_path || item.root_folder_name || '未绑定')}
            </Label>
            <Label>
              {'路径方式：' +
                (item.root_folder_exposed ? '暴露入口文件夹' : '不暴露入口文件夹')}
            </Label>
            <MonoText small value={buildWebDAVCredentialURL(session.base, item)} />
            <Label>
              {'创建于 ' +
                formatDateTime(item.created_at) +
                ' · 最近使用 ' +
                formatDateTime(item.last_used_at)}
            </Label>
            <Label>{'有效期至 ' + formatDateTime(item.expires_at)}</Label>
            <View style={s.row}>
              <View style={{ flex: 1 }}>
                <Button
                  plain
                  compact
                  label="复制地址"
                  onPress={() =>
                    copyText(
                      buildWebDAVCredentialURL(session.base, item),
                      '该凭证的 WebDAV 地址已复制',
                    )
                  }
                />
              </View>
              <View style={{ flex: 1 }}>
                <Button
                  plain
                  compact
                  label="编辑"
                  disabled={busy}
                  onPress={() => openEdit(item)}
                />
              </View>
              <View style={{ flex: 1 }}>
                <Button
                  plain
                  compact
                  label={revokingId === item.id ? '吊销中…' : '吊销'}
                  disabled={busy}
                  onPress={() => revokeCredential(item)}
                />
              </View>
            </View>
          </Card>
        ))}
        <Text style={[s.small, { color: c.text }]}>
          访问密码吊销后立即失效，使用它的客户端将无法继续同步。
        </Text>
      </Page>

      {!!picker && (
        <FolderPickerSheet
          title="选择 WebDAV 入口文件夹"
          initialFolderId={pickerInitial}
          onClose={() => setPicker(null)}
          onPick={(value) => {
            if (picker === 'edit' && editing) {
              setEditing({
                ...editing,
                folderId: value.folderId,
                folderPath: value.path,
              })
            } else if (picker === 'create') {
              setEntry(value)
            }
            setPicker(null)
          }}
        />
      )}

      {!!editing && !picker && !created && (
        <Sheet
          title="修改 WebDAV 凭证"
          busy={busy}
          action={{
            label: busy ? '保存中…' : '保存',
            onPress: saveEdit,
            disabled: busy,
          }}
          close={() => setEditing(null)}
        >
          <Label bold>{'用户名：' + editing.credential.username}</Label>
          <Label>
            {'入口文件夹：' + (editing.folderPath || '未选择')}
          </Label>
          <Button
            plain
            label="选择入口文件夹"
            disabled={busy}
            onPress={() => setPicker('edit')}
          />
          <Label>路径方式</Label>
          <SettingsSelect
            accessibilityLabel="路径方式"
            items={modeChoices}
            value={editing.exposed ? '1' : '0'}
            onChange={(value) =>
              setEditing({ ...editing, exposed: value === '1' })
            }
            disabled={busy}
          />
        </Sheet>
      )}

      {!!created && (
        <Sheet
          title="WebDAV 访问密码已生成"
          busy={busy}
          close={() => setCreated(null)}
        >
          <Notice tone="warn">
            {'用户 ' +
              created.username +
              ' 的访问密码已生成，仅显示这一次，请立即复制保存。关闭后无法再次查看。'}
          </Notice>
          <Label bold>用户名</Label>
          <MonoText value={created.username} />
          <Label bold>访问密码</Label>
          <MonoText value={created.token} />
          <Button
            label="复制访问密码"
            onPress={() => copyText(created.token, '访问密码已复制')}
          />
          <Button plain label="我已保存，关闭" onPress={() => setCreated(null)} />
        </Sheet>
      )}
    </View>
  )
}
