import type {
  MusicMetingType,
  MusicMode,
  MusicPlayMode,
  MusicPlatform,
  音乐歌单预览请求,
  音乐设置信息,
  音乐设置更新,
} from '../../../../packages/modules/音乐/src/types'

export const DEFAULT_METING_API =
  'https://api.i-meto.com/meting/api?server=:server&type=:type&id=:id&r=:r'

export const PLATFORM_OPTIONS: Array<{ value: MusicPlatform; label: string }> = [
  { value: 'netease', label: '网易云音乐' },
  { value: 'tencent', label: 'QQ 音乐' },
  { value: 'kugou', label: '酷狗音乐' },
  { value: 'xiami', label: '虾米音乐' },
  { value: 'baidu', label: '百度音乐' },
]

export const METING_TYPE_OPTIONS: Array<{ value: MusicMetingType; label: string }> = [
  { value: 'playlist', label: '歌单' },
  { value: 'song', label: '单曲' },
  { value: 'album', label: '专辑' },
  { value: 'search', label: '搜索关键词' },
  { value: 'artist', label: '艺术家' },
]

export const PLAY_MODE_OPTIONS: Array<{ value: MusicPlayMode; label: string }> = [
  { value: 'list', label: '列表循环' },
  { value: 'one', label: '单曲循环' },
  { value: 'random', label: '随机播放' },
]

export type LocalSongDraft = {
  name: string
  artist: string
  url: string
  cover: string
  lrc: string
}

export type MusicSettingsForm = {
  mode: MusicMode
  volume: number
  play_mode: MusicPlayMode
  show_lyrics: boolean
  api: string
  server: MusicPlatform
  type: MusicMetingType
  id: string
  auth: string
  clearAuth: boolean
  fallbackApisText: string
  cacheTtlSeconds: string
  localPlaylist: LocalSongDraft[]
}

/** 把云端配置转换为可编辑表单；认证令牌只以是否已配置呈现，不回填明文。 */
export function formFromSettings(data: 音乐设置信息): MusicSettingsForm {
  return {
    mode: data.mode,
    volume: data.volume,
    play_mode: data.play_mode,
    show_lyrics: data.show_lyrics,
    api: data.meting.api,
    server: data.meting.server,
    type: data.meting.type,
    id: data.meting.id,
    auth: '',
    clearAuth: false,
    fallbackApisText: data.meting.fallback_apis.join('\n'),
    cacheTtlSeconds: String(data.meting.cache_ttl_seconds),
    localPlaylist: data.local_playlist.map((song) => ({ ...song })),
  }
}

export function snapshotOf(form: MusicSettingsForm) {
  return JSON.stringify(form)
}

export function parseFallbackApis(text: string): string[] {
  return text
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
}

export function tidyLocalPlaylist(list: LocalSongDraft[]): LocalSongDraft[] {
  return list.map((song) => ({
    name: song.name.trim(),
    artist: song.artist.trim(),
    url: song.url.trim(),
    cover: song.cover.trim(),
    lrc: song.lrc.trim(),
  }))
}

/** 构造测试或保存使用的在线歌单参数；clearAuth 时用空字符串清除并保留原值。 */
export function buildOnlineParams(form: MusicSettingsForm): 音乐歌单预览请求 {
  const params: 音乐歌单预览请求 = {
    api: form.api.trim(),
    server: form.server,
    type: form.type,
    id: form.id.trim(),
    fallback_apis: parseFallbackApis(form.fallbackApisText),
  }
  if (form.clearAuth) {
    params.auth = ''
  } else if (form.auth.trim()) {
    params.auth = form.auth.trim()
  }
  return params
}

export function buildSettingsPayload(form: MusicSettingsForm): 音乐设置更新 {
  const ttl = Number(form.cacheTtlSeconds)
  const cacheTtlSeconds = Number.isFinite(ttl)
    ? Math.min(86400, Math.max(0, Math.round(ttl)))
    : 0
  return {
    mode: form.mode,
    volume: Math.min(1, Math.max(0, Number(form.volume) || 0)),
    play_mode: form.play_mode,
    show_lyrics: form.show_lyrics,
    meting: {
      ...buildOnlineParams(form),
      cache_ttl_seconds: cacheTtlSeconds,
    },
    local_playlist: tidyLocalPlaylist(form.localPlaylist),
  }
}

/** 保存前校验本地歌单与备用接口，返回中文错误文案；空字符串表示通过。 */
export function validateSettingsForm(form: MusicSettingsForm): string {
  if (parseFallbackApis(form.fallbackApisText).length > 10) {
    return '备用接口最多 10 个'
  }
  if (form.localPlaylist.length > 500) {
    return '本地歌单最多 500 首'
  }
  for (let index = 0; index < form.localPlaylist.length; index += 1) {
    const song = form.localPlaylist[index]
    if (!song.name.trim() || !song.url.trim()) {
      return '第 ' + (index + 1) + ' 首歌曲的名称和播放地址不能为空'
    }
  }
  return ''
}

export function stepVolume(volume: number, delta: number): number {
  const next = Math.min(1, Math.max(0, volume + delta))
  return Math.round(next * 20) / 20
}

function pad(value: number) {
  return String(value).padStart(2, '0')
}

export function formatFullTime(value: string | null | undefined): string {
  if (!value) return '尚未保存'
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
    pad(date.getMinutes()) +
    ':' +
    pad(date.getSeconds())
  )
}
