// 首页信息流：混合文章与动态，支持搜索、分类、排序、分页与公告。
import React, { useEffect, useMemo, useState } from 'react'
import { Image, Linking, Pressable, Text, View } from 'react-native'
import { useTheme } from '@react-navigation/native'
import { Button, Field, styles as s } from '../ui'
import { SearchFilterRow, SearchInput } from '../searchFilter'
import { Card, Choices, Label, Page, useData, useService } from '../parts'
import { GlobalSearch } from '../GlobalSearch'
import { SettingsSegmented } from '../settings/ui'
import type {
  ArticleListResponse,
  ArticleLikeResult,
  CategoryRecord,
} from '../../../../packages/modules/文章/src/types'
import type { FeedArticleRecord, FeedItemRecord, FeedMomentRecord } from './types'
import type { AnnouncementRecord } from '../../../../packages/domain/src/system/types'
import {
  articleDate,
  formatDate,
  imageSource,
  qs,
  type Api,
  type FeedFilters,
  type FeedType,
  type LoadSource,
  type SortMode,
} from './helpers'
import { MarkdownView, parseMarkdown } from './markdown'
import { AnnouncementCarousel } from './announcements'

type FeedCard =
  | { kind: 'article'; article: FeedArticleRecord }
  | { kind: 'moment'; moment: FeedMomentRecord }

type FeedPage = { cards: FeedCard[]; total: number; pages: number }

// 与旧版一致：非动态模式且带筛选时，使用文章搜索接口；否则使用混合 feed。
function isSearchMode(filters: FeedFilters) {
  return (
    filters.feedType !== 'moment' &&
    (!!filters.search || !!filters.category || filters.sort !== 'comprehensive')
  )
}

async function fetchFeedPage(api: Api, filters: FeedFilters, page: number): Promise<FeedPage> {
  if (isSearchMode(filters)) {
    const query = qs({
      page,
      page_size: 10,
      search: filters.search || undefined,
      category: filters.category || undefined,
      sort: filters.sort !== 'comprehensive' ? filters.sort : undefined,
    })
    const result = await api<ArticleListResponse>('/articles' + query)
    return {
      cards: result.items.map((article) => ({ kind: 'article', article })),
      total: result.total,
      pages: result.pages,
    }
  }
  const query = qs({
    page,
    page_size: 10,
    search: filters.search || undefined,
    type: filters.feedType === 'all' ? undefined : filters.feedType,
  })
  const result = await api<{ items: FeedItemRecord[]; total: number; pages: number }>('/feed' + query)
  const cards: FeedCard[] = []
  for (const item of result.items) {
    if (item.type === 'article' && item.article) {
      cards.push({ kind: 'article', article: item.article })
    } else if (item.type === 'moment' && item.moment) {
      cards.push({ kind: 'moment', moment: item.moment })
    }
  }
  return { cards, total: result.total, pages: result.pages }
}

export type FeedViewProps = {
  filters: FeedFilters
  queryInput: string
  onQueryInput: (value: string) => void
  onSubmitSearch: () => void
  onChange: (patch: Partial<FeedFilters>) => void
  onClearFilters: () => void
  onArticle: (slug: string) => void
  onMoment: (id: string) => void
  onTag: (name: string) => void
  onArchive: () => void
  onAnnouncements: () => void
  searchMode: 'feed' | 'global'
  onSearchModeChange: (mode: 'feed' | 'global') => void
  categories: CategoryRecord[]
  categoriesError?: string
  announcements: AnnouncementRecord[]
  announcementSource: LoadSource
}

