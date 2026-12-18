import * as markdownItKatexModule from '@vscode/markdown-it-katex'
import GithubSlugger from 'github-slugger'
import MarkdownIt, {
  type MarkdownIt as MarkdownIt实例,
  type MarkdownItOptions,
  type RendererRule,
  type StateCore,
  type StateInline,
} from 'markdown-it'
import markdownItAbbr from 'markdown-it-abbr'
import markdownItContainer from 'markdown-it-container'
import * as markdownItEmojiModule from 'markdown-it-emoji'
import markdownItFootnote from 'markdown-it-footnote'
import markdownItMark from 'markdown-it-mark'
import * as markdownItTaskListsModule from 'markdown-it-task-lists'
import { 渲染Markdown代码高亮 } from './highlight'
import {
  MarkdownGithub卡片正则,
  Markdown仓库名称正则,
  Markdown剧透文本正则,
  Markdown容器提示块起始正则,
  Markdown折叠块匹配正则,
  Markdown提示块类型集合,
  Markdown提示块默认标题映射,
  Markdown标签页匹配正则,
  Markdown缩进提示块匹配正则,
  Markdown自定义语法Schema,
  获取Markdown代码块元数据Schema,
  type Markdown代码块框架,
} from './markdown-schema'
import { 应用授权Markdown图片渲染器 } from './media'
import { 构建PlantUML地址, 编码PlantUML源码, 注入PlantUML主题 } from './plantuml'
import { 解析WikiLink, type WikiLink解析结果, type WikiLink文章 } from './wiki-link'

type MarkdownItPlugin = (md: MarkdownIt实例, ...params: any[]) => void

const gridRenderer = 创建Markdown渲染器()
const articleRenderer = 创建Markdown渲染器({ linkify: true, breaks: true })

/** 当前正在渲染的文章索引，供同步执行的 Markdown 渲染流程解析 Wiki Link。 */
let 当前WikiLink文章: readonly WikiLink文章[] = []

const 默认表格打开渲染: RendererRule =
  articleRenderer.renderer.rules.table_open
  ?? ((tokens, idx, options, _env, self) => self.renderToken(tokens, idx, options))
const 默认表格关闭渲染: RendererRule =
  articleRenderer.renderer.rules.table_close
  ?? ((tokens, idx, options, _env, self) => self.renderToken(tokens, idx, options))

articleRenderer.renderer.rules.table_open = (tokens, idx, options, env, self) => {
  return `<div class="horizontal-scroll-container">${默认表格打开渲染(tokens, idx, options, env, self)}`
}

articleRenderer.renderer.rules.table_close = (tokens, idx, options, env, self) => {
  return `${默认表格关闭渲染(tokens, idx, options, env, self)}</div>`
}

const 默认代码块渲染: RendererRule =
  articleRenderer.renderer.rules.fence
  ?? ((tokens, idx, options, _env, self) => self.renderToken(tokens, idx, options))

articleRenderer.renderer.rules.fence = (tokens, idx, options, env, self) => {
  const token = tokens[idx]
  const 信息 = 解析代码块信息(token.info)
  if (信息.language.toLowerCase() === Markdown自定义语法Schema.mermaid.language) {
    token.info = 信息.language
    return 默认代码块渲染(tokens, idx, options, env, self)
  }
  if (信息.language.toLowerCase() === Markdown自定义语法Schema.plantuml.language) {
    const plantumlHtml = 渲染PlantUML代码块(token.content)
    if (plantumlHtml !== null) {
      return plantumlHtml
    }
    token.info = 信息.language
    return 默认代码块渲染(tokens, idx, options, env, self)
  }

  return 渲染增强代码块(token.content, 信息)
}

let MarkdownBlockSequence = 0
const 图片网格开始标记 = Markdown自定义语法Schema.imageGrid.openMarker
const 图片网格结束标记 = Markdown自定义语法Schema.imageGrid.closeMarker

function 创建Markdown渲染器(options: MarkdownItOptions = {}): MarkdownIt实例 {
  const renderer = new MarkdownIt({
    html: true,
    ...options,
  })
  应用授权Markdown图片渲染器(renderer)
  安全注册Markdown插件(renderer, 获取KaTeX插件(), 'KaTeX')
  安全注册Markdown插件(renderer, 获取缩写插件(), '缩写')
  安全注册Markdown插件(renderer, 获取脚注插件(), '脚注')
  安全注册Markdown插件(renderer, 获取Mark插件(), 'Mark')
  安全注册Markdown插件(renderer, 获取Emoji插件(), 'Emoji')
  安全注册Markdown插件(renderer, 获取任务列表插件(), '任务列表', [{ enabled: false }])
  renderer.use(markdownItContainer, 'admonition', {
    validate: (params: string) => {
      const match = `:::${params.trim()}`.match(Markdown容器提示块起始正则)
      return Boolean(match && Markdown提示块类型集合.has(match[1].toLowerCase()))
    },
    render: (tokens: Parameters<RendererRule>[0], index: number) => {
      if (tokens[index].nesting === -1) return '</div></div>\n'
      const match = `:::${tokens[index].info.trim()}`.match(Markdown容器提示块起始正则)!
      const type = 规范化提示块类型(match[1])
      const title = match[2] ? 解析Markdown标题文本(match[2]) : 生成提示块默认标题(type)
      return `<div class="admonition bdm-${escapeHtml(type)}" data-admonition-type="${escapeHtml(type)}"><p class="bdm-title">${escapeHtml(title)}</p><div class="archive-admonition__content">\n`
    },
  })
  注册WikiLink规则(renderer)
  return renderer
}

