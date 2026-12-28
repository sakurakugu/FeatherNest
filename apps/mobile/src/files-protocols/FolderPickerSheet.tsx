import React, { useState } from 'react'
import { Pressable, Text, View } from 'react-native'
import { useTheme } from '@react-navigation/native'
import { Button, Field, styles as s } from '../ui'
import { Label, Sheet, useData } from '../parts'
import type { FileExplorer, FolderPick } from './types'

/** 复用 /files/explorer?folders_only=true 的入口文件夹选择弹窗。 */
export function FolderPickerSheet({
  title,
  initialFolderId = null,
  onClose,
  onPick,
}: {
  title: string
  initialFolderId?: string | null
  onClose: () => void
  onPick: (value: FolderPick) => void
}) {
  const { colors: c } = useTheme()
  const [currentId, setCurrentId] = useState<string | null>(initialFolderId ?? null)
  const [showNew, setShowNew] = useState(false)
  const [newName, setNewName] = useState('')
  const source = useData(
    (api) =>
      api<FileExplorer>(
        '/files/explorer?folders_only=true' +
          (currentId ? '&folder_id=' + encodeURIComponent(currentId) : ''),
      ),
    String(currentId ?? 'root'),
  )
  const { data, loading, error, api, act, busy, reload } = source
  const crumbs = data?.breadcrumbs?.length
    ? data.breadcrumbs
    : [{ id: null as string | null, name: '全部文件' }]
  const folders = data?.folders ?? []
  const path = crumbs.map((item) => item.name).join(' / ') || '全部文件'
  const current = data?.current_folder?.id ?? null
  const parentId = crumbs.length > 1 ? crumbs[crumbs.length - 2].id : null

  function go(folderId: string | null) {
    setShowNew(false)
    setNewName('')
    setCurrentId(folderId)
  }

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
    <Sheet title={title} busy={busy} close={onClose}>
      <Label>当前目录：{path}</Label>
      <View style={[s.row, { flexWrap: 'wrap' }]}>
        {crumbs.map((item, index) => (
          <Pressable
            key={(item.id || 'root') + '-' + index}
            onPress={() => go(item.id)}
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
            onPress={() => go(parentId)}
          />
        </View>
        <View style={{ flex: 1 }}>
          <Button
            plain
            label="新建文件夹"
            disabled={busy || loading || !!error}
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
                disabled={busy}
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
      {!loading && !error && data && folders.length === 0 && (
        <Label>当前目录下暂无子文件夹</Label>
      )}
      {folders.map((folder) => (
        <Pressable
          key={folder.id}
          accessibilityRole="button"
          onPress={() => go(folder.id)}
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
      <Button
        disabled={loading || busy || !data || !current}
        label={current ? '选择当前文件夹' : '请进入具体文件夹'}
        onPress={() => {
          if (!current || !data) return
          onPick({ folderId: current, path })
          onClose()
        }}
      />
      <Label>入口必须是具体文件夹，根目录不能作为入口。</Label>
      {!!error && (
        <Button plain label="回到根目录" onPress={() => go(null)} />
      )}
    </Sheet>
  )
}
