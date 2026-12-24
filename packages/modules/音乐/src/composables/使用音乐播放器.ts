import api, { 解析当前API基地址 } from '@feathernest/api'
import { useEventListener, useStorage } from '@vueuse/core'
import { computed, effectScope, onBeforeUnmount, onMounted, readonly, ref } from 'vue'
import type { MusicLyricLine, MusicPlayMode, MusicTrack, 公开音乐配置 } from '../types'

const 音量存储键 = 'feathernest-music-volume'

// 后台配置加载前的播放器初始值，歌单内容完全来自后台配置。
const 初始音量 = 0.7

type 播放器状态 = {
  playlist: MusicTrack[]
  currentIndex: number
  isPlaying: boolean
  playMode: MusicPlayMode
  volume: number
  isMuted: boolean
  currentTime: number
  duration: number
  /** 是否允许显示歌词入口（由后台配置控制）。 */
  lyricsEnabled: boolean
  lyrics: MusicLyricLine[]
  lyricStatus: 'none' | 'loading' | 'loaded' | 'failed'
  currentLyricIndex: number
  error: string | null
  initialized: boolean
  /** 当前播放队列来源：后台配置的首页歌单或当前文章的正文音频。 */
  queueType: 'config' | 'article'
  /** 当前页面是否存在可切换的文章音频。 */
  hasArticlePlaylist: boolean
}

const 状态 = ref<播放器状态>({
  playlist: [],
  currentIndex: 0,
  isPlaying: false,
  playMode: 'list',
  volume: 初始音量,
  isMuted: false,
  currentTime: 0,
  duration: 0,
  lyricsEnabled: true,
  lyrics: [],
  lyricStatus: 'none',
  currentLyricIndex: -1,
  error: null,
  initialized: false,
  queueType: 'config',
  hasArticlePlaylist: false,
})

let audio: HTMLAudioElement | null = null
let 音频框架: HTMLIFrameElement | null = null
let listenersBound = false
let 载入版本 = 0
let 当前队列已开始播放 = false
let 配置歌单: MusicTrack[] = []
let 文章歌单: MusicTrack[] = []
let 已应用持久音量 = false
// 播放器跨页面共享，监听器不能跟随首次使用它的组件卸载。
const 播放器作用域 = effectScope(true)
const 持久音量 = 播放器作用域.run(() => useStorage(音量存储键, 初始音量, undefined, {
  onError: (error) => console.warn('[音乐播放器] 音量读写失败', error),
}))!

function 格式化时间(seconds: number) {
  if (!Number.isFinite(seconds) || seconds <= 0) {
    return '0:00'
  }

  const minutes = Math.floor(seconds / 60)
  const restSeconds = Math.floor(seconds % 60)
  return `${minutes}:${restSeconds.toString().padStart(2, '0')}`
}

const 支持媒体会话 = typeof navigator !== 'undefined' && 'mediaSession' in navigator
let 媒体会话已初始化 = false

function 解析媒体封面(track: MusicTrack): MediaImage[] {
  if (!track.cover) return []
  try {
    return [{ src: new URL(track.cover, window.location.href).href }]
  } catch {
    return []
  }
}

/** 同步系统媒体控制中心显示的歌名、歌手与封面。 */
function 更新媒体会话元数据(track: MusicTrack | null) {
  if (!支持媒体会话) return
  if (!track) {
    navigator.mediaSession.metadata = null
    return
  }
  if (typeof MediaMetadata === 'undefined') return
  navigator.mediaSession.metadata = new MediaMetadata({
    title: track.name,
    artist: track.artist,
    artwork: 解析媒体封面(track),
  })
}

function 更新媒体会话播放状态() {
  if (!支持媒体会话) return
  navigator.mediaSession.playbackState = 状态.value.isPlaying ? 'playing' : 'paused'
}

/** 同步系统媒体面板的进度条与拖动状态。 */
function 更新媒体会话进度() {
  if (!支持媒体会话 || !audio || !('setPositionState' in navigator.mediaSession)) return
  const duration = audio.duration
  if (!Number.isFinite(duration) || duration <= 0) return
  try {
    navigator.mediaSession.setPositionState({
      duration,
      playbackRate: audio.playbackRate || 1,
      position: Math.min(duration, Math.max(0, audio.currentTime || 0)),
    })
  } catch (error) {
    console.warn('[音乐播放器] 同步媒体会话进度失败', error)
  }
}

