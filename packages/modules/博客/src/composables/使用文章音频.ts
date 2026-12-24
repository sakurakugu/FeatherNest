import { onBeforeUnmount, watch } from 'vue'
import { type MusicTrack, 使用音乐播放器 } from '@feathernest/module-music'

const 通用音频链接名称 = /^(?:音频|语音|录音|收听|听|播放|播放音频|点击播放|在线播放|mp3|mp3音频|audio)$/i
const 播放图标 = '<svg class="article-audio-icon article-audio-icon--play" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.4v13.2L18.4 12 8 5.4Z" fill="currentColor"/></svg>'
const 暂停图标 = '<svg class="article-audio-icon article-audio-icon--pause" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 5h3.5v14H7V5Zm6.5 0H17v14h-3.5V5Z" fill="currentColor"/></svg>'
// 同一页面可能存在多个文章内容区，用实例序号保证它们的锚点 id 不重复。
let 文章音频实例序号 = 0

function 规范化文本(value: string | null | undefined) {
  return (value ?? '').replace(/\s+/g, ' ').trim()
}

/** 判断链接是否为可播放的 MP3 地址（忽略查询参数和锚点，扩展名不区分大小写）。 */
export function 是否文章音频链接(href: string, baseUrl: string): boolean {
  try {
    const url = new URL(href, baseUrl)
    return (url.protocol === 'http:' || url.protocol === 'https:') && url.pathname.toLowerCase().endsWith('.mp3')
  } catch {
    return false
  }
}

function 获取音频名称(链接: HTMLAnchorElement, 当前标题: string, 编号: number) {
  const 链接文字 = 规范化文本(链接.textContent)
  const 可用链接文字 = 链接文字 && !通用音频链接名称.test(链接文字) ? 链接文字 : ''
  return (可用链接文字 || 当前标题 || 链接文字 || `音频 ${编号}`).slice(0, 160)
}

export function 使用文章音频(获取文章标题: () => string) {
  const { state: 播放器状态, 准备播放队列, 播放队列曲目, 移除文章播放队列 } = 使用音乐播放器()
  const 锚点前缀 = `article-audio-anchor-${++文章音频实例序号}`
  let 当前曲目列表: MusicTrack[] = []
  let 音频根元素: HTMLElement | null = null
  const 已装饰链接 = new WeakMap<HTMLAnchorElement, HTMLButtonElement>()

  function 更新按钮状态() {
    const 根元素 = 音频根元素
    if (!根元素?.isConnected) {
      return
    }

    const 当前曲目 = 播放器状态.value.playlist[播放器状态.value.currentIndex]
    const 正在播放 = 播放器状态.value.isPlaying
    根元素.querySelectorAll<HTMLButtonElement>('.article-audio-button[data-article-audio-index]').forEach((按钮) => {
      const 曲目 = 当前曲目列表[Number(按钮.dataset.articleAudioIndex)]
      const 是当前曲目 = Boolean(当前曲目 && 曲目 && 当前曲目.id === 曲目.id)
      const 是播放中 = 是当前曲目 && 正在播放
      const 操作 = 是播放中 ? '暂停' : '播放'
      const 提示 = `${操作}：${曲目?.name ?? '文章音频'}`
      按钮.classList.toggle('is-current', 是当前曲目)
      按钮.classList.toggle('is-playing', 是播放中)
      按钮.dataset.audioState = 是播放中 ? 'playing' : 是当前曲目 ? 'paused' : 'idle'
      按钮.setAttribute('aria-label', 提示)
      按钮.title = 提示
    })
  }

  /** 在文章 Markdown 的每次渲染完成后，为其中的 MP3 链接补充独立播放按钮。 */
  function 扫描文章音频(container: HTMLElement) {
    音频根元素 = container
    const 曲目列表: MusicTrack[] = []
    const 曲目索引 = new Map<string, number>()
    const 文章标题 = 规范化文本(获取文章标题()) || '文章音频'
    const 基础地址 = window.location.href
    let 当前标题 = ''

    for (const 元素 of container.querySelectorAll<HTMLElement>('h1,h2,h3,h4,h5,h6,a[href]')) {
      if (元素 instanceof HTMLHeadingElement) {
        当前标题 = 规范化文本(元素.textContent)
        continue
      }
      if (!(元素 instanceof HTMLAnchorElement)) {
        continue
      }

      const href = 元素.getAttribute('href')
      if (!href || !是否文章音频链接(href, 基础地址)) {
        continue
      }

      let 地址: URL
      try {
        地址 = new URL(href, 基础地址)
      } catch {
        continue
      }

      let 索引 = 曲目索引.get(地址.href)
      const 首次出现 = 索引 === undefined
      if (索引 === undefined) {
        索引 = 曲目列表.length
        曲目索引.set(地址.href, 索引)
        曲目列表.push({
          id: `article-audio:${地址.href}`,
          name: 获取音频名称(元素, 当前标题, 索引 + 1),
          artist: 文章标题,
          url: 地址.href,
          // 同一音频在正文中可能重复出现，只把第一次出现的位置作为跳转目标。
          anchorId: `${锚点前缀}-${索引}`,
        })
      }

      let 按钮 = 已装饰链接.get(元素)
      if (!按钮 || !按钮.isConnected) {
        按钮 = document.createElement('button')
        按钮.type = 'button'
        按钮.className = 'article-audio-button'
        按钮.innerHTML = `${播放图标}${暂停图标}`

        const 外包装 = document.createElement('span')
        外包装.className = 'article-audio-link'
        外包装.dataset.articleAudioLink = ''
        元素.replaceWith(外包装)
        外包装.append(按钮, 元素)
        已装饰链接.set(元素, 按钮)
      }

      按钮.dataset.articleAudioIndex = String(索引)
      const 外包装 = 按钮.parentElement
      if (外包装) {
        外包装.dataset.articleAudioId = 曲目列表[索引]!.id
        if (首次出现) {
          外包装.id = 曲目列表[索引]!.anchorId!
        }
      }
    }

    当前曲目列表 = 曲目列表
    更新按钮状态()
    if (曲目列表.length > 0) {
      准备播放队列(曲目列表)
    }
  }

  function 处理文章音频点击(event: MouseEvent) {
    const 目标 = event.target
    if (!(目标 instanceof Element)) {
      return
    }

    const 按钮 = 目标.closest<HTMLButtonElement>('.article-audio-button[data-article-audio-index]')
    if (!按钮 || !音频根元素?.contains(按钮)) {
      return
    }

    const 索引 = Number(按钮.dataset.articleAudioIndex)
    if (!当前曲目列表[索引]) {
      return
    }

    event.preventDefault()
    event.stopPropagation()
    void 播放队列曲目(当前曲目列表, 索引)
  }

  watch(
    [() => 播放器状态.value.currentIndex, () => 播放器状态.value.isPlaying, () => 播放器状态.value.playlist],
    更新按钮状态,
  )

  onBeforeUnmount(() => {
    移除文章播放队列(当前曲目列表)
    当前曲目列表 = []
    音频根元素 = null
  })

  return {
    扫描文章音频,
    处理文章音频点击,
  }
}