export function FeedView(props: FeedViewProps) {
  const { colors: c } = useTheme()
  const { filters } = props
  const searchMode = isSearchMode(filters)
  const key = [filters.feedType, filters.search, filters.category ?? '', filters.sort].join('|')
  const source = useData((api) => fetchFeedPage(api, filters, 1), key)
  const { data, loading, error, reload, api, act, busy } = source
  const [globalScope, setGlobalScope] = useState<'all' | 'admin' | 'public'>('all')
  const [more, setMore] = useState<{ owner: FeedPage | null; cards: FeedCard[]; page: number }>({
    owner: null,
    cards: [],
    page: 1,
  })

  const extraCards = data && more.owner === data ? more.cards : []
  const loadedPage = data && more.owner === data ? more.page : 1
  const cards = data ? [...data.cards, ...extraCards] : []

  function loadMore() {
    if (!data || busy || loadedPage >= data.pages) return
    void act(async () => {
      const next = await fetchFeedPage(api, filters, loadedPage + 1)
      setMore((prev) =>
        prev.owner === data
          ? { owner: data, cards: [...prev.cards, ...next.cards], page: prev.page + 1 }
          : { owner: data, cards: next.cards, page: loadedPage + 1 },
      )
    })
  }

  const categoryItems: string[][] = [
    ['', '全部分类'],
    ...props.categories.map((category) => [
      category.slug,
      category.name +
        (typeof category.article_count === 'number' ? '（' + category.article_count + '）' : ''),
    ]),
  ]

  return (
    <Page source={source}>
      <SearchFilterRow
        filter={{
          count:
            (filters.feedType !== 'all' ? 1 : 0) +
            (filters.category ? 1 : 0) +
            (filters.sort !== 'comprehensive' ? 1 : 0),
          children: (
            <>
              <Label bold>搜索范围</Label>
              <SettingsSegmented
                accessibilityLabel="首页搜索范围"
                items={[
                  ['feed', '内容'],
                  ['global', '全站'],
                ]}
                value={props.searchMode}
                onChange={(value) => props.onSearchModeChange(value as 'feed' | 'global')}
                equal
              />
              {props.searchMode === 'global' && (
                <>
                  <Label bold>结果范围</Label>
                  <Choices
                    items={[
                      ['all', '全部'],
                      ['admin', '后台管理'],
                      ['public', '公开内容'],
                    ]}
                    value={globalScope}
                    onChange={(value) => setGlobalScope(value as 'all' | 'admin' | 'public')}
                  />
                </>
              )}
              <Label bold>内容类型</Label>
              <Choices
                items={[
                  ['all', '全部'],
                  ['article', '文章'],
                  ['moment', '动态'],
                ]}
                value={filters.feedType}
                onChange={(value) => {
                  const next = value as FeedType
                  props.onChange(
                    next === 'moment'
                      ? { feedType: next, category: null, sort: 'comprehensive' }
                      : { feedType: next },
                  )
                }}
              />
              {filters.feedType !== 'moment' && (
                <>
                  <Label bold>分类</Label>
                  <Choices
                    items={categoryItems}
                    value={filters.category ?? ''}
                    onChange={(value) => {
                      const category = value || null
                      const patch: Partial<FeedFilters> = { category }
                      if (category && filters.feedType === 'moment') patch.feedType = 'article'
                      props.onChange(patch)
                    }}
                  />
                  {!!props.categoriesError && (
                    <Label>分类读取失败：{props.categoriesError}</Label>
                  )}
                  <Label bold>排序</Label>
                  <Choices
                    items={[
                      ['comprehensive', '综合'],
                      ['latest', '最新'],
                      ['hot', '最热'],
                    ]}
                    value={filters.sort}
                    onChange={(value) => props.onChange({ sort: value as SortMode })}
                  />
                </>
              )}
              {(!!filters.search || !!filters.category || filters.sort !== 'comprehensive') && (
                <Button plain label="清除筛选" onPress={props.onClearFilters} />
              )}
            </>
          ),
        }}
      >
        <SearchInput
            placeholder={
              props.searchMode === 'global'
                ? '搜索全站内容，回车确认（最多 100 字）'
                : '搜索文章或动态，回车确认'
            }
            maxLength={props.searchMode === 'global' ? 100 : undefined}
            value={props.queryInput}
            onChangeText={props.onQueryInput}
          
            onSubmit={props.onSubmitSearch}
          />
      </SearchFilterRow>
      <View style={s.row}>
        <View style={{ flex: 1 }}>
          <Button plain label="文章归档" onPress={props.onArchive} />
        </View>
        <View style={{ flex: 1 }}>
          <Button
            plain
            label={'全部公告' + (props.announcements.length ? '（' + props.announcements.length + '）' : '')}
            onPress={props.onAnnouncements}
          />
        </View>
      </View>
      {props.searchMode === 'global' ? (
        <GlobalSearch
          embedded
          initialKeyword={filters.search}
          scope={globalScope}
          onScopeChange={setGlobalScope}
          onArticle={props.onArticle}
          onMoment={props.onMoment}
        />
      ) : null}
      {searchMode && data && <Label>共 {data.total} 个结果</Label>}
      {!searchMode && (
        <AnnouncementCarousel
          items={props.announcements}
          loading={props.announcementSource.loading}
          onOpenAll={props.onAnnouncements}
        />
      )}
      {data && !loading && <Label>共 {data.total} 条内容</Label>}
      {cards.map((card) =>
        card.kind === 'article' ? (
          <ArticleCard
            key={'article-' + card.article.id}
            article={card.article}
            onOpen={() => props.onArticle(card.article.slug)}
            onTag={props.onTag}
          />
        ) : (
          <MomentCard
            key={'moment-' + card.moment.id}
            moment={card.moment}
            onOpen={() => props.onMoment(card.moment.id)}
          />
        ),
      )}
      {data && cards.length === 0 && !loading && (
        <Label>{searchMode ? '没有找到相关文章' : filters.feedType === 'moment' ? '暂无动态' : '暂无内容'}</Label>
      )}
      {data && data.pages > 1 &&
        (loadedPage < data.pages ? (
          <Button
            label={busy ? '加载中…' : '加载更多（' + loadedPage + ' / ' + data.pages + '）'}
            disabled={busy}
            onPress={loadMore}
          />
        ) : (
          <Label>已加载全部 {cards.length} 条</Label>
        ))}
    </Page>
  )
}

