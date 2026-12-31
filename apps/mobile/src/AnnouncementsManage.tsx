import React, { useEffect, useState } from 'react'
import { Alert, Text, View } from 'react-native'
import { useTheme } from '@react-navigation/native'
import { Button, Field, styles as s } from './ui'
import { Card, Choices, Label, Page, Pager, Sheet, confirm, useData, useService } from './parts'
import { SearchFilterRow, SearchInput } from './searchFilter'
import { ToggleSwitch } from './ToggleSwitch'
import {
  announcementListPath,
  announcementSortOptions,
  type AnnouncementContentState,
  type AnnouncementListResponse,
  type AnnouncementRecord,
  type AnnouncementSortField,
  type AnnouncementTab,
} from './content-admin/announcements'
import { countWords, formatDateTime, formatRelativeTime } from './content-admin/common'

type AnnouncementEditor = {
  id: string
  title: string
  content: string
  is_active: boolean
}

/** 公告管理：搜索、状态与正文筛选、排序、分页、新建编辑、上下架和回收站。 */
export function AnnouncementsManage() {
  const { colors: c } = useTheme()
  const { api, act, busy } = useService()
  const [page, setPage] = useState(1)
  const [trash, setTrash] = useState(false)
  const [tab, setTab] = useState<AnnouncementTab>('all')
  const [searchInput, setSearchInput] = useState('')
  const [search, setSearch] = useState('')
  const [contentState, setContentState] = useState<AnnouncementContentState>('all')
  const [sortBy, setSortBy] = useState<'' | AnnouncementSortField>('')
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc')
  const [expandedId, setExpandedId] = useState<string | null>(null)
  const [editor, setEditor] = useState<AnnouncementEditor | null>(null)

  const queryKey = JSON.stringify([page, trash, tab, search, contentState, sortBy, sortOrder])
  const list = useData(
    (request) =>
      request<AnnouncementListResponse>(
        announcementListPath({ page, trash, tab, search, contentState, sortBy, sortOrder }),
      ),
    queryKey,
  )
  const { data, loading, error, reload } = list

  // 当前页因删除或筛选变少时回到最后一页，避免停在空页。
  useEffect(() => {
    if (!data) return
    const maxPage = Math.max(1, data.pages)
    if (page > maxPage) setPage(maxPage)
  }, [data, page])

  function toggleTrash() {
    setTrash(!trash)
    setTab('all')
    setSearchInput('')
    setSearch('')
    setPage(1)
    setSortBy('')
    setSortOrder('desc')
    setExpandedId(null)
  }

  function chooseTab(value: string) {
    if (value === 'trash') {
      toggleTrash()
      return
    }
    if (trash) {
      setTrash(false)
      setSearchInput('')
      setSearch('')
      setSortBy('')
      setSortOrder('desc')
      setExpandedId(null)
    } else if (value === tab) {
      return
    }
    setTab(value as AnnouncementTab)
    setPage(1)
  }

  function applySearch() {
    const keyword = searchInput.trim()
    if (keyword === search) {
      reload()
      return
    }
    setSearch(keyword)
    setPage(1)
  }

  function changeContentState(value: string) {
    setContentState(value as AnnouncementContentState)
    setPage(1)
  }

  function changeSortBy(value: string) {
    const next = value as '' | AnnouncementSortField
    if (next === sortBy) return
    setSortBy(next)
    setSortOrder(next ? 'asc' : 'desc')
    setPage(1)
  }

  function changeSortOrder(value: string) {
    setSortOrder(value === 'asc' ? 'asc' : 'desc')
    setPage(1)
  }

  function clearFilters() {
    if (contentState === 'all') return
    setContentState('all')
    setPage(1)
  }

  function openCreate() {
    setEditor({ id: '', title: '', content: '', is_active: true })
  }

  function openEdit(record: AnnouncementRecord) {
    if (trash) return
    setEditor({
      id: record.id,
      title: record.title,
      content: record.content,
      is_active: record.is_active,
    })
  }

  function saveEditor() {
    if (!editor || busy) return
    const title = editor.title.trim()
    if (!title) {
      Alert.alert('请输入公告标题', '标题不能为空')
      return
    }
    if (title.length > 200) {
      Alert.alert('标题过长', '标题最多 200 个字符')
      return
    }
    const content = editor.content.trim()
    const payload = { title, content, is_active: editor.is_active }
    const creating = !editor.id
    const editingId = editor.id
    void act(async () => {
      if (creating) {
        await api<AnnouncementRecord>('/announcements', 'POST', payload)
      } else {
        await api<AnnouncementRecord>('/announcements/' + editingId, 'PATCH', payload)
      }
      setEditor(null)
      if (creating) {
        // 新建后回到默认列表，保证刚创建的公告一定可见。
        setTrash(false)
        setTab('all')
        setContentState('all')
        setSearchInput('')
        setSearch('')
        setPage(1)
        setSortBy('')
        setSortOrder('desc')
          setExpandedId(null)
      }
      reload()
    })
  }

  function toggleActive(record: AnnouncementRecord) {
    void act(async () => {
      await api<AnnouncementRecord>('/announcements/' + record.id, 'PATCH', {
        title: record.title,
        content: record.content,
        is_active: !record.is_active,
      })
      reload()
    })
  }

  function restore(record: AnnouncementRecord) {
    void act(async () => {
      await api<AnnouncementRecord>('/announcements/' + record.id + '/restore', 'POST')
      reload()
    })
  }

  function remove(record: AnnouncementRecord) {
    confirm(
      '移入回收站？',
      record.title + '\n保留 30 天，期间可以随时从回收站恢复。',
      () => {
        void act(async () => {
          await api('/announcements/' + record.id + '?permanent=false', 'DELETE')
          reload()
          Alert.alert('已移入回收站', record.title, [
            { text: '知道了', style: 'cancel' },
            { text: '撤销', onPress: () => restore(record) },
          ])
        })
      },
    )
  }

  function purge(record: AnnouncementRecord) {
    confirm(
      '彻底删除公告？',
      record.title + '\n这次无法恢复，公告会被永久删除。',
      () => {
        void act(async () => {
          await api('/announcements/' + record.id + '?permanent=true', 'DELETE')
          reload()
        })
      },
    )
  }

  function clearTrash() {
    if (!data?.trash_total) {
      Alert.alert('回收站已经是空的')
      return
    }
    const count = data.trash_total
    confirm(
      '清空回收站？',
      '回收站里的 ' + count + ' 条公告会被全部清除，无法恢复。',
      () => {
        void act(async () => {
          await api('/announcements/trash', 'DELETE')
          reload()
        })
      },
    )
  }

  const filterCount =
    (contentState !== 'all' ? 1 : 0) +
    (sortBy ? 1 : 0) +
    (trash || tab !== 'all' ? 1 : 0)
  const allCount = (data?.active_total ?? 0) + (data?.inactive_total ?? 0)
  const sortOptions = announcementSortOptions(trash)
  const sortChoices: string[][] = [
    ['', '默认（' + (trash ? '最近删除' : '最近创建') + '）'],
    ...sortOptions.map(([value, label]) => [
      value,
      label + (sortBy === value ? (sortOrder === 'asc' ? ' ↑' : ' ↓') : ''),
    ]),
  ]

  function emptyText() {
    if (trash) {
      return search
        ? '没有匹配的公告，换个关键字试试。'
        : '回收站是空的，删除的公告会在这里保留 30 天。'
    }
    if (search || contentState !== 'all') {
      return '没有符合条件的公告，换个关键字或清除筛选条件试试。'
    }
    return '还没有公告，点击「新建公告」发布第一条站点通知。'
  }

  function renderRecord(record: AnnouncementRecord) {
    const text = record.content.trim()
    const expanded = expandedId === record.id
    const longText = text.length > 90 || text.includes('\n')
    return (
      <Card key={record.id}>
        <Text
          onPress={trash ? undefined : () => openEdit(record)}
          style={{ color: c.text, fontSize: 17, fontWeight: '600' }}
        >
          {record.title}
        </Text>
        <View style={[s.row, { flexWrap: 'wrap' }]}>
          <Label>{record.is_active ? '生效中' : '已下架'}</Label>
          <Label>·</Label>
          <Label>{countWords(record.content)} 字</Label>
          {trash && record.deleted_at ? (
            <Label>· 删除于 {formatRelativeTime(record.deleted_at)}</Label>
          ) : null}
        </View>
        {text ? (
          <>
            <Text
              selectable
              numberOfLines={expanded ? undefined : 3}
              style={{ color: c.text, fontSize: 14, lineHeight: 21, opacity: 0.85 }}
            >
              {text}
            </Text>
            {longText ? (
              <Text
                accessibilityRole="button"
                onPress={() => setExpandedId(expanded ? null : record.id)}
                style={{ color: c.primary }}
              >
                {expanded ? '收起正文' : '展开正文'}
              </Text>
            ) : null}
          </>
        ) : (
          <Label>这条公告只有标题。</Label>
        )}
        <Label>
          {(() => {
            const created = formatDateTime(record.created_at)
            if (trash) {
              return '删除于 ' + formatDateTime(record.deleted_at) + ' · 创建于 ' + created.slice(5)
            }
            const updated = formatDateTime(record.updated_at)
            return created === updated
              ? '创建于 ' + created
              : '更新于 ' + updated + ' · 创建于 ' + created.slice(5)
          })()}
        </Label>
        <View style={[s.row, { flexWrap: 'wrap' }]}>
          {trash ? (
            <>
              <Button plain label="恢复" disabled={busy} onPress={() => restore(record)} />
              <Button
                plain
                label="彻底删除"
                disabled={busy}
                onPress={() => purge(record)}
              />
            </>
          ) : (
            <>
              <Button plain label="编辑" disabled={busy} onPress={() => openEdit(record)} />
              <Button
                plain
                label={record.is_active ? '下架' : '上架'}
                disabled={busy}
                onPress={() => toggleActive(record)}
              />
              <Button
                plain
                label="移入回收站"
                disabled={busy}
                onPress={() => remove(record)}
              />
            </>
          )}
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
              <Label bold>列表状态</Label>
              <Choices
                items={[
                  ['all', '全部 ' + allCount],
                  ['active', '生效中 ' + (data?.active_total ?? 0)],
                  ['inactive', '已下架 ' + (data?.inactive_total ?? 0)],
                  ['trash', '回收站 ' + (data?.trash_total ?? 0)],
                ]}
                value={trash ? 'trash' : tab}
                onChange={chooseTab}
              />
              <Label bold>正文</Label>
              <Choices
                items={[
                  ['all', '全部'],
                  ['has', '有正文'],
                  ['empty', '仅标题'],
                ]}
                value={contentState}
                onChange={changeContentState}
              />
              <Label bold>排序字段</Label>
              <Choices items={sortChoices} value={sortBy} onChange={changeSortBy} />
              {sortBy ? (
                <>
                  <Label bold>排序方向</Label>
                  <Choices
                    items={[
                      ['asc', '升序'],
                      ['desc', '降序'],
                    ]}
                    value={sortOrder}
                    onChange={changeSortOrder}
                  />
                </>
              ) : null}
              <Label>未选择排序字段时，列表默认按最近时间倒序。</Label>
              {filterCount > 0 ? (
                <Button plain label="清除筛选" disabled={loading} onPress={clearFilters} />
              ) : null}
            </>
          ),
        }}
      >
        <SearchInput
            placeholder="搜索公告标题或内容"
            maxLength={200}
            value={searchInput}
            onChangeText={(value) => {
              setSearchInput(value)
              if (!value && search) {
                setSearch('')
                setPage(1)
              }
            }}
          
            onSubmit={applySearch}
            disabled={loading}
          />
      </SearchFilterRow>
      {trash && <Text style={[s.heading, { color: c.text }]}>回收站</Text>}
      <Label>
        {trash
          ? '共 ' + (data?.trash_total ?? 0) + ' 条已删除公告 · 删除后保留 30 天'
          : '共 ' + allCount + ' 条公告 · ' + (data?.active_total ?? 0) + ' 条生效中'}
      </Label>
      <View style={[s.row, { flexWrap: 'wrap' }]}>
        {trash ? (
          <Button
            plain
            label="清空回收站"
            disabled={busy || loading || !data?.trash_total}
            onPress={clearTrash}
          />
        ) : (
          <Button label="新建公告" disabled={busy || loading} onPress={openCreate} />
        )}
      </View>
      {loading && !data ? <Label>正在读取公告…</Label> : null}
      {!loading && error && !data ? <Label>公告列表暂时无法显示，请下拉重试。</Label> : null}
      {data && data.items.length === 0 ? <Label>{emptyText()}</Label> : null}
      {(data?.items ?? []).map(renderRecord)}
      {data ? <Pager page={page} total={Math.max(1, data.pages)} set={setPage} /> : null}
      {editor ? (
        <Sheet
          title={editor.id ? '编辑公告' : '新建公告'}
          busy={busy}
          action={{
            label: busy ? '保存中…' : '保存',
            onPress: saveEditor,
            disabled: busy,
          }}
          close={() => {
            if (!busy) setEditor(null)
          }}
        >
          <Label>{editor.id ? '修改后立即同步到公告中心' : '发布后会出现在博客公告中心'}</Label>
          <Label bold>标题（必填）</Label>
          <Field
            value={editor.title}
            onChangeText={(title) => setEditor({ ...editor, title })}
            placeholder="一句话说清这条公告讲什么"
            maxLength={200}
            editable={!busy}
          />
          <Label>{editor.title.length} / 200</Label>
          <Label bold>内容</Label>
          <Field
            value={editor.content}
            onChangeText={(content) => setEditor({ ...editor, content })}
            placeholder="补充说明，留空也可以发布（列表会显示为仅标题）"
            maxLength={2000}
            multiline
            editable={!busy}
            style={{ minHeight: 160, textAlignVertical: 'top' }}
          />
          <Label>{editor.content.length} / 2000</Label>
          <Label>内容会按纯文本展示，暂不支持 Markdown。</Label>
          <View style={[s.row, { justifyContent: 'space-between' }]}>
            <View style={{ flex: 1 }}>
              <Label bold>立即生效</Label>
              <Label>关闭后公告会保存为「已下架」，之后可以在列表里重新上架。</Label>
            </View>
            <ToggleSwitch
              label="立即生效"
              value={editor.is_active}
              disabled={busy}
              onValueChange={(is_active) => setEditor({ ...editor, is_active })}
            />
          </View>
        </Sheet>
      ) : null}
    </Page>
  )
}
