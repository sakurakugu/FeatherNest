import React, { useEffect, useState } from 'react'
import { Alert, NativeModules, Pressable, Text, View } from 'react-native'
import { useTheme } from '@react-navigation/native'
import { Button, Field, styles as s } from './ui'
import { SearchFilterRow, SearchInput } from './searchFilter'
import { Card, Choices, Label, Page, Sheet, confirm, useData } from './parts'
import { AuthImage, ImagePreview, countWords, formatTime, summaryText } from './content/mmShared'
import type {
  MomentDraft,
  MomentImageRecord,
  MomentListResponse,
  MomentSortField,
  MomentVisibility,
  UserMoment,
} from '../../../packages/modules/动态/src/types'

const PAGE_SIZE = 20
const MAX_IMAGES = 20

const SORTS_NORMAL: [MomentSortField, string][] = [
  ['published_at', '发布时间'],
  ['last_edited_at', '最近编辑'],
  ['visibility', '可见范围'],
  ['pinned', '置顶'],
  ['content', '内容长度'],
  ['image_count', '图片数量'],
  ['word_count', '字数'],
  ['view_count', '浏览量'],
  ['like_count', '点赞数'],
]
const SORTS_TRASH: [MomentSortField, string][] = [
  ['deleted_at', '删除时间'],
  ['published_at', '发布时间'],
  ['visibility', '可见范围'],
  ['pinned', '置顶'],
  ['content', '内容长度'],
  ['image_count', '图片数量'],
  ['word_count', '字数'],
  ['view_count', '浏览量'],
  ['like_count', '点赞数'],
]

type Composer = {
  kind: 'draft' | 'published'
  id?: string
  draftId?: string
  stamp?: string
  content: string
  location: string
  pinned: boolean
  visibility: MomentVisibility
  images: MomentImageRecord[]
}

type MoreState = { key: string; page: number; pages: number; items: UserMoment[] }

function listPath(
  page: number,
  trash: boolean,
  contentFilter: string,
  search: string,
  sortBy: string,
  sortOrder: string,
) {
  const parts = [
    'page=' + page,
    'page_size=' + PAGE_SIZE,
    'is_deleted=' + (trash ? 'true' : 'false'),
  ]
  if (search) parts.push('keyword=' + encodeURIComponent(search))
  if (contentFilter === 'images') parts.push('has_images=true')
  if (contentFilter === 'text') parts.push('has_images=false')
  if (sortBy) parts.push('sort_by=' + sortBy, 'sort_order=' + sortOrder)
  return '/moments/my/list?' + parts.join('&')
}