/** 注册系统媒体按键的播放控制，播放入口来自隐藏 iframe 中的 audio。 */
function 初始化媒体会话() {
  if (!支持媒体会话 || 媒体会话已初始化) return
  媒体会话已初始化 = true
  const 动作处理器: Array<[MediaSessionAction, MediaSessionActionHandler]> = [
    ['play', () => { void 播放() }],
    ['pause', () => { 暂停() }],
    ['previoustrack', () => { void 上一首() }],
    ['nexttrack', () => { void 下一首() }],
    ['stop', () => {
      暂停()
      if (audio) audio.currentTime = 0
    }],
    ['seekto', (details) => {
      if (typeof details.seekTime === 'number') 跳转到时间(details.seekTime)
    }],
    ['seekbackward', (details) => {
      if (!audio) return
      const 偏移 = typeof details.seekOffset === 'number' ? details.seekOffset : 10
      跳转到时间((audio.currentTime || 0) - 偏移)
    }],
    ['seekforward', (details) => {
      if (!audio) return
      const 偏移 = typeof details.seekOffset === 'number' ? details.seekOffset : 10
      跳转到时间((audio.currentTime || 0) + 偏移)
    }],
  ]
  for (const [动作, 处理器] of 动作处理器) {
    try {
      navigator.mediaSession.setActionHandler(动作, 处理器)
    } catch {
      // 浏览器不支持某个媒体动作时跳过，不影响其他控制。
    }
  }
}

function 解析歌词(lrc: string): MusicLyricLine[] {
  const lines = lrc.split('\n')
  const result: MusicLyricLine[] = []
  const timePattern = /\[(\d{2}):(\d{2})\.(\d{2,3})\]/g

  for (const line of lines) {
    const matches = Array.from(line.matchAll(timePattern))
    if (matches.length === 0) {
      continue
    }

    const text = line.replace(timePattern, '').trim()
    if (!text) {
      continue
    }

    for (const match of matches) {
      const minutes = Number.parseInt(match[1] ?? '0', 10)
      const seconds = Number.parseInt(match[2] ?? '0', 10)
      const millisecondsText = match[3] ?? '0'
      const milliseconds = Number.parseInt(millisecondsText, 10)
      const divisor = millisecondsText.length === 3 ? 1000 : 100
      result.push({
        time: minutes * 60 + seconds + milliseconds / divisor,
        text,
      })
    }
  }

  return result.sort((left, right) => left.time - right.time)
}

function 是否歌词地址(lrc: string) {
  return /^(https?:)?\/\//.test(lrc) || lrc.startsWith('/') || /\.(lrc|txt)(\?|#|$)/i.test(lrc)
}

async function 加载歌词(track: MusicTrack, version: number) {
  状态.value.lyrics = []
  状态.value.currentLyricIndex = -1

  if (!track.lrc) {
    状态.value.lyricStatus = 'none'
    return
  }

  try {
    状态.value.lyricStatus = 'loading'
    const lrcText = 是否歌词地址(track.lrc)
      ? await fetch(track.lrc).then((response) => {
          if (!response.ok) {
            throw new Error(`歌词加载失败：${response.status}`)
          }
          return response.text()
        })
      : track.lrc

    if (version !== 载入版本) {
      return
    }
    状态.value.lyrics = 解析歌词(lrcText)
    状态.value.lyricStatus = 状态.value.lyrics.length > 0 ? 'loaded' : 'none'
  } catch (error) {
    if (version !== 载入版本) {
      return
    }
    console.warn('音乐歌词加载失败', error)
    状态.value.lyrics = []
    状态.value.lyricStatus = 'failed'
  }
}

