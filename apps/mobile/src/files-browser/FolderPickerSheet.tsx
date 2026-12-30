import React, { useState } from 'react'
import { Pressable, Text, View } from 'react-native'
import { useTheme } from '@react-navigation/native'
import { Button, styles as s } from '../ui'
import { Label, Sheet, useData } from '../parts'
import type { FileExplorerData } from './types'
import { blockedFolderIds } from './logic'

/**
 * 移动资源时选择目标文件夹。
 * 通过 folders_only 接口逐级浏览目录，被移动文件夹自身及其子目录不允许选择。
 */
export function FolderPickerSheet({
  title,
  initialFolderId,
  blockedIds,
  close,
  onConfirm,
}: {
  title: string
  initialFolderId: string | null
  blockedIds?: string[]
  close: () => void
  onConfirm: (targetId: string | null, path: string) => void
}) {
  const { colors: c } = useTheme()
  const [currentId, setCurrentId] = useState<string | null>(initialFolderId)
  const source = useData<FileExplorerData>(
    (api) =>
      api<FileExplorerData>(
        '/files/explorer?folders_only=true' +
          (currentId ? '&folder_id=' + encodeURIComponent(currentId) : ''),
      ),
    String(currentId ?? 'root'),
  )
  const { data, loading, error, reload } = source
  const crumbs = data?.breadcrumbs?.length
    ? data.breadcrumbs
    : [{ id: null as string | null, name: '全部文件' }]
  const pathText = crumbs.map((item) => item.name).join(' / ') || '全部文件'
  const parentId = crumbs.length > 1 ? crumbs[crumbs.length - 2].id : null
  const blocked = blockedFolderIds(data?.tree ?? [], blockedIds ?? [])
  const currentBlocked = currentId !== null && blocked.has(currentId)
  const folders = data?.folders ?? []

  return (
    <Sheet
      title={title}
      busy={false}
      action={{
        label: '选择',
        onPress: () => onConfirm(currentId, pathText),
        disabled: loading || !data || currentBlocked,
      }}
      close={close}
    >
      <Label>当前目录：{pathText}</Label>
      <View style={[s.row, { flexWrap: 'wrap' }]}>
        {crumbs.map((item, index) => (
          <Pressable
            key={(item.id ?? 'root') + '-' + index}
            accessibilityRole="button"
            onPress={() => setCurrentId(item.id)}
            style={{ paddingVertical: 8, paddingRight: 8 }}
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
            disabled={loading || crumbs.length <= 1}
            onPress={() => setCurrentId(parentId)}
          />
        </View>
        <View style={{ flex: 1 }}>
          <Button
            plain
            label="全部文件"
            disabled={loading || currentId === null}
            onPress={() => setCurrentId(null)}
          />
        </View>
      </View>
      {loading && <Label>正在读取目录…</Label>}
      {!!error && (
        <>
          <Label>{error}，无法读取该目录</Label>
          <Button plain label="重新加载" onPress={reload} />
        </>
      )}
      {!loading && !error && folders.length === 0 && <Label>当前目录下没有子文件夹</Label>}
      {folders.map((folder) => {
        const blockedFolder = blocked.has(folder.id)
        return (
          <Pressable
            key={folder.id}
            disabled={blockedFolder || loading}
            accessibilityRole="button"
            accessibilityState={{ disabled: blockedFolder || loading }}
            accessibilityLabel={'进入目录：' + folder.name}
            onPress={() => setCurrentId(folder.id)}
            style={({ pressed }) => ({
              padding: 14,
              borderRadius: 16,
              backgroundColor: c.card,
              opacity: blockedFolder ? 0.45 : pressed ? 0.65 : 1,
            })}
          >
            <Text style={{ color: c.text, fontSize: 16 }} numberOfLines={2}>
              进入目录：{folder.name}
            </Text>
            {blockedFolder && (
              <Text style={[s.small, { color: c.text }]}>不能移动到该文件夹或其子目录</Text>
            )}
          </Pressable>
        )
      })}
      {currentBlocked && <Label>当前目录不能作为移动目标，请选择其他目录。</Label>}
      <Label>只显示文件夹；选择目标后才会提交移动。</Label>
    </Sheet>
  )
}
