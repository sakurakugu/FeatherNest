// 不依赖第三方库的轻量 Markdown 解析与渲染，覆盖标题、段落、列表、代码块、图片、链接与引用。
import React from 'react'
import {
  Image,
  Platform,
  Pressable,
  Text,
  View,
} from 'react-native'
import { useTheme } from '@react-navigation/native'
import type { Session } from '../cloud'
import { imageSource } from './helpers'
import type { TocItem } from './helpers'

export type MdListItem = { text: string; depth: number; index: number }
export type MdBlock =
  | { kind: 'heading'; level: number; raw: string; text: string; id: string }
  | { kind: 'paragraph'; text: string }
  | { kind: 'code'; language: string; text: string }
  | { kind: 'quote'; text: string }
  | { kind: 'list'; ordered: boolean; items: MdListItem[] }
  | { kind: 'image'; alt: string; url: string }
  | { kind: 'divider' }
export type MdDocument = { blocks: MdBlock[]; toc: TocItem[] }

// 去掉行内 Markdown 标记，得到用于目录与锚点的纯文本。
export function stripInlineMarkdown(source: string) {
  return source
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/`([^`]*)`/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/__([^_]+)__/g, '$1')
    .replace(/~~([^~]+)~~/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/_([^_]+)_/g, '$1')
    .replace(/<[^>]+>/g, '')
    .replace(/\\([\\`*_{}\[\]()#+\-.!>])/g, '$1')
    .trim()
}

function slugBase(text: string) {
  const base = stripInlineMarkdown(text)
    .toLowerCase()
    .replace(/[^\w\u3400-\u9fff\uf900-\ufaff -]/g, '')
    .replace(/\s+/g, '-')
  return base || 'section'
}