function 确保音频实例() {
  if (typeof window === 'undefined') {
    return null
  }

  if (!audio) {
    // HTMLMediaElement 不支持 referrerPolicy；把它放进无 Referrer 的隐藏文档，
    // 才能正常播放校验 Referer、禁止热链的第三方 MP3。
    if (!document.body) {
      return null
    }
    const frame = document.createElement('iframe')
    frame.hidden = true
    frame.tabIndex = -1
    frame.setAttribute('aria-hidden', 'true')
    frame.setAttribute('referrerpolicy', 'no-referrer')
    frame.style.display = 'none'
    document.body.append(frame)
    const audioElement = frame.contentDocument?.createElement('audio')
    if (!audioElement) {
      frame.remove()
      return null
    }
    frame.contentDocument?.body.append(audioElement)
    音频框架 = frame
    audio = audioElement
    audio.preload = 'metadata'
    audio.volume = 状态.value.volume
  }

  if (!已应用持久音量) {
    const savedVolume = Number.isFinite(持久音量.value)
      ? Math.min(1, Math.max(0, 持久音量.value))
      : 初始音量
    状态.value.volume = savedVolume
    audio.volume = savedVolume
    audio.muted = 状态.value.isMuted
    已应用持久音量 = true
  }

  if (!listenersBound) {
    const target = audio
    播放器作用域.run(() => {
      useEventListener(target, ['timeupdate', 'loadedmetadata', 'durationchange'], 同步播放时间)
      useEventListener(target, ['play', 'pause'], 同步播放状态)
      useEventListener(target, 'ended', 处理播放结束)
      useEventListener(target, 'error', 处理播放错误)
    })
    listenersBound = true
  }

  初始化媒体会话()
  return audio
}

function 获取当前歌曲() {
  return 状态.value.playlist[状态.value.currentIndex] ?? null
}

function 同步播放时间() {
  if (!audio) {
    return
  }

  状态.value.currentTime = Number.isFinite(audio.currentTime) ? audio.currentTime : 0
  状态.value.duration = Number.isFinite(audio.duration) ? audio.duration : 0

  if (状态.value.lyrics.length > 0) {
    let nextIndex = -1
    for (let index = 0; index < 状态.value.lyrics.length; index += 1) {
      if (状态.value.currentTime >= 状态.value.lyrics[index]!.time) {
        nextIndex = index
      } else {
        break
      }
    }
    状态.value.currentLyricIndex = nextIndex
  }
  更新媒体会话进度()
}

function 同步播放状态() {
  if (!audio) {
    return
  }

  状态.value.isPlaying = !audio.paused
  更新媒体会话播放状态()
}

function 处理播放错误() {
  // 切换音轨、取消预加载或静态生成中止媒体请求时，浏览器会报 MEDIA_ERR_ABORTED；
  // 这并非播放失败，不应把错误提示留在播放器里。
  if (audio?.error?.code === 1) {
    return
  }
  状态.value.error = '音频播放失败'
  状态.value.isPlaying = false
  更新媒体会话播放状态()
  console.warn('音乐播放失败', audio?.error)
}

function 获取随机索引() {
  const length = 状态.value.playlist.length
  if (length <= 1) {
    return 0
  }

  let nextIndex = 状态.value.currentIndex
  while (nextIndex === 状态.value.currentIndex) {
    nextIndex = Math.floor(Math.random() * length)
  }
  return nextIndex
}

function 载入歌曲(index: number, autoPlay = false) {
  const currentAudio = 确保音频实例()
  const track = 状态.value.playlist[index]
  if (!currentAudio || !track) {
    return
  }

  const version = ++载入版本
  currentAudio.pause()
  状态.value.currentIndex = index
  状态.value.currentTime = 0
  状态.value.duration = 0
  状态.value.error = null
  状态.value.isPlaying = false
  currentAudio.src = track.url
  currentAudio.load()
  更新媒体会话元数据(track)
  更新媒体会话播放状态()
  void 加载歌词(track, version)

  if (autoPlay) {
    void 播放()
  }
}

function 初始化播放器() {
  if (状态.value.initialized) {
    return
  }

  状态.value.volume = Number.isFinite(持久音量.value) ? Math.min(1, Math.max(0, 持久音量.value)) : 初始音量
  const currentAudio = 确保音频实例()
  if (!currentAudio) {
    return
  }

  currentAudio.volume = 状态.value.volume
  currentAudio.muted = 状态.value.isMuted
  状态.value.initialized = true

  if (状态.value.playlist.length > 0) {
    载入歌曲(状态.value.playMode === 'random' ? 获取随机索引() : 状态.value.currentIndex)
  }
}

