// 公开博客入口：信息流、归档、公告、文章与动态详情由组件内部 state 管理。
import React, { useCallback, useEffect, useState } from 'react'
import { BackHandler } from 'react-native'
import { useData } from '../parts'
import type { CategoryRecord } from '../../../../packages/modules/文章/src/types'
import type { AnnouncementRecord, PublicSettings } from '../../../../packages/domain/src/system/types'
import { FeedView } from './feed'
import { ArchiveView } from './archive'
import { AnnouncementsView } from './announcements'
import { ArticleDetail } from './article'
import { MomentDetail } from './moment'
import type { CommentVisibilityMode, FeedFilters } from './helpers'
import { setSiteAuthor } from '../siteProfile'

type BlogRoute =
  | { name: 'feed' }
  | { name: 'archive' }
  | { name: 'announcements' }
  | { name: 'article'; slug: string }
  | { name: 'moment'; id: string }

const INITIAL_FILTERS: FeedFilters = {
  search: '',
  category: null,
  sort: 'comprehensive',
  feedType: 'all',
}

export function Blog() {
  const [stack, setStack] = useState<BlogRoute[]>([{ name: 'feed' }])
  const [filters, setFilters] = useState<FeedFilters>(INITIAL_FILTERS)
  const [queryInput, setQueryInput] = useState('')
  const [searchMode, setSearchMode] = useState<'feed' | 'global'>('feed')
  const view = stack[stack.length - 1]

  const categories = useData(
    (api) => api<CategoryRecord[]>('/categories'),
    'blog:categories',
  )
  const announcements = useData(
    (api) => api<AnnouncementRecord[]>('/announcements/public?limit=50'),
    'blog:announcements',
  )
  const settings = useData(
    (api) => api<PublicSettings>('/system/public-settings'),
    'blog:settings',
  )
  const siteAuthor = settings.data?.site_author
  // 主页设置刷新后同步站点作者名，评论区等组件随之更新。
  useEffect(() => {
    if (siteAuthor) setSiteAuthor(siteAuthor)
  }, [siteAuthor])

  const push = useCallback((route: BlogRoute) => {
    setStack((prev) => [...prev, route])
  }, [])
  const back = useCallback(() => {
    setStack((prev) => {
      if (prev.length > 1) return prev.slice(0, -1)
      if (prev[0]?.name !== 'feed') return [{ name: 'feed' }]
      return prev
    })
  }, [])

  // 详情或二级页面时，用系统返回键回到上一层。
  const isRoot = stack.length === 1 && stack[0].name === 'feed'
  useEffect(() => {
    if (isRoot) return
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      back()
      return true
    })
    return () => subscription.remove()
  }, [isRoot, back])

  const changeFilters = useCallback((patch: Partial<FeedFilters>) => {
    setFilters((prev) => ({ ...prev, ...patch }))
  }, [])

  function submitSearch() {
    setFilters((prev) => ({ ...prev, search: queryInput.trim() }))
  }

  function clearFilters() {
    setQueryInput('')
    setFilters((prev) => ({ ...prev, search: '', category: null, sort: 'comprehensive' }))
  }

  // 标签点击回到信息流搜索。
  function searchTag(name: string) {
    setSearchMode('feed')
    setQueryInput(name)
    setFilters((prev) => ({
      ...prev,
      search: name,
      category: null,
      sort: 'comprehensive',
      feedType: prev.feedType === 'moment' ? 'article' : prev.feedType,
    }))
    setStack([{ name: 'feed' }])
  }

  const openArticle = useCallback((slug: string) => push({ name: 'article', slug }), [push])
  const openMoment = useCallback((id: string) => push({ name: 'moment', id }), [push])

  let commentVisibility: CommentVisibilityMode | null = null
  if (settings.data) {
    commentVisibility = settings.data.comments_hidden
      ? 'hidden'
      : settings.data.comments_enabled === false
        ? 'closed'
        : 'enabled'
  }

  if (view.name === 'article') {
    return (
      <ArticleDetail
        key={view.slug}
        slug={view.slug}
        onBack={back}
        onArticle={openArticle}
        onTag={searchTag}
        commentVisibility={commentVisibility}
      />
    )
  }
  if (view.name === 'moment') {
    return (
      <MomentDetail
        key={view.id}
        id={view.id}
        onBack={back}
        commentVisibility={commentVisibility}
      />
    )
  }
  if (view.name === 'archive') {
    return <ArchiveView onBack={back} onArticle={openArticle} />
  }
  if (view.name === 'announcements') {
    return (
      <AnnouncementsView
        items={announcements.data ?? []}
        source={announcements}
        onBack={back}
        initialSearch={filters.search}
      />
    )
  }
  return (
    <FeedView
      key={[filters.feedType, filters.search, filters.category ?? '', filters.sort].join('|')}
      filters={filters}
      queryInput={queryInput}
      onQueryInput={setQueryInput}
      onSubmitSearch={submitSearch}
      onChange={changeFilters}
      onClearFilters={clearFilters}
      onTag={searchTag}
      onArticle={openArticle}
      onMoment={openMoment}
      onArchive={() => push({ name: 'archive' })}
      onAnnouncements={() => push({ name: 'announcements' })}
      searchMode={searchMode}
      onSearchModeChange={setSearchMode}
      categories={categories.data ?? []}
      categoriesError={categories.error || undefined}
      announcements={announcements.data ?? []}
      announcementSource={announcements}
    />
  )
}

export { ArticleDetail } from './article'
export { MomentDetail } from './moment'
export { CommentsPanel } from './comments'
export { MarkdownView, parseMarkdown } from './markdown'
export { ArchiveView } from './archive'
export { AnnouncementsView, AnnouncementCarousel } from './announcements'
export { FeedView } from './feed'
export type { ArticleDetailProps } from './article'
export type { MomentDetailProps } from './moment'
export type { CommentsPanelProps } from './comments'
export type { ArchiveViewProps } from './archive'
export type { FeedViewProps } from './feed'
export type { AnnouncementCarouselProps, AnnouncementsViewProps } from './announcements'