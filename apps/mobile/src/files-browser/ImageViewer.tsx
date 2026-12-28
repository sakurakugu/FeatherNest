import React from 'react'
import { Modal, Pressable, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { AuthImage } from '../content/mmShared'
import type { ListFile } from './types'
import { formatByteSize } from './logic'

function ViewerButton({
  label,
  onPress,
  disabled = false,
}: {
  label: string
  onPress: () => void
  disabled?: boolean
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => ({
        minHeight: 46,
        paddingHorizontal: 14,
        justifyContent: 'center',
        alignItems: 'center',
        borderRadius: 16,
        backgroundColor: 'rgba(255,255,255,0.16)',
        opacity: disabled ? 0.35 : pressed ? 0.65 : 1,
      })}
    >
      <Text style={{ color: '#ffffff', fontSize: 15, fontWeight: '600' }}>{label}</Text>
    </Pressable>
  )
}

/** 全屏图片预览，在已加载的图片之间切换。 */
export function ImageViewer({
  files,
  index,
  onIndex,
  onClose,
  onOpen,
  onCopyLink,
}: {
  files: ListFile[]
  index: number
  onIndex: (next: number) => void
  onClose: () => void
  onOpen: (file: ListFile) => void
  onCopyLink: (file: ListFile) => void
}) {
  const file = files[index]
  if (!file) return null

  return (
    <Modal visible animationType="fade" statusBarTranslucent onRequestClose={onClose}>
      <SafeAreaView style={{ flex: 1, backgroundColor: '#000000' }} edges={['top', 'bottom']}>
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            paddingHorizontal: 16,
            paddingVertical: 10,
          }}
        >
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="关闭图片预览"
            onPress={onClose}
            style={{ paddingVertical: 10, paddingRight: 16 }}
          >
            <Text style={{ color: '#ffffff', fontSize: 16 }}>关闭</Text>
          </Pressable>
          <Text style={{ color: '#ffffff', opacity: 0.8 }}>
            {index + 1} / {files.length}
          </Text>
        </View>
        <View style={{ flex: 1 }}>
          <AuthImage
            uri={file.url}
            style={{ width: '100%', height: '100%' }}
            resizeMode="contain"
          />
        </View>
        <View style={{ paddingHorizontal: 16, paddingTop: 10, gap: 8 }}>
          <Text style={{ color: '#ffffff', fontSize: 15, fontWeight: '600' }} numberOfLines={2}>
            {file.original_name}
          </Text>
          <Text style={{ color: '#ffffff', opacity: 0.68, fontSize: 13 }}>
            {formatByteSize(file.size)} · {file.mime_type}
          </Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
            <ViewerButton
              label="上一张"
              disabled={index <= 0}
              onPress={() => onIndex(index - 1)}
            />
            <ViewerButton
              label="下一张"
              disabled={index >= files.length - 1}
              onPress={() => onIndex(index + 1)}
            />
            <ViewerButton label="打开文件" onPress={() => onOpen(file)} />
            <ViewerButton label="复制图片链接" onPress={() => onCopyLink(file)} />
          </View>
        </View>
      </SafeAreaView>
    </Modal>
  )
}