async function 播放() {
  const currentAudio = 确保音频实例()
  const track = 获取当前歌曲()
  if (!currentAudio || !track) {
    return
  }

  if (!currentAudio.src) {
    currentAudio.src = track.url
  }

  const version = 载入版本
  当前队列已开始播放 = true
  if (currentAudio.ended) {
    currentAudio.currentTime = 0
  }

  try {
    await currentAudio.play()
    if (version !== 载入版本) {
      return
    }
    状态.value.isPlaying = true
    状态.value.error = null
  } catch (error) {
    if (version !== 载入版本) {
      return
    }
    const errorName = typeof error === 'object' && error && 'name' in error ? String(error.name) : ''
    if (errorName === 'AbortError') {
      return
    }
    状态.value.isPlaying = false
    状态.value.error = errorName === 'NotAllowedError'
      ? '浏览器阻止了自动播放，请手动点击播放'
      : '音频播放失败，请检查链接是否可用'
    console.warn('音乐播放被浏览器阻止或失败', error)
  }
}

function 暂停() {
  audio?.pause()
  状态.value.isPlaying = false
}

async function 切换播放() {
  if (状态.value.isPlaying) {
    暂停()
    return
  }

  await 播放()
}

async function 下一首(auto = false) {
  if (状态.value.playlist.length === 0) {
    return
  }

  if (auto && 状态.value.playMode === 'one' && audio) {
    audio.currentTime = 0
    await 播放()
    return
  }

  const nextIndex = 状态.value.playMode === 'random'
    ? 获取随机索引()
    : (状态.value.currentIndex + 1) % 状态.value.playlist.length

  await 载入歌曲(nextIndex, true)
}

async function 上一首() {
  if (状态.value.playlist.length === 0) {
    return
  }

  const nextIndex = 状态.value.playMode === 'random'
    ? 获取随机索引()
    : (状态.value.currentIndex - 1 + 状态.value.playlist.length) % 状态.value.playlist.length

  await 载入歌曲(nextIndex, true)
}

function 处理播放结束() {
  void 下一首(true)
}

function 设置音量(volume: number) {
  const nextVolume = Math.min(1, Math.max(0, volume))
  状态.value.volume = nextVolume
  状态.value.isMuted = false

  if (audio) {
    audio.volume = nextVolume
    audio.muted = false
  }

  持久音量.value = nextVolume
}

function 切换静音() {
  状态.value.isMuted = !状态.value.isMuted
  if (audio) {
    audio.muted = 状态.value.isMuted
  }
}

function 设置进度(percent: number) {
  if (!audio || !Number.isFinite(audio.duration)) {
    return
  }

  audio.currentTime = Math.min(1, Math.max(0, percent)) * audio.duration
}

function 跳转到时间(time: number) {
  if (!audio || !Number.isFinite(audio.duration)) {
    return
  }

  audio.currentTime = Math.min(audio.duration, Math.max(0, time))
}

function 是否相同播放队列(left: readonly MusicTrack[], right: readonly MusicTrack[]) {
  if (left === right) {
    return true
  }
  if (left.length !== right.length) {
    return false
  }
  return left.every((track, index) => {
    const other = right[index]
    return other?.id === track.id
      && other.name === track.name
      && other.artist === track.artist
      && other.url === track.url
  })
}

function 重置队列状态() {
  更新媒体会话元数据(null)
  状态.value.currentTime = 0
  状态.value.duration = 0
  状态.value.error = null
  状态.value.lyrics = []
  状态.value.lyricStatus = 'none'
  状态.value.currentLyricIndex = -1
  当前队列已开始播放 = false
}