function 注册WikiLink规则(renderer: MarkdownIt实例) {
  renderer.inline.ruler.before('link', 'wiki_link', (state: StateInline, silent: boolean) => {
    if (state.src.charCodeAt(state.pos) !== 0x5b || state.src.charCodeAt(state.pos + 1) !== 0x5b) {
      return false
    }
    // `![[...]]` 附件嵌入语法按原样显示，不转为文章链接。
    if (state.pos > 0 && state.src.charCodeAt(state.pos - 1) === 0x21) {
      return false
    }
    // skipToken 验证以及与已有 Markdown 链接嵌套时都按普通文本处理，避免生成嵌套链接。
    if (state.level > 0 || state.linkLevel > 0 || 是否位于Markdown链接内(state)) {
      return false
    }

    const match = state.src
      .slice(state.pos, state.posMax)
      .match(new RegExp(`^${Markdown自定义语法Schema.wikiLink.pattern}`))
    if (!match) {
      return false
    }
    const 结果 = 解析WikiLink(match[1]!, 当前WikiLink文章)
    if (!结果) {
      return false
    }
    if (!silent) {
      const token = state.push('wiki_link', 'a', 0)
      token.meta = { wikiLink: 结果 }
      token.content = 结果.text
    }
    state.pos += match[0].length
    return true
  })

  renderer.renderer.rules.wiki_link = (tokens, index) => {
    const 结果 = 获取WikiLinkToken结果(tokens[index]?.meta)
    if (!结果) {
      return ''
    }
    return `<a class="article-wiki-link" href="${escapeHtml(结果.href)}" data-wiki-link>${escapeHtml(结果.text)}</a>`
  }

  renderer.renderer.rules.wiki_link_card = (tokens, index) => {
    const 结果 = 获取WikiLinkToken结果(tokens[index]?.meta)
    return 结果 ? 渲染WikiLink卡片(结果) : ''
  }

  renderer.core.ruler.push('wiki_link_card', (state: StateCore) => {
    const tokens = state.tokens
    for (let index = 0; index + 2 < tokens.length; index += 1) {
      if (tokens[index]?.type !== 'paragraph_open') {
        continue
      }
      const inline = tokens[index + 1]
      if (!inline || inline.type !== 'inline' || tokens[index + 2]?.type !== 'paragraph_close') {
        continue
      }
      const 卡片链接 = 获取独立段落WikiLink(inline.children)
      if (!卡片链接) {
        continue
      }
      const cardToken = new state.Token('wiki_link_card', '', 0)
      cardToken.block = true
      cardToken.meta = { wikiLink: 卡片链接 }
      cardToken.content = 卡片链接.text
      tokens.splice(index, 3, cardToken)
    }
  })
}

function 是否位于Markdown链接内(state: StateInline): boolean {
  let depth = 0
  for (let index = state.tokens.length - 1; index >= 0; index -= 1) {
    const type = state.tokens[index]?.type
    if (type === 'link_close') {
      depth += 1
    } else if (type === 'link_open') {
      if (depth === 0) {
        return true
      }
      depth -= 1
    }
  }
  return false
}

function 获取WikiLinkToken结果(meta: unknown): WikiLink解析结果 | null {
  if (!meta || typeof meta !== 'object') {
    return null
  }
  return (meta as { wikiLink?: WikiLink解析结果 }).wikiLink ?? null
}

function 获取独立段落WikiLink(children: unknown[] | null | undefined): WikiLink解析结果 | null {
  if (!children?.length) {
    return null
  }
  let left = 0
  let right = children.length - 1
  const 是否为空白文本 = (child: unknown) => {
    const token = child as { type?: string; content?: string } | undefined
    return token?.type === 'text' && !token.content?.trim()
  }
  while (left <= right && 是否为空白文本(children[left])) {
    left += 1
  }
  while (right >= left && 是否为空白文本(children[right])) {
    right -= 1
  }
  if (left !== right) {
    return null
  }
  const 唯一节点 = children[left] as { type?: string; meta?: unknown } | undefined
  if (唯一节点?.type !== 'wiki_link') {
    return null
  }
  const 结果 = 获取WikiLinkToken结果(唯一节点.meta)
  if (!结果?.article || 结果.heading || !结果.slug) {
    return null
  }
  return 结果
}

function 渲染WikiLink卡片(结果: WikiLink解析结果): string {
  const article = 结果.article
  if (!article) {
    return ''
  }
  // 实际卡片由 MarkdownRenderer 用首页文章流的同一个 ArticleCard 组件挂载。
  return `<div class="article-wiki-card-host" data-wiki-link-card="${escapeHtml(article.slug)}" data-wiki-link-card-title="${escapeHtml(结果.text)}"></div>`
}

function 渲染PlantUML代码块(code: string): string | null {
  if (!code.trim()) {
    return null
  }
  const 配置 = Markdown自定义语法Schema.plantuml
  const lightSource = 注入PlantUML主题(code, 配置.lightTheme)
  const darkSource = 注入PlantUML主题(code, 配置.darkTheme)
  const lightUrl = 构建PlantUML地址(配置.server, 编码PlantUML源码(lightSource))
  const darkUrl =
    darkSource === lightSource
      ? lightUrl
      : 构建PlantUML地址(配置.server, 编码PlantUML源码(darkSource))
  return `<div class="plantuml-diagram-container"><div class="plantuml-wrapper"><img class="plantuml-image" src="${escapeHtml(lightUrl)}" data-light-src="${escapeHtml(lightUrl)}" data-dark-src="${escapeHtml(darkUrl)}" alt="PlantUML 图表" loading="lazy" decoding="async"></div></div>`
}

function 安全注册Markdown插件(
  md: MarkdownIt实例,
  插件: MarkdownItPlugin | null,
  插件名称: string,
  参数: unknown[] = [],
) {
  if (!插件) {
    console.warn(`[Markdown] ${插件名称} 插件未能正确加载，已跳过注册`)
    return
  }

  try {
    md.use(插件, ...参数)
  } catch (error) {
    console.error(`[Markdown] ${插件名称} 插件注册失败，已跳过注册`, error)
  }
}

