import React, { useEffect, useState } from 'react'
import {
  Alert,
  Image,
  Linking,
  Modal,
  Pressable,
  Text,
  View,
  type ImageStyle,
  type StyleProp,
  type ViewStyle,
} from 'react-native'
import { useTheme } from '@react-navigation/native'
import { useService } from '../parts'
import type {
  MediaRecord,
  MediaStatus,
  MediaType,
} from '../../../../packages/modules/文娱/src/types'

/** 作品主分类，顺序与云端页签一致。 */
export const MEDIA_TYPE_OPTIONS: Array<{ value: MediaType; label: string }> = [
  { value: 'game', label: '游戏' },
  { value: 'novel', label: '小说' },
  { value: 'book', label: '书籍' },
  { value: 'anime', label: '动画' },
  { value: 'comic', label: '漫画' },
  { value: 'movie', label: '电影' },
  { value: 'tv', label: '剧集' },
  { value: 'music', label: '音乐' },
  { value: 'other', label: '其他' },
]

export const MEDIA_TYPE_LABEL: Record<MediaType, string> = {
  game: '游戏',
  novel: '小说',
  book: '书籍',
  anime: '动画',
  comic: '漫画',
  movie: '电影',
  tv: '剧集',
  music: '音乐',
  other: '其他',
}

const STATUS_ORDER: MediaStatus[] = ['planned', 'doing', 'done', 'paused', 'dropped']
const COMMON_STATUS_LABEL: Record<'paused' | 'dropped', string> = {
  paused: '搁置',
  dropped: '弃坑',
}
const AGGREGATE_STATUS_LABEL: Record<'planned' | 'doing' | 'done', string> = {
  planned: '想看 / 想读 / 想听 / 想玩',
  doing: '在看 / 在读 / 在听 / 在玩',
  done: '看过 / 读过 / 听过 / 玩过',
}
const TYPE_STATUS_LABEL: Record<MediaType, Record<'planned' | 'doing' | 'done', string>> = {
  anime: { planned: '想看', doing: '在看', done: '看过' },
  comic: { planned: '想看', doing: '在看', done: '看过' },
  movie: { planned: '想看', doing: '在看', done: '看过' },
  tv: { planned: '想看', doing: '在看', done: '看过' },
  novel: { planned: '想读', doing: '在读', done: '读过' },
  book: { planned: '想读', doing: '在读', done: '读过' },
  music: { planned: '想听', doing: '在听', done: '听过' },
  game: { planned: '想玩', doing: '在玩', done: '玩过' },
  other: { planned: '计划中', doing: '进行中', done: '已完成' },
}

/** 按主分类返回状态中文标签，与云端 display.ts 的映射保持一致。 */
export function mediaStatusLabel(mediaType: MediaType | '' | null | undefined, status: MediaStatus) {
  if (status === 'paused' || status === 'dropped') return COMMON_STATUS_LABEL[status]
  if (!mediaType) return AGGREGATE_STATUS_LABEL[status]
  return TYPE_STATUS_LABEL[mediaType][status]
}

export function mediaStatusOptions(mediaType: MediaType | '' | null | undefined): string[][] {
  return STATUS_ORDER.map((status) => [status, mediaStatusLabel(mediaType, status)])
}

export const MAX_RATING = 15
export const MAX_STARS = 6
const ZERO_STAR_LEVEL = 3

export type RatingDisplay = {
  type: 'danger' | 'trash' | 'stars'
  icon: string
  label: string
  levelText: string
  summaryText: string
  starValue: number
  starStates: Array<'full' | 'half' | 'empty'>
}

function starStates(value: number): Array<'full' | 'half' | 'empty'> {
  return Array.from({ length: MAX_STARS }, (_, index) => {
    const current = index + 1
    if (value >= current) return 'full'
    if (value >= current - 0.5) return 'half'
    return 'empty'
  })
}

/** 评分等级 1 为雷区、2 为粪作，3~15 级映射到 0~6 星。 */
export function ratingDisplay(rating: number): RatingDisplay {
  const level = Math.max(1, Math.min(MAX_RATING, Math.round(rating)))
  const levelText = level + ' 级'
  if (level === 1) {
    return {
      type: 'danger',
      icon: '💣',
      label: '雷区',
      levelText,
      summaryText: levelText + ' · 💣 雷区',
      starValue: 0,
      starStates: starStates(0),
    }
  }
  if (level === 2) {
    return {
      type: 'trash',
      icon: '💩',
      label: '粪作',
      levelText,
      summaryText: levelText + ' · 💩 粪作',
      starValue: 0,
      starStates: starStates(0),
    }
  }
  const starValue = (level - ZERO_STAR_LEVEL) / 2
  const starText = (Number.isInteger(starValue) ? String(starValue) : starValue.toFixed(1)) + ' 星'
  return {
    type: 'stars',
    icon: starValue > 0 ? '★' : '☆',
    label: starText,
    levelText,
    summaryText: levelText + ' · ' + starText,
    starValue,
    starStates: starStates(starValue),
  }
}

