import React, { useState } from 'react'
import { Alert, Text, View } from 'react-native'
import { useTheme } from '@react-navigation/native'
import { Card, Choices, Label, Page, Pager, Sheet, confirm, useData, useService } from './parts'
import { Button, Field, styles as s } from './ui'
import { SearchFilterRow, SearchInput } from './searchFilter'
import type { ArticleRecord } from '../../../packages/modules/文章/src/types'
import {
  BLOG_SORT_OPTIONS,
  BLOG_STATE_TABS,
  BLOG_VISIBILITY_TABS,
  articleDisplayTitle,
  blogCanPublish,
  blogListPath,
  blogPublishLabel,
  blogStatusLabel,
  errorMessage,
  formatDateTime,
  formatWordCount,
  loadBlogStats,
  type BlogManageItem,
  type BlogManageResponse,
  type BlogManageSortField,
  type BlogManageState,
  type BlogVisibility,
} from './articles/common'
import { ArticlePreview } from './articles/ArticlePreview'
import { ArticleEditor } from './articles/ArticleEditor'

/** 博客管理：按状态 / 可见性 / 封面筛选，发布、撤下、切换可见性与预览。 */
export function BlogManage() {
  const { colors: c } = useTheme()
  const { api, act, busy, session } = useService()
  const [page, setPage] = useState(1)
  const [searchInput, setSearchInput] = useState('')
  const [search, setSearch] = useState('')
  const [state, setState] = useState<BlogManageState>('all')
  const [visibility, setVisibility] = useState<'' | BlogVisibility | 'none'>('')
  const [cover, setCover] = useState<'' | 'has' | 'none'>('')
  const [sortBy, setSortBy] = useState<'' | BlogManageSortField>('')
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc')
  const [nav, setNav] = useState<'status' | 'visibility'>('status')
  const [visChoice, setVisChoice] = useState<Record<string, BlogVisibility>>({})
  const [preview, setPreview] = useState<{
    item: BlogManageItem
    version: 'draft' | 'snapshot'
  } | null>(null)
  const [previewDraft, setPreviewDraft] = useState<ArticleRecord | null>(null)
  const [previewSnapshot, setPreviewSnapshot] = useState<ArticleRecord | null>(null)
  const [previewLoading, setPreviewLoading] = useState(false)
  const [editor, setEditor] = useState<{ id?: string } | null>(null)

  const listPath = blogListPath({
    page,
    state,
    search,
    visibility,
    cover,
    sortBy,
    sortOrder,
  })
  const list = useData((api) => api<BlogManageResponse>(listPath), listPath)
  const stats = useData((api) => loadBlogStats(api), 'blog-manage:stats')
  const items = list.data?.items ?? []
  const filterCount =
    (state !== 'all' ? 1 : 0) +
    (visibility ? 1 : 0) +
    (cover ? 1 : 0) +
    (sortBy ? 1 : 0)
  const previewContent = preview
    ? preview.version === 'draft'
      ? previewDraft
      : previewSnapshot
    : null

  function resetPaging() {
    setPage(1)
  }

  function reloadBoth() {
    list.reload()
    stats.reload()
  }

  function applySearch() {
    setSearch(searchInput.trim())
    resetPaging()
  }

  function clearFilters() {
    setState('all')
    setVisibility('')
    setCover('')
    setSortBy('')
    setSortOrder('desc')
    resetPaging()
  }

  function effectiveVisibility(item: BlogManageItem): BlogVisibility {
    return visChoice[item.id] ?? item.publication?.visibility ?? 'public'
  }

  function publish(item: BlogManageItem) {
    const value = effectiveVisibility(item)
    confirm(
      blogPublishLabel(item) + '？',
      articleDisplayTitle(item.title) + '\n可见性：' + (value === 'public' ? '公开' : '登录可见'),
      () =>
        void act(async () => {
          try {
            await api('/articles/blog/' + item.id + '/publish', 'POST', {
              expected_revision: item.revision,
              visibility: value,
            })
            setVisChoice((current) => {
              const next = { ...current }
              delete next[item.id]
              return next
            })
          } finally {
            reloadBoth()
          }
        }),
    )
  }

  function withdraw(item: BlogManageItem) {
    confirm(
      '撤下博客？',
      articleDisplayTitle(item.publication?.title || item.title) + '\n撤下后读者将无法访问已发布的版本。',
      () =>
        void act(async () => {
          try {
            await api('/articles/blog/' + item.id + '/withdraw', 'POST')
          } finally {
            reloadBoth()
          }
        }),
    )
  }

  function changeVisibility(item: BlogManageItem, next: BlogVisibility) {
    if (!item.publication) {
      setVisChoice((current) => ({ ...current, [item.id]: next }))
      return
    }
    if (item.publication.visibility === next) return
    void act(async () => {
      try {
        await api('/articles/blog/' + item.id + '/visibility', 'PATCH', { visibility: next })
      } finally {
        reloadBoth()
      }
    })
  }

  function openPreview(item: BlogManageItem, version: 'draft' | 'snapshot') {
    if (previewLoading) return
    setPreview({ item, version })
    setPreviewDraft(null)
    setPreviewSnapshot(null)
    setPreviewLoading(true)
    void act(async () => {
      try {
        const [draft, snapshot] = await Promise.all([
          api<ArticleRecord>('/articles/my/' + item.id),
          item.publication
            ? api<ArticleRecord>('/articles/blog/' + item.id + '/snapshot')
            : Promise.resolve(null),
        ])
        setPreviewDraft(draft)
        setPreviewSnapshot(snapshot)
      } catch (error) {
        setPreview(null)
        throw error
      } finally {
        setPreviewLoading(false)
      }
    })
  }

  function closePreview() {
    setPreview(null)
    setPreviewDraft(null)
    setPreviewSnapshot(null)
  }

  function renderItem(item: BlogManageItem) {
    const pub = item.publication
    const visibilityValue = effectiveVisibility(item)
    return (
      <Card key={item.id}>
        <Text
          style={{ color: c.text, fontSize: 17, fontWeight: '600' }}
          onPress={() => openPreview(item, pub ? 'snapshot' : 'draft')}
        >
          {articleDisplayTitle(item.title)}
        </Text>
        {pub && pub.title !== item.title ? <Label>发布标题：{pub.title}</Label> : null}
        <Label>
          {blogStatusLabel(item)} · {formatWordCount(item.word_count)}
          {pub && pub.word_count !== item.word_count
            ? '（发布 ' + formatWordCount(pub.word_count) + '）'
            : ''}
        </Label>
        {pub ? (
          <Label>
            第 {pub.version} 版 · 阅读 {pub.view_count} · 点赞 {pub.like_count} ·{' '}
            {formatDateTime(pub.updated_at)} 更新
          </Label>
        ) : null}
        <Label>可见性</Label>
        <Choices
          items={[
            ['public', '公开'],
            ['login_required', '登录可见'],
          ]}
          value={visibilityValue}
          onChange={(value) => changeVisibility(item, value as BlogVisibility)}
        />
        {!pub ? <Label>未发布，选定可见性后点“发布”生效。</Label> : null}
        <View style={[s.row, { flexWrap: 'wrap', justifyContent: 'space-between' }]}>
          <Button
            plain
            label="预览"
            onPress={() => openPreview(item, pub?.is_published ? 'snapshot' : 'draft')}
          />
          <Button plain label="编辑" onPress={() => setEditor({ id: item.id })} />
          <Button
            compact
            outline
            disabled={busy || !blogCanPublish(item)}
            label={blogPublishLabel(item)}
            onPress={() => publish(item)}
          />
          {pub?.is_published ? (
            <Button plain label="撤下" onPress={() => withdraw(item)} />
          ) : null}
        </View>
      </Card>
    )
  }

  return (
    <Page source={list}>
      <SearchFilterRow
        filter={{
          count: filterCount,
          children: (
            <>
              <Label bold>筛选维度</Label>
              <Choices
                items={[
                  ['status', '状态页签'],
                  ['visibility', '可见性页签'],
                ]}
                value={nav}
                onChange={(value) => setNav(value === 'visibility' ? 'visibility' : 'status')}
              />
              {nav === 'status' ? (
                <Choices
                  items={BLOG_STATE_TABS.map(([value, label]) => [
                    value,
                    label + ' ' + (stats.data?.state[value] ?? 0),
                  ])}
                  value={state}
                  onChange={(value) => {
                    setState(value as BlogManageState)
                    resetPaging()
                  }}
                />
              ) : (
                <Choices
                  items={BLOG_VISIBILITY_TABS.map(([value, label]) => [
                    value,
                    label +
                      ' ' +
                      (stats.data
                        ? value
                          ? stats.data.visibility[value as BlogVisibility | 'none']
                          : stats.data.visibility.all
                        : 0),
                  ])}
                  value={visibility}
                  onChange={(value) => {
                    setVisibility(value as '' | BlogVisibility | 'none')
                    resetPaging()
                  }}
                />
              )}
              <Label bold>封面</Label>
              <Choices
                items={[
                  ['', '全部'],
                  ['has', '有封面'],
                  ['none', '无封面'],
                ]}
                value={cover}
                onChange={(value) => {
                  setCover(value as '' | 'has' | 'none')
                  resetPaging()
                }}
              />
              <Label bold>排序字段</Label>
              <Choices
                items={BLOG_SORT_OPTIONS}
                value={sortBy}
                onChange={(value) => {
                  setSortBy(value as '' | BlogManageSortField)
                  resetPaging()
                }}
              />
              <Label bold>排序方向</Label>
              <Choices
                items={[['desc', '降序'], ['asc', '升序']]}
                value={sortOrder}
                onChange={(value) => {
                  setSortOrder(value === 'asc' ? 'asc' : 'desc')
                  resetPaging()
                }}
              />
              <Label>未选择排序字段时默认按最近编辑时间倒序。</Label>
              {filterCount > 0 && <Button plain label="清除筛选" onPress={clearFilters} />}
            </>
          ),
        }}
      >
        <SearchInput
            placeholder="搜索文章标题，回车确认"
            maxLength={200}
            value={searchInput}
            onChangeText={(value) => {
              setSearchInput(value)
              if (!value) {
                setSearch('')
                resetPaging()
              }
            }}
          
            onSubmit={applySearch}
          />
      </SearchFilterRow>
      <Label>
        共 {stats.data?.state.all ?? list.data?.total ?? 0} 篇文章 ·{' '}
        {stats.data?.state.published ?? 0} 篇已发布
      </Label>
      <View style={[s.row, { flexWrap: 'wrap' }]}>
        <Button label="写文章" onPress={() => setEditor({})} />
        <Button plain label="刷新统计" onPress={reloadBoth} />
      </View>
      {list.loading && !list.data && <Label>正在读取博客列表…</Label>}
      {list.data && list.data.items.length === 0 && (
        <Label>{search || filterCount ? '没有符合条件的文章' : '还没有文章，先写一篇吧'}</Label>
      )}
      {items.map(renderItem)}
      <Pager page={page} total={list.data?.pages ?? 0} set={setPage} />
      {editor && (
        <ArticleEditor
          articleId={editor.id}
          onClose={() => setEditor(null)}
          onSaved={() => {
            setEditor(null)
            reloadBoth()
          }}
        />
      )}
      {preview && (
        <Sheet title="文章预览" busy={false} close={closePreview}>
          <Label bold>{articleDisplayTitle(preview.item.title)}</Label>
          {preview.item.publication ? (
            <Choices
              items={[
                ['draft', '当前文章'],
                ['snapshot', '发布版本'],
              ]}
              value={preview.version}
              onChange={(value) =>
                setPreview((current) =>
                  current
                    ? { ...current, version: value === 'snapshot' ? 'snapshot' : 'draft' }
                    : current,
                )
              }
            />
          ) : null}
          {previewLoading ? <Label>正在读取预览…</Label> : null}
          {!previewLoading && previewContent ? (
            <ArticlePreview article={previewContent} session={session} />
          ) : null}
          {!previewLoading && !previewContent ? (
            <Label>{preview.version === 'snapshot' ? '还没有发布版本' : '暂无内容'}</Label>
          ) : null}
        </Sheet>
      )}
    </Page>
  )
}
