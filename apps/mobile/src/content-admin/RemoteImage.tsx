import React, { useEffect, useState } from 'react'
import { Image, type ImageStyle, type StyleProp } from 'react-native'
import { useService } from '../parts'
import { resolveMediaUrl } from './common'

/**
 * 站内图片需要设备会话凭证：仅与当前接口同源的地址附加 Authorization 头。
 * 图片为空或加载失败时渲染调用方提供的占位内容。
 */
export function RemoteImage({
  uri,
  style,
  fallback,
}: {
  uri: string
  style?: StyleProp<ImageStyle>
  fallback?: React.ReactNode
}) {
  const { session } = useService()
  const url = resolveMediaUrl(uri, session.base)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    setFailed(false)
  }, [url])

  if (!url || failed) return <>{fallback ?? null}</>

  let headers: Record<string, string> | undefined
  try {
    if (new URL(url).origin === new URL(session.base).origin) {
      headers = { Authorization: 'Bearer ' + session.token }
    }
  } catch {
    headers = undefined
  }

  return (
    <Image
      source={{ uri: url, headers }}
      style={style}
      resizeMode="contain"
      onError={() => setFailed(true)}
      accessibilityIgnoresInvertColors
    />
  )
}
