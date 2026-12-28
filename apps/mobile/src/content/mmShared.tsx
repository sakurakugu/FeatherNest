import React from 'react'
import { Image, Modal, Pressable, View, type ImageStyle, type StyleProp } from 'react-native'
import { useTheme } from '@react-navigation/native'
import { useService } from '../parts'

/** 将后端返回的相对文件地址解析为可访问的绝对地址。 */
export function resolveFileUrl(url: string | null | undefined, base: string): string {
  const value = (url || '').trim()
  if (!value) return ''
  if (/^https?:\/\//i.test(value)) return value
  try {
    return new URL(value, new URL(base).origin + '/').href
  } catch {
    return value
  }
}

/** 判断文本是否为可打开的 HTTP(S) 链接。 */
export function isHttpUrl(value: string | null | undefined): boolean {
  return /^https?:\/\/\S+$/i.test((value || '').trim())
}

/** 带登录凭证的图片：仅站内地址附加 Authorization 头。 */
export function AuthImage({
  uri,
  style,
  resizeMode = 'cover',
}: {
  uri: string | null | undefined
  style?: StyleProp<ImageStyle>
  resizeMode?: 'cover' | 'contain' | 'stretch' | 'center'
}) {
  const { colors: c } = useTheme()
  const { session } = useService()
  const url = resolveFileUrl(uri, session.base)
  if (!url) {
    return <View style={{ height: 80, backgroundColor: c.card, borderRadius: 12 }} />
  }
  let headers: Record<string, string> | undefined
  try {
    if (new URL(url).origin === new URL(session.base).origin) {
      headers = { Authorization: 'Bearer ' + session.token }
    }
  } catch {
    headers = undefined
  }
  return <Image source={{ uri: url, headers }} style={style} resizeMode={resizeMode} />
}

/** 全屏图片预览。 */
export function ImagePreview({ uri, close }: { uri: string | null; close: () => void }) {
  return (
    <Modal visible={!!uri} transparent animationType="fade" onRequestClose={close}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="关闭图片预览"
        onPress={close}
        style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.92)', justifyContent: 'center' }}
      >
        {uri ? (
          <AuthImage uri={uri} style={{ width: '100%', height: '70%' }} resizeMode="contain" />
        ) : null}
      </Pressable>
    </Modal>
  )
}

function pad(n: number) {
  return n < 10 ? '0' + n : String(n)
}

/** 统一按本地时间展示，避免相对时间的设备偏差。 */
export function formatTime(value: string | null | undefined): string {
  if (!value) return '—'
  const d = new Date(value)
  if (Number.isNaN(d.getTime())) return value
  return (
    d.getFullYear() +
    '-' +
    pad(d.getMonth() + 1) +
    '-' +
    pad(d.getDate()) +
    ' ' +
    pad(d.getHours()) +
    ':' +
    pad(d.getMinutes())
  )
}

/** 压缩空白后截取摘要。 */
export function summaryText(value: string, max = 80): string {
  const one = value.replace(/\s+/g, ' ').trim()
  return one.length > max ? one.slice(0, max) + '…' : one
}

/** 字数统计与旧版一致：不计算空白字符。 */
export function countWords(value: string): number {
  return value.replace(/\s/g, '').length
}

/** 取可展示的错误文案。 */
export function errorText(e: unknown, fallback = '请稍后重试'): string {
  return e instanceof Error && e.message ? e.message : fallback
}
