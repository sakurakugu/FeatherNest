import React, { useEffect, useRef, useState } from 'react'
import { Alert, Pressable, Text, View } from 'react-native'
import { useTheme } from '@react-navigation/native'
import { Button, Field, styles as s } from './ui'
import { SearchFilterRow, SearchInput } from './searchFilter'
import { Choices, Label, Page, Pager, confirm, useData } from './parts'
import { MediaEditor } from './media/MediaEditor'
import { MediaImport } from './media/MediaImport'
import { MediaSources } from './media/MediaSourcesPage'
import {
  MEDIA_TYPE_LABEL,
  MEDIA_TYPE_OPTIONS,
  mediaStatusLabel,
  mediaStatusOptions,
  MediaImage,
  MediaImagePreview,
  formatDateTime,
  RatingBadge,
  recordCoverUri,
  recordPreviewUri,
} from './media/shared'
import type {
  MediaFilterStat,
  MediaListResponse,
  MediaRecord,
  MediaSortField,
  MediaStatus,
  MediaType,
} from '../../../packages/modules/文娱/src/types'

export { MediaSources }

const PAGE_SIZE = 24

export type MediaManageProps = {
  /** 点击「数据源配置」时交给外层导航打开；未传入时在组件内部展示配置页。 */
  onOpenSources?: () => void
  /** 想做、在做的作品合计更新时回调，与云端侧栏角标的口径一致。 */
  onCountChange?: (count: number) => void
}

type StatsData = {
  types: MediaFilterStat[]
  trashTotal: number
  publicTotal: number
  focusCount: number
}

type OptionsData = {
  genres: MediaFilterStat[]
  tags: MediaFilterStat[]
  personalTags: MediaFilterStat[]
  allGenres: MediaFilterStat[]
  allTags: MediaFilterStat[]
  allPersonalTags: MediaFilterStat[]
}

