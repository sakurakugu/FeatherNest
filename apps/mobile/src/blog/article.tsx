// 文章详情：元信息、正文、目录、系列、相关文章、点赞与评论。
import React, { useEffect, useMemo, useRef, useState } from 'react'
import { Alert, Image, Linking, Pressable, Text, View } from 'react-native'
import type { ScrollViewInstance } from 'react-native'
import { useTheme } from '@react-navigation/native'
import { Button, styles as s } from '../ui'
import { Card, Label, Sheet, useData } from '../parts'
import type {
  ArticleLikeResult,
  ArticleMetaRecord,
  ArticleRecord,
  ArticleRelatedResponse,
  ArticleViewResult,
} from '../../../../packages/modules/文章/src/types'
import { MarkdownView, parseMarkdown } from './markdown'
import { CommentsPanel } from './comments'
import { DetailPage, ImagePreview } from './chrome'
import { useSiteAuthor } from '../useSiteAuthor'
import {
  articleDate,
  formatDate,
  formatReadingTime,
  imageSource,
  parseCredit,
  readingTime,
  seriesPosts,
  type CommentVisibilityMode,
} from './helpers'

export type ArticleDetailProps = {
  slug: string
  onBack: () => void
  onArticle: (slug: string) => void
  onTag: (name: string) => void
  commentVisibility: CommentVisibilityMode | null
}

type ArticlePayload = {
  article: ArticleRecord
  related: ArticleRelatedResponse | null
  meta: ArticleMetaRecord[]
}

