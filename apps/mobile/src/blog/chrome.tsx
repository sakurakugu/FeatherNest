// 详情阅读页使用的滚动容器与图片预览。
import React from 'react'
import {
  Image,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  Text,
  View,
  type ImageSourcePropType,
  type ScrollViewInstance,
} from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { useTheme } from '@react-navigation/native'
import { Label } from '../parts'
import { styles as s } from '../ui'
import type { LoadSource } from './helpers'

// 与 parts 的 Page 保持一致，但暴露 ScrollView 引用以支持目录跳转。
export function DetailPage({
  children,
  source,
  scrollRef,
}: {
  children: React.ReactNode
  source?: LoadSource
  scrollRef?: React.RefObject<ScrollViewInstance | null>
}) {
  const { colors: c } = useTheme()
  return (
    <SafeAreaView
      edges={['left', 'right', 'bottom']}
      style={{ flex: 1, backgroundColor: c.background }}
    >
      <ScrollView
        ref={scrollRef}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={s.content}
        refreshControl={
          source ? (
            <RefreshControl
              refreshing={source.loading}
              onRefresh={source.reload}
              tintColor={c.primary}
            />
          ) : undefined
        }
      >
        {!!source?.error && <Label>{source.error}，下拉重试</Label>}
        {children}
      </ScrollView>
    </SafeAreaView>
  )
}

export function ImagePreview({
  source,
  visible,
  onClose,
}: {
  source: ImageSourcePropType | undefined
  visible: boolean
  onClose: () => void
}) {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View
        style={{
          flex: 1,
          backgroundColor: 'rgba(0,0,0,0.94)',
          justifyContent: 'center',
        }}
      >
        {source ? (
          <Image
            source={source}
            style={{ width: '100%', height: '82%' }}
            resizeMode="contain"
            accessibilityLabel="图片预览"
          />
        ) : null}
        <Pressable
          onPress={onClose}
          style={{ position: 'absolute', top: 48, right: 20, padding: 12 }}
          accessibilityRole="button"
          accessibilityLabel="关闭图片预览"
        >
          <Text style={{ color: '#ffffff', fontSize: 16 }}>关闭</Text>
        </Pressable>
      </View>
    </Modal>
  )
}