function 获取KaTeX插件(): MarkdownItPlugin | null {
  return 解析Markdown插件导出(markdownItKatexModule)
}

function 获取缩写插件(): MarkdownItPlugin | null {
  return 解析Markdown插件导出(markdownItAbbr)
}

function 获取脚注插件(): MarkdownItPlugin | null {
  return 解析Markdown插件导出(markdownItFootnote)
}

function 获取Mark插件(): MarkdownItPlugin | null {
  return 解析Markdown插件导出(markdownItMark)
}

function 获取Emoji插件(): MarkdownItPlugin | null {
  const 全量Emoji插件 = (markdownItEmojiModule as { full?: unknown }).full
  return 解析Markdown插件导出(全量Emoji插件 ?? markdownItEmojiModule)
}

function 获取任务列表插件(): MarkdownItPlugin | null {
  return 解析Markdown插件导出(markdownItTaskListsModule)
}

function 解析Markdown插件导出(候选值: unknown, 已访问 = new Set<unknown>()): MarkdownItPlugin | null {
  if (typeof 候选值 === 'function') {
    return 候选值 as MarkdownItPlugin
  }

  if (!候选值 || typeof 候选值 !== 'object' || 已访问.has(候选值)) {
    return null
  }

  已访问.add(候选值)

  const 默认导出 = (候选值 as { default?: unknown }).default
  return 解析Markdown插件导出(默认导出, 已访问)
}

function generateGithubCardHtml(repo: string): string {
  const cardUuid = `GC${Math.random().toString(36).slice(-6)}`
  const [owner, name] = repo.split('/')

  return `
<a id="${cardUuid}-card" class="card-github fetch-waiting no-styling" href="https://github.com/${repo}" target="_blank" data-github-repo="${repo}">
  <div class="gc-titlebar">
    <div class="gc-titlebar-left">
      <div class="gc-owner">
        <div id="${cardUuid}-avatar" class="gc-avatar"></div>
        <div class="gc-user">${owner}</div>
      </div>
      <div class="gc-divider">/</div>
      <div class="gc-repo">${name}</div>
    </div>
    <div class="github-logo"></div>
  </div>
  <div id="${cardUuid}-description" class="gc-description">正在请求 api.github.com...</div>
  <div class="gc-infobar">
    <div id="${cardUuid}-stars" class="gc-stars">00K</div>
    <div id="${cardUuid}-forks" class="gc-forks">0K</div>
    <div id="${cardUuid}-license" class="gc-license">0K</div>
    <span id="${cardUuid}-language" class="gc-language">等待中...</span>
  </div>
</a>
`.trim()
}