export function Moments() {
  const { colors: c } = useTheme()
  const [view, setView] = useState<'list' | 'cards'>('list')
  const [trash, setTrash] = useState(false)
  const [contentFilter, setContentFilter] = useState('all')
  const [query, setQuery] = useState('')
  const [search, setSearch] = useState('')
  const [sortBy, setSortBy] = useState<MomentSortField | ''>('')
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc')
  const [statsVersion, setStatsVersion] = useState(0)
  const [composer, setComposer] = useState<Composer | null>(null)
  const [preview, setPreview] = useState<string | null>(null)
  const [more, setMore] = useState<MoreState>({ key: '', page: 1, pages: 1, items: [] })
  const [moreLoading, setMoreLoading] = useState(false)

  const queryKey = JSON.stringify([trash, contentFilter, search, sortBy, sortOrder])
  const listSource = useData(
    (api) =>
      api<MomentListResponse<UserMoment>>(
        listPath(1, trash, contentFilter, search, sortBy, sortOrder),
      ),
    queryKey,
  )
  const { data, loading, error, api, act, busy, session, reload } = listSource

  const statsSource = useData(
    async (api) => {
      const [all, withImages, deleted] = await Promise.all([
        api<{ total: number }>('/moments/my/list?page=1&page_size=1&is_deleted=false'),
        api<{ total: number }>('/moments/my/list?page=1&page_size=1&is_deleted=false&has_images=true'),
        api<{ total: number }>('/moments/my/list?page=1&page_size=1&is_deleted=true'),
      ])
      return { all: all.total, images: withImages.total, trash: deleted.total }
    },
    'stats:' + statsVersion,
  )
  const stats = statsSource.data ?? { all: 0, images: 0, trash: 0 }

  useEffect(() => {
    setMore({ key: '', page: 1, pages: 1, items: [] })
  }, [data])

  const moreActive = more.key === queryKey
  const baseItems = data?.items ?? []
  const items = moreActive ? [...baseItems, ...more.items] : baseItems
  const currentPage = moreActive ? more.page : (data?.page ?? 1)
  const totalPages = moreActive ? more.pages : (data?.pages ?? 0)
  const total = data?.total ?? 0
  const hasMore = currentPage < totalPages

  function refreshAll() {
    reload()
    setStatsVersion((v) => v + 1)
  }

  async function loadMore() {
    if (moreLoading || loading || !hasMore) return
    const key = queryKey
    setMoreLoading(true)
    try {
      const result = await api<MomentListResponse<UserMoment>>(
        listPath(currentPage + 1, trash, contentFilter, search, sortBy, sortOrder),
      )
      setMore((prev) => {
        const prevItems = prev.key === key ? prev.items : []
        const known = new Set(prevItems.map((x) => x.id))
        return {
          key,
          page: result.page,
          pages: result.pages,
          items: [...prevItems, ...result.items.filter((x) => !known.has(x.id))],
        }
      })
    } catch (e) {
      void act(async () => {
        throw e
      })
    } finally {
      setMoreLoading(false)
    }
  }

  function switchTrash(next: boolean) {
    if (next === trash) return
    setTrash(next)
    setContentFilter('all')
    setSortBy('')
    setSortOrder('desc')
    setQuery('')
    setSearch('')
  }

  function cycleSort(value: string) {
    const field = value as MomentSortField
    if (sortBy !== field) {
      setSortBy(field)
      setSortOrder('asc')
    } else if (sortOrder === 'asc') {
      setSortOrder('desc')
    } else {
      setSortBy('')
      setSortOrder('desc')
    }
  }

  function togglePin(x: UserMoment) {
    void act(async () => {
      await api<UserMoment>('/moments/' + x.id + '/pinned', 'PATCH', { pinned: !x.pinned })
      refreshAll()
    })
  }

  function removeOrRestore(x: UserMoment) {
    if (trash) {
      confirm('彻底删除这条动态？', '删除后无法恢复。', () => {
        void act(async () => {
          await api('/moments/' + x.id + '?permanent=true', 'DELETE')
          refreshAll()
        })
      })
      return
    }
    confirm('移入回收站？', summaryText(x.content, 50) || '这条动态', () => {
      void act(async () => {
        await api('/moments/' + x.id + '?permanent=false', 'DELETE')
        refreshAll()
      })
    })
  }

  function restoreMoment(x: UserMoment) {
    void act(async () => {
      await api('/moments/' + x.id + '/restore', 'POST')
      refreshAll()
    })
  }

  function openNew() {
    void act(async () => {
      const draft = await api<MomentDraft | null>('/moments/draft')
      setComposer({
        kind: 'draft',
        draftId: draft?.id,
        stamp: draft?.updated_at,
        content: draft?.content ?? '',
        location: draft?.location ?? '',
        pinned: draft?.pinned ?? false,
        visibility: draft?.visibility ?? 'login_required',
        images: draft?.images ?? [],
      })
    })
  }

  function openEdit(x: UserMoment) {
    if (trash) return
    void act(async () => {
      setComposer({
        kind: 'published',
        id: x.id,
        content: x.content,
        location: x.location ?? '',
        pinned: x.pinned,
        visibility: x.visibility,
        images: x.images,
      })
      const images = await api<MomentImageRecord[]>('/moments/' + x.id + '/images')
      setComposer((prev) => (prev && prev.kind === 'published' && prev.id === x.id ? { ...prev, images } : prev))
    })
  }

  function momentPayload(x: Composer) {
    return {
      content: x.content,
      location: x.location.trim() || null,
      pinned: x.pinned,
      visibility: x.visibility,
    }
  }

  async function checkDraftStamp(x: Composer) {
    const remote = await api<MomentDraft | null>('/moments/draft')
    if ((remote?.updated_at ?? undefined) !== x.stamp) {
      throw Error('草稿已在其他设备修改，请先复制内容后重新打开')
    }
  }

  function saveDraft() {
    const x = composer
    if (!x || x.kind !== 'draft') return
    if (!x.content.trim() && x.images.length === 0) {
      Alert.alert('提示', '请先填写动态内容')
      return
    }
    void act(async () => {
      await checkDraftStamp(x)
      const saved = await api<MomentDraft>('/moments/draft', 'PUT', momentPayload(x))
      setComposer((prev) =>
        prev
          ? { ...prev, draftId: saved.id, stamp: saved.updated_at, images: saved.images }
          : prev,
      )
      Alert.alert('草稿已保存')
    })
  }

  function submitMoment() {
    const x = composer
    if (!x) return
    if (x.content.length > 1000) {
      Alert.alert('提示', '内容超过 1000 字限制')
      return
    }
    if (!x.content.trim() && x.images.length === 0) {
      Alert.alert('提示', '内容不能为空')
      return
    }
    confirm(
      x.visibility === 'public' ? '确认公开动态？' : '确认仅登录可见？',
      x.content.slice(0, 60) || '仅图片动态',
      () => {
        void act(async () => {
          if (x.kind === 'draft') {
            await checkDraftStamp(x)
            await api<UserMoment>('/moments/publish', 'POST', momentPayload(x))
          } else {
            await api<UserMoment>('/moments/' + x.id, 'PUT', momentPayload(x))
          }
          setComposer(null)
          refreshAll()
        })
      },
    )
  }

  function clearDraft() {
    const x = composer
    if (!x || x.kind !== 'draft') return
    confirm('清空当前草稿？', '草稿内容与图片都会清空，无法恢复。', () => {
      void act(async () => {
        if (x.draftId) {
          await Promise.allSettled(
            x.images.map((img) =>
              api('/moments/' + x.draftId + '/images/' + img.id, 'DELETE'),
            ),
          )
        }
        const saved = await api<MomentDraft>('/moments/draft', 'PUT', {
          content: '',
          location: null,
          pinned: false,
          visibility: 'login_required',
        })
        setComposer((prev) =>
          prev && prev.kind === 'draft'
            ? {
                ...prev,
                draftId: saved.id,
                stamp: saved.updated_at,
                content: '',
                location: '',
                pinned: false,
                visibility: 'login_required',
                images: saved.images,
              }
            : prev,
        )
      })
    })
  }

  function refreshDraft() {
    confirm('刷新草稿？', '当前未保存的修改将被云端草稿覆盖。', () => {
      void act(async () => {
        const d = await api<MomentDraft | null>('/moments/draft')
        setComposer((prev) => {
          if (!prev || prev.kind !== 'draft') return prev
          return d
            ? {
                kind: 'draft',
                draftId: d.id,
                stamp: d.updated_at,
                content: d.content,
                location: d.location ?? '',
                pinned: d.pinned,
                visibility: d.visibility,
                images: d.images,
              }
            : {
                ...prev,
                draftId: undefined,
                stamp: undefined,
                content: '',
                location: '',
                pinned: false,
                visibility: 'login_required',
                images: [],
              }
        })
      })
    })
  }

  function backToDraft() {
    confirm('回到草稿？', '当前编辑已发布动态的未保存修改将丢弃。', () => {
      void act(async () => {
        const d = await api<MomentDraft | null>('/moments/draft')
        setComposer(
          d
            ? {
                kind: 'draft',
                draftId: d.id,
                stamp: d.updated_at,
                content: d.content,
                location: d.location ?? '',
                pinned: d.pinned,
                visibility: d.visibility,
                images: d.images,
              }
            : {
                kind: 'draft',
                content: '',
                location: '',
                pinned: false,
                visibility: 'login_required',
                images: [],
              },
        )
      })
    })
  }

  function uploadImage() {
    const x = composer
    if (!x) return
    if (x.images.length >= MAX_IMAGES) {
      Alert.alert('提示', '单条动态最多只能上传 ' + MAX_IMAGES + ' 张图片')
      return
    }
    if (!NativeModules.NestPhone) {
      Alert.alert('提示', '当前环境不支持选择图片')
      return
    }
    void act(async () => {
      const file = await NativeModules.NestPhone.pick('image')
      if (!file) return
      let targetId = x.kind === 'draft' ? x.draftId : x.id
      if (x.kind === 'draft' && !targetId) {
        await checkDraftStamp(x)
        const saved = await api<MomentDraft>('/moments/draft', 'PUT', momentPayload(x))
        targetId = saved.id
        setComposer((prev) =>
          prev ? { ...prev, draftId: saved.id, stamp: saved.updated_at, images: saved.images } : prev,
        )
      }
      if (!targetId) throw Error('缺少图片挂载的动态')
      const body = new FormData()
      body.append('file', file)
      const img = await api<MomentImageRecord>(
        '/moments/' + targetId + '/images',
        'POST',
        body,
      )
      if (x.kind === 'draft') {
        const cur = await api<MomentDraft | null>('/moments/draft')
        setComposer((prev) =>
          prev
            ? {
                ...prev,
                draftId: cur?.id ?? prev.draftId,
                stamp: cur?.updated_at ?? prev.stamp,
                images: cur?.images ?? [...prev.images, img],
              }
            : prev,
        )
      } else {
        setComposer((prev) => (prev ? { ...prev, images: [...prev.images, img] } : prev))
      }
    })
  }

  function removeImage(img: MomentImageRecord) {
    const x = composer
    if (!x) return
    const targetId = x.kind === 'draft' ? x.draftId : x.id
    if (!targetId) return
    void act(async () => {
      await api('/moments/' + targetId + '/images/' + img.id, 'DELETE')
      if (x.kind === 'draft') {
        const cur = await api<MomentDraft | null>('/moments/draft')
        setComposer((prev) =>
          prev
            ? {
                ...prev,
                draftId: cur?.id ?? prev.draftId,
                stamp: cur?.updated_at ?? prev.stamp,
                images: cur?.images ?? prev.images.filter((i) => i.id !== img.id),
              }
            : prev,
        )
      } else {
        setComposer((prev) =>
          prev ? { ...prev, images: prev.images.filter((i) => i.id !== img.id) } : prev,
        )
      }
    })
  }

  function moveImage(index: number, direction: -1 | 1) {
    const x = composer
    if (!x) return
    const target = index + direction
    if (target < 0 || target >= x.images.length) return
    const targetId = x.kind === 'draft' ? x.draftId : x.id
    if (!targetId) return
    const ids = x.images.map((i) => i.id)
    const [moved] = ids.splice(index, 1)
    ids.splice(target, 0, moved)
    void act(async () => {
      const images = await api<MomentImageRecord[]>(
        '/moments/' + targetId + '/images/order',
        'PATCH',
        { image_ids: ids },
      )
      if (x.kind === 'draft') {
        // 重排也会刷新草稿的 updated_at，同步冲突戳避免保存时误报冲突
        const cur = await api<MomentDraft | null>('/moments/draft')
        setComposer((prev) =>
          prev
            ? {
                ...prev,
                images,
                draftId: cur?.id ?? prev.draftId,
                stamp: cur?.updated_at ?? prev.stamp,
              }
            : prev,
        )
      } else {
        setComposer((prev) => (prev ? { ...prev, images } : prev))
      }
    })
  }

  const sortDefs = trash ? SORTS_TRASH : SORTS_NORMAL
  const sortChoices: string[][] = sortDefs.map(([id, label]) => [id, label])
  const sortLabel = sortDefs.find(([id]) => id === sortBy)?.[1] ?? ''
  const contentChoices: string[][] = trash
    ? [
        ['all', '全部'],
        ['images', '含图片'],
        ['text', '纯文字'],
      ]
    : [
        ['all', '全部 ' + stats.all],
        ['images', '含图片 ' + stats.images],
        ['text', '纯文字 ' + Math.max(stats.all - stats.images, 0)],
      ]
  const filterCount =
    (trash ? 1 : 0) + (contentFilter !== 'all' ? 1 : 0) + (sortBy ? 1 : 0)

  function renderMoment(x: UserMoment) {
    const text = summaryText(x.content, view === 'cards' ? 140 : 80) || '（空内容）'
    const images = x.images || []
    const publishedText = formatTime(x.published_at)
    const editedText = formatTime(x.last_edited_at)
    const timeText =
      publishedText === editedText
        ? '发布于 ' + publishedText
        : '发布于 ' +
          publishedText +
          ' · 编辑 ' +
          (publishedText.slice(0, 4) === editedText.slice(0, 4)
            ? editedText.slice(5)
            : editedText)
    return (
      <Card key={x.id}>
        <View style={[s.row, { flexWrap: 'wrap' }]}>
          {x.pinned && <Label bold>置顶</Label>}
          <Label>{x.visibility === 'public' ? '公开' : '登录可见'}</Label>
          <Label>{countWords(x.content) + ' 字'}</Label>
          <Label>{images.length > 0 ? '图文 · ' + images.length + ' 张' : '纯文字'}</Label>
        </View>
        {!!x.location && <Label>地点：{x.location}</Label>}
        <Text style={{ color: c.text, fontSize: view === 'cards' ? 17 : 15, lineHeight: 24 }}>
          {text}
        </Text>
        {images.length > 0 && (
          <View style={[s.row, { flexWrap: 'wrap' }]}>
            {images.slice(0, 4).map((img) => (
              <Pressable
                key={img.id}
                accessibilityRole="button"
                accessibilityLabel={'预览图片 ' + img.original_name}
                onPress={() => setPreview(img.preview_url || img.url)}
              >
                <AuthImage
                  uri={img.thumbnail_url || img.preview_url || img.url}
                  style={{
                    width: view === 'cards' ? 96 : 72,
                    height: view === 'cards' ? 96 : 72,
                    borderRadius: 12,
                  }}
                />
              </Pressable>
            ))}
            {images.length > 4 && <Label>{'+' + (images.length - 4)}</Label>}
          </View>
        )}
        <Label>{trash ? '删除于 ' + formatTime(x.deleted_at) : timeText}</Label>
        <Label>{'浏览 ' + x.view_count + ' · 赞 ' + x.like_count}</Label>
        <View style={[s.row, { flexWrap: 'wrap' }]}>
          {trash ? (
            <>
              <View style={{ flexGrow: 1, flexBasis: 0 }}>
                <Button plain label="恢复" disabled={busy} onPress={() => restoreMoment(x)} />
              </View>
              <View style={{ flexGrow: 1, flexBasis: 0 }}>
                <Button plain label="彻底删除" disabled={busy} onPress={() => removeOrRestore(x)} />
              </View>
            </>
          ) : (
            <>
              <View style={{ flexGrow: 1, flexBasis: 0 }}>
                <Button
                  plain
                  label={x.pinned ? '取消置顶' : '置顶'}
                  disabled={busy}
                  onPress={() => togglePin(x)}
                />
              </View>
              <View style={{ flexGrow: 1, flexBasis: 0 }}>
                <Button plain label="编辑" disabled={busy} onPress={() => openEdit(x)} />
              </View>
              <View style={{ flexGrow: 1, flexBasis: 0 }}>
                <Button plain label="移入回收站" disabled={busy} onPress={() => removeOrRestore(x)} />
              </View>
            </>
          )}
        </View>
      </Card>
    )
  }

  return (
    <View style={{ flex: 1, backgroundColor: c.background }}>
      <Page source={listSource}>
        <SearchFilterRow
          filter={{
            count: filterCount,
            children: (
              <>
                <Label bold>内容类型</Label>
                <Choices
                  items={contentChoices}
                  value={contentFilter}
                  onChange={(v) => setContentFilter(v)}
                />
                <Label bold>列表范围</Label>
                <Choices
                  items={[
                    ['0', '动态列表'],
                    ['1', '回收站 ' + stats.trash],
                  ]}
                  value={trash ? '1' : '0'}
                  onChange={(v) => switchTrash(v === '1')}
                />
                <Label bold>排序</Label>
                <Choices items={sortChoices} value={sortBy} onChange={cycleSort} />
                {!!sortBy && (
                  <Button
                    plain
                    label="清除排序"
                    onPress={() => {
                      setSortBy('')
                      setSortOrder('desc')
                    }}
                  />
                )}
              </>
            ),
          }}
        >
          <SearchInput
            placeholder="搜索动态内容，回车确认"
            value={query}
            maxLength={200}
            onChangeText={(v) => {
              setQuery(v)
              if (!v) setSearch('')
            }}
            onSubmit={() => setSearch(query.trim())}
          />
        </SearchFilterRow>
        {trash && <Text style={[s.heading, { color: c.text }]}>动态回收站</Text>}
        <Label>
          {trash
            ? '共 ' + stats.trash + ' 条已删除动态 · 删除后保留 30 天'
            : '共 ' + stats.all + ' 条动态 · ' + stats.images + ' 条含图片'}
        </Label>
        {!trash && (
          <Button label="写动态 / 继续草稿" disabled={busy} onPress={openNew} />
        )}
        <Choices
          items={[
            ['list', '列表'],
            ['cards', '卡片'],
          ]}
          value={view}
          onChange={(v) => setView(v as 'list' | 'cards')}
        />
        {loading && <Label>正在读取动态…</Label>}
        {!loading && !error && items.length === 0 && (
          <Label>{trash ? '回收站暂无动态' : '暂无符合条件的动态'}</Label>
        )}
        {items.map(renderMoment)}
        {items.length > 0 &&
          (hasMore ? (
            <Button
              label={moreLoading ? '正在加载更多…' : '加载更多'}
              disabled={moreLoading}
              onPress={() => void loadMore()}
            />
          ) : (
            <Label>{'已显示全部 ' + total + ' 条动态'}</Label>
          ))}
      </Page>
      {composer && (
        <Sheet
          title={composer.kind === 'published' ? '编辑动态' : '写动态'}
          busy={busy}
          action={{
            label: busy ? '保存中…' : composer.kind === 'published' ? '保存' : '发布',
            onPress: submitMoment,
            disabled: busy || (!composer.content.trim() && composer.images.length === 0),
          }}
          close={() => setComposer(null)}
        >
          <Field
            multiline
            maxLength={1000}
            value={composer.content}
            placeholder="随手写点什么，支持 Markdown"
            onChangeText={(content) => setComposer((prev) => (prev ? { ...prev, content } : prev))}
            style={{ minHeight: 170, textAlignVertical: 'top' }}
          />
          <Label>{composer.content.length + ' / 1000'}</Label>
          <Field
            placeholder="位置（可选），例如：杭州西湖"
            maxLength={100}
            value={composer.location}
            onChangeText={(location) => setComposer((prev) => (prev ? { ...prev, location } : prev))}
          />
          <Label>可见范围</Label>
          <Choices
            items={[
              ['login_required', '登录可见'],
              ['public', '公开'],
            ]}
            value={composer.visibility}
            onChange={(v) =>
              setComposer((prev) => (prev ? { ...prev, visibility: v as MomentVisibility } : prev))
            }
          />
          <Choices
            items={[
              ['0', '不置顶'],
              ['1', '置顶'],
            ]}
            value={composer.pinned ? '1' : '0'}
            onChange={(v) =>
              setComposer((prev) => (prev ? { ...prev, pinned: v === '1' } : prev))
            }
          />
          <Label>{'图片 ' + composer.images.length + ' / ' + MAX_IMAGES}</Label>
          {composer.images.map((img, index) => (
            <View key={img.id} style={[s.card, { backgroundColor: c.card }]}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={'预览图片 ' + img.original_name}
                onPress={() => setPreview(img.preview_url || img.url)}
              >
                <AuthImage
                  uri={img.thumbnail_url || img.preview_url || img.url}
                  style={{ width: '100%', height: 150, borderRadius: 14 }}
                  resizeMode="contain"
                />
              </Pressable>
              <Label>{img.original_name}</Label>
              <View style={s.row}>
                <View style={{ flex: 1 }}>
                  <Button
                    plain
                    label="上移"
                    disabled={index === 0 || busy}
                    onPress={() => moveImage(index, -1)}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Button
                    plain
                    label="下移"
                    disabled={index === composer.images.length - 1 || busy}
                    onPress={() => moveImage(index, 1)}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Button plain label="删除" disabled={busy} onPress={() => removeImage(img)} />
                </View>
              </View>
            </View>
          ))}
          {NativeModules.NestPhone ? (
            <Button
              plain
              label={composer.images.length >= MAX_IMAGES ? '已达图片上限' : '上传图片'}
              disabled={busy || composer.images.length >= MAX_IMAGES}
              onPress={uploadImage}
            />
          ) : (
            <Label>当前平台不支持选择图片</Label>
          )}
          {composer.kind === 'draft' ? (
            <>
              <View style={s.row}>
                <View style={{ flex: 1 }}>
                  <Button plain label="保存云端草稿" disabled={busy} onPress={saveDraft} />
                </View>
                <View style={{ flex: 1 }}>
                  <Button plain label="刷新草稿" disabled={busy} onPress={refreshDraft} />
                </View>
              </View>
              <Button plain label="清空草稿" disabled={busy} onPress={clearDraft} />
            </>
          ) : (
            <Button plain label="回到草稿" disabled={busy} onPress={backToDraft} />
          )}
          <Label>
            {composer.kind === 'published'
              ? '保存后立即更新已发布动态'
              : '输入内容后可随时保存到云端草稿'}
          </Label>
        </Sheet>
      )}
      <ImagePreview uri={preview} close={() => setPreview(null)} />
    </View>
  )
}