/** 作品推荐管理：分类、状态与标签筛选，新增编辑、回收站、封面与外部导入。 */
export function MediaManage({ onOpenSources, onCountChange }: MediaManageProps = {}) {
  const { colors: c } = useTheme()
  const [page, setPage] = useState(1)
  const [keywordInput, setKeywordInput] = useState('')
  const [keyword, setKeyword] = useState('')
  const [mediaType, setMediaType] = useState<MediaType | ''>('')
  const [status, setStatus] = useState<MediaStatus | ''>('')
  const [genre, setGenre] = useState('')
  const [tag, setTag] = useState('')
  const [personalTag, setPersonalTag] = useState('')
  const [sortBy, setSortBy] = useState<MediaSortField | ''>('')
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc')
  const [trash, setTrash] = useState(false)
  const [editor, setEditor] = useState<{ record: MediaRecord | null } | null>(null)
  const [importing, setImporting] = useState(false)
  const [preview, setPreview] = useState<string | null>(null)
  const [inlineSources, setInlineSources] = useState(false)

  const params = [
    'page=' + page,
    'page_size=' + PAGE_SIZE,
    'is_deleted=' + (trash ? 'true' : 'false'),
  ]
  if (keyword) params.push('keyword=' + encodeURIComponent(keyword))
  if (mediaType) params.push('media_type=' + encodeURIComponent(mediaType))
  if (status) params.push('status=' + encodeURIComponent(status))
  if (genre) params.push('genre=' + encodeURIComponent(genre))
  if (tag) params.push('tag=' + encodeURIComponent(tag))
  if (personalTag) params.push('personal_tag=' + encodeURIComponent(personalTag))
  if (sortBy) {
    params.push('sort_by=' + sortBy)
    params.push('sort_order=' + sortOrder)
  }
  const listPath = '/media?' + params.join('&')

  const listSource = useData((api) => api<MediaListResponse>(listPath), listPath)
  const statsSource = useData(async (api) => {
    const [types, trashData, publicData, plannedData, doingData] = await Promise.all([
      api<MediaFilterStat[]>('/media/types'),
      api<MediaListResponse>('/media?page=1&page_size=1&is_deleted=true'),
      api<MediaListResponse>('/media/public?page=1&page_size=1'),
      api<MediaListResponse>('/media?page=1&page_size=1&status=planned'),
      api<MediaListResponse>('/media?page=1&page_size=1&status=doing'),
    ])
    return {
      types,
      trashTotal: trashData.total,
      publicTotal: publicData.total,
      focusCount: plannedData.total + doingData.total,
    } satisfies StatsData
  }, 'media-stats')

  const optionsQuery = mediaType ? '?media_type=' + encodeURIComponent(mediaType) : ''
  const optionsSource = useData(async (api) => {
    const [genres, tags, personalTags, allGenres, allTags, allPersonalTags] = await Promise.all([
      api<MediaFilterStat[]>('/media/genres' + optionsQuery),
      api<MediaFilterStat[]>('/media/tags' + optionsQuery),
      api<MediaFilterStat[]>('/media/personal-tags' + optionsQuery),
      api<MediaFilterStat[]>('/media/genres'),
      api<MediaFilterStat[]>('/media/tags'),
      api<MediaFilterStat[]>('/media/personal-tags'),
    ])
    return { genres, tags, personalTags, allGenres, allTags, allPersonalTags } satisfies OptionsData
  }, 'media-options:' + mediaType)

  const { data, loading, error, api, act, busy } = listSource
  const stats = statsSource.data
  const options = optionsSource.data

  const countCallback = useRef(onCountChange)
  countCallback.current = onCountChange
  useEffect(() => {
    if (statsSource.data) countCallback.current?.(statsSource.data.focusCount)
  }, [statsSource.data])

  useEffect(() => {
    if (!data) return
    const last = Math.max(1, data.pages)
    if (page > last) setPage(last)
  }, [data, page])

  function reloadAll() {
    listSource.reload()
    statsSource.reload()
    optionsSource.reload()
  }

  function applyKeyword() {
    setKeyword(keywordInput.trim())
    setPage(1)
  }

  function clearKeyword() {
    setKeywordInput('')
    setKeyword('')
    setPage(1)
  }

  function changeMediaType(value: string) {
    if (value === mediaType) return
    setMediaType(value as MediaType | '')
    setGenre('')
    setTag('')
    setPersonalTag('')
    setPage(1)
  }

  function changeStatus(value: string) {
    setStatus(value as MediaStatus | '')
    setPage(1)
  }

  function chooseOptional(current: string, value: string) {
    return current === value ? '' : value
  }

  function chooseSort(value: string) {
    if (!value) {
      setSortBy('')
      setSortOrder('desc')
      setPage(1)
      return
    }
    const field = value as MediaSortField
    if (sortBy === field) {
      if (sortOrder === 'asc') {
        setSortOrder('desc')
      } else {
        setSortBy('')
        setSortOrder('desc')
      }
    } else {
      setSortBy(field)
      setSortOrder('asc')
    }
    setPage(1)
  }

  function clearFilters() {
    setStatus('')
    setGenre('')
    setTag('')
    setPersonalTag('')
    setSortBy('')
    setSortOrder('desc')
    setPage(1)
  }

  function toggleTrash() {
    setTrash((value) => !value)
    setPage(1)
    setMediaType('')
    setStatus('')
    setGenre('')
    setTag('')
    setPersonalTag('')
    setSortBy('')
    setSortOrder('desc')
    setKeywordInput('')
    setKeyword('')
  }

  function openSources() {
    if (onOpenSources) onOpenSources()
    else setInlineSources(true)
  }

  function toggleVisible(record: MediaRecord) {
    const target = !record.is_visible
    void act(async () => {
      await api('/media/' + encodeURIComponent(record.id), 'PATCH', { is_visible: target })
      Alert.alert(target ? '作品已设为公开' : '作品已设为不公开')
      reloadAll()
    })
  }

  function removeRecord(record: MediaRecord, permanent: boolean) {
    const title = record.title || '未命名作品'
    confirm(
      permanent ? '彻底删除作品' : '移入回收站',
      permanent
        ? '确认永久删除「' + title + '」？此操作不可恢复。'
        : '确认删除「' + title + '」？作品会移入回收站，30 天内可恢复。',
      () => {
        void act(async () => {
          await api(
            '/media/' + encodeURIComponent(record.id) + '?permanent=' + (permanent ? 'true' : 'false'),
            'DELETE',
          )
          Alert.alert(permanent ? '作品已永久删除' : '作品已移入回收站')
          reloadAll()
        })
      },
    )
  }

  function restoreRecord(record: MediaRecord) {
    void act(async () => {
      await api('/media/' + encodeURIComponent(record.id) + '/restore', 'POST')
      Alert.alert('作品已恢复')
      reloadAll()
    })
  }

  if (inlineSources) {
    return <MediaSources onBack={() => setInlineSources(false)} />
  }

  const typeStats = stats?.types ?? []
  const allCount = typeStats.reduce((sum, item) => sum + item.count, 0)
  const trashTotal = stats?.trashTotal ?? 0
  const publicTotal = stats?.publicTotal ?? 0

  const typeItems: string[][] = [['', '全部 ' + allCount]]
  for (const option of MEDIA_TYPE_OPTIONS) {
    const count = typeStats.find((item) => item.name === option.value)?.count ?? 0
    if (count > 0) typeItems.push([option.value, option.label + ' ' + count])
  }

  const filterCount =
    Number(Boolean(trash)) +
    Number(Boolean(mediaType)) +
    Number(Boolean(status)) +
    Number(Boolean(genre)) +
    Number(Boolean(tag)) +
    Number(Boolean(personalTag)) +
    Number(Boolean(sortBy))

  const sortOptions: string[][] = [
    ['updated_at', '最近编辑'],
    [trash ? 'deleted_at' : 'created_at', trash ? '删除时间' : '创建时间'],
    ['title', '名称'],
    ['media_type', '主分类'],
    ['status', '状态'],
    ['rating', '评分'],
    ['creator', '创作者'],
    ['genres', '外部分类'],
    ['tags', '外部标签'],
    ['personal_tags', '个人标签'],
    ['is_visible', '公开'],
    ['release_date', '发行日期'],
  ]

  const headerStats = trash
    ? '共 ' + trashTotal + ' 条回收站作品 · 删除后保留 30 天'
    : '共 ' + (stats ? allCount : (data?.total ?? 0)) + ' 部作品 · ' + publicTotal + ' 部公开展示'

  const emptyText = trash
    ? '回收站暂无作品'
    : keyword || filterCount > 0
      ? '暂无符合条件的作品'
      : '还没有作品，点上方「新增作品」开始记录'

  const pageSource = {
    loading: loading || statsSource.loading || optionsSource.loading,
    error,
    reload: reloadAll,
  }

  function renderItem(record: MediaRecord) {
    const title = record.title || '未命名作品'
    const cover = recordCoverUri(record)
    const tagsLine = [
      record.genres.length ? '分类：' + record.genres.slice(0, 4).join('、') : '',
      record.tags.length ? '标签：' + record.tags.slice(0, 4).join('、') : '',
      record.personal_tags?.length
        ? '个人标签：' + record.personal_tags.slice(0, 4).join('、')
        : '',
    ]
      .filter(Boolean)
      .join(' · ')
    return (
      <View
        key={record.id}
        style={[s.card, { backgroundColor: c.card, padding: 14, gap: 8 }]}
      >
        <View style={[s.row, { alignItems: 'flex-start' }]}>
          {cover ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={'查看封面：' + title}
              onPress={() => setPreview(recordPreviewUri(record))}
            >
              <MediaImage uri={cover} style={{ width: 72, height: 100, borderRadius: 12 }} />
            </Pressable>
          ) : (
            <View
              style={{
                width: 72,
                height: 100,
                borderRadius: 12,
                backgroundColor: c.background,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Text style={{ color: c.text, opacity: 0.35, fontSize: 26 }}>📖</Text>
            </View>
          )}
          <View style={{ flex: 1, gap: 3 }}>
            <Pressable
              accessibilityRole={trash ? undefined : 'button'}
              disabled={trash}
              onPress={() => setEditor({ record })}
            >
              <Text style={{ color: c.text, fontSize: 17, fontWeight: '600' }}>{title}</Text>
              {!!record.original_title && (
                <Text style={{ color: c.text, opacity: 0.62, fontSize: 13 }}>
                  {record.original_title}
                </Text>
              )}
            </Pressable>
            <Text style={[s.small, { color: c.text }]}>
              {MEDIA_TYPE_LABEL[record.media_type] || record.media_type} ·{' '}
              {mediaStatusLabel(record.media_type, record.status)} ·{' '}
              {record.is_visible ? '公开' : '隐藏'}
            </Text>
            <RatingBadge rating={record.rating} />
            {!!record.creator && (
              <Text style={[s.small, { color: c.text }]}>
                {'创作者：' + record.creator}
              </Text>
            )}
          </View>
        </View>
        {!!tagsLine && (
          <Text style={[s.small, { color: c.text }]} numberOfLines={2}>
            {tagsLine}
          </Text>
        )}
        {!!record.summary && (
          <Text style={{ color: c.text, opacity: 0.86 }} numberOfLines={2}>
            {record.summary}
          </Text>
        )}
        <Text style={[s.small, { color: c.text, opacity: 0.65 }]}>
          {trash
            ? '删除于 ' + formatDateTime(record.deleted_at)
            : '更新于 ' + formatDateTime(record.updated_at)}
        </Text>
        <View style={[s.row, { flexWrap: 'wrap', justifyContent: 'space-between' }]}>
          {trash ? (
            <>
              <View style={{ flexGrow: 1, flexBasis: 100 }}>
                <Button
                  plain
                  label="恢复"
                  disabled={busy}
                  onPress={() => restoreRecord(record)}
                />
              </View>
              <View style={{ flexGrow: 1, flexBasis: 100 }}>
                <Button
                  plain
                  label="彻底删除"
                  disabled={busy}
                  onPress={() => removeRecord(record, true)}
                />
              </View>
            </>
          ) : (
            <>
              <View style={{ flexGrow: 1, flexBasis: 90 }}>
                <Button
                  plain
                  label="编辑"
                  disabled={busy}
                  onPress={() => setEditor({ record })}
                />
              </View>
              <View style={{ flexGrow: 1, flexBasis: 110 }}>
                <Button
                  plain
                  label={record.is_visible ? '设为不公开' : '设为公开'}
                  disabled={busy}
                  onPress={() => toggleVisible(record)}
                />
              </View>
              <View style={{ flexGrow: 1, flexBasis: 90 }}>
                <Button
                  plain
                  label="删除"
                  disabled={busy}
                  onPress={() => removeRecord(record, false)}
                />
              </View>
            </>
          )}
        </View>
      </View>
    )
  }

  return (
    <View style={{ flex: 1, backgroundColor: c.background }}>
      <Page source={pageSource}>
        <SearchFilterRow
          filter={{
            count: filterCount,
            children: (
              <>
                <Label bold>列表范围</Label>
                <Choices
                  items={[
                    ['active', '作品列表'],
                    ['trash', '回收站（' + trashTotal + '）'],
                  ]}
                  value={trash ? 'trash' : 'active'}
                  onChange={(value) => {
                    if ((value === 'trash') !== trash) toggleTrash()
                  }}
                />
                <Label bold>作品类型</Label>
                <Choices items={typeItems} value={mediaType} onChange={changeMediaType} />
                <Label bold>状态</Label>
                <Choices
                  items={[['', '全部'], ...mediaStatusOptions(mediaType)]}
                  value={status}
                  onChange={changeStatus}
                />
                {options && options.genres.length > 0 && (
                  <>
                    <Label bold>外部分类</Label>
                    <Choices
                      items={[
                        ['', '全部'],
                        ...options.genres.map((item) => [
                          item.name,
                          item.name + '（' + item.count + '）',
                        ]),
                      ]}
                      value={genre}
                      onChange={(value) => {
                        setGenre(chooseOptional(genre, value))
                        setPage(1)
                      }}
                    />
                  </>
                )}
                {options && options.tags.length > 0 && (
                  <>
                    <Label bold>外部标签</Label>
                    <Choices
                      items={[
                        ['', '全部'],
                        ...options.tags.map((item) => [
                          item.name,
                          item.name + '（' + item.count + '）',
                        ]),
                      ]}
                      value={tag}
                      onChange={(value) => {
                        setTag(chooseOptional(tag, value))
                        setPage(1)
                      }}
                    />
                  </>
                )}
                {options && options.personalTags.length > 0 && (
                  <>
                    <Label bold>个人标签</Label>
                    <Choices
                      items={[
                        ['', '全部'],
                        ...options.personalTags.map((item) => [
                          item.name,
                          item.name + '（' + item.count + '）',
                        ]),
                      ]}
                      value={personalTag}
                      onChange={(value) => {
                        setPersonalTag(chooseOptional(personalTag, value))
                        setPage(1)
                      }}
                    />
                  </>
                )}
                <Label bold>排序</Label>
                <Choices items={sortOptions} value={sortBy} onChange={chooseSort} />
                {!!sortBy && (
                  <Choices
                    items={[
                      ['asc', '升序'],
                      ['desc', '降序'],
                    ]}
                    value={sortOrder}
                    onChange={(value) => {
                      setSortOrder(value as 'asc' | 'desc')
                      setPage(1)
                    }}
                  />
                )}
                {!!sortBy && (
                  <Button
                    plain
                    label="清除排序"
                    onPress={() => {
                      setSortBy('')
                      setSortOrder('desc')
                      setPage(1)
                    }}
                  />
                )}
                <Label>
                  {filterCount > 0 ? '已选 ' + filterCount + ' 个条件' : '未设置筛选条件'}
                </Label>
                {filterCount > 0 && <Button plain label="清除筛选" onPress={clearFilters} />}
              </>
            ),
          }}
        >
          <SearchInput
              value={keywordInput}
              placeholder="搜索名称、原名、作者或简介"
              maxLength={200}
              onChangeText={setKeywordInput}
            
            onSubmit={applyKeyword}
            disabled={busy}
          />
        </SearchFilterRow>
        {(!!keywordInput || !!keyword) && (
          <Button plain label="清除搜索" onPress={clearKeyword} />
        )}
        {trash && <Text style={[s.heading, { color: c.text }]}>回收站</Text>}
        <Label>{headerStats}</Label>
        {!!statsSource.error && <Label>{'统计读取失败：' + statsSource.error}</Label>}
        {!!optionsSource.error && (
          <Label>{'筛选选项读取失败：' + optionsSource.error}</Label>
        )}
        {!!error && <Button plain label="重试读取作品" onPress={reloadAll} />}

        {!trash && (
          <>
            <Button
              label="新增作品"
              disabled={busy}
              onPress={() => setEditor({ record: null })}
            />
            <View style={s.row}>
              <View style={{ flex: 1 }}>
                <Button plain label="数据源配置" onPress={openSources} />
              </View>
              <View style={{ flex: 1 }}>
                <Button
                  plain
                  label="导入外部作品"
                  disabled={busy}
                  onPress={() => setImporting(true)}
                />
              </View>
            </View>
          </>
        )}

        {loading && <Label>正在读取作品…</Label>}
        {!loading && !error && data && data.items.length === 0 && (
          <Label>{emptyText}</Label>
        )}

        {data?.items.map(renderItem)}

        {data && data.items.length > 0 && (
          <>
            <Pager page={page} total={data.pages} set={setPage} />
            <Label>
              {'第 ' + page + ' / ' + Math.max(1, data.pages) + ' 页 · 共 ' + data.total + ' 条'}
            </Label>
          </>
        )}
      </Page>

      {editor && (
        <MediaEditor
          key={editor.record ? editor.record.id : 'new'}
          record={editor.record}
          onClose={() => setEditor(null)}
          onSaved={reloadAll}
        />
      )}

      {importing && (
        <MediaImport
          onClose={() => setImporting(false)}
          onImported={reloadAll}
        />
      )}

      <MediaImagePreview uri={preview} close={() => setPreview(null)} />
    </View>
  )
}