function 匹配Markdown代码围栏开始(line: string): { marker: '`' | '~'; length: number } | null {
  const match = line.match(/^ {0,3}(`{3,}|~{3,})/)
  if (!match) {
    return null
  }

  const fence = match[1]
  return {
    marker: fence[0] as '`' | '~',
    length: fence.length,
  }
}

function 是否Markdown代码围栏结束(line: string, fence: { marker: '`' | '~'; length: number }): boolean {
  const pattern = fence.marker === '`' ? '`' : '~'
  const match = line.match(/^ {0,3}(`{3,}|~{3,})\s*$/)
  return Boolean(match && match[1][0] === pattern && match[1].length >= fence.length)
}

function preprocessGithubCards(raw: string): string {
  const lines = raw.split('\n')
  const result: string[] = []
  let codeFence: { marker: '`' | '~'; length: number } | null = null

  for (const line of lines) {
    if (codeFence) {
      result.push(line)
      if (是否Markdown代码围栏结束(line, codeFence)) {
        codeFence = null
      }
      continue
    }

    const fenceMatch = 匹配Markdown代码围栏开始(line)
    if (fenceMatch) {
      codeFence = fenceMatch
      result.push(line)
      continue
    }

    result.push(line.replace(MarkdownGithub卡片正则, (_match, repo) => {
      if (!Markdown仓库名称正则.test(repo)) {
        return `<div class="hidden">仓库格式错误（必须是 "owner/repo" 格式）</div>`
      }
      return generateGithubCardHtml(repo)
    }))
  }

  return result.join('\n')
}

function preprocessImageGrids(raw: string): string {
  const lines = raw.split('\n')
  const result: string[] = []
  let inGrid = false
  let gridLines: string[] = []
  let inCodeFence = false

  for (const line of lines) {
    const trimmed = line.trim()

    // 跟踪代码块，防止误判
    if (trimmed.startsWith('```')) {
      inCodeFence = !inCodeFence
      if (inGrid) {
        gridLines.push(line)
      } else {
        result.push(line)
      }
      continue
    }

    if (inCodeFence) {
      if (inGrid) {
        gridLines.push(line)
      } else {
        result.push(line)
      }
      continue
    }

    // 同一行包含 [grid] 和 [/grid]
    if (line.includes(图片网格开始标记) && line.includes(图片网格结束标记)) {
      const content = line.replace(图片网格开始标记, '').replace(图片网格结束标记, '')
      const html = 渲染图片网格内容(content)
      result.push(`<div class="image-grid">${html}</div>`)
      continue
    }

    if (trimmed === 图片网格开始标记) {
      inGrid = true
      gridLines = []
      continue
    }

    if (trimmed === 图片网格结束标记) {
      inGrid = false
      const html = 渲染图片网格内容(gridLines.join('\n'))
      result.push(`<div class="image-grid">${html}</div>`)
      continue
    }

    if (inGrid) {
      gridLines.push(line)
    } else {
      result.push(line)
    }
  }

  // 未闭合的 grid，原样放回
  if (inGrid) {
    result.push(图片网格开始标记, ...gridLines)
  }

  return result.join('\n')
}

function 渲染图片网格内容(raw: string): string {
  return gridRenderer.render(规范化图片网格内容(raw))
}

function 规范化图片网格内容(raw: string): string {
  const lines = raw.split('\n')
  const result: string[] = []
  let previousLineIsImage = false

  for (const line of lines) {
    const imageItems = 提取独立Markdown图片行项目(line)
    if (!imageItems) {
      result.push(line)
      previousLineIsImage = false
      continue
    }

    for (const imageItem of imageItems) {
      if (previousLineIsImage && result.at(-1)?.trim()) {
        result.push('')
      }

      result.push(imageItem)
      previousLineIsImage = true
    }
  }

  return result.join('\n')
}

function 提取独立Markdown图片行项目(line: string): string[] | null {
  const indentMatch = line.match(/^ {0,3}/)
  const indent = indentMatch?.[0] ?? ''
  const content = line.slice(indent.length).trim()
  const items: string[] = []
  let index = 0

  while (index < content.length) {
    const imageMatch = content.slice(index).match(/^!\[[^\]\n]*\]\([^)\n]*?\)/)
    if (!imageMatch) {
      return null
    }

    items.push(`${indent}${imageMatch[0]}`)
    index += imageMatch[0].length

    const whitespaceMatch = content.slice(index).match(/^[ \t]+/)
    if (whitespaceMatch) {
      index += whitespaceMatch[0].length
    } else if (index < content.length) {
      return null
    }
  }

  return items.length > 0 ? items : null
}

function preprocessSpoilers(raw: string): string {
  return raw.replace(Markdown剧透文本正则, (_match, content) => {
    const html = gridRenderer.renderInline(content)
    return `<span class="spoiler" onclick="this.classList.toggle('revealed')">${html}</span>`
  })
}

function preprocessMarkdownBlocks(raw: string): string {
  const lines = raw.split('\n')
  const result: string[] = []
  let inCodeFence = false

  for (let index = 0; index < lines.length;) {
    const line = lines[index]
    const trimmed = line.trim()

    if (/^(```|~~~)/.test(trimmed)) {
      inCodeFence = !inCodeFence
      result.push(line)
      index += 1
      continue
    }

    if (inCodeFence) {
      result.push(line)
      index += 1
      continue
    }

    const indent = 计算行缩进宽度(line)
    const content = line.slice(获取首个非空白字符索引(line))
    const tabMatch = content.match(Markdown标签页匹配正则)
    if (tabMatch) {
      const 标签页组结果 = 解析Markdown标签页组(lines, index, indent)
      result.push(标签页组结果.html)
      index = 标签页组结果.nextIndex
      continue
    }

    const admonitionMatch = content.match(Markdown缩进提示块匹配正则)
    if (admonitionMatch) {
      const { content: body, nextIndex } = 提取缩进块(lines, index + 1, indent)
      result.push(渲染Markdown提示块(admonitionMatch[1], admonitionMatch[2] ?? '', body))
      index = nextIndex
      continue
    }

    const detailsMatch = content.match(Markdown折叠块匹配正则)
    if (detailsMatch) {
      const { content: body, nextIndex } = 提取缩进块(lines, index + 1, indent)
      result.push(渲染Markdown折叠块(detailsMatch[2], detailsMatch[3] ?? '', body, detailsMatch[1] === '???+'))
      index = nextIndex
      continue
    }

    result.push(line)
    index += 1
  }

  return result.join('\n')
}

function 解析Markdown标签页组(
  lines: string[],
  startIndex: number,
  parentIndent: number,
): { html: string; nextIndex: number } {
  const items: Array<{ title: string; content: string }> = []
  let index = startIndex

  while (index < lines.length) {
    const currentLine = lines[index]
    if (计算行缩进宽度(currentLine) !== parentIndent) {
      break
    }

    const currentContent = currentLine.slice(获取首个非空白字符索引(currentLine))
    const match = currentContent.match(Markdown标签页匹配正则)
    if (!match) {
      break
    }

    const { content, nextIndex } = 提取缩进块(lines, index + 1, parentIndent)
    items.push({
      title: 解析Markdown标题文本(match[1]),
      content,
    })
    index = nextIndex

    const tentativeIndex = 跳过空行(lines, index)
    if (tentativeIndex < lines.length) {
      const tentativeLine = lines[tentativeIndex]
      const tentativeContent = tentativeLine.slice(获取首个非空白字符索引(tentativeLine))
      if (
        计算行缩进宽度(tentativeLine) === parentIndent
        && Markdown标签页匹配正则.test(tentativeContent)
      ) {
        index = tentativeIndex
        continue
      }
    }

    break
  }

  return {
    html: 渲染Markdown标签页组(items),
    nextIndex: index,
  }
}

function 提取缩进块(
  lines: string[],
  startIndex: number,
  parentIndent: number,
): { content: string; nextIndex: number } {
  const collected: string[] = []
  let blockIndent: number | null = null
  let index = startIndex

  while (index < lines.length) {
    const line = lines[index]
    if (!line.trim()) {
      collected.push('')
      index += 1
      continue
    }

    const indent = 计算行缩进宽度(line)
    if (indent <= parentIndent) {
      break
    }

    if (blockIndent === null) {
      blockIndent = indent
    }

    if (indent < blockIndent) {
      break
    }

    collected.push(移除指定缩进(line, blockIndent))
    index += 1
  }

  return {
    content: collected.join('\n'),
    nextIndex: index,
  }
}

function 渲染Markdown提示块(type: string, rawTitle: string, body: string): string {
  const normalizedType = 规范化提示块类型(type)
  const title = rawTitle ? 解析Markdown标题文本(rawTitle) : 生成提示块默认标题(normalizedType)
  const contentHtml = 渲染Markdown片段(body)

  return `<div class="admonition bdm-${escapeHtml(normalizedType)}" data-admonition-type="${escapeHtml(normalizedType)}"><p class="bdm-title">${escapeHtml(title)}</p><div class="archive-admonition__content">${contentHtml}</div></div>`
}

function 渲染Markdown折叠块(
  type: string,
  rawTitle: string,
  body: string,
  open: boolean,
): string {
  const normalizedType = 规范化提示块类型(type)
  const title = rawTitle ? 解析Markdown标题文本(rawTitle) : 生成提示块默认标题(normalizedType)
  const contentHtml = 渲染Markdown片段(body)
  const openAttr = open ? ' open' : ''

  return `<details class="admonition archive-details bdm-${escapeHtml(normalizedType)}" data-admonition-type="${escapeHtml(normalizedType)}"${openAttr}><summary class="bdm-title">${escapeHtml(title)}</summary><div class="archive-details__content">${contentHtml}</div></details>`
}

function 渲染Markdown标签页组(items: Array<{ title: string; content: string }>): string {
  if (items.length === 0) {
    return ''
  }

  const groupId = `archive-tabs-${MarkdownBlockSequence += 1}`
  const html = items.map((item, index) => {
    const tabId = `${groupId}-tab-${index + 1}`
    const checkedAttr = index === 0 ? ' checked' : ''
    const contentHtml = 渲染Markdown片段(item.content)

    return `<input id="${tabId}" class="archive-tabs__input" type="radio" name="${groupId}"${checkedAttr}><label class="archive-tabs__label" for="${tabId}">${escapeHtml(item.title)}</label><div class="archive-tabs__panel">${contentHtml}</div>`
  }).join('')

  return `<div class="archive-tabs"><span class="archive-tabs__indicator" aria-hidden="true"></span>${html}</div>`
}

function 渲染Markdown片段(raw: string): string {
  const processed = preprocessMarkdown(raw)
  return articleRenderer.render(processed)
}

function 规范化提示块类型(type: string): string {
  return type.trim().toLowerCase() || 'note'
}

function 生成提示块默认标题(type: string): string {
  return Markdown提示块默认标题映射[type] ?? 首字母大写(type)
}

function 解析Markdown标题文本(value: string): string {
  return value.replaceAll('\\"', '"').replaceAll('\\\\', '\\')
}

function 首字母大写(value: string): string {
  if (!value) {
    return ''
  }

  return value[0].toUpperCase() + value.slice(1)
}

function 计算行缩进宽度(line: string): number {
  let width = 0
  for (const char of line) {
    if (char === ' ') {
      width += 1
      continue
    }

    if (char === '\t') {
      width += 4
      continue
    }

    break
  }

  return width
}

function 获取首个非空白字符索引(line: string): number {
  const match = line.match(/[^\t ]/)
  return match?.index ?? line.length
}

function 移除指定缩进(line: string, indentWidth: number): string {
  let removed = 0
  let index = 0

  while (index < line.length && removed < indentWidth) {
    const char = line[index]
    if (char === ' ') {
      removed += 1
      index += 1
      continue
    }

    if (char === '\t') {
      removed += 4
      index += 1
      continue
    }

    break
  }

  return line.slice(index)
}

function 跳过空行(lines: string[], startIndex: number): number {
  let index = startIndex
  while (index < lines.length && !lines[index].trim()) {
    index += 1
  }
  return index
}

function preprocessMermaidCodeBlocks(raw: string): string {
  const mermaidLanguage = Markdown自定义语法Schema.mermaid.language
  return raw.replace(
    new RegExp(`(^|\\n)([ \\t]*)(\`{3,}|~{3,})${mermaidLanguage}[^\\n]*\\n([\\s\\S]*?)\\n\\2\\3(?=\\n|$)`, 'g'),
    (_match, prefix: string, indent: string, _fence: string, code: string) => {
      const normalizedCode = code.replace(/\r\n/g, '\n')
      return `${prefix}${indent}<div class="mermaid-diagram-container"><div class="mermaid-wrapper"><div class="mermaid" data-mermaid-code="${escapeHtml(normalizedCode)}"></div></div></div>`
    },
  )
}

function preprocessFootnotes(raw: string): string {
  if (!/\[\^[^\]]+]/.test(raw)) {
    return raw
  }

  return raw.replace(/^(\[\^[^\]]+]:)(\S)/gm, '$1 $2')
}

export function preprocessMarkdown(raw: string): string {
  let processed = preprocessFootnotes(raw)
  processed = preprocessMermaidCodeBlocks(processed)
  processed = preprocessMarkdownBlocks(processed)
  processed = preprocessImageGrids(processed)
  processed = preprocessGithubCards(processed)
  processed = preprocessSpoilers(processed)
  return processed
}

export interface RenderedMarkdownHeading {
  id: string
  text: string
  level: number
}

export interface RenderedArticleMarkdown {
  html: string
  headings: RenderedMarkdownHeading[]
}

interface CodeBlockInfo {
  hasFenceInfo: boolean
  language: string
  title: string
  highlightRanges: Array<[number, number]>
  insertedRanges: Array<[number, number]>
  deletedRanges: Array<[number, number]>
  showLineNumbers: boolean
  startLineNumber: number
  frame: Markdown代码块框架
  wrap: boolean
  preserveIndent: boolean
}

const 长代码自动折叠阈值 = Markdown自定义语法Schema.codeFence.autoCollapseLines
let 代码块折叠序号 = 0

interface InlineTextToken {
  content?: string
  children?: InlineTextToken[] | null
}

export interface RenderArticleMarkdownOptions {
  /** 自定义标题 id；不传时按 GitHub 风格由标题文本生成锚点。 */
  buildHeadingId?: (index: number, text: string) => string
  /** Wiki Link 解析上下文；未提供文章索引时仍会渲染为普通链接，但不会生成文章卡片。 */
  wikiLink?: { articles?: readonly WikiLink文章[] }
}

export function renderArticleMarkdown(
  raw: string,
  options: RenderArticleMarkdownOptions = {},
): RenderedArticleMarkdown {
  const 上次WikiLink文章 = 当前WikiLink文章
  当前WikiLink文章 = options.wikiLink?.articles ?? []
  try {
    const processed = preprocessMarkdown(raw)
    const tokens = articleRenderer.parse(processed, {})
    const headings: RenderedMarkdownHeading[] = []
    const slugger = new GithubSlugger()
    let headingIndex = 0

    for (let index = 0; index < tokens.length; index += 1) {
      const token = tokens[index]
      if (token.type !== 'heading_open') {
        continue
      }

      headingIndex += 1
      const level = Number.parseInt(token.tag.replace('h', ''), 10)
      const text = extractInlineText(tokens[index + 1] as InlineTextToken | undefined)
      const id = options.buildHeadingId?.(headingIndex, text) || slugger.slug(text) || `heading-${headingIndex}`
      token.attrSet('id', id)
      headings.push({ id, text, level })
    }

    return {
      html: articleRenderer.renderer.render(tokens, articleRenderer.options, {}),
      headings,
    }
  } finally {
    当前WikiLink文章 = 上次WikiLink文章
  }
}

function extractInlineText(token?: InlineTextToken): string {
  if (!token?.children?.length) {
    return ''
  }

  return token.children
    .map((child) => {
      if (child.content) {
        return child.content
      }

      if (child.children?.length) {
        return child.children.map((nested) => nested.content || '').join('')
      }

      return ''
    })
    .join('')
    .trim()
}

function 解析代码块信息(rawInfo: string): CodeBlockInfo {
  const trimmed = rawInfo.trim()
  if (!trimmed) {
    return {
      hasFenceInfo: false,
      language: Markdown自定义语法Schema.codeFence.defaultLanguage,
      title: '',
      highlightRanges: [],
      insertedRanges: [],
      deletedRanges: [],
      showLineNumbers: false,
      startLineNumber: 1,
      frame: 'none',
      wrap: false,
      preserveIndent: false,
    }
  }

  const firstSpaceIndex = trimmed.search(/\s/)
  const language = firstSpaceIndex === -1 ? trimmed : trimmed.slice(0, firstSpaceIndex)
  const metadata = firstSpaceIndex === -1 ? '' : trimmed.slice(firstSpaceIndex).trim()
  const titleMatch = metadata.match(
    new RegExp(`\\b${获取代码块元数据别名('title')[0]}=(?:"((?:[^"\\\\]|\\\\.)*)"|'((?:[^'\\\\]|\\\\.)*)'|([^\\s{}]+))`),
  )
  const highlightRanges = 解析范围元数据(metadata, 获取代码块元数据别名('highlight'))
    ?? 解析独立高亮范围(metadata)
  const showLineNumbers = 解析布尔元数据(metadata, 获取代码块元数据别名('lineNumbers'))
  const startLineNumber = 解析数字元数据(
    metadata,
    获取代码块元数据别名('startLineNumber'),
    1,
  )
  const frame = 解析代码块框架(metadata)
  const wrap = 解析布尔元数据(metadata, 获取代码块元数据别名('wrap'))
  const preserveIndent = 解析布尔元数据(metadata, 获取代码块元数据别名('preserveIndent'))
  const insertedRanges = 解析范围元数据(metadata, 获取代码块元数据别名('ins')) ?? []
  const deletedRanges = 解析范围元数据(metadata, 获取代码块元数据别名('del')) ?? []

  return {
    hasFenceInfo: true,
    language: language || Markdown自定义语法Schema.codeFence.defaultLanguage,
    title: 还原代码块元数据字符串(titleMatch?.[1] || titleMatch?.[2] || titleMatch?.[3] || ''),
    highlightRanges,
    insertedRanges,
    deletedRanges,
    showLineNumbers,
    startLineNumber,
    frame,
    wrap,
    preserveIndent,
  }
}

function 还原代码块元数据字符串(value: string): string {
  return value.replace(/\\(["'\\])/g, '$1')
}

function 获取代码块元数据别名(name: string): readonly string[] {
  return 获取Markdown代码块元数据Schema(name)?.aliases ?? [name]
}

function 解析布尔元数据(rawMetadata: string, aliases: readonly string[]): boolean {
  for (const alias of aliases) {
    const explicitMatch = rawMetadata.match(new RegExp(`\\b${alias}=(true|false)\\b`, 'i'))
    if (explicitMatch) {
      return explicitMatch[1].toLowerCase() === 'true'
    }

    const standaloneMatch = rawMetadata.match(new RegExp(`\\b${alias}\\b`, 'i'))
    if (standaloneMatch) {
      return true
    }
  }

  return false
}

function 解析数字元数据(rawMetadata: string, aliases: readonly string[], fallback: number): number {
  for (const alias of aliases) {
    const match = rawMetadata.match(new RegExp(`\\b${alias}=(-?\\d+)\\b`, 'i'))
    if (!match) {
      continue
    }

    const parsed = Number.parseInt(match[1], 10)
    if (Number.isFinite(parsed)) {
      return Math.max(1, parsed)
    }
  }

  return fallback
}

function 解析代码块框架(rawMetadata: string): Markdown代码块框架 {
  const frameSchema = 获取Markdown代码块元数据Schema('frame')
  const frame = 解析枚举元数据(
    rawMetadata,
    frameSchema?.aliases ?? ['frame'],
    frameSchema?.allowedValues ?? Markdown自定义语法Schema.codeFence.frames,
  )
  if (frame === 'terminal' || frame === 'none') {
    return frame
  }

  return Markdown自定义语法Schema.codeFence.defaultFrame
}

function 解析枚举元数据(
  rawMetadata: string,
  aliases: readonly string[],
  allowedValues: readonly string[],
): string | null {
  for (const alias of aliases) {
    const match = rawMetadata.match(
      new RegExp(`\\b${alias}=(?:"([^"]+)"|'([^']+)'|([^\\s{}]+))`, 'i'),
    )
    const rawValue = match?.[1] || match?.[2] || match?.[3]
    if (!rawValue) {
      continue
    }

    const normalized = rawValue.toLowerCase()
    if (allowedValues.includes(normalized)) {
      return normalized
    }
  }

  return null
}

function 解析范围元数据(rawMetadata: string, aliases: readonly string[]): Array<[number, number]> | null {
  for (const alias of aliases) {
    const match = rawMetadata.match(new RegExp(`\\b${alias}=\\{([^}]+)\\}`, 'i'))
    if (!match) {
      continue
    }

    return 解析代码高亮范围(match[1])
  }

  return null
}

function 解析独立高亮范围(rawMetadata: string): Array<[number, number]> {
  const match = rawMetadata.match(/(?:^|\s)\{([^}]+)\}/)
  if (!match) {
    return []
  }

  return 解析代码高亮范围(match[1])
}

function 解析代码高亮范围(rawRanges: string): Array<[number, number]> {
  if (!rawRanges.trim()) {
    return []
  }

  return rawRanges
    .split(',')
    .map((segment) => segment.trim())
    .flatMap((segment) => {
      if (!segment) {
        return []
      }

      const [startText, endText] = segment.split('-').map((item) => item.trim())
      const start = Number.parseInt(startText, 10)
      const end = endText ? Number.parseInt(endText, 10) : start
      if (!Number.isFinite(start) || !Number.isFinite(end)) {
        return []
      }

      const normalizedStart = Math.max(1, Math.min(start, end))
      const normalizedEnd = Math.max(normalizedStart, Math.max(start, end))
      return [[normalizedStart, normalizedEnd] as [number, number]]
    })
}

function 渲染增强代码块(code: string, info: CodeBlockInfo): string {
  const language = info.language || Markdown自定义语法Schema.codeFence.defaultLanguage
  const 安全语言类名 = escapeHtml(language)
  const 语言展示文本 = escapeHtml(格式化代码语言标签(language))
  const 框架类型 = info.frame
  const 启用缩进保留 = info.wrap && info.preserveIndent
  const 显示行前导槽位 = info.showLineNumbers || info.insertedRanges.length > 0 || info.deletedRanges.length > 0
  const lines = code.replace(/\r\n/g, '\n').split('\n')
  if (lines.length > 1 && lines.at(-1) === '') {
    lines.pop()
  }
  const 需要自动折叠 = lines.length > 长代码自动折叠阈值

  const renderedLines = (lines.length > 0 ? lines : ['']).map((line, index) => {
    const lineNumber = index + 1
    const displayedLineNumber = info.startLineNumber + index
    const 高亮结果 = language ? 渲染Markdown代码高亮(line, language) : ''
    const lineHtml = 高亮结果 || (line.length > 0 ? escapeHtml(line) : '&nbsp;')
    const 是插入行 = 命中代码高亮范围(lineNumber, info.insertedRanges)
    const 是删除行 = 命中代码高亮范围(lineNumber, info.deletedRanges)
    const 行语义类名 = [
      命中代码高亮范围(lineNumber, info.highlightRanges) ? 'is-highlighted' : '',
      是插入行 ? 'is-inserted' : '',
      是删除行 ? 'is-deleted' : '',
    ].filter(Boolean).join(' ')
    const 行标记 = 是插入行 ? '+' : (是删除行 ? '-' : '')
    const 行号区块 = 显示行前导槽位
      ? `<span class="article-code-line-gutter" aria-hidden="true"><span class="article-code-line-marker">${行标记 || '&nbsp;'}</span>${info.showLineNumbers ? `<span class="article-code-line-number">${displayedLineNumber}</span>` : ''}</span>`
      : ''
    const 缩进宽度 = 启用缩进保留 ? 计算行首缩进宽度(line) : 0
    const 行内容类名 = [
      'article-code-line-content',
      启用缩进保留 && 缩进宽度 > 0 ? 'article-code-line-content--preserve-indent' : '',
    ].filter(Boolean).join(' ')
    const 行内容样式 = 启用缩进保留 && 缩进宽度 > 0
      ? ` style="--article-code-indent:${缩进宽度}"`
      : ''
    const 行类名 = ['article-code-line', 行语义类名].filter(Boolean).join(' ')

    return `<span class="${行类名}">${行号区块}<span class="${行内容类名}"${行内容样式}>${lineHtml}</span></span>`
  }).join('')

  const 显示标题栏 = 框架类型 !== 'none'
  const 标题栏标题 = info.title
    ? `<span class="article-code-title">${escapeHtml(info.title)}</span>`
    : ''
  const 标题栏控制区 = 框架类型 === 'terminal'
    ? '<span class="article-code-window-controls" aria-hidden="true"><span class="article-code-window-control"></span><span class="article-code-window-control"></span><span class="article-code-window-control"></span></span>'
    : ''
  const 标题栏 = 显示标题栏
    ? `<div class="article-code-header article-code-header--${框架类型}">${标题栏控制区}<span class="article-code-header-main">${标题栏标题}<span class="article-code-language">${语言展示文本}</span></span>${渲染代码复制按钮()}</div>`
    : ''
  const 悬浮复制按钮 = 显示标题栏 ? '' : 渲染代码复制按钮('article-code-copy-button--floating')
  const 代码框类名 = [
    'article-code-block',
    `article-code-block--${框架类型}`,
    显示标题栏 ? 'article-code-block--with-header' : '',
    info.wrap ? 'article-code-block--wrapped' : '',
    'hljs',
  ].filter(Boolean).join(' ')
  const 行号属性 = info.showLineNumbers ? ' data-line-numbers="true"' : ''
  const 前导槽位属性 = 显示行前导槽位 ? ' data-line-gutter="true"' : ''
  const 换行属性 = ` data-wrap="${info.wrap ? 'true' : 'false'}"`
  const 缩进属性 = ` data-preserve-indent="${启用缩进保留 ? 'true' : 'false'}"`
  const 代码块内容 = `<pre class="${代码框类名}" data-frame="${框架类型}"><code class="hljs language-${安全语言类名}"${行号属性}${前导槽位属性}${换行属性}${缩进属性}>${renderedLines}</code></pre>`
  const 可展示代码块内容 = 需要自动折叠
    ? 渲染可折叠代码块(代码块内容, lines.length, 框架类型)
    : 代码块内容

  if (框架类型 === 'none') {
    return `<div class="article-code-standalone article-code-standalone--${框架类型}" data-frame="${框架类型}">${悬浮复制按钮}${可展示代码块内容}</div>`
  }

  return `<div class="article-code-frame article-code-frame--${框架类型}" data-frame="${框架类型}">${标题栏}${悬浮复制按钮}${可展示代码块内容}</div>`
}

function 渲染代码复制按钮(extraClass = ''): string {
  const className = ['article-code-copy-button', extraClass].filter(Boolean).join(' ')
  return `<button type="button" class="${className}" data-article-code-copy aria-label="复制代码" title="复制代码"><span class="article-code-copy-button__icon" aria-hidden="true"></span></button>`
}

function 格式化代码语言标签(language: string): string {
  const normalized = language.trim().toLowerCase()
  const 语言标签映射: Record<string, string> = {
    c: 'C',
    h: 'C Header',
    cpp: 'C++',
    cc: 'C++',
    cxx: 'C++',
    hpp: 'C++ Header',
    hxx: 'C++ Header',
    cs: 'C#',
    csharp: 'C#',
    java: 'Java',
    kt: 'Kotlin',
    kotlin: 'Kotlin',
    swift: 'Swift',
    rs: 'Rust',
    rust: 'Rust',
    go: 'Go',
    golang: 'Go',
    php: 'PHP',
    rb: 'Ruby',
    ruby: 'Ruby',
    lua: 'Lua',
    perl: 'Perl',
    r: 'R',
    js: 'JavaScript',
    javascript: 'JavaScript',
    jsx: 'JSX',
    ts: 'TypeScript',
    tsx: 'TSX',
    mts: 'TypeScript',
    cts: 'TypeScript',
    py: 'Python',
    python: 'Python',
    toml: 'TOML',
    ini: 'INI',
    conf: 'Config',
    env: 'Environment',
    sh: 'Shell',
    shell: 'Shell',
    bash: 'Bash',
    zsh: 'Zsh',
    fish: 'Fish',
    console: 'Console',
    terminal: 'Terminal',
    powershell: 'PowerShell',
    ps1: 'PowerShell',
    bat: 'Batch',
    cmd: 'Batch',
    yml: 'YAML',
    yaml: 'YAML',
    md: 'Markdown',
    markdown: 'Markdown',
    html: 'HTML',
    htm: 'HTML',
    css: 'CSS',
    scss: 'SCSS',
    sass: 'Sass',
    less: 'Less',
    stylus: 'Stylus',
    vue: 'Vue',
    json: 'JSON',
    jsonc: 'JSONC',
    xml: 'XML',
    sql: 'SQL',
    graphql: 'GraphQL',
    gql: 'GraphQL',
    dockerfile: 'Dockerfile',
    makefile: 'Makefile',
    gitignore: '.gitignore',
    nginx: 'Nginx',
    apache: 'Apache',
    diff: 'Diff',
    patch: 'Patch',
    plaintext: 'Text',
    text: 'Text',
    txt: 'Text',
  }

  return 语言标签映射[normalized] || language
}

function 渲染可折叠代码块(
  codeBlockHtml: string,
  lineCount: number,
  frame: Markdown代码块框架,
): string {
  const 折叠控件ID = `article-code-collapse-${代码块折叠序号 += 1}`
  const 剩余行数 = Math.max(0, lineCount - 长代码自动折叠阈值)
  const 展开文案 = 剩余行数 > 0
    ? `展开剩余 ${剩余行数} 行`
    : `展开代码（共 ${lineCount} 行）`

  return `<div class="article-code-collapse article-code-collapse--${frame}" style="--article-code-collapse-preview-lines:${长代码自动折叠阈值}"><input id="${折叠控件ID}" class="article-code-collapse-input" type="checkbox"><div class="article-code-collapse-content">${codeBlockHtml}</div><label class="article-code-collapse-toggle" for="${折叠控件ID}"><span class="article-code-collapse-toggle-collapsed">${展开文案}</span><span class="article-code-collapse-toggle-expanded">收起代码</span></label></div>`
}

function 命中代码高亮范围(lineNumber: number, ranges: Array<[number, number]>): boolean {
  return ranges.some(([start, end]) => lineNumber >= start && lineNumber <= end)
}

function 计算行首缩进宽度(line: string): number {
  let width = 0
  for (const char of line) {
    if (char === ' ') {
      width += 1
      continue
    }

    if (char === '\t') {
      width += 2
      continue
    }

    break
  }

  return width
}

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
}
