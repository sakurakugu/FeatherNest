export type MusicPlayMode = 'list' | 'one' | 'random'

export type MusicMode = 'meting' | 'local'

export type MusicPlatform = 'netease' | 'tencent' | 'kugou' | 'xiami' | 'baidu'

export type MusicMetingType = 'song' | 'playlist' | 'album' | 'search' | 'artist'

export type MusicLyricLine = {
  time: number
  text: string
}

export type MusicTrack = {
  id: string
  name: string
  artist: string
  url: string
  cover?: string
  lrc?: string
  /** 正文中的定位锚点 id（仅文章音频携带）；点击播放器标题时滚动到该位置。 */
  anchorId?: string
}

/** 博客前台读取到的公开音乐配置与播放歌单。 */
export type 公开音乐配置 = {
  mode: MusicMode
  volume: number
  play_mode: MusicPlayMode
  show_lyrics: boolean
  playlist: Array<{
    id: string
    name: string
    artist: string
    url: string
    cover?: string
    lrc?: string
  }>
  error?: string | null
}

/** 后台在线歌单配置。 */
export type 在线歌单配置信息 = {
  api: string
  server: MusicPlatform
  type: MusicMetingType
  id: string
  auth_configured: boolean
  fallback_apis: string[]
  cache_ttl_seconds: number
}

/** 后台读取到的完整音乐配置。 */
export type 音乐设置信息 = {
  mode: MusicMode
  volume: number
  play_mode: MusicPlayMode
  show_lyrics: boolean
  meting: 在线歌单配置信息
  local_playlist: Array<{
    name: string
    artist: string
    url: string
    cover: string
    lrc: string
  }>
  updated_at: string | null
}

export type 在线歌单配置更新 = {
  api?: string
  server?: MusicPlatform
  type?: MusicMetingType
  id?: string
  auth?: string
  fallback_apis?: string[]
  cache_ttl_seconds?: number
}

export type 音乐设置更新 = {
  mode?: MusicMode
  volume?: number
  play_mode?: MusicPlayMode
  show_lyrics?: boolean
  meting?: 在线歌单配置更新
  local_playlist?: Array<{
    name: string
    artist: string
    url: string
    cover: string
    lrc: string
  }>
}

export type 音乐歌单预览请求 = {
  api?: string
  server?: MusicPlatform
  type?: MusicMetingType
  id?: string
  auth?: string
  fallback_apis?: string[]
}

export type 音乐歌单预览响应 = {
  ok: boolean
  message: string
  count: number
  tracks: Array<{
    id: string
    name: string
    artist: string
    url: string
    cover?: string
    lrc?: string
  }>
}
