import React, { useEffect, useRef, useState } from 'react'
import { Alert, Linking, NativeModules, Pressable, Text, View } from 'react-native'
import { useTheme } from '@react-navigation/native'
import { Button, Field, styles as s } from './ui'
import { SearchFilterRow, SearchInput } from './searchFilter'
import { Choices, Label, Page, Sheet, confirm, useData } from './parts'
import { FolderPicker } from './content/MMFolderPicker'
import {
  AuthImage,
  ImagePreview,
  errorText,
  formatTime,
  isHttpUrl,
  resolveFileUrl,
} from './content/mmShared'
import type { components, paths } from '../../../packages/api/src/generated/system'

type MaterialListResponse = paths['/materials']['get']['responses'][200]['content']['application/json']
type MaterialRecord = MaterialListResponse['items'][number]
type MaterialTagStat =
  paths['/materials/tags']['get']['responses'][200]['content']['application/json'][number]
type MaterialType = MaterialRecord['type']
type MaterialStatus = MaterialRecord['status']
type FileRecord = components['schemas']['FileRead']
type FileExplorerData = components['schemas']['FileExplorerRead']

type MaterialSortField =
  | 'title'
  | 'content'
  | 'type'
  | 'tag'
  | 'assets'
  | 'updated_at'
  | 'created_at'
  | 'deleted_at'

type AssetDraft = { file_id: string; file: FileRecord }

type MaterialDraft = {
  type: MaterialType
  title: string
  content_text: string
  note: string
  status: MaterialStatus
  tagsText: string
  assets: AssetDraft[]
}

type MoreState = { key: string; page: number; pages: number; items: MaterialRecord[] }

const PAGE_SIZE = 12
const TYPE_LABEL: Record<string, string> = {
  link: '网页链接',
  text: '文本',
  image: '图片',
  file: '文件',
}
const STATUS_LABEL: Record<string, string> = {
  pending: '待整理',
  active: '已整理',
  archived: '已归档',
}
const SORTS_NORMAL: [MaterialSortField, string][] = [
  ['updated_at', '更新时间'],
  ['created_at', '创建时间'],
  ['title', '标题'],
  ['content', '正文长度'],
  ['type', '类型'],
  ['tag', '标签'],
  ['assets', '附件数'],
]
const SORTS_TRASH: [MaterialSortField, string][] = [
  ['deleted_at', '删除时间'],
  ['updated_at', '更新时间'],
  ['created_at', '创建时间'],
  ['title', '标题'],
  ['content', '正文长度'],
  ['type', '类型'],
  ['tag', '标签'],
  ['assets', '附件数'],
]

function emptyDraft(): MaterialDraft {
  return {
    type: 'link',
    title: '',
    content_text: '',
    note: '',
    status: 'pending',
    tagsText: '',
    assets: [],
  }
}

function parseTags(text: string): string[] {
  return Array.from(
    new Set(
      text
        .replace(/，/g, ',')
        .split(',')
        .map((x) => x.trim())
        .filter(Boolean),
    ),
  )
}

