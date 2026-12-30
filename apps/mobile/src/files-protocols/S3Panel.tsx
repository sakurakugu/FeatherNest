import React, { useEffect, useRef, useState } from 'react'
import { Alert, Text, View } from 'react-native'
import { useTheme } from '@react-navigation/native'
import { Button, Field, styles as s } from '../ui'
import { Card, Choices, Label, Page, Sheet, confirm, useData } from '../parts'
import { SettingsSegmented } from '../settings/ui'
import { FolderPickerSheet } from './FolderPickerSheet'
import { MonoText, Notice, copyText } from './parts'
import { formatDateTime, validateBucketName } from './helpers'
import type {
  FolderPick,
  ProtocolSettings,
  S3Credential,
  S3CredentialCreated,
  S3Space,
} from './types'

export function S3Panel({
  folderId = null,
  header,
}: {
  folderId?: string | null
  header?: React.ReactNode
}) {
  const { colors: c } = useTheme()
  const source = useData(
    (api) => api<ProtocolSettings>('/files/protocols'),
    'file-protocols-s3',
  )
  const { data, loading, api, act, busy, reload } = source
  const spaces = data?.spaces ?? []
  const availableSpaces = spaces.filter((space) => space.available)

  const [bucketName, setBucketName] = useState('')
  const [entry, setEntry] = useState<FolderPick | null>(null)
  const [pickerOpen, setPickerOpen] = useState(false)
  const [spaceId, setSpaceId] = useState('')
  const [credentialName, setCredentialName] = useState('')
  const [readOnly, setReadOnly] = useState(false)
  const [created, setCreated] = useState<S3CredentialCreated | null>(null)
  const [createdSpaceName, setCreatedSpaceName] = useState('')
  const [revokingId, setRevokingId] = useState('')
  const [removingSpaceId, setRemovingSpaceId] = useState('')
  // 新建映射后等待列表刷新，避免旧列表把刚选中的空间覆盖掉。
  const pendingSpace = useRef('')

  useEffect(() => {
    if (!data) return
    if (pendingSpace.current) {
      if (!data.spaces.some((space) => space.id === pendingSpace.current)) return
      pendingSpace.current = ''
      return
    }
    const list = data.spaces.filter((space) => space.available)
    if (!list.some((space) => space.id === spaceId)) setSpaceId(list[0]?.id ?? '')
  }, [data, spaceId])

  function createSpace() {
    const name = bucketName.trim()
    const invalid = validateBucketName(name)
    if (invalid) {
      Alert.alert('无法创建存储桶映射', invalid)
      return
    }
    if (!entry) {
      Alert.alert('无法创建存储桶映射', '请选择入口目录')
      return
    }
    void act(async () => {
      const id = await api<string>('/files/protocols/spaces', 'POST', {
        name,
        root_folder_id: entry.folderId,
      })
      if (!id) throw Error('云端没有返回存储桶编号，请刷新确认结果')
      setBucketName('')
      setEntry(null)
      pendingSpace.current = id
      setSpaceId(id)
      reload()
      Alert.alert('存储桶映射已创建', name)
    })
  }

  function createCredential() {
    if (!spaceId) {
      Alert.alert('无法生成密钥', '请先创建存储桶映射')
      return
    }
    const name = credentialName.trim()
    if (!name) {
      Alert.alert('无法生成密钥', '请输入密钥名称')
      return
    }
    if (name.length > 100) {
      Alert.alert('无法生成密钥', '密钥名称最多 100 个字符')
      return
    }
    void act(async () => {
      const result = await api<S3CredentialCreated>('/files/protocols/credentials', 'POST', {
        space_id: spaceId,
        name,
        read_only: readOnly,
      })
      if (!result?.secret_access_key || !result.credential?.access_key_id)
        throw Error('云端没有返回完整密钥，请刷新后重试')
      setCreated(result)
      setCreatedSpaceName(spaces.find((space) => space.id === spaceId)?.name ?? '')
      setCredentialName('')
      reload()
    })
  }

  function removeSpace(space: S3Space) {
    confirm(
      '移除存储桶映射？',
      '移除该映射并使其全部访问密钥失效？存在对象历史版本时需要先清理版本，目录中的文件会保留。',
      () => {
        void act(async () => {
          setRemovingSpaceId(space.id)
          try {
            await api('/files/protocols/spaces/' + space.id, 'DELETE')
            if (created?.credential.space_id === space.id) setCreated(null)
            if (spaceId === space.id) setSpaceId('')
            reload()
            Alert.alert('存储桶映射已移除')
          } finally {
            setRemovingSpaceId('')
          }
        })
      },
    )
  }

  function revokeCredential(credential: S3Credential) {
    confirm(
      '吊销 S3 访问密钥？',
      '吊销此密钥？使用它的客户端将立即失去访问权限。',
      () => {
        void act(async () => {
          setRevokingId(credential.id)
          try {
            await api('/files/protocols/credentials/' + credential.id, 'DELETE')
            if (created?.credential.id === credential.id) setCreated(null)
            reload()
            Alert.alert('S3 访问密钥已吊销')
          } finally {
            setRevokingId('')
          }
        })
      },
    )
  }

  return (
    <View style={{ flex: 1, backgroundColor: c.background }}>
      <Page source={source}>
        {header}
        {loading && !data && <Label>正在读取 S3 协议设置…</Label>}
        {!!data && (
          <>
            <Card>
              <Label bold>S3 连接</Label>
              <Label>Endpoint</Label>
              <MonoText value={data.endpoint} />
              <Button
                plain
                label="复制 Endpoint"
                onPress={() => copyText(data.endpoint, 'S3 Endpoint 已复制')}
              />
              <Label>
                {'区域 ' +
                  data.region +
                  '，支持 Signature V4、path-style 与虚拟主机式 Bucket 寻址。R2 兼容客户端可按自定义 S3 服务连接。'}
              </Label>
              <Label>
                {'当前寻址方式：' +
                  (data.path_style === false ? '虚拟主机式' : 'path-style')}
              </Label>
            </Card>
            <Notice>
              对象键按原始 Key 精确保存，目录树可直接访问，冲突键使用扁平投影。删除进入文件回收站，七天未完成的分片上传会自动清理。
            </Notice>

            <Label bold>存储桶映射</Label>
            <Card>
              <Field
                placeholder="存储桶名称，例如 personal-files"
                maxLength={63}
                value={bucketName}
                editable={!busy}
                onChangeText={setBucketName}
              />
              <Button
                plain
                label={entry ? '更换入口目录' : '选择入口目录'}
                disabled={busy}
                onPress={() => setPickerOpen(true)}
              />
              {!!entry && <Label>{'入口目录：' + entry.path}</Label>}
              <Button label="创建映射" disabled={busy} onPress={createSpace} />
            </Card>
            {spaces.length === 0 ? (
              <Label>创建存储桶映射后即可生成访问密钥</Label>
            ) : (
              spaces.map((space) => (
                <Card key={space.id}>
                  <Label bold>{space.name + (space.available ? '' : '（不可用）')}</Label>
                  <Label>{space.root_folder_path}</Label>
                  {space.credentials.length === 0 && <Label>暂无访问密钥</Label>}
                  {space.credentials.map((credential, credentialIndex) => (
                    <View
                      key={credential.id}
                      style={{
                        borderTopWidth: 1,
                        borderTopColor: c.border,
                        paddingTop: 10,
                        gap: 6,
                      }}
                    >
                      <Label bold>{credential.name}</Label>
                      <Label>{credential.read_only ? '只读' : '读写'}</Label>
                      <MonoText small value={credential.access_key_id} />
                      <Label>
                        {'创建于 ' +
                          formatDateTime(credential.created_at) +
                          ' · 最近使用 ' +
                          formatDateTime(credential.last_used_at, '未使用')}
                      </Label>
                      <View style={s.row}>
                        <View style={{ flex: 1 }}>
                          <Button
                            plain
                            compact
                            label={revokingId === credential.id ? '吊销中…' : '吊销'}
                            disabled={busy}
                            onPress={() => revokeCredential(credential)}
                          />
                        </View>
                        {credentialIndex === space.credentials.length - 1 ? (
                          <View style={{ flex: 1 }}>
                            <Button
                              plain
                              compact
                              label={removingSpaceId === space.id ? '移除中…' : '移除映射'}
                              disabled={busy}
                              onPress={() => removeSpace(space)}
                            />
                          </View>
                        ) : null}
                      </View>
                    </View>
                  ))}
                  {space.credentials.length === 0 && (
                    <View style={s.row}>
                      <View style={{ flex: 1 }}>
                        <Button
                          plain
                          compact
                          label={removingSpaceId === space.id ? '移除中…' : '移除映射'}
                          disabled={busy}
                          onPress={() => removeSpace(space)}
                        />
                      </View>
                    </View>
                  )}
                </Card>
              ))
            )}

            {spaces.length > 0 && (
              <Card>
                <Label bold>生成访问密钥</Label>
                <Label>密钥绑定的存储桶</Label>
                {availableSpaces.length > 0 ? (
                  <Choices
                    items={availableSpaces.map((space) => [space.id, space.name])}
                    value={spaceId}
                    onChange={setSpaceId}
                  />
                ) : (
                  <Label>没有可用的存储桶，请先处理入口目录已删除的映射</Label>
                )}
                <Field
                  placeholder="密钥名称，例如 桌面备份"
                  maxLength={100}
                  value={credentialName}
                  editable={!busy}
                  onChangeText={setCredentialName}
                />
                <View style={[s.row, { justifyContent: 'space-between' }]}>
                  <Label>权限</Label>
                  <View style={{ width: 150 }}>
                    <SettingsSegmented
                      accessibilityLabel="密钥权限"
                      items={[
                        ['0', '读写'],
                        ['1', '只读'],
                      ]}
                      value={readOnly ? '1' : '0'}
                      onChange={(value) => setReadOnly(value === '1')}
                      disabled={busy}
                      equal
                    />
                  </View>
                </View>
                <Button
                  label="生成密钥"
                  disabled={busy || !spaceId}
                  onPress={createCredential}
                />
              </Card>
            )}

            <Text style={[s.small, { color: c.text }]}>
              只读凭证只能读取对象；写入、删除等操作会被云端拒绝。
            </Text>
          </>
        )}
      </Page>

      {!!pickerOpen && (
        <FolderPickerSheet
          title="选择 S3 存储桶入口目录"
          initialFolderId={entry?.folderId ?? folderId ?? null}
          onClose={() => setPickerOpen(false)}
          onPick={(value) => {
            setEntry(value)
            setPickerOpen(false)
          }}
        />
      )}

      {!!created && !pickerOpen && (
        <Sheet
          title="S3 访问密钥已生成"
          busy={busy}
          close={() => setCreated(null)}
        >
          <Notice tone="warn">
            Secret Access Key 仅在本次显示，请立即保存。关闭后无法再次查看。
          </Notice>
          <Label bold>Access Key ID</Label>
          <MonoText value={created.credential.access_key_id} />
          <Button
            label="复制 Access Key ID"
            onPress={() =>
              copyText(created.credential.access_key_id, 'Access Key ID 已复制')
            }
          />
          <Label bold>Secret Access Key</Label>
          <MonoText value={created.secret_access_key} />
          <Button
            label="复制 Secret Access Key"
            onPress={() =>
              copyText(created.secret_access_key, 'Secret Access Key 已复制')
            }
          />
          <Label>
            {'存储桶：' +
              (createdSpaceName ?? '未知') +
              ' · ' +
              created.credential.name +
              ' · ' +
              (created.credential.read_only ? '只读' : '读写')}
          </Label>
          <Button plain label="我已保存，关闭" onPress={() => setCreated(null)} />
        </Sheet>
      )}
    </View>
  )
}