/** 切换到指定来源的播放队列；由用户点击开关时按需继续播放。 */
function 切换到队列(source: 'config' | 'article', autoPlay = false) {
  const tracks = source === 'article' ? 文章歌单 : 配置歌单
  if (tracks.length === 0) {
    return
  }
  状态.value.queueType = source
  状态.value.playlist = tracks.slice()
  状态.value.currentIndex = 0
  重置队列状态()
  if (状态.value.initialized) {
    const index = source === 'config' && 状态.value.playMode === 'random' ? 获取随机索引() : 0
    载入歌曲(index, autoPlay)
  }
}

/** 用户通过音乐卡片顶部的开关切换首页歌单与当前文章音频。 */
function 切换播放队列来源(source: 'config' | 'article') {
  if (状态.value.queueType === source) {
    return
  }
  const tracks = source === 'article' ? 文章歌单 : 配置歌单
  if (tracks.length === 0) {
    return
  }
  const 继续播放 = 状态.value.isPlaying
  切换到队列(source, 继续播放)
}

/**
 * 为尚未开始播放的播放器准备文章音频队列。
 * 用户已经听完或正在播放别的队列时保持现状，避免切换文章中断播放。
 */
function 准备播放队列(playlist: MusicTrack[]) {
  if (playlist.length === 0) {
    return
  }
  const 相同歌单 = 状态.value.hasArticlePlaylist && 是否相同播放队列(文章歌单, playlist)
  if (相同歌单) {
    return
  }
  文章歌单 = playlist.slice()
  状态.value.hasArticlePlaylist = true

  // 正在播放或已有播放进度时保留当前队列，由顶部开关决定是否切换。
  if (状态.value.isPlaying || 状态.value.currentTime > 0 || 当前队列已开始播放) {
    return
  }
  切换到队列('article')
}

/** 离开文章后移除该文章的歌单，避免首页仍展示并播放文章音频。 */
function 移除文章播放队列(playlist: MusicTrack[]) {
  if (!状态.value.hasArticlePlaylist || !是否相同播放队列(文章歌单, playlist)) {
    return
  }
  文章歌单 = []
  状态.value.hasArticlePlaylist = false
  if (状态.value.queueType !== 'article') {
    return
  }
  if (配置歌单.length > 0) {
    切换到队列('config')
    return
  }
  audio?.pause()
  状态.value.queueType = 'config'
  状态.value.playlist = []
  状态.value.currentIndex = 0
  状态.value.isPlaying = false
  重置队列状态()
}

/**
 * 显式播放文章中的一首音频；同一首再次点击时切换播放与暂停。
 * 函数在第一个 await 之前就会调用 audio.play()，保留浏览器要求的用户手势。
 */
async function 播放队列曲目(playlist: MusicTrack[], index: number) {
  const track = playlist[index]
  if (!track) {
    return
  }

  if (是否相同播放队列(状态.value.playlist, playlist)) {
    if (状态.value.currentIndex === index) {
      await 切换播放()
      return
    }
    载入歌曲(index, true)
    return
  }

  状态.value.queueType = 'article'
  状态.value.playlist = playlist.slice()
  状态.value.currentIndex = index
  重置队列状态()
  if (!状态.value.initialized) {
    初始化播放器()
  }
  载入歌曲(index, true)
}

function 切换播放模式() {
  const modes: MusicPlayMode[] = ['list', 'one', 'random']
  const currentIndex = modes.indexOf(状态.value.playMode)
  状态.value.playMode = modes[(currentIndex + 1) % modes.length] ?? 'list'
}

async function 播放指定歌曲(index: number) {
  if (index === 状态.value.currentIndex) {
    await 切换播放()
    return
  }

  await 载入歌曲(index, true)
}

let 远程配置加载任务: Promise<void> | null = null

function 规范化后端地址(base: string, path: string) {
  return `${base.replace(/\/+$/, '')}${path}`
}

/** 将公开接口返回的曲目转换为播放器曲目，后端歌词代理路径转换为当前接口地址。 */
function 转换公开曲目(item: 公开音乐配置['playlist'][number]): MusicTrack {
  const 接口基地址 = 解析当前API基地址()
  const lrc = item.lrc
    ? (item.lrc.startsWith('/music/') ? 规范化后端地址(接口基地址, item.lrc) : item.lrc)
    : undefined
  return {
    id: item.id,
    name: item.name,
    artist: item.artist,
    url: item.url,
    cover: item.cover || undefined,
    lrc,
  }
}