export function Materials() {
  const { colors: c } = useTheme()
  const [view, setView] = useState<'list' | 'cards'>('list')
  const [trash, setTrash] = useState(false)
  const [status, setStatus] = useState<MaterialStatus | ''>('')
  const [typeFilter, setTypeFilter] = useState<MaterialType | ''>('')
  const [tag, setTag] = useState('')
  const [keyword, setKeyword] = useState('')
  const [search, setSearch] = useState('')
  const [sortBy, setSortBy] = useState<MaterialSortField | ''>('')
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc')
  const [statsVersion, setStatsVersion] = useState(0)
  const [multi, setMulti] = useState(false)
  const [selected, setSelected] = useState<string[]>([])
  const [more, setMore] = useState<MoreState>({ key: '', page: 1, pages: 1, items: [] })
  const [moreLoading, setMoreLoading] = useState(false)
  const [editorOpen, setEditorOpen] = useState(false)
  const [editingId, setEditingId] = useState('')
  const [draft, setDraft] = useState<MaterialDraft>(() => emptyDraft())
  const [uploadFolderId, setUploadFolderId] = useState<string | null>(null)
  const [uploadFolderPath, setUploadFolderPath] = useState('全部文件')
  const [folderOpen, setFolderOpen] = useState(false)
  const [preview, setPreview] = useState<string | null>(null)
  // 长按进入多选后，松手触发的 onPress 需要被忽略，避免顺带打开编辑
  const longPressed = useRef(false)

  function buildUrl(page: number) {
    const parts = [
      'page=' + page,
      'page_size=' + PAGE_SIZE,
      'is_deleted=' + (trash ? 'true' : 'false'),
    ]
    if (status) parts.push('status=' + encodeURIComponent(status))
    if (typeFilter) parts.push('type=' + encodeURIComponent(typeFilter))
    if (tag) parts.push('tag=' + encodeURIComponent(tag))
    if (search) parts.push('keyword=' + encodeURIComponent(search))
    if (sortBy) parts.push('sort_by=' + sortBy, 'sort_order=' + sortOrder)
    return '/materials?' + parts.join('&')
  }

  const queryKey = JSON.stringify([trash, status, typeFilter, tag, search, sortBy, sortOrder])
  const listSource = useData((api) => api<MaterialListResponse>(buildUrl(1)), queryKey)
  const { data, loading, error, api, act, busy, session, reload } = listSource

  const metaSource = useData(
    async (api) => {
      const count = (extra: string) =>
        api<{ total: number }>('/materials?page=1&page_size=1&is_deleted=false' + extra)
      const [all, pending, active, archived, deleted, tags] = await Promise.all([
        count(''),
        count('&status=pending'),
        count('&status=active'),
        count('&status=archived'),
        api<{ total: number }>('/materials?page=1&page_size=1&is_deleted=true'),
        api<MaterialTagStat[]>('/materials/tags?is_deleted=' + (trash ? 'true' : 'false')),
      ])
      return {
        all: all.total,
        pending: pending.total,
        active: active.total,
        archived: archived.total,
        deleted: deleted.total,
        tags,
      }
    },
    'meta:' + (trash ? '1' : '0') + ':' + statsVersion,
  )
  const counts = {
    all: metaSource.data?.all ?? 0,
    pending: metaSource.data?.pending ?? 0,
    active: metaSource.data?.active ?? 0,
    archived: metaSource.data?.archived ?? 0,
    deleted: metaSource.data?.deleted ?? 0,
  }
  const allTags = metaSource.data?.tags ?? []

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
  const itemIdsKey = items.map((x) => x.id).join(',')

  useEffect(() => {
    if (!selected.length) return
    const visible = new Set(itemIdsKey ? itemIdsKey.split(',') : [])
    const next = selected.filter((id) => visible.has(id))
    if (next.length !== selected.length) {
      setSelected(next)
      if (!next.length) setMulti(false)
    }
    // 只根据当前可见的资料裁剪选择，避免筛选后保留看不见的选中项
  }, [itemIdsKey])

  function refreshAll() {
    reload()
    setStatsVersion((v) => v + 1)
  }

  async function loadMore() {
    if (moreLoading || loading || !hasMore) return
    const key = queryKey
    setMoreLoading(true)
    try {
      const result = await api<MaterialListResponse>(buildUrl(currentPage + 1))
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

  function exitMulti() {
    setMulti(false)
    setSelected([])
  }

  function enterMulti(record?: MaterialRecord) {
    setMulti(true)
    if (record) {
      setSelected((prev) => (prev.includes(record.id) ? prev : [...prev, record.id]))
    }
  }

  function toggleSelected(id: string) {
    const next = selected.includes(id)
      ? selected.filter((x) => x !== id)
      : [...selected, id]
    setSelected(next)
    if (!next.length) setMulti(false)
  }

  const allVisibleSelected =
    items.length > 0 && items.every((x) => selected.includes(x.id))

  function toggleSelectAll() {
    if (allVisibleSelected) {
      setSelected([])
      setMulti(false)
    } else {
      setSelected(items.map((x) => x.id))
    }
  }

  function selectStatus(value: string) {
    exitMulti()
    if (value === '__trash__') {
      const next = !trash
      setTrash(next)
      if (next) {
        setStatus('')
        setSortBy('')
        setSortOrder('desc')
      }
      return
    }
    if (trash) {
      setTrash(false)
      setSortBy('')
      setSortOrder('desc')
    }
    setStatus(value as MaterialStatus | '')
  }

  function cycleSort(value: string) {
    const field = value as MaterialSortField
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

  function openUrl(url: string) {
    const value = (url || '').trim()
    if (!value) return
    void Linking.openURL(value).catch((e) => {
      Alert.alert('无法打开链接', errorText(e))
    })
  }

  function deleteOne(record: MaterialRecord) {
    const permanent = trash
    confirm(
      permanent ? '彻底删除这条资料？' : '移入回收站？',
      record.title?.trim() || record.content_text || '未命名资料',
      () =>
        void act(async () => {
          await api(
            '/materials/' + record.id + '?permanent=' + (permanent ? 'true' : 'false'),
            'DELETE',
          )
          refreshAll()
        }),
    )
  }

  function restoreOne(record: MaterialRecord) {
    void act(async () => {
      await api('/materials/' + record.id + '/restore', 'POST')
      refreshAll()
    })
  }

  function batchDelete() {
    if (!selected.length) return
    const ids = [...selected]
    confirm(
      trash ? '批量彻底删除选中的资料？' : '批量移入回收站？',
      '共 ' + ids.length + ' 条资料。' + (trash ? '此操作不可恢复。' : '删除后可在回收站中恢复。'),
      () =>
        void act(async () => {
          try {
            for (const id of ids) {
              await api(
                '/materials/' + id + '?permanent=' + (trash ? 'true' : 'false'),
                'DELETE',
              )
            }
          } finally {
            exitMulti()
            refreshAll()
          }
        }),
    )
  }

  function batchStatus(next: MaterialStatus) {
    if (!selected.length) return
    const ids = [...selected]
    void act(async () => {
      const result = await api<{ count: number }>('/materials/batch/status', 'POST', {
        ids,
        status: next,
      })
      exitMulti()
      refreshAll()
      Alert.alert('状态已批量更新', '共更新 ' + (result?.count ?? ids.length) + ' 条资料')
    })
  }

  function ensureDefaultFolder() {
    void act(async () => {
      let explorer = await api<FileExplorerData>('/files/explorer?folders_only=true')
      let root =
        explorer.tree.find((node) => node.parent_id === null && node.name === '资料附件') ?? null
      if (!root) {
        try {
          await api('/files/folders', 'POST', { name: '资料附件', parent_id: null })
        } catch {
          // 并发创建同名目录时忽略，下面重新读取
        }
        explorer = await api<FileExplorerData>('/files/explorer?folders_only=true')
        root =
          explorer.tree.find((node) => node.parent_id === null && node.name === '资料附件') ?? null
      }
      if (root) {
        setUploadFolderId(root.id)
        setUploadFolderPath('全部文件 / 资料附件')
      }
    })
  }

  function openCreate() {
    exitMulti()
    setEditingId('')
    setDraft(emptyDraft())
    setUploadFolderId(null)
    setUploadFolderPath('全部文件')
    setEditorOpen(true)
    ensureDefaultFolder()
  }

  function openEdit(record: MaterialRecord) {
    if (trash) return
    exitMulti()
    setEditingId(record.id)
    setDraft({
      type: record.type,
      title: record.title || '',
      content_text: record.content_text || '',
      note: record.note || '',
      status: record.status,
      tagsText: (record.tags || []).join(', '),
      assets: record.assets.map((asset) => ({ file_id: asset.file_id, file: asset.file })),
    })
    setUploadFolderId(null)
    setUploadFolderPath('全部文件')
    setEditorOpen(true)
    ensureDefaultFolder()
  }

  function appendTag(name: string) {
    setDraft((prev) => {
      const current = parseTags(prev.tagsText)
      if (current.includes(name)) return prev
      return { ...prev, tagsText: [...current, name].join(', ') }
    })
  }

  function uploadAsset() {
    if (!NativeModules.NestPhone) {
      Alert.alert('无法上传', '当前环境不支持选择文件')
      return
    }
    void act(async () => {
      const file = await NativeModules.NestPhone.pick(draft.type === 'image' ? 'image' : 'file')
      if (!file) return
      const body = new FormData()
      body.append('file', file)
      if (uploadFolderId) body.append('folder_id', uploadFolderId)
      const uploaded = await api<FileRecord>('/files', 'POST', body)
      setDraft((prev) => ({
        ...prev,
        assets: [...prev.assets, { file_id: uploaded.id, file: uploaded }],
      }))
    })
  }

  function moveAsset(index: number, direction: -1 | 1) {
    setDraft((prev) => {
      const target = index + direction
      if (target < 0 || target >= prev.assets.length) return prev
      const assets = [...prev.assets]
      const [moving] = assets.splice(index, 1)
      assets.splice(target, 0, moving)
      return { ...prev, assets }
    })
  }

  function removeAsset(index: number) {
    setDraft((prev) => ({ ...prev, assets: prev.assets.filter((_, i) => i !== index) }))
  }

  function saveMaterial(keepOpen = false) {
    if ((draft.type === 'image' || draft.type === 'file') && draft.assets.length === 0) {
      Alert.alert(
        '无法保存',
        '「' + (TYPE_LABEL[draft.type] || draft.type) + '」类型至少需要上传一个附件',
      )
      return
    }
    const hasCore = Boolean(draft.title.trim() || draft.content_text.trim() || draft.note.trim())
    if (!hasCore && draft.assets.length === 0) {
      Alert.alert('无法保存', '标题、正文、备注或附件至少填写一项')
      return
    }
    const tags = parseTags(draft.tagsText)
    const body = {
      type: draft.type,
      title: draft.title.trim() || null,
      content_text: draft.content_text.trim() || null,
      note: draft.note.trim() || null,
      status: draft.status,
      tags: tags.length ? tags : null,
      assets: draft.assets.length
        ? draft.assets.map((asset, index) => ({ file_id: asset.file_id, sort_order: index }))
        : null,
    }
    void act(async () => {
      if (editingId) {
        await api('/materials/' + editingId, 'PATCH', body)
        setEditorOpen(false)
        refreshAll()
        return
      }
      await api<MaterialRecord>('/materials', 'POST', body)
      if (keepOpen) {
        setDraft(emptyDraft())
        refreshAll()
        return
      }
      setEditorOpen(false)
      refreshAll()
    })
  }

  const sortDefs = trash ? SORTS_TRASH : SORTS_NORMAL
  const sortChoices: string[][] = sortDefs.map(([id, label]) => [id, label])
  const sortLabel = sortDefs.find(([id]) => id === sortBy)?.[1] ?? ''
  const filterCount =
    (trash ? 1 : 0) +
    (status ? 1 : 0) +
    (typeFilter ? 1 : 0) +
    (tag ? 1 : 0) +
    (sortBy ? 1 : 0)
  const parsedTags = parseTags(draft.tagsText)
  const availableTags = allTags
    .map((item) => item.name)
    .filter((name) => !parsedTags.includes(name))

  function recordCard(record: MaterialRecord) {
    const checked = selected.includes(record.id)
    const title = record.title?.trim() || '未命名资料'
    const previewText = record.content_text || record.note || '暂无内容'
    const link = (record.content_text || '').trim()
    const images = record.assets
      .filter((asset) => (asset.file.mime_type || '').startsWith('image/'))
      .slice(0, 3)
    return (
      <Pressable
        key={record.id}
        delayLongPress={450}
        accessibilityRole={multi ? 'checkbox' : undefined}
        accessibilityState={multi ? { checked } : undefined}
        onPressIn={() => {
          longPressed.current = false
        }}
        onLongPress={() => {
          if (!multi) {
            longPressed.current = true
            enterMulti(record)
          }
        }}
        onPress={() => {
          if (longPressed.current) {
            longPressed.current = false
            return
          }
          if (multi) toggleSelected(record.id)
          else if (!trash) openEdit(record)
        }}
        style={({ pressed }) => [
          s.card,
          {
            backgroundColor: c.card,
            opacity: pressed ? 0.75 : 1,
            borderWidth: checked ? 1 : 0,
            borderColor: c.primary,
          },
        ]}
      >
        <View style={[s.row, { flexWrap: 'wrap' }]}>
          {multi && <Label bold>{checked ? '已选择' : '未选择'}</Label>}
          <Label>{TYPE_LABEL[record.type] || record.type}</Label>
          <Label>{STATUS_LABEL[record.status] || record.status}</Label>
          {record.assets.length > 0 && <Label>{record.assets.length + ' 个附件'}</Label>}
        </View>
        <Text style={{ fontSize: 17, fontWeight: '600', color: c.text }}>{title}</Text>
        <Text numberOfLines={view === 'cards' ? 6 : 2} style={{ color: c.text, opacity: 0.85 }}>
          {previewText}
        </Text>
        {!!record.tags?.length && (
          <Text style={[s.small, { color: c.text }]}>{'标签：' + record.tags.join(' · ')}</Text>
        )}
        {!!record.note && !!record.content_text && (
          <Text numberOfLines={2} style={[s.small, { color: c.text }]}>
            {'备注：' + record.note}
          </Text>
        )}
        <Text style={[s.small, { color: c.text }]}>
          {trash ? '删除于 ' + formatTime(record.deleted_at) : '更新于 ' + formatTime(record.updated_at)}
        </Text>
        {!multi && !!link && record.type === 'link' && isHttpUrl(link) && (
          <Button plain label="打开链接" onPress={() => openUrl(link)} />
        )}
        {view === 'cards' && images.length > 0 && (
          <View style={[s.row, { flexWrap: 'wrap' }]}>
            {images.map((asset) => (
              <Pressable
                key={asset.id}
                accessibilityRole="button"
                accessibilityLabel={'预览图片 ' + asset.file.original_name}
                onPress={() => {
                  if (multi) toggleSelected(record.id)
                  else setPreview(asset.file.thumbnail_url || asset.file.url)
                }}
              >
                <AuthImage
                  uri={asset.file.thumbnail_url || asset.file.url}
                  style={{ width: 96, height: 96, borderRadius: 12 }}
                />
              </Pressable>
            ))}
          </View>
        )}
        {record.assets.map((asset) => (
          <Pressable
            key={asset.id}
            accessibilityRole="link"
            onPress={() => {
              if (multi) toggleSelected(record.id)
              else openUrl(resolveFileUrl(asset.file.url, session.base))
            }}
          >
            <Text style={{ color: c.primary }}>{'附件：' + asset.file.original_name}</Text>
          </Pressable>
        ))}
        {!multi && (
          <View style={[s.row, { flexWrap: 'wrap' }]}>
            {trash ? (
              <>
                <View style={{ flexGrow: 1, flexBasis: 120 }}>
                  <Button plain label="恢复" disabled={busy} onPress={() => restoreOne(record)} />
                </View>
                <View style={{ flexGrow: 1, flexBasis: 120 }}>
                  <Button plain label="彻底删除" disabled={busy} onPress={() => deleteOne(record)} />
                </View>
              </>
            ) : (
              <>
                <View style={{ flexGrow: 1, flexBasis: 120 }}>
                  <Button plain label="编辑" disabled={busy} onPress={() => openEdit(record)} />
                </View>
                <View style={{ flexGrow: 1, flexBasis: 120 }}>
                  <Button
                    plain
                    label="移入回收站"
                    disabled={busy}
                    onPress={() => deleteOne(record)}
                  />
                </View>
              </>
            )}
          </View>
        )}
      </Pressable>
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
                <Label bold>状态</Label>
                <Choices
                  items={[
                    ['', '全部 ' + counts.all],
                    ['pending', '待整理 ' + counts.pending],
                    ['active', '已整理 ' + counts.active],
                    ['archived', '已归档 ' + counts.archived],
                    ['__trash__', '回收站 ' + counts.deleted],
                  ]}
                  value={trash ? '__trash__' : status}
                  onChange={selectStatus}
                />
                <Label bold>类型筛选</Label>
                <Choices
                  items={[
                    ['', '全部类型'],
                    ['link', '网页链接'],
                    ['text', '文本'],
                    ['image', '图片'],
                    ['file', '文件'],
                  ]}
                  value={typeFilter}
                  onChange={(v) => {
                    setTypeFilter(v as MaterialType | '')
                    exitMulti()
                  }}
                />
                {allTags.length > 0 && (
                  <>
                    <Label bold>标签筛选</Label>
                    <Choices
                      items={[
                        ['', '全部标签'],
                        ...allTags.map((item) => [item.name, item.name + ' (' + item.count + ')']),
                      ]}
                      value={tag}
                      onChange={(v) => {
                        setTag(v)
                        exitMulti()
                      }}
                    />
                  </>
                )}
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
            placeholder="搜索标题、正文、备注，回车确认"
            value={keyword}
            maxLength={200}
            onChangeText={(v) => {
              setKeyword(v)
              if (!v) setSearch('')
            }}
            onSubmit={() => {
              setSearch(keyword.trim())
              exitMulti()
            }}
          />
        </SearchFilterRow>
        {trash && <Text style={[s.heading, { color: c.text }]}>资料回收站</Text>}
        <Label>
          {trash
            ? '共 ' + counts.deleted + ' 条已删除资料'
            : '共 ' + counts.all + ' 条资料 · ' + counts.pending + ' 条待整理 · ' + counts.archived + ' 条已归档'}
        </Label>
        <View style={s.row}>
          {!trash && (
            <View style={{ flex: 1 }}>
              <Button label="新增资料" disabled={busy} onPress={openCreate} />
            </View>
          )}
          <View style={{ flex: 1 }}>
            <Button
              plain
              label={multi ? '退出多选' : '多选'}
              onPress={() => (multi ? exitMulti() : enterMulti())}
            />
          </View>
        </View>
        <Choices
          items={[
            ['list', '列表'],
            ['cards', '卡片'],
          ]}
          value={view}
          onChange={(v) => setView(v as 'list' | 'cards')}
        />
        {multi && (
          <View style={[s.card, { backgroundColor: c.card }]}>
            <Label bold>{'已选 ' + selected.length + ' 项'}</Label>
            <Button
              label={allVisibleSelected ? '取消全选当前页' : '全选当前页'}
              disabled={!items.length}
              onPress={toggleSelectAll}
            />
            {selected.length > 0 && (
              <>
                <Label>批量修改状态</Label>
                <Choices
                  items={[
                    ['pending', '设为待整理'],
                    ['active', '设为已整理'],
                    ['archived', '设为已归档'],
                  ]}
                  value=""
                  onChange={(v) => batchStatus(v as MaterialStatus)}
                />
                <Button
                  label={trash ? '批量永久删除' : '批量移入回收站'}
                  disabled={busy}
                  onPress={batchDelete}
                />
              </>
            )}
            <Button plain label="退出多选" onPress={exitMulti} />
            <Label>提示：长按任意资料也可进入多选。</Label>
          </View>
        )}
        {loading && <Label>正在读取资料…</Label>}
        {!loading && !error && items.length === 0 && (
          <Label>{trash ? '回收站暂无资料' : '暂无符合条件的资料'}</Label>
        )}
        {items.map(recordCard)}
        {items.length > 0 &&
          (hasMore ? (
            <Button
              label={moreLoading ? '正在加载更多…' : '加载更多'}
              disabled={moreLoading}
              onPress={() => void loadMore()}
            />
          ) : (
            <Label>{'已显示全部 ' + total + ' 条资料'}</Label>
          ))}
      </Page>
      {editorOpen && !folderOpen && (
        <Sheet
          title={editingId ? '编辑资料' : '新增资料'}
          busy={busy}
          action={{
            label: busy ? '保存中…' : editingId ? '保存' : '创建',
            onPress: () => saveMaterial(),
            disabled: busy,
          }}
          close={() => setEditorOpen(false)}
        >
          <Label>类型</Label>
          <Choices
            items={[
              ['link', '网页链接'],
              ['text', '文本'],
              ['image', '图片'],
              ['file', '文件'],
            ]}
            value={draft.type}
            onChange={(v) => setDraft((prev) => ({ ...prev, type: v as MaterialType }))}
          />
          <Label>状态</Label>
          <Choices
            items={[
              ['pending', '待整理'],
              ['active', '已整理'],
              ['archived', '已归档'],
            ]}
            value={draft.status}
            onChange={(v) => setDraft((prev) => ({ ...prev, status: v as MaterialStatus }))}
          />
          <Field
            placeholder="标题（可留空）"
            maxLength={300}
            value={draft.title}
            onChangeText={(title) => setDraft((prev) => ({ ...prev, title }))}
          />
          <Field
            multiline
            placeholder={draft.type === 'link' ? '链接地址或网页正文' : '正文'}
            value={draft.content_text}
            onChangeText={(content_text) => setDraft((prev) => ({ ...prev, content_text }))}
            style={{ minHeight: 110, textAlignVertical: 'top' }}
          />
          <Field
            multiline
            placeholder="备注：补充说明、整理思路、后续动作"
            value={draft.note}
            onChangeText={(note) => setDraft((prev) => ({ ...prev, note }))}
            style={{ minHeight: 90, textAlignVertical: 'top' }}
          />
          <Field
            placeholder="标签，用逗号分隔"
            value={draft.tagsText}
            onChangeText={(tagsText) => setDraft((prev) => ({ ...prev, tagsText }))}
          />
          {availableTags.length > 0 && (
            <>
              <Label>已有标签，点一下即可添加</Label>
              <View style={[s.row, { flexWrap: 'wrap' }]}>
                {availableTags.map((name) => (
                  <Pressable
                    key={name}
                    accessibilityRole="button"
                    onPress={() => appendTag(name)}
                    style={{
                      paddingHorizontal: 12,
                      paddingVertical: 8,
                      borderRadius: 16,
                      backgroundColor: c.card,
                    }}
                  >
                    <Text style={{ color: c.primary }}>{'# ' + name}</Text>
                  </Pressable>
                ))}
              </View>
            </>
          )}
          {draft.type === 'link' && isHttpUrl(draft.content_text) && (
            <Button plain label="打开链接" onPress={() => openUrl(draft.content_text.trim())} />
          )}
          <Label>{'附件（' + draft.assets.length + '）'}</Label>
          <Label>{'上传目录：' + uploadFolderPath}</Label>
          <Button plain label="选择上传目录" disabled={busy} onPress={() => setFolderOpen(true)} />
          {draft.assets.length === 0 && <Label>暂无附件</Label>}
          {draft.assets.map((asset, index) => (
            <View key={asset.file_id + '-' + index} style={[s.card, { backgroundColor: c.card }]}>
              <Text style={{ color: c.text, fontWeight: '600' }}>{asset.file.original_name}</Text>
              <Label>
                {asset.file.mime_type +
                  ' · ' +
                  Math.max(1, Math.round(asset.file.size / 1024)) +
                  ' KB'}
              </Label>
              <Button
                plain
                label="打开附件"
                onPress={() => openUrl(resolveFileUrl(asset.file.url, session.base))}
              />
              <View style={s.row}>
                <View style={{ flex: 1 }}>
                  <Button
                    plain
                    label="上移"
                    disabled={index === 0 || busy}
                    onPress={() => moveAsset(index, -1)}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Button
                    plain
                    label="下移"
                    disabled={index === draft.assets.length - 1 || busy}
                    onPress={() => moveAsset(index, 1)}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Button plain label="移除" disabled={busy} onPress={() => removeAsset(index)} />
                </View>
              </View>
            </View>
          ))}
          {NativeModules.NestPhone ? (
            <Button
              plain
              label={draft.type === 'image' ? '上传图片到文件库' : '上传附件到文件库'}
              disabled={busy}
              onPress={uploadAsset}
            />
          ) : (
            <Label>当前平台不支持选择文件</Label>
          )}
          {editingId ? null : (
            <Button plain label="再创一条" disabled={busy} onPress={() => saveMaterial(true)} />
          )}
          <Label>标题、正文、备注或附件至少填写一项；图片、文件类型必须有附件。</Label>
        </Sheet>
      )}
      {folderOpen && (
        <FolderPicker
          initialFolderId={uploadFolderId}
          onClose={() => setFolderOpen(false)}
          onPick={(id, path) => {
            setUploadFolderId(id)
            setUploadFolderPath(path || '全部文件')
          }}
        />
      )}
      <ImagePreview uri={preview} close={() => setPreview(null)} />
    </View>
  )
}