/** 把云端评分显示为一行摘要。 */
export function RatingBadge({ rating }: { rating: number | null | undefined }) {
  const { colors: c } = useTheme()
  if (rating == null) return <Text style={{ fontSize: 14, color: c.text, opacity: 0.64 }}>未评分</Text>
  const display = ratingDisplay(rating)
  const color = display.type === 'danger' ? '#e5484d' : display.type === 'trash' ? '#b7791f' : c.text
  return <Text style={{ fontSize: 14, color, fontWeight: '600' }}>{display.summaryText}</Text>
}

/** 把逗号分隔的标签文本解析为数组，兼容中文逗号与多余空白。 */
export function parseTextList(text: string): string[] {
  return text
    .replaceAll('，', ',')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean)
}

export function appendTextItem(text: string, item: string): string {
  const list = parseTextList(text)
  if (!list.includes(item)) list.push(item)
  return list.join(', ')
}

function pad(value: number) {
  return String(value).padStart(2, '0')
}

/** 统一按本地时间展示，避免依赖设备上的相对时间。 */
export function formatDateTime(value: string | null | undefined): string {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return (
    date.getFullYear() +
    '-' +
    pad(date.getMonth() + 1) +
    '-' +
    pad(date.getDate()) +
    ' ' +
    pad(date.getHours()) +
    ':' +
    pad(date.getMinutes())
  )
}

/** 把相对文件地址解析为可访问的绝对地址。 */
export function resolveMediaUrl(url: string | null | undefined, base: string): string {
  const value = (url || '').trim()
  if (!value) return ''
  if (/^https?:\/\//i.test(value)) return value
  if (/^(content|file|asset|data):/i.test(value)) return value
  try {
    return new URL(value, new URL(base).origin + '/').href
  } catch {
    return value
  }
}

export function isHttpUrl(value: string | null | undefined): boolean {
  return /^https?:\/\/\S+$/i.test((value || '').trim())
}

export function openHttpUrl(url: string | null | undefined): void {
  const value = (url || '').trim()
  if (!isHttpUrl(value)) {
    Alert.alert('无法打开链接', '链接格式不正确')
    return
  }
  void Linking.openURL(value).catch(() => Alert.alert('无法打开链接', '请检查链接或系统浏览器'))
}

/** 带登录凭证的作品图片：同源地址附加 Authorization 头。 */
export function MediaImage({
  uri,
  style,
  resizeMode = 'cover',
}: {
  uri?: string | null
  style?: StyleProp<ImageStyle>
  resizeMode?: 'cover' | 'contain' | 'stretch' | 'center'
}) {
  const { colors: c } = useTheme()
  const { session } = useService()
  const [failed, setFailed] = useState(false)
  const source = resolveMediaUrl(uri, session.base)

  useEffect(() => setFailed(false), [source])

  if (!source || failed) {
    return (
      <View
        style={[
          style as StyleProp<ViewStyle>,
          {
            backgroundColor: c.card,
            alignItems: 'center',
            justifyContent: 'center',
            borderRadius: 10,
          },
        ]}
      >
        <Text style={{ color: c.text, opacity: 0.45, fontSize: 20 }}>📖</Text>
      </View>
    )
  }

  let headers: Record<string, string> | undefined
  try {
    if (new URL(source).origin === new URL(session.base).origin) {
      headers = { Authorization: 'Bearer ' + session.token }
    }
  } catch {
    headers = undefined
  }

  return (
    <Image
      source={{ uri: source, headers }}
      style={style}
      resizeMode={resizeMode}
      onError={() => setFailed(true)}
    />
  )
}

/** 点击封面后全屏查看，点击任意位置关闭。 */
export function MediaImagePreview({ uri, close }: { uri: string | null; close: () => void }) {
  return (
    <Modal visible={!!uri} transparent animationType="fade" onRequestClose={close}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="关闭封面预览"
        onPress={close}
        style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.92)', justifyContent: 'center' }}
      >
        {uri ? (
          <MediaImage
            uri={uri}
            style={{ width: '100%', height: '80%' }}
            resizeMode="contain"
          />
        ) : null}
      </Pressable>
    </Modal>
  )
}

/** 列表卡片使用的封面地址。 */
export function recordCoverUri(record: MediaRecord): string {
  const asset = record.primary_cover_asset
  return asset?.thumbnail_url || asset?.url || ''
}

/** 预览大图使用的封面地址。 */
export function recordPreviewUri(record: MediaRecord): string {
  const asset = record.primary_cover_asset
  return asset?.preview_url || asset?.url || asset?.thumbnail_url || ''
}

export type PickedImage = { uri: string; name: string; type: string }

/** 调用原生图片选择器，返回能直接填入 FormData 的文件描述。 */
export function isPickedImage(value: unknown): value is PickedImage {
  if (!value || typeof value !== 'object') return false
  const file = value as Record<string, unknown>
  return typeof file.uri === 'string' && typeof file.name === 'string'
}