/** 应用后台保存的播放器配置与歌单，不打断正在播放的队列。 */
function 应用公开音乐配置(配置: 公开音乐配置) {
  状态.value.playMode = 配置.play_mode === 'one' || 配置.play_mode === 'random'
    ? 配置.play_mode
    : 'list'
  状态.value.lyricsEnabled = 配置.show_lyrics !== false

  // 仅在用户从未手动调整过音量时采用后台默认音量。
  let 已保存音量: string | null = null
  try {
    已保存音量 = localStorage.getItem(音量存储键)
  } catch {
    // 存储受限时视为未保存过音量。
  }
  if (已保存音量 === null && Number.isFinite(配置.volume)) {
    const 配置音量 = Math.min(1, Math.max(0, 配置.volume))
    状态.value.volume = 配置音量
    if (audio) {
      audio.volume = 配置音量
    }
  }

  const 曲目列表 = Array.isArray(配置.playlist)
    ? 配置.playlist.map(转换公开曲目)
    : []
  if (配置.error) {
    console.warn('[音乐播放器] 在线歌单获取失败', 配置.error)
  }

  配置歌单 = 曲目列表.slice()
  const 可以替换配置队列 = 状态.value.queueType === 'config'
    && !状态.value.isPlaying
    && !当前队列已开始播放
    && 状态.value.currentTime === 0
  if (!可以替换配置队列) {
    return
  }

  状态.value.playlist = 曲目列表.slice()
  状态.value.currentIndex = 0
  重置队列状态()
  if (状态.value.initialized && 曲目列表.length > 0) {
    载入歌曲(状态.value.playMode === 'random' ? 获取随机索引() : 0)
  }
}

/** 从后端读取后台配置的在线歌单或本地歌单，失败时保留默认列表。 */
function 加载远程音乐配置(): Promise<void> {
  if (远程配置加载任务) {
    return 远程配置加载任务
  }
  远程配置加载任务 = (async () => {
    try {
      const { data } = await api.get<公开音乐配置>('/music/public/config')
      应用公开音乐配置(data)
      console.info('[音乐播放器] 后台配置加载完成', {
        mode: data.mode,
        曲目数: data.playlist.length,
        错误: data.error ?? undefined,
      })
    } catch (error) {
      console.warn('[音乐播放器] 读取后台音乐配置失败', error)
    }
  })()
  return 远程配置加载任务
}

function 计算进度() {
  if (状态.value.duration <= 0) {
    return 0
  }

  return Math.min(100, Math.max(0, (状态.value.currentTime / 状态.value.duration) * 100))
}

export function 使用音乐播放器() {
  const mounted = ref(false)
  const currentTrack = computed(() => 获取当前歌曲())
  const progress = computed(() => 计算进度())
  const currentTimeText = computed(() => 格式化时间(状态.value.currentTime))
  const durationText = computed(() => 格式化时间(状态.value.duration))

  onMounted(() => {
    mounted.value = true
    void 初始化播放器()
    void 加载远程音乐配置()
  })

  onBeforeUnmount(() => {
    mounted.value = false
  })

  return {
    state: readonly(状态),
    mounted: readonly(mounted),
    currentTrack,
    progress,
    currentTimeText,
    durationText,
    togglePlay: 切换播放,
    playNext: 下一首,
    playPrev: 上一首,
    cyclePlayMode: 切换播放模式,
    setVolume: 设置音量,
    toggleMute: 切换静音,
    seek: 设置进度,
    seekToTime: 跳转到时间,
    playTrackByIndex: 播放指定歌曲,
    准备播放队列,
    播放队列曲目,
    切换播放队列来源,
    移除文章播放队列,
  }
}

if (import.meta.hot) {
  import.meta.hot.dispose(() => {
    播放器作用域.stop()
    audio?.pause()
    audio?.removeAttribute('src')
    audio?.load()
    if (支持媒体会话) {
      try {
        navigator.mediaSession.metadata = null
        navigator.mediaSession.playbackState = 'none'
      } catch {}
    }
    音频框架?.remove()
    音频框架 = null
  })
}