type ArticleCardProps = {
  article: FeedArticleRecord
  onOpen: () => void
  onTag?: (name: string) => void
}

function ArticleCard({ article, onOpen, onTag }: ArticleCardProps) {
  const { colors: c } = useTheme()
  const { api, act, busy, session, signedIn, requireLogin } = useService()
  const [liked, setLiked] = useState(!!article.liked)
  const [likeCount, setLikeCount] = useState(article.like_count ?? 0)

  useEffect(() => {
    setLiked(!!article.liked)
    setLikeCount(article.like_count ?? 0)
  }, [article.liked, article.like_count])

  function toggleLike() {
    if (!signedIn) {
      requireLogin()
      return
    }
    if (busy) return
    void act(async () => {
      const result = await api<ArticleLikeResult>(
        '/articles/' + encodeURIComponent(article.slug) + '/like',
        liked ? 'DELETE' : 'POST',
      )
      setLiked(result.liked)
      setLikeCount(result.like_count)
    })
  }

  const cover =
    article.cover_url && article.cover_url !== 'api'
      ? imageSource(article.cover_url, session)
      : undefined

  return (
    <Card open={onOpen}>
      <View style={[s.row, { flexWrap: 'wrap' }]}>
        {!!article.pinned && <Label>置顶</Label>}
        {!!article.source_url && <Label>转载</Label>}
        {article.status === 'login_required' && <Label>仅登录可见</Label>}
        {article.status === 'private' && <Label>未发布</Label>}
      </View>
      <Text style={{ color: c.text, fontSize: 19, fontWeight: '700', lineHeight: 27 }}>
        {article.title}
      </Text>
      <Label>
        {formatDate(articleDate(article))} · {article.category?.name || '未分类'} ·{' '}
        {article.view_count} 次阅读
      </Label>
      <Label>{article.excerpt || '暂无摘要'}</Label>
      {article.tags.length > 0 && (
        <View style={[s.row, { flexWrap: 'wrap' }]}>
          {article.tags.map((tag) => (
            <Pressable
              key={tag.id}
              onPress={(event) => {
                event.stopPropagation()
                onTag?.(tag.name)
              }}
              style={{ paddingVertical: 4 }}
            >
              <Text style={{ color: c.primary, fontSize: 13 }}>#{tag.name}</Text>
            </Pressable>
          ))}
        </View>
      )}
      {cover ? (
        <Image
          source={cover}
          style={{ width: '100%', height: 160, borderRadius: 14 }}
          resizeMode="cover"
          accessibilityLabel={article.title}
        />
      ) : null}
      {article.status !== 'private' && (
        <Pressable
          disabled={busy}
          onPress={(event) => {
            event.stopPropagation()
            toggleLike()
          }}
          style={{ alignSelf: 'flex-start' }}
        >
          <Text
            style={{
              color: liked ? c.notification : c.text,
              opacity: liked ? 1 : 0.7,
              fontSize: 13,
            }}
          >
            {liked ? '已赞' : '点赞'} {likeCount}
          </Text>
        </Pressable>
      )}
    </Card>
  )
}