export function ArticleDetail({
  slug,
  onBack,
  onArticle,
  onTag,
  commentVisibility,
}: ArticleDetailProps) {
  const { colors: c } = useTheme()
  const siteAuthorName = useSiteAuthor()
  const source = useData<ArticlePayload>(async (api) => {
    const key = encodeURIComponent(slug)
    const [article, related, meta] = await Promise.all([
      api<ArticleRecord>('/articles/' + key),
      api<ArticleRelatedResponse>('/articles/' + key + '/related').catch(() => null),
      api<ArticleMetaRecord[]>('/articles/all-meta').catch(() => []),
    ])
    return { article, related, meta }
  }, slug)
  const { data, loading, error, reload, api, act, busy, session, signedIn, requireLogin } = source
  const article = data?.article
  const doc = useMemo(() => parseMarkdown(article?.content ?? ''), [article?.content])
  const [like, setLike] = useState({ liked: false, count: 0 })
  const [viewCount, setViewCount] = useState(0)
  const [tocOpen, setTocOpen] = useState(false)
  const [seriesOpen, setSeriesOpen] = useState(false)
  const [preview, setPreview] = useState('')
  const scrollRef = useRef<ScrollViewInstance>(null)
  const rootY = useRef(0)
  const mdY = useRef(0)
  const headingY = useRef<Record<string, number>>({})

  useEffect(() => {
    if (!data) return
    setLike({ liked: data.article.liked, count: data.article.like_count })
    setViewCount(data.article.view_count)
  }, [data])

  // 记录文章浏览，失败不影响正文展示。
  useEffect(() => {
    if (!article) return
    let cancelled = false
    void api<ArticleViewResult>('/articles/' + encodeURIComponent(article.slug) + '/view', 'POST')
      .then((result) => {
        if (!cancelled && typeof result?.view_count === 'number') setViewCount(result.view_count)
      })
      .catch(() => undefined)
    return () => {
      cancelled = true
    }
  }, [article?.id])

  const series = useMemo(() => {
    if (!article) return null
    const name = (article.series || '').trim()
    if (!name) return null
    const posts = seriesPosts(data?.meta ?? [], name)
    return posts ? { name, posts } : null
  }, [data])

  function goHeading(id: string) {
    const y = headingY.current[id]
    if (y === undefined) return
    scrollRef.current?.scrollTo({
      y: Math.max(0, rootY.current + mdY.current + y - 10),
      animated: true,
    })
  }

  function goTop() {
    scrollRef.current?.scrollTo({ y: 0, animated: true })
  }

  function handleLink(url: string) {
    const raw = url.trim()
    if (!raw) return
    if (raw.startsWith('#')) {
      try {
        goHeading(decodeURIComponent(raw.slice(1)))
      } catch {
        goHeading(raw.slice(1))
      }
      return
    }
    if (raw.startsWith('/blog/')) {
      const next = raw.split(/[?#]/)[0].slice('/blog/'.length).replace(/\/+$/, '')
      if (next) onArticle(decodeURIComponent(next))
      return
    }
    if (/^https?:\/\//i.test(raw)) {
      try {
        const parsed = new URL(raw)
        if (parsed.pathname.startsWith('/blog/')) {
          const next = parsed.pathname.slice('/blog/'.length).replace(/\/+$/, '')
          if (next) {
            onArticle(decodeURIComponent(next))
            return
          }
        }
      } catch {
        // 非法地址直接交给系统打开。
      }
      void Linking.openURL(raw).catch(() => undefined)
      return
    }
    if (raw.startsWith('/')) {
      try {
        const origin = new URL(session.base).origin
        void Linking.openURL(origin + raw).catch(() => undefined)
      } catch {
        // 无法拼出站点地址时忽略。
      }
      return
    }
    void Linking.openURL(raw).catch(() => undefined)
  }

  function toggleLike() {
    if (!signedIn) {
      requireLogin()
      return
    }
    if (busy) return
    void act(async () => {
      const result = await api<ArticleLikeResult>(
        '/articles/' + encodeURIComponent(slug) + '/like',
        like.liked ? 'DELETE' : 'POST',
      )
      setLike({ liked: result.liked, count: result.like_count })
      if (!result.changed) {
        Alert.alert('提示', result.liked ? '已经点过赞了' : '当前还没有点赞')
      }
    })
  }

  function renderRelated(title: string, items: ArticleMetaRecord[]) {
    if (!items.length) return null
    return (
      <View style={{ gap: 8 }}>
        <Label bold>{title}</Label>
        {items.map((post) => (
          <Card key={post.id} open={() => onArticle(post.slug)}>
            <Label bold>{post.title}</Label>
            <Label>
              {[
                post.category?.name,
                post.like_count + ' 赞',
                formatDate(articleDate(post)),
              ]
                .filter(Boolean)
                .join(' · ')}
            </Label>
          </Card>
        ))}
      </View>
    )
  }

  const author = parseCredit(article?.author_name)
  const sourceCredit = parseCredit(article?.source_url)
  const authorName = author.text || siteAuthorName
  const displayDate = article ? articleDate(article) : null
  const updatedDate =
    article && formatDate(article.last_edited_at) !== formatDate(displayDate)
      ? article.last_edited_at
      : null
  const readInfo = article ? readingTime(article.content, article.word_count) : null
  const coverSource =
    article?.cover_url && article.cover_url !== 'api'
      ? imageSource(article.cover_url, session)
      : undefined
  const previewSource = preview ? imageSource(preview, session) : undefined

  return (
    <>
      <DetailPage scrollRef={scrollRef} source={source}>
        <Button plain label="‹ 返回" onPress={onBack} />
        {!data || !article ? (
          loading ? (
            <Label>文章加载中…</Label>
          ) : (
            <Label>{error ? '文章加载失败：' + error : '文章不存在或需要登录后查看'}</Label>
          )
        ) : (
          <View
            style={{ gap: 14 }}
            onLayout={(event) => {
              rootY.current = event.nativeEvent.layout.y
            }}
          >
            <View style={[s.card, { backgroundColor: c.card }]}>
              <View style={[s.row, { flexWrap: 'wrap' }]}>
                {!!article.pinned && <Label>置顶</Label>}
                {article.status === 'login_required' && <Label>仅登录可见</Label>}
                {article.status === 'private' && <Label>未发布</Label>}
                <Label>{viewCount} 次阅读</Label>
                {readInfo && (
                  <Label>
                    约 {formatReadingTime(readInfo.minutes)} · {readInfo.words} 字
                  </Label>
                )}
              </View>
              <Text
                style={{ color: c.text, fontSize: 26, fontWeight: '700', lineHeight: 36 }}
              >
                {article.title}
              </Text>
              <Label>
                {authorName} · {formatDate(displayDate)}
                {updatedDate ? ' · 更新于 ' + formatDate(updatedDate) : ''} ·{' '}
                {article.category?.name || '未分类'}
              </Label>
              {article.tags.length > 0 && (
                <View style={[s.row, { flexWrap: 'wrap' }]}>
                  {article.tags.map((tag) => (
                    <Pressable
                      key={tag.id}
                      onPress={() => onTag(tag.name)}
                      style={{
                        paddingHorizontal: 8,
                        paddingVertical: 4,
                        borderRadius: 10,
                        backgroundColor: c.background,
                      }}
                    >
                      <Text style={{ color: c.primary, fontSize: 13 }}>#{tag.name}</Text>
                    </Pressable>
                  ))}
                </View>
              )}
              {!!sourceCredit.text && (
                <Pressable
                  disabled={!sourceCredit.href}
                  onPress={() => sourceCredit.href && handleLink(sourceCredit.href)}
                >
                  <Text
                    style={{
                      color: sourceCredit.href ? c.primary : c.text,
                      fontSize: 14,
                    }}
                  >
                    转载自：{sourceCredit.text}
                  </Text>
                </Pressable>
              )}
              {coverSource ? (
                <Image
                  source={coverSource}
                  style={{ width: '100%', height: 200, borderRadius: 14 }}
                  resizeMode="cover"
                  accessibilityLabel={article.title}
                />
              ) : null}
            </View>

            <View style={s.row}>
              <View style={{ flex: 1 }}>
                <Button
                  plain
                  label={doc.toc.length ? '目录（' + doc.toc.length + '）' : '暂无目录'}
                  disabled={!doc.toc.length}
                  onPress={() => setTocOpen(true)}
                />
              </View>
              <View style={{ flex: 1 }}>
                <Button plain label="回到顶部" onPress={goTop} />
              </View>
            </View>

            {series && (
              <View style={[s.card, { backgroundColor: c.card }]}>
                <Pressable onPress={() => setSeriesOpen((value) => !value)}>
                  <Label bold>
                    {'所属系列：' + series.name + '（' + series.posts.length + '）' +
                      (seriesOpen ? ' ▴' : ' ▾')}
                  </Label>
                </Pressable>
                {seriesOpen &&
                  series.posts.map((post, index) => (
                    <Pressable
                      key={post.id}
                      disabled={post.slug === article.slug}
                      onPress={() => onArticle(post.slug)}
                      style={{ paddingVertical: 6 }}
                    >
                      <Text
                        style={{
                          color: post.slug === article.slug ? c.primary : c.text,
                          fontSize: 15,
                          fontWeight: post.slug === article.slug ? '600' : '400',
                        }}
                      >
                        {(index + 1) + '. ' + post.title}
                        {post.slug === article.slug ? '（本文）' : ''}
                      </Text>
                    </Pressable>
                  ))}
              </View>
            )}

            <View
              onLayout={(event) => {
                mdY.current = event.nativeEvent.layout.y
              }}
            >
              <MarkdownView
                doc={doc}
                session={session}
                onLink={handleLink}
                onHeadingLayout={(id, y) => {
                  headingY.current[id] = y
                }}
                onImagePress={(url) => setPreview(url)}
              />
            </View>

            <View style={[s.card, { backgroundColor: c.card }]}>
              <Label bold>喜欢这篇文章就支持一下吧</Label>
              <Button
                label={(like.liked ? '已点赞 · ' : '点赞 · ') + like.count}
                disabled={busy}
                onPress={toggleLike}
              />
            </View>

            <View style={[s.card, { backgroundColor: c.card }]}>
              <Label bold>{article.title}</Label>
              <Label>作者：{authorName}</Label>
              <Label>发布于：{formatDate(displayDate)}</Label>
              {!!sourceCredit.text ? (
                <Label>转载于：{sourceCredit.text}</Label>
              ) : (
                <Pressable
                  onPress={() =>
                    void Linking.openURL('https://creativecommons.org/licenses/by-nc-sa/4.0/').catch(
                      () => undefined,
                    )
                  }
                >
                  <Text style={{ color: c.primary, fontSize: 14 }}>许可协议：CC BY-NC-SA 4.0</Text>
                </Pressable>
              )}
            </View>

            {data.related && (data.related.prev || data.related.next) && (
              <>
                <Button
                  plain
                  disabled={!data.related.prev}
                  label={data.related.prev ? '上一篇：' + data.related.prev.title : '没有上一篇'}
                  onPress={() => {
                    const prev = data.related?.prev
                    if (prev) onArticle(prev.slug)
                  }}
                />
                <Button
                  plain
                  disabled={!data.related.next}
                  label={data.related.next ? '下一篇：' + data.related.next.title : '没有下一篇'}
                  onPress={() => {
                    const next = data.related?.next
                    if (next) onArticle(next.slug)
                  }}
                />
              </>
            )}

            {data.related && renderRelated('相关文章', data.related.related)}
            {data.related && renderRelated('随机推荐', data.related.random)}

            <CommentsPanel
              path={'/blog/' + slug}
              title={article.title}
              visibility={commentVisibility}
            />
          </View>
        )}
      </DetailPage>

      {tocOpen && (
        <Sheet
          title={'文章目录（' + doc.toc.length + '）'}
          close={() => setTocOpen(false)}
          busy={false}
        >
          {doc.toc.length === 0 && <Label>本文没有可用的标题目录</Label>}
          {doc.toc.map((item) => (
            <Pressable
              key={item.id}
              onPress={() => {
                setTocOpen(false)
                setTimeout(() => goHeading(item.id), 80)
              }}
              style={{ paddingVertical: 10, paddingLeft: (item.level - 1) * 16 }}
            >
              <Text
                style={{
                  color: c.text,
                  fontSize: 16,
                  fontWeight: item.level === 1 ? '600' : '400',
                }}
              >
                {item.text}
              </Text>
            </Pressable>
          ))}
        </Sheet>
      )}
      <ImagePreview
        visible={!!preview}
        source={previewSource}
        onClose={() => setPreview('')}
      />
    </>
  )
}
