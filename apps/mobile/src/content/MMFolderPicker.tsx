import React, { useState } from 'react'
import { Pressable, Text, View } from 'react-native'
import { useTheme } from '@react-navigation/native'
import { Button, Field, styles as s } from '../ui'
import { Label, Sheet, useData } from '../parts'
import type { components } from '../../../../packages/api/src/generated/system'

type FileExplorer = components['schemas']['FileExplorerRead']

/** 资料附件上传目录选择：浏览目录、新建目录并选中当前目录。 */
export function FolderPicker({
  initialFolderId,
  onPick,
  onClose,
}: {
  initialFolderId: string | null
  onPick: (folderId: string | null, path: string) => void
  onClose: () => void
}) {
  const { colors: c } = useTheme()
  const [currentId, setCurrentId] = useState<string | null>(initialFolderId)
  const [showNew, setShowNew] = useState(false)
  const [newName, setNewName] = useState('')
  const source = useData(
    (api) =>
      api<FileExplorer>(
        '/files/explorer?folders_only=true' +
          (currentId ? '&folder_id=' + encodeURIComponent(currentId) : ''),
      ),
    String(currentId || 'root'),
  )
  const { data, loading, error, api, act, busy, reload } = source
  const crumbs = data?.breadcrumbs?.length
    ? data.breadcrumbs
    : [{ id: null as string | null, name: '全部文件' }]
  const folders = data?.folders ?? []
  const path = crumbs.map((x) => x.name).join(' / ') || '全部文件'
  const current = data?.current_folder?.id ?? null
  const parentId = crumbs.length > 1 ? crumbs[crumbs.length - 2].id : null

  function createFolder() {
    const name = newName.trim()
    if (!name) return
    void act(async () => {
      await api('/files/folders', 'POST', { name, parent_id: currentId })
      setShowNew(false)
      setNewName('')
      reload()
    })
  }

  return (
    <Sheet
      title="选择上传目录"
      busy={busy}
      action={{
        label: '选择',
        onPress: () => {
          onPick(current, path)
          onClose()
        },
        disabled: loading || busy || !data,
      }}
      close={onClose}
    >
      <Label>当前目录：{path}</Label>
      <View style={[s.row, { flexWrap: 'wrap' }]}>
        {crumbs.map((item, index) => (
          <Pressable
            key={(item.id || 'root') + '-' + index}
            onPress={() => setCurrentId(item.id)}
            accessibilityRole="button"
            style={{ paddingVertical: 8, paddingRight: 10 }}
          >
            <Text
              style={{
                color: c.primary,
                textDecorationLine: item.id === currentId ? 'underline' : 'none',
              }}
            >
              {item.name}
            </Text>
          </Pressable>
        ))}
      </View>
      <View style={s.row}>
        <View style={{ flex: 1 }}>
          <Button
            plain
            label="返回上一级"
            disabled={busy || loading || crumbs.length <= 1}
            onPress={() => setCurrentId(parentId)}
          />
        </View>
        <View style={{ flex: 1 }}>
          <Button
            plain
            label="新建文件夹"
            disabled={busy || loading}
            onPress={() => setShowNew(true)}
          />
        </View>
      </View>
      {showNew && (
        <>
          <Field
            autoFocus
            maxLength={120}
            placeholder="新建文件夹名称"
            value={newName}
            onChangeText={setNewName}
          />
          <View style={s.row}>
            <View style={{ flex: 1 }}>
              <Button label="创建" disabled={busy || !newName.trim()} onPress={createFolder} />
            </View>
            <View style={{ flex: 1 }}>
              <Button
                plain
                label="取消新建"
                onPress={() => {
                  setShowNew(false)
                  setNewName('')
                }}
              />
            </View>
          </View>
        </>
      )}
      {loading && <Label>正在加载目录…</Label>}
      {!!error && <Label>{error}</Label>}
      {!loading && !error && folders.length === 0 && <Label>当前目录下暂无子文件夹</Label>}
      {folders.map((folder) => (
        <Pressable
          key={folder.id}
          accessibilityRole="button"
          onPress={() => setCurrentId(folder.id)}
          style={({ pressed }) => ({
            padding: 14,
            borderRadius: 16,
            backgroundColor: c.card,
            opacity: pressed ? 0.65 : 1,
          })}
        >
          <Text style={{ color: c.text, fontSize: 16 }}>进入目录：{folder.name}</Text>
        </Pressable>
      ))}
      {!loading && !!error && (
        <Button plain label="回到根目录" onPress={() => setCurrentId(null)} />
      )}
      <Label>上传目录只作用于本次上传，不会移动已有文件。</Label>
    </Sheet>
  )
}
