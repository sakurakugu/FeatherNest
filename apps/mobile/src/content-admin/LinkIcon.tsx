import React from 'react'
import { Text, View } from 'react-native'
import { useTheme } from '@react-navigation/native'
import { RemoteImage } from './RemoteImage'
import { faviconUrl, nameInitial, readCharacterIcon } from './friendLinks'

/** 友链图标：支持图片地址、按网站链接读取 favicon，并以名称首字作为兜底。 */
export function LinkIcon({
  name,
  url,
  logoUrl,
  size = 40,
}: {
  name: string
  url: string
  logoUrl: string | null | undefined
  size?: number
}) {
  const { colors: c } = useTheme()
  const radius = Math.max(8, Math.round(size / 6))
  const fallback = (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: radius,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: c.border,
        overflow: 'hidden',
      }}
    >
      <Text
        style={{
          color: c.text,
          fontSize: size >= 40 ? 18 : 13,
          fontWeight: '700',
        }}
      >
        {nameInitial(name)}
      </Text>
    </View>
  )
  // 字符图标保存的是 data:image/svg+xml，手机端 Image 不保证能渲染 SVG，直接显示名称首字。
  if (readCharacterIcon(logoUrl || '')) return fallback
  const candidate = (logoUrl || '').trim() || faviconUrl(url)
  if (!candidate) return fallback
  return (
    <RemoteImage
      uri={candidate}
      style={{ width: size, height: size, borderRadius: radius }}
      fallback={fallback}
    />
  )
}
