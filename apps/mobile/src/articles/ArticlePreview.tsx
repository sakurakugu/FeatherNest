import React, { useMemo } from 'react'
import { Image, Linking, Pressable, Text, View } from 'react-native'
import { useTheme } from '@react-navigation/native'
import type { ArticleRecord } from '../../../../packages/modules/文章/src/types'
import type { Session } from '../cloud'
import { styles as s } from '../ui'
import { Label } from '../parts'
import { formatDateTime, formatWordCount, imageSource, resolveAssetUrl } from './common'
import { useSiteAuthor } from '../useSiteAuthor'

type Block =
  | { key: number; kind: 'heading'; level: number; text: string }
  | { key: number; kind: 'text'; text: string }
  | { key: number; kind: 'bullet'; text: string }
  | { key: number; kind: 'quote'; text: string }
  | { key: number; kind: 'code'; text: string }
  | { key: number; kind: 'image'; alt: string; url: string }
  | { key: number; kind: 'rule' }

/** 极简 Markdown 分块：标题、列表、引用、代码块、图片与普通段落。 */
function parseMarkdown(source: string): Block[] {
  const lines = source.replace(/\r\n?/g, '\n').split('\n')
  const blocks: Block[] = []
  let code: string[] | null = null
  let key = 0
  for (const line of lines) {
    if (code !== null) {
      if (/^\s*(```|~~~)/.test(line)) {
        blocks.push({ key: key++, kind: 'code', text: code.join('\n') })
        code = null
      } else {
        code.push(line)
      }
      continue
    }
    if (/^\s*(```|~~~)/.test(line)) {
      code = []
      continue
    }
    const image = /^\s*!\[([^\]]*)\]\(([^)\s]+)(?:\s+"[^"]*")?\)\s*$/.exec(line)
    if (image) {
      blocks.push({ key: key++, kind: 'image', alt: image[1] ?? '', url: image[2] ?? '' })
      continue
    }
    const heading = /^(#{1,6})\s+(.+?)\s*#*\s*$/.exec(line)
    if (heading) {
      blocks.push({
        key: key++,
        kind: 'heading',
        level: heading[1]?.length ?? 1,
        text: heading[2] ?? '',
      })
      continue
    }
    if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) {
      blocks.push({ key: key++, kind: 'rule' })
      continue
    }
    const quote = /^\s*>\s?(.*)$/.exec(line)
    if (quote) {
      blocks.push({ key: key++, kind: 'quote', text: quote[1] ?? '' })
      continue
    }
    const bullet = /^\s*[-*+]\s+(.*)$/.exec(line)
    if (bullet) {
      blocks.push({ key: key++, kind: 'bullet', text: bullet[1] ?? '' })
      continue
    }
    if (!line.trim()) continue
    blocks.push({ key: key++, kind: 'text', text: line })
  }
  if (code !== null) blocks.push({ key: key++, kind: 'code', text: code.join('\n') })
  return blocks
}

function sourceHref(value: string | null | undefined): string | null {
  const raw = (value ?? '').trim()
  if (!raw) return null
  if (/^https?:\/\//i.test(raw)) return raw
  const markdown = /\]\(([^)\s]+)\)\s*$/.exec(raw)
  const link = markdown?.[1]
  if (!link) return null
  if (/^https?:\/\//i.test(link)) return link
  if (link.startsWith('@')) {
    const name = link.slice(1).trim()
    if (name) return 'https://www.bing.com/search?q=' + encodeURIComponent('@' + name)
  }
  return null
}

/** 文章简化预览：支持图片鉴权加载，不追求完整排版。 */
export function ArticlePreview({ article, session }: { article: ArticleRecord; session: Session }) {
  const { colors: c } = useTheme()
  const siteAuthorName = useSiteAuthor()
  const blocks = useMemo(() => parseMarkdown(article.content ?? ''), [article.content])
  const coverRaw = (article.cover_url ?? '').trim()
  const cover =
    coverRaw && coverRaw.toLowerCase() !== 'api'
      ? resolveAssetUrl(coverRaw, session.base)
      : null
  const href = sourceHref(article.source_url)
  const date = article.article_created_at || article.published_at || article.created_at
  return (
    <View style={{ gap: 10 }}>
      <Text style={[s.heading, { color: c.text, fontSize: 26 }]}>
        {article.title || '未命名文章'}
      </Text>
      <Label>
        {article.category?.name ? '分类：' + article.category.name + ' · ' : ''}
        {formatWordCount(article.word_count)}
      </Label>
      <Label>
        {article.author_name?.trim() || siteAuthorName} · {formatDateTime(date)}
      </Label>
      {article.tags.length > 0 ? (
        <Label>{'标签：' + article.tags.map((tag) => tag.name).join('、')}</Label>
      ) : null}
      {article.excerpt ? <Label>{article.excerpt}</Label> : null}
      {cover ? (
        <Image
          source={imageSource(cover, session.base, session.token)}
          style={{ height: 190, width: '100%', borderRadius: 16 }}
          resizeMode="cover"
          accessibilityLabel="文章封面"
        />
      ) : coverRaw.toLowerCase() === 'api' ? (
        <Label>封面为随机图（按站点配置在网页端展示）</Label>
      ) : null}
      {href ? (
        <Pressable
          onPress={() => {
            void Linking.openURL(href).catch(() => undefined)
          }}
        >
          <Label>来源：{article.source_url}</Label>
        </Pressable>
      ) : article.source_url ? (
        <Label>来源：{article.source_url}</Label>
      ) : null}
      {blocks.map((block) => {
        if (block.kind === 'heading') {
          const size = block.level <= 1 ? 24 : block.level === 2 ? 21 : block.level === 3 ? 18 : 16
          return (
            <Text
              key={block.key}
              style={{ color: c.text, fontSize: size, fontWeight: '700', marginTop: 8 }}
            >
              {block.text}
            </Text>
          )
        }
        if (block.kind === 'image') {
          const uri = resolveAssetUrl(block.url, session.base)
          if (!uri) return <Label key={block.key}>[图片] {block.alt}</Label>
          return (
            <Image
              key={block.key}
              source={imageSource(uri, session.base, session.token)}
              style={{ height: 220, width: '100%', borderRadius: 12 }}
              resizeMode="contain"
              accessibilityLabel={block.alt || '文章图片'}
            />
          )
        }
        if (block.kind === 'code') {
          return (
            <View
              key={block.key}
              style={{
                backgroundColor: c.card,
                borderColor: c.border,
                borderWidth: 1,
                borderRadius: 10,
                padding: 10,
              }}
            >
              <Text style={{ color: c.text, fontFamily: 'monospace', fontSize: 13 }}>
                {block.text}
              </Text>
            </View>
          )
        }
        if (block.kind === 'quote') {
          return (
            <Text
              key={block.key}
              style={{
                color: c.text,
                borderLeftWidth: 3,
                borderLeftColor: c.primary,
                paddingLeft: 10,
                opacity: 0.85,
                fontSize: 15,
                lineHeight: 22,
              }}
            >
              {block.text}
            </Text>
          )
        }
        if (block.kind === 'bullet') {
          return (
            <Text key={block.key} style={{ color: c.text, fontSize: 15, lineHeight: 22 }}>
              {'• ' + block.text}
            </Text>
          )
        }
        if (block.kind === 'rule') return <View key={block.key} style={{ height: 1, backgroundColor: c.border }} />
        return (
          <Text key={block.key} style={{ color: c.text, fontSize: 15, lineHeight: 22 }}>
            {block.text}
          </Text>
        )
      })}
    </View>
  )
}