// 解析 Markdown 为块级结构与目录。
export function parseMarkdown(source: string): MdDocument {
  const lines = (source || '').replace(/\r\n?/g, '\n').split('\n')
  const blocks: MdBlock[] = []
  const toc: TocItem[] = []
  const seen = new Map<string, number>()
  let i = 0
  while (i < lines.length) {
    const line = lines[i]
    if (!line.trim()) {
      i += 1
      continue
    }
    const fence = /^\s*(`{3,}|~{3,})\s*(.*)$/.exec(line)
    if (fence) {
      const marker = fence[1][0]
      const language = (fence[2] || '').trim().split(/\s+/)[0] || ''
      const body: string[] = []
      i += 1
      const close = new RegExp('^\\s*' + marker + '{3,}\\s*$')
      while (i < lines.length && !close.test(lines[i])) {
        body.push(lines[i])
        i += 1
      }
      if (i < lines.length) i += 1
      blocks.push({ kind: 'code', language, text: body.join('\n') })
      continue
    }
    const heading = /^\s{0,3}(#{1,6})\s+(.*?)\s*#*\s*$/.exec(line)
    if (heading) {
      const level = heading[1].length
      const raw = heading[2].trim()
      const text = stripInlineMarkdown(raw) || raw
      const base = slugBase(raw)
      const count = seen.get(base) ?? 0
      seen.set(base, count + 1)
      const id = count === 0 ? base : base + '-' + count
      blocks.push({ kind: 'heading', level, raw, text, id })
      if (level <= 3) toc.push({ id, text, level })
      i += 1
      continue
    }
    if (/^\s{0,3}([-*_])(?:\s*\1){2,}\s*$/.test(line)) {
      blocks.push({ kind: 'divider' })
      i += 1
      continue
    }
    const image = /^\s*!\[([^\]]*)\]\(\s*<?([^\s)>]+)>?(?:\s+["'][^"']*["'])?\s*\)\s*$/.exec(line)
    if (image) {
      blocks.push({ kind: 'image', alt: image[1], url: image[2] })
      i += 1
      continue
    }
    if (/^\s{0,3}>/.test(line)) {
      const quoteLines: string[] = []
      while (i < lines.length && /^\s{0,3}>/.test(lines[i])) {
        quoteLines.push(lines[i].replace(/^\s{0,3}>\s?/, ''))
        i += 1
      }
      blocks.push({ kind: 'quote', text: quoteLines.join('\n') })
      continue
    }
    const listMatch = /^(\s*)([-+*]|\d+[.)])\s+(.*)$/.exec(line)
    if (listMatch) {
      const ordered = /\d/.test(listMatch[2])
      const items: MdListItem[] = []
      while (i < lines.length) {
        const item = /^(\s*)([-+*]|\d+[.)])\s+(.*)$/.exec(lines[i])
        if (!item) {
          if (
            items.length > 0 &&
            lines[i].trim() &&
            /^\s{2,}\S/.test(lines[i]) &&
            !/^\s*([-+*]|\d+[.)])\s+/.test(lines[i]) &&
            !/^\s*(`{3,}|~{3,})/.test(lines[i])
          ) {
            items[items.length - 1].text += '\n' + lines[i].trim()
            i += 1
            continue
          }
          break
        }
        const indent = item[1].replace(/\t/g, '    ').length
        items.push({
          text: item[3],
          depth: Math.min(4, Math.floor(indent / 2)),
          index: items.length + 1,
        })
        i += 1
      }
      blocks.push({ kind: 'list', ordered, items })
      continue
    }
    const paragraph = [line]
    i += 1
    while (i < lines.length && lines[i].trim()) {
      if (/^\s*(`{3,}|~{3,}|#{1,6}\s|>|[-+*]\s+|\d+[.)]\s+)/.test(lines[i])) break
      if (/^\s*!\[[^\]]*\]\(/.test(lines[i])) break
      if (/^\s{0,3}([-*_])(?:\s*\1){2,}\s*$/.test(lines[i])) break
      paragraph.push(lines[i])
      i += 1
    }
    blocks.push({ kind: 'paragraph', text: paragraph.join('\n') })
  }
  return { blocks, toc }
}

type InlineOptions = {
  color: string
  link: string
  codeBg: string
  mono: string | undefined
  onLink?: (url: string) => void
}

const inlinePattern =
  /(!\[[^\]]*\]\([^)]*\)|\[[^\]]*\]\([^)]*\)|`[^`\n]+`|\*\*[^*\n]+\*\*|__[^_\n]+__|\*[^*\n]+\*|_[^_\n]+_|~~[^~\n]+~~|<https?:\/\/[^>\s]+>|https?:\/\/[^\s<>]+|<[^>]+>)/g

// 渲染行内 Markdown 为可点击的嵌套 Text 节点。
function renderInline(text: string, options: InlineOptions, keyPrefix = 'i'): React.ReactNode[] {
  const nodes: React.ReactNode[] = []
  let last = 0
  let key = 0
  const push = (node: React.ReactNode) => {
    nodes.push(node)
  }
  const linkStyle = { color: options.link, textDecorationLine: 'underline' as const }
  // 每次递归都新建正则实例，避免共享 lastIndex 造成嵌套格式解析错位。
  const pattern = new RegExp(inlinePattern.source, 'g')
  let match: RegExpExecArray | null
  while ((match = pattern.exec(text))) {
    if (match.index > last) nodes.push(text.slice(last, match.index))
    const token = match[0]
    const nodeKey = keyPrefix + '-' + key++
    if (token.startsWith('![')) {
      const image = /^!\[([^\]]*)\]\(([^)\s]+)(?:\s+["'][^"']*["'])?\)$/.exec(token)
      if (image) {
        const label = image[1] ? '［图片：' + image[1] + '］' : '［图片］'
        push(
          <Text
            key={nodeKey}
            style={{ color: options.link }}
            onPress={(event) => {
              event.stopPropagation()
              options.onLink?.(image[2])
            }}
          >
            {label}
          </Text>,
        )
      } else {
        push(token)
      }
    } else if (token.startsWith('[')) {
      const link = /^\[([^\]]*)\]\(([^)\s]+)(?:\s+["'][^"']*["'])?\)$/.exec(token)
      if (link) {
        push(
          <Text
            key={nodeKey}
            style={linkStyle}
            onPress={(event) => {
              event.stopPropagation()
              options.onLink?.(link[2])
            }}
          >
            {renderInline(link[1] || link[2], options, nodeKey)}
          </Text>,
        )
      } else {
        push(token)
      }
    } else if (token.startsWith('`')) {
      push(
        <Text
          key={nodeKey}
          style={{ fontFamily: options.mono, backgroundColor: options.codeBg, color: options.color }}
        >
          {token.slice(1, -1)}
        </Text>,
      )
    } else if (token.startsWith('**') || token.startsWith('__')) {
      push(
        <Text key={nodeKey} style={{ fontWeight: '700' }}>
          {renderInline(token.slice(2, -2), options, nodeKey)}
        </Text>,
      )
    } else if (token.startsWith('~~')) {
      push(
        <Text key={nodeKey} style={{ textDecorationLine: 'line-through' }}>
          {renderInline(token.slice(2, -2), options, nodeKey)}
        </Text>,
      )
    } else if (token.startsWith('*') || token.startsWith('_')) {
      push(
        <Text key={nodeKey} style={{ fontStyle: 'italic' }}>
          {renderInline(token.slice(1, -1), options, nodeKey)}
        </Text>,
      )
    } else if (token.startsWith('<')) {
      if (/^<br\s*\/?>$/i.test(token)) {
        push('\n')
      } else if (/^<https?:/i.test(token)) {
        const url = token.slice(1, -1)
        push(
          <Text
            key={nodeKey}
            style={linkStyle}
            onPress={(event) => {
              event.stopPropagation()
              options.onLink?.(url)
            }}
          >
            {url}
          </Text>,
        )
      }
    } else if (/^https?:/i.test(token)) {
      let url = token
      let suffix = ''
      const trailing = /[)\]}.,!?;:，。！？；：、）】]+$/.exec(url)
      if (trailing) {
        suffix = trailing[0]
        url = url.slice(0, url.length - suffix.length)
      }
      push(
        <Text
          key={nodeKey}
          style={linkStyle}
          onPress={(event) => {
            event.stopPropagation()
            options.onLink?.(url)
          }}
        >
          {url}
        </Text>,
      )
      if (suffix) push(suffix)
    } else {
      push(token)
    }
    last = match.index + token.length
  }
  if (last < text.length) nodes.push(text.slice(last))
  return nodes
}