type MomentCardProps = { moment: FeedMomentRecord; onOpen: () => void }

function MomentCard({ moment, onOpen }: MomentCardProps) {
  const { colors: c } = useTheme()
  const { api, act, busy, session, signedIn, requireLogin } = useService()
  const [liked, setLiked] = useState(!!moment.liked)
  const [likeCount, setLikeCount] = useState(moment.like_count ?? 0)
  const doc = useMemo(() => parseMarkdown(moment.content), [moment.content])

  useEffect(() => {
    setLiked(!!moment.liked)
    setLikeCount(moment.like_count ?? 0)
  }, [moment.liked, moment.like_count])

  function toggleLike() {
    if (!signedIn) {
      requireLogin()
      return
    }
    if (busy) return
    void act(async () => {
      const result = await api<{ like_count: number; liked: boolean }>(
        '/moments/' + encodeURIComponent(moment.id) + '/like',
        liked ? 'DELETE' : 'POST',
      )
      setLiked(result.liked)
      setLikeCount(result.like_count)
    })
  }

  const authorName = moment.user?.username || 'Sakurakugu'
  const initial = authorName.trim().slice(0, 1) || '栖'

  return (
    <Card open={onOpen}>
      <View style={s.row}>
        <View
          style={{
            width: 36,
            height: 36,
            borderRadius: 18,
            backgroundColor: c.border,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Text style={{ color: c.text, fontSize: 16 }}>{initial}</Text>
        </View>
        <View style={{ flex: 1 }}>
          <Text style={{ color: c.text, fontSize: 15, fontWeight: '600' }}>{authorName}</Text>
          <Label>
            {formatDate(moment.published_at)}
            {moment.location ? ' · ' + moment.location : ''}
          </Label>
        </View>
      </View>
      <View style={[s.row, { flexWrap: 'wrap' }]}>
        {!!moment.pinned && <Label>置顶</Label>}
        {moment.visibility === 'login_required' && <Label>仅登录可见</Label>}
      </View>
      <MarkdownView
        doc={doc}
        session={session}
        onLink={(url) => {
          if (/^https?:\/\//i.test(url)) void Linking.openURL(url).catch(() => undefined)
        }}
      />
      {moment.images.length > 0 && (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {moment.images.slice(0, 6).map((image) => {
            const imgSource = imageSource(
              image.thumbnail_url || image.preview_url || image.url,
              session,
            )
            if (!imgSource) return null
            return (
              <Image
                key={image.id}
                source={imgSource}
                style={{
                  width: '31%',
                  height: 92,
                  borderRadius: 10,
                  backgroundColor: c.border,
                }}
                resizeMode="cover"
                accessibilityLabel={image.original_name}
              />
            )
          })}
        </View>
      )}
      <View style={[s.row, { flexWrap: 'wrap' }]}>
        <Pressable
          disabled={busy}
          onPress={(event) => {
            event.stopPropagation()
            toggleLike()
          }}
        >
          <Text
            style={{
              color: liked ? c.notification : c.text,
              opacity: liked ? 1 : 0.7,
              fontSize: 13,
            }}
          >
            {liked ? '已赞' : '点赞'} {likeCount}
          </Text>
        </Pressable>
        <Label>{moment.view_count} 次浏览</Label>
        <Label>{moment.images.length > 0 ? moment.images.length + ' 张图片' : '查看详情'}</Label>
      </View>
    </Card>
  )
}