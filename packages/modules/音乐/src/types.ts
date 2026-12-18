export type MusicPlayMode = 'list' | 'one' | 'random'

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