export type MarkdownViewProps = {
  doc: MdDocument
  session: Pick<Session, 'base' | 'token'>
  onLink?: (url: string) => void
  onHeadingLayout?: (id: string, y: number) => void
  onImagePress?: (url: string, alt: string) => void
}

export function MarkdownView({
  doc,
  session,
  onLink,
  onHeadingLayout,
  onImagePress,
}: MarkdownViewProps) {
  const { colors: c } = useTheme()
  const mono = Platform.select({ ios: 'Menlo', android: 'monospace', default: 'monospace' })
  const options: InlineOptions = {
    color: c.text,
    link: c.primary,
    codeBg: c.border,
    mono,
    onLink,
  }
  const headingSize = [26, 22, 19, 17, 16, 15]
  return (
    <View>
      {doc.blocks.map((block, index) => {
        if (block.kind === 'heading') {
          return (
            <View
              key={index}
              onLayout={(event) => onHeadingLayout?.(block.id, event.nativeEvent.layout.y)}
              style={{ marginTop: index === 0 ? 4 : 14, marginBottom: 4 }}
            >
              <Text
                style={{
                  color: c.text,
                  fontSize: headingSize[Math.min(block.level, 6) - 1],
                  fontWeight: '700',
                  lineHeight: headingSize[Math.min(block.level, 6) - 1] * 1.4,
                }}
              >
                {renderInline(block.raw, options, 'h' + index)}
              </Text>
            </View>
          )
        }
        if (block.kind === 'paragraph') {
          return (
            <Text
              key={index}
              style={{ color: c.text, fontSize: 16, lineHeight: 27, marginVertical: 6 }}
            >
              {renderInline(block.text, options, 'p' + index)}
            </Text>
          )
        }
        if (block.kind === 'code') {
          return (
            <View
              key={index}
              style={{ backgroundColor: c.border, borderRadius: 12, padding: 12, marginVertical: 8 }}
            >
              {!!block.language && (
                <Text style={{ color: c.text, opacity: 0.6, fontSize: 12, marginBottom: 4 }}>
                  {block.language}
                </Text>
              )}
              <Text
                selectable
                style={{ color: c.text, fontSize: 13, lineHeight: 20, fontFamily: mono }}
              >
                {block.text}
              </Text>
            </View>
          )
        }
        if (block.kind === 'quote') {
          return (
            <View
              key={index}
              style={{
                borderLeftWidth: 3,
                borderLeftColor: c.primary,
                paddingLeft: 12,
                marginVertical: 8,
              }}
            >
              <Text style={{ color: c.text, opacity: 0.86, fontSize: 15, lineHeight: 24 }}>
                {renderInline(block.text, options, 'q' + index)}
              </Text>
            </View>
          )
        }
        if (block.kind === 'list') {
          return (
            <View key={index} style={{ marginVertical: 4 }}>
              {block.items.map((item, itemIndex) => (
                <View
                  key={itemIndex}
                  style={{ flexDirection: 'row', paddingLeft: item.depth * 14, marginVertical: 2 }}
                >
                  <Text
                    style={{ color: c.text, width: 26, fontSize: 16, lineHeight: 26 }}
                  >
                    {block.ordered ? item.index + '.' : '•'}
                  </Text>
                  <Text style={{ flex: 1, color: c.text, fontSize: 16, lineHeight: 26 }}>
                    {renderInline(item.text, options, 'l' + index + '-' + itemIndex)}
                  </Text>
                </View>
              ))}
            </View>
          )
        }
        if (block.kind === 'image') {
          const source = imageSource(block.url, session)
          if (!source) return null
          return (
            <Pressable
              key={index}
              onPress={() => onImagePress?.(block.url, block.alt)}
              style={{ marginVertical: 8 }}
            >
              <Image
                source={source}
                style={{ width: '100%', height: 220, borderRadius: 12, backgroundColor: c.border }}
                resizeMode="contain"
                accessibilityLabel={block.alt || '文章图片'}
              />
            </Pressable>
          )
        }
        return <View key={index} style={{ height: 1, backgroundColor: c.border, marginVertical: 12 }} />
      })}
    </View>
  )
}