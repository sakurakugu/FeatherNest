import React, { useState } from 'react'
import { Alert, Clipboard, NativeModules, Share, Text, View } from 'react-native'
import { useTheme } from '@react-navigation/native'
import { Card, Choices, Label, Page, Pager, Sheet, confirm, useData, useService } from './parts'
import { Button, Field, styles as s } from './ui'
import { SearchFilterRow, SearchInput } from './searchFilter'
import type {
  ArticleOrganizationState,
  ArticleRecord,
  ArticleSortField,
  ArticleStatus,
  CategoryRecord,
  TagRecord,
} from '../../../packages/modules/文章/src/types'
import {
  ARTICLE_ORG_FILTERS,
  ARTICLE_ORG_OPTIONS,
  ARTICLE_SORT_OPTIONS,
  ARTICLE_STATUS_FILTERS,
  ARTICLE_STATUS_LABEL,
  ARTICLE_VISIBILITY_OPTIONS,
  ORGANIZATION_LABEL,
  articleDisplayTitle,
  articleListPath,
  buildArticleTransferPayload,
  errorMessage,
  formatDateTime,
  formatWordCount,
  parseArticleTransferText,
  type ArticleImportItem,
  type ArticleListResponse,
  type ArticleListItem,
  type ArticleStatusFilter,
} from './articles/common'
import { Badge, CheckMark, Chip } from './articles/widgets'
import { ArticlePreview } from './articles/ArticlePreview'
import { ArticleEditor } from './articles/ArticleEditor'

function dateStamp(): string {
  const now = new Date()
  const pad = (n: number) => String(n).padStart(2, '0')
  return now.getFullYear() + '-' + pad(now.getMonth() + 1) + '-' + pad(now.getDate())
}

/** 文章管理：列表筛选、回收站、批量操作、快速记录、转换与导入导出。 */
export function Articles() {
  const { colors: c } = useTheme()
  const { api, act, busy, session } = useService()
  const [trash, setTrash] = useState(false)
  const [page, setPage] = useState(1)
  const [searchInput, setSearchInput] = useState('')
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState<ArticleStatusFilter>('')
  const [orgFilter, setOrgFilter] = useState<'' | ArticleOrganizationState>('')
  const [categoryFilter, setCategoryFilter] = useState('all')
  const [tagFilter, setTagFilter] = useState<string[]>([])
  const [sortBy, setSortBy] = useState<'' | ArticleSortField>('')
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc')
  const [selected, setSelected] = useState<string[]>([])
  const [expandedId, setExpandedId] = useState<string | null>(null)
  const [editor, setEditor] = useState<{ id?: string } | null>(null)
  const [preview, setPreview] = useState<ArticleRecord | null>(null)
  const [previewLoading, setPreviewLoading] = useState(false)
  const [quickOpen, setQuickOpen] = useState(false)
  const [quickText, setQuickText] = useState('')
  const [transferOpen, setTransferOpen] = useState(false)
  const [importText, setImportText] = useState('')
  const [exportText, setExportText] = useState('')
  const [exportName, setExportName] = useState('')
  const [exportTotal, setExportTotal] = useState(0)
  const [convert, setConvert] = useState<{ id: string; target: 'todo' | 'material' } | null>(null)
  const [convertTitle, setConvertTitle] = useState('')
  const [convertContent, setConvertContent] = useState('')
  const [convertNote, setConvertNote] = useState('')
  const [convertType, setConvertType] = useState<'text' | 'link'>('text')
  const [bulk, setBulk] = useState<'organization' | 'tags' | 'visibility' | null>(null)
  const [bulkOrg, setBulkOrg] = useState<ArticleOrganizationState>('organized')
  const [bulkTagMode, setBulkTagMode] = useState<'add' | 'remove'>('add')
  const [bulkTagIds, setBulkTagIds] = useState<string[]>([])
  const [bulkVisibility, setBulkVisibility] = useState<ArticleStatus>('public')

  const listPath = articleListPath({
    page,
    trash,
    search,
    status: statusFilter,
    organizationState: orgFilter,
    category: categoryFilter,
    tagIds: tagFilter,
    sortBy,
    sortOrder,
  })
  const list = useData((api) => api<ArticleListResponse>(listPath), listPath)
  const categorySource = useData(
    (api) => api<CategoryRecord[]>('/articles/my/categories?is_deleted=' + (trash ? 'true' : 'false')),
    'articles:categories:' + trash,
  )
  const tagSource = useData((api) => api<TagRecord[]>('/tags/all'), 'articles:tags'),
    categories = categorySource.data ?? [],
    tags = tagSource.data ?? []
  const items = list.data?.items ?? []
  const selectedItems = items.filter((item) => selected.includes(item.id))
  const filterCount =
    (trash ? 1 : 0) +
    (statusFilter ? 1 : 0) +
    (orgFilter ? 1 : 0) +
    (categoryFilter !== 'all' ? 1 : 0) +
    (tagFilter.length ? 1 : 0) +
    (sortBy ? 1 : 0)
  function resetPaging() {
    setPage(1)
    setSelected([])
    setExpandedId(null)
  }

  function applySearch() {
    setSearch(searchInput.trim())
    resetPaging()
  }

  function clearFilters() {
    setStatusFilter('')
    setOrgFilter('')
    setCategoryFilter('all')
    setTagFilter([])
    setSortBy('')
    setSortOrder('desc')
    resetPaging()
  }

  function toggleTagFilter(id: string) {
    setTagFilter((current) =>
      current.includes(id) ? current.filter((item) => item !== id) : [...current, id],
    )
    resetPaging()
  }

  function reloadAll() {
    list.reload()
    categorySource.reload()
  }

  function deleteItem(item: ArticleListItem) {
    confirm(
      '移入回收站？',
      articleDisplayTitle(item.title) + '\n保留 30 天，期间可以随时从回收站恢复。',
      () =>
        void act(async () => {
          await api('/articles/' + item.id + '?permanent=false', 'DELETE')
          if (page > 1 && items.length <= 1) {
            setPage(page - 1)
            categorySource.reload()
          } else reloadAll()
        }),
    )
  }

  function deletePermanent(item: ArticleListItem) {
    confirm(
      '彻底删除文章？',
      articleDisplayTitle(item.title) +
        '\n这次无法恢复，文章和整理状态会被一起清除。',
      () =>
        void act(async () => {
          await api('/articles/' + item.id + '?permanent=true', 'DELETE')
          if (page > 1 && items.length <= 1) {
            setPage(page - 1)
            categorySource.reload()
          } else reloadAll()
        }),
    )
  }

  function restoreItem(item: ArticleListItem) {
    void act(async () => {
      await api('/articles/' + item.id + '/restore', 'POST')
      reloadAll()
    })
  }

  function togglePin(item: ArticleListItem) {
    void act(async () => {
      await api('/articles/' + item.id + '/pinned', 'PATCH', { pinned: !item.pinned })
      list.reload()
    })
  }

  function changeOrganizationState(item: ArticleListItem, state: ArticleOrganizationState) {
    if (item.organization_state === state) return
    void act(async () => {
      await api('/articles/' + item.id, 'PATCH', { organization_state: state })
      list.reload()
    })
  }

  function copyItemLink(item: ArticleListItem) {
    try {
      const origin = new URL(session.base).origin
      const link = origin + '/blog/' + encodeURIComponent(item.slug)
      Clipboard.setString(link)
      Alert.alert('文章链接已复制', link)
    } catch {
      Alert.alert('复制链接失败', '请检查接口地址')
    }
  }

  async function openPreview(item: ArticleListItem) {
    if (previewLoading) return
    setPreviewLoading(true)
    try {
      const detail = await api<ArticleRecord>(
        '/articles/my/' + item.id + '?is_deleted=' + (trash ? 'true' : 'false'),
      )
      setPreview(detail)
    } catch (error) {
      Alert.alert('读取文章失败', errorMessage(error))
    } finally {
      setPreviewLoading(false)
    }
  }

  function openConvert(item: ArticleListItem, target: 'todo' | 'material') {
    void act(async () => {
      const detail = await api<ArticleRecord>('/articles/my/' + item.id)
      setConvertTitle(detail.title || '')
      setConvertContent(detail.content || detail.excerpt || '')
      setConvertNote('')
      setConvertType('text')
      setConvert({ id: item.id, target })
    })
  }

  function submitConvert() {
    if (!convert) return
    if (!convertTitle.trim()) {
      Alert.alert('请填写标题')
      return
    }
    const target = convert.target
    void act(async () => {
      if (target === 'todo') {
        await api('/articles/my/' + convert.id + '/convert/todo', 'POST', {
          title: convertTitle.trim(),
          description: convertContent || null,
        })
      } else {
        await api('/articles/my/' + convert.id + '/convert/material', 'POST', {
          title: convertTitle.trim(),
          content_text: convertContent || null,
          note: convertNote || null,
          type: convertType,
        })
      }
      setConvert(null)
      list.reload()
      Alert.alert(target === 'todo' ? '已生成待办' : '已生成资料')
    })
  }

  function quickSaveArticle() {
    const content = quickText.trim()
    if (!content) return
    void act(async () => {
      await api('/articles/draft', 'POST', { content, organization_state: 'inbox' })
      setQuickText('')
      setQuickOpen(false)
      reloadAll()
      Alert.alert('已存入「待整理」')
    })
  }

  function quickSaveTodo() {
    const content = quickText.trim()
    if (!content) return
    void act(async () => {
      await api('/todos', 'POST', {
        title: content.split('\n')[0].slice(0, 300),
        description: content,
      })
      setQuickText('')
      setQuickOpen(false)
      Alert.alert('已存为待办事项')
    })
  }

  const EXPORT_QUERY =
    'is_deleted=false&category=all&sort_by=last_edited_at&sort_order=desc'

  function exportAll() {
    void act(async () => {
      const first = await api<ArticleListResponse>(
        '/articles/my/list?page=1&page_size=50&' + EXPORT_QUERY,
      )
      const summaries = [...first.items]
      for (let p = 2; p <= first.pages; p += 1) {
        const data = await api<ArticleListResponse>(
          '/articles/my/list?page=' + p + '&page_size=50&' + EXPORT_QUERY,
        )
        summaries.push(...data.items)
      }
      if (summaries.length === 0) throw Error('当前没有可导出的文章')
      const details: ArticleRecord[] = []
      for (const item of summaries) {
        details.push(await api<ArticleRecord>('/articles/my/' + item.id))
      }
      const payload = buildArticleTransferPayload(details)
      setExportText(JSON.stringify(payload, null, 2))
      setExportName('articles-' + dateStamp() + '.json')
      setExportTotal(payload.total)
      Alert.alert('已导出 ' + payload.total + ' 篇文章', '已生成 JSON，可以复制或系统分享保存')
    })
  }

  async function importItems(itemsToImport: ArticleImportItem[]) {
    await act(async () => {
      const result = await api<{ imported: number }>('/articles/import', 'POST', {
        version: 2,
        articles: itemsToImport,
      })
      Alert.alert('已导入 ' + result.imported + ' 篇文章')
      setImportText('')
      reloadAll()
      tagSource.reload()
    })
  }

  function importFromPaste() {
    const text = importText.trim()
    if (!text) {
      Alert.alert('请先粘贴 JSON 内容')
      return
    }
    let parsed: ArticleImportItem[]
    try {
      parsed = parseArticleTransferText(text, text.startsWith('{') ? '粘贴内容.json' : '粘贴内容.md')
    } catch (error) {
      Alert.alert('无法导入', errorMessage(error))
      return
    }
    void importItems(parsed)
  }

  function importFromFile() {
    const phone = NativeModules.NestPhone
    if (!phone) {
      Alert.alert('当前设备不支持选择文件', '可以把 JSON 内容粘贴到下方再导入')
      return
    }
    void act(async () => {
      const file = await phone.pick('file')
      if (!file) return
      let text = ''
      try {
        const response = await fetch(file.uri)
        text = await response.text()
      } catch {
        throw Error('无法读取所选文件，请把文件内容粘贴到下方再导入')
      }
      const parsed = parseArticleTransferText(text, file.name || '导入.json')
      const result = await api<{ imported: number }>('/articles/import', 'POST', {
        version: 2,
        articles: parsed,
      })
      Alert.alert('已导入 ' + result.imported + ' 篇文章')
      setImportText('')
      reloadAll()
      tagSource.reload()
    })
  }

  function toggleSelect(id: string) {
    setSelected((current) =>
      current.includes(id) ? current.filter((item) => item !== id) : [...current, id],
    )
  }

  function toggleSelectAll() {
    setSelected(selected.length === items.length ? [] : items.map((item) => item.id))
  }

  /** 批量操作：逐篇调用既有接口，统计成功与失败后统一刷新列表。 */
  async function doBatch(
    label: string,
    run: (item: ArticleListItem) => Promise<unknown>,
    removed = false,
  ) {
    const targets = selectedItems
    let ok = 0
    const failures: string[] = []
    for (const item of targets) {
      try {
        await run(item)
        ok += 1
      } catch (error) {
        failures.push(articleDisplayTitle(item.title) + '：' + errorMessage(error))
      }
    }
    setSelected([])
    if (removed && page > 1 && targets.length === items.length) {
      setPage(page - 1)
      categorySource.reload()
    } else reloadAll()
    if (failures.length) {
      throw Error(
        label +
          '：成功 ' +
          ok +
          ' 篇，失败 ' +
          failures.length +
          ' 篇。' +
          failures.slice(0, 3).join('；'),
      )
    }
    Alert.alert(label + '完成', '已处理 ' + ok + ' 篇文章')
  }

  function bulkDelete() {
    if (selectedItems.length === 0) return
    confirm(
      trash ? '彻底删除所选文章？' : '把所选文章移入回收站？',
      '共 ' + selectedItems.length + ' 篇' + (trash ? '，这次无法恢复。' : '，保留 30 天，可随时恢复。'),
      () =>
        void act(() =>
          doBatch(
            trash ? '批量彻底删除' : '批量移入回收站',
            (item) =>
              api('/articles/' + item.id + '?permanent=' + (trash ? 'true' : 'false'), 'DELETE'),
            true,
          ),
        ),
    )
  }

  function bulkRestore() {
    if (selectedItems.length === 0) return
    void act(() =>
      doBatch('批量恢复', (item) => api('/articles/' + item.id + '/restore', 'POST')),
    )
  }

  function bulkPin(pinned: boolean) {
    if (selectedItems.length === 0) return
    void act(() =>
      doBatch(pinned ? '批量置顶' : '批量取消置顶', (item) =>
        api('/articles/' + item.id + '/pinned', 'PATCH', { pinned }),
      ),
    )
  }

  function runBulkOrganization() {
    const targets = selectedItems.filter((item) => item.organization_state !== bulkOrg)
    if (targets.length === 0) {
      Alert.alert('没有需要修改的文章')
      return
    }
    setBulk(null)
    void act(async () => {
      try {
        await doBatchSelection(
          targets,
          '批量修改整理状态',
          (item) => api('/articles/' + item.id, 'PATCH', { organization_state: bulkOrg }),
        )
      } finally {
        reloadAll()
      }
    })
  }

  /** 指定目标的批量操作（与当前勾选列表分离，做前置过滤时使用）。 */
  async function doBatchSelection(
    targets: ArticleListItem[],
    label: string,
    run: (item: ArticleListItem) => Promise<unknown>,
  ) {
    let ok = 0
    const failures: string[] = []
    for (const item of targets) {
      try {
        await run(item)
        ok += 1
      } catch (error) {
        failures.push(articleDisplayTitle(item.title) + '：' + errorMessage(error))
      }
    }
    setSelected([])
    if (failures.length) {
      throw Error(
        label + '：成功 ' + ok + ' 篇，失败 ' + failures.length + ' 篇。' + failures.slice(0, 3).join('；'),
      )
    }
    Alert.alert(label + '完成', '已处理 ' + ok + ' 篇文章')
  }

  function runBulkTags() {
    if (bulkTagIds.length === 0) {
      Alert.alert('请选择要' + (bulkTagMode === 'add' ? '添加' : '移除') + '的标签')
      return
    }
    const targets = selectedItems.filter((item) => {
      const current = item.tags.map((tag) => tag.id)
      return bulkTagMode === 'add'
        ? bulkTagIds.some((id) => !current.includes(id))
        : bulkTagIds.some((id) => current.includes(id))
    })
    if (targets.length === 0) {
      Alert.alert('所选文章没有需要变更的标签')
      return
    }
    setBulk(null)
    void act(async () => {
      try {
        await doBatchSelection(targets, bulkTagMode === 'add' ? '批量添加标签' : '批量移除标签', (item) => {
          const current = item.tags.map((tag) => tag.id)
          const next =
            bulkTagMode === 'add'
              ? Array.from(new Set([...current, ...bulkTagIds]))
              : current.filter((id) => !bulkTagIds.includes(id))
          return api('/articles/' + item.id, 'PATCH', { tag_ids: next })
        })
      } finally {
        reloadAll()
      }
    })
  }

  function runBulkVisibility() {
    if (selectedItems.length === 0) return
    setBulk(null)
    void act(async () => {
      try {
        await doBatchSelection(selectedItems, '批量设置可见性', (item) => {
          if (bulkVisibility === 'private') {
            if (item.status === 'private') return Promise.resolve(undefined)
            return api('/articles/blog/' + item.id + '/withdraw', 'POST')
          }
          return api('/articles/blog/' + item.id + '/publish', 'POST', {
            expected_revision: item.revision,
            visibility: bulkVisibility,
          })
        })
      } finally {
        list.reload()
      }
    })
  }

  function renderItem(item: ArticleListItem) {
    const isOpen = expandedId === item.id
    // 创建与最后编辑一致时只显示一次时间；跨天时创建时间省略同一年份，避免折行。
    const editedText = formatDateTime(item.last_edited_at)
    const createdText = formatDateTime(item.article_created_at || item.created_at)
    const timeText =
      editedText === createdText
        ? '发布于 ' + createdText
        : '编辑于 ' +
          editedText +
          ' · 创建于 ' +
          (editedText.slice(0, 4) === createdText.slice(0, 4)
            ? createdText.slice(5)
            : createdText)
    return (
      <Card key={item.id}>
        <View style={[s.row, { flexWrap: 'wrap' }]}>
          <CheckMark
            checked={selected.includes(item.id)}
            label={selected.includes(item.id) ? '已选择' : '选择'}
            onPress={() => toggleSelect(item.id)}
          />
          {item.pinned ? <Badge label="置顶" /> : null}
          {item.source_url ? <Badge label="转载" /> : null}
          <Badge label={ARTICLE_STATUS_LABEL[item.status] ?? item.status} />
          <Badge label={ORGANIZATION_LABEL[item.organization_state] ?? item.organization_state} />
          {item.has_unpublished_changes ? <Badge label="有未发布修改" /> : null}
        </View>
        <Text
          style={{ color: c.text, fontSize: 17, fontWeight: '600' }}
          onPress={() => {
            if (trash) void openPreview(item)
            else setEditor({ id: item.id })
          }}
        >
          {articleDisplayTitle(item.title)}
        </Text>
        <Label>
          {item.category?.name ?? '未分类'} · {formatWordCount(item.word_count)}
        </Label>
        {item.tags.length > 0 ? (
          <Label>{'标签：' + item.tags.map((tag) => tag.name).join('、')}</Label>
        ) : null}
        {item.series ? (
          <Label>
            {'系列：' + item.series + (item.series_order != null ? ' · 序号 ' + item.series_order : '')}
          </Label>
        ) : null}
        <Label>{timeText}</Label>
        {item.converted_items.length > 0 ? (
          <Label>
            已转：
            {item.converted_items
              .map((entry) => (entry.target_type === 'todo' ? '待办' : '资料'))
              .join('、')}
          </Label>
        ) : null}
        <View style={[s.row, { flexWrap: 'wrap' }]}>
          {trash ? (
            <Button plain label="预览" onPress={() => void openPreview(item)} />
          ) : (
            <Button plain label="编辑" onPress={() => setEditor({ id: item.id })} />
          )}
          {!trash && <Button plain label="预览" onPress={() => void openPreview(item)} />}
          {trash && <Button plain label="恢复" onPress={() => restoreItem(item)} />}
          <Button
            plain
            label={isOpen ? '收起操作' : '更多操作'}
            onPress={() => setExpandedId(isOpen ? null : item.id)}
          />
        </View>
        {isOpen && (
          <View style={{ gap: 10 }}>
            <Button plain label="复制文章链接" onPress={() => copyItemLink(item)} />
            {!trash && (
              <Button
                plain
                label={item.pinned ? '取消置顶' : '置顶文章'}
                onPress={() => togglePin(item)}
              />
            )}
            {!trash && (
              <>
                <Label>整理状态</Label>
                <View style={[s.row, { flexWrap: 'wrap' }]}>
                  {ARTICLE_ORG_OPTIONS.map(([value, label]) => (
                    <Chip
                      key={value}
                      label={label}
                      active={item.organization_state === value}
                      onPress={() =>
                        changeOrganizationState(item, value as ArticleOrganizationState)
                      }
                    />
                  ))}
                </View>
                <Button plain label="转待办" onPress={() => openConvert(item, 'todo')} />
                <Button plain label="转资料" onPress={() => openConvert(item, 'material')} />
              </>
            )}
            {item.converted_items.map((entry) => (
              <Button
                key={entry.id}
                plain
                label={entry.target_type === 'todo' ? '查看关联待办' : '查看关联资料'}
                onPress={() =>
                  Alert.alert(
                    entry.target_type === 'todo' ? '关联的待办' : '关联的资料',
                    '目标 ID：' + entry.target_id + '\n可在对应的待办或资料库页面查看。',
                  )
                }
              />
            ))}
            {trash ? (
              <Button plain label="彻底删除" onPress={() => deletePermanent(item)} />
            ) : (
              <Button plain label="移入回收站" onPress={() => deleteItem(item)} />
            )}
          </View>
        )}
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
              <Label bold>列表范围</Label>
              <Choices
                items={[['0', '正常'], ['1', '回收站']]}
                value={trash ? '1' : '0'}
                onChange={(value) => {
                  const next = value === '1'
                  if (next === trash) return
                  setTrash(next)
                  setCategoryFilter('all')
                  resetPaging()
                }}
              />
              <Label bold>状态</Label>
              <Choices
                items={ARTICLE_STATUS_FILTERS}
                value={statusFilter}
                onChange={(value) => {
                  setStatusFilter(value as ArticleStatusFilter)
                  resetPaging()
                }}
              />
              <Label bold>整理状态</Label>
              <Choices
                items={ARTICLE_ORG_FILTERS}
                value={orgFilter}
                onChange={(value) => {
                  setOrgFilter(value as '' | ArticleOrganizationState)
                  resetPaging()
                }}
              />
              <Label bold>分类</Label>
              <Choices
                items={[
                  ['all', '全部'],
                  ['uncategorized', '未分类'],
                  ...categories.map((item) => [item.id, item.name]),
                ]}
                value={categoryFilter}
                onChange={(value) => {
                  setCategoryFilter(value)
                  resetPaging()
                }}
              />
              <Label bold>标签（可多选，命中任一）</Label>
              <View style={[s.row, { flexWrap: 'wrap' }]}>
                {tags.map((tag) => (
                  <Chip
                    key={tag.id}
                    label={tag.name}
                    active={tagFilter.includes(tag.id)}
                    onPress={() => toggleTagFilter(tag.id)}
                  />
                ))}
                {tags.length === 0 && <Label>暂无标签</Label>}
              </View>
              <Label bold>排序字段</Label>
              <Choices
                items={ARTICLE_SORT_OPTIONS}
                value={sortBy}
                onChange={(value) => {
                  setSortBy(value as '' | ArticleSortField)
                  if (value) setSortOrder('asc')
                  resetPaging()
                }}
              />
              <Label bold>排序方向</Label>
              <Choices
                items={[['asc', '升序'], ['desc', '降序']]}
                value={sortOrder}
                onChange={(value) => {
                  setSortOrder(value === 'asc' ? 'asc' : 'desc')
                  resetPaging()
                }}
              />
              <Label>默认视图按最近编辑倒序；选择排序字段后才按所选方向排序。</Label>
              {filterCount > 0 && <Button plain label="清除筛选" onPress={clearFilters} />}
            </>
          ),
        }}
      >
        <SearchInput
            placeholder="搜索文章标题或正文，回车确认"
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
      {trash && <Text style={[s.heading, { color: c.text }]}>回收站</Text>}
      <Label>
        {trash ? '回收站' : '文章列表'} · {list.data ? list.data.total + ' 篇' : '读取中…'}
      </Label>
      <View style={[s.row, { flexWrap: 'wrap' }]}>
        {!trash && <Button label="写文章" onPress={() => setEditor({})} />}
        {!trash && <Button plain label="快速记录" onPress={() => setQuickOpen(true)} />}
        {!trash && <Button plain label="迁移 / 导入导出" onPress={() => setTransferOpen(true)} />}
      </View>
      {selected.length > 0 && (
        <Card>
          <Label bold>已选 {selected.length} 篇</Label>
          <View style={[s.row, { flexWrap: 'wrap' }]}>
            <Button
              plain
              label={selected.length === items.length ? '取消全选' : '全选本页'}
              onPress={toggleSelectAll}
            />
            <Button plain label="清空选择" onPress={() => setSelected([])} />
            {trash ? (
              <>
                <Button plain label="批量恢复" onPress={bulkRestore} />
                <Button plain label="批量彻底删除" onPress={bulkDelete} />
              </>
            ) : (
              <>
                <Button plain label="批量整理状态" onPress={() => setBulk('organization')} />
                <Button plain label="批量置顶" onPress={() => bulkPin(true)} />
                <Button plain label="批量取消置顶" onPress={() => bulkPin(false)} />
                <Button
                  plain
                  label="批量加标签"
                  onPress={() => {
                    setBulkTagMode('add')
                    setBulkTagIds([])
                    setBulk('tags')
                  }}
                />
                <Button
                  plain
                  label="批量移除标签"
                  onPress={() => {
                    setBulkTagMode('remove')
                    setBulkTagIds([])
                    setBulk('tags')
                  }}
                />
                <Button plain label="批量设置可见性" onPress={() => setBulk('visibility')} />
                <Button plain label="批量移入回收站" onPress={bulkDelete} />
              </>
            )}
          </View>
        </Card>
      )}
      {list.loading && !list.data && <Label>正在读取文章…</Label>}
      {list.data && list.data.items.length === 0 && (
        <Label>{trash ? '回收站里还没有文章' : '还没有文章'}</Label>
      )}
      {items.map(renderItem)}
      <Pager
        page={page}
        total={list.data?.pages ?? 0}
        set={(next) => {
          setPage(next)
          setSelected([])
          setExpandedId(null)
        }}
      />
      {editor && (
        <ArticleEditor
          articleId={editor.id}
          onClose={() => setEditor(null)}
          onSaved={() => {
            setEditor(null)
            reloadAll()
          }}
        />
      )}
      {preview && (
        <Sheet title="文章预览" busy={false} close={() => setPreview(null)}>
          <ArticlePreview article={preview} session={session} />
        </Sheet>
      )}
      {quickOpen && (
        <Sheet title="快速记录" busy={busy} close={() => setQuickOpen(false)}>
          <Label>来不及想细节，就先存着。标题会自动取第一行，之后也可以再到编辑器里改。</Label>
          <Field
            multiline
            textAlignVertical="top"
            style={{ minHeight: 160 }}
            placeholder="随手写点什么…"
            maxLength={20000}
            value={quickText}
            onChangeText={setQuickText}
          />
          <Label>{quickText.length} 字 · 存入「待整理」</Label>
          <Button
            disabled={busy || !quickText.trim()}
            label="存入待整理"
            onPress={quickSaveArticle}
          />
          <Button
            plain
            disabled={busy || !quickText.trim()}
            label="存为待办事项"
            onPress={quickSaveTodo}
          />
        </Sheet>
      )}
      {convert && (
        <Sheet
          title={convert.target === 'todo' ? '生成待办' : '生成资料'}
          busy={busy}
          action={{
            label: busy ? '保存中…' : '创建',
            onPress: submitConvert,
            disabled: busy || !convertTitle.trim(),
          }}
          close={() => setConvert(null)}
        >
          <Field
            placeholder="标题"
            maxLength={300}
            value={convertTitle}
            onChangeText={setConvertTitle}
          />
          {convert.target === 'material' && (
            <Choices
              items={[['text', '文本'], ['link', '链接']]}
              value={convertType}
              onChange={(value) => setConvertType(value === 'link' ? 'link' : 'text')}
            />
          )}
          <Field
            multiline
            textAlignVertical="top"
            style={{ minHeight: 160 }}
            placeholder={
              convert.target === 'material' && convertType === 'link' ? '链接地址' : '内容'
            }
            value={convertContent}
            onChangeText={setConvertContent}
          />
          {convert.target === 'material' && (
            <Field placeholder="备注" value={convertNote} onChangeText={setConvertNote} />
          )}
        </Sheet>
      )}
      {transferOpen && (
        <Sheet title="迁移" busy={busy} close={() => setTransferOpen(false)}>
          <Label>
            把文章带进来，或者带走一份备份。Markdown 用来接手旧内容，JSON 用来完整还原。
          </Label>
          <Button
            label="选择文件导入（JSON / Markdown）"
            disabled={busy}
            onPress={importFromFile}
          />
          <Field
            multiline
            textAlignVertical="top"
            style={{ minHeight: 120 }}
            placeholder="或在这里粘贴 JSON / Markdown 内容"
            value={importText}
            onChangeText={setImportText}
          />
          <Button
            plain
            disabled={busy || !importText.trim()}
            label="导入粘贴的内容"
            onPress={importFromPaste}
          />
          <Label>
            导入不会覆盖已有文章：JSON 恢复整理状态及原始时间，发布信息仅作来源记录，不自动发布；Markdown
            进入“待整理”。图片保留链接，不包含图片文件。
          </Label>
          <Button plain disabled={busy} label="导出全部文章 JSON" onPress={exportAll} />
          {!!exportText && (
            <>
              <Label bold>
                {exportName}（{exportTotal} 篇）
              </Label>
              <Field
                multiline
                editable={false}
                style={{ minHeight: 160, fontSize: 12 }}
                value={exportText}
              />
              <View style={[s.row, { flexWrap: 'wrap' }]}>
                <Button
                  label="复制 JSON"
                  onPress={() => {
                    Clipboard.setString(exportText)
                    Alert.alert('已复制导出 JSON')
                  }}
                />
                <Button
                  plain
                  label="系统分享"
                  onPress={() => {
                    void Share.share({ title: exportName, message: exportText }).catch(() => undefined)
                  }}
                />
              </View>
            </>
          )}
        </Sheet>
      )}
      {bulk === 'organization' && (
        <Sheet
          title="批量修改整理状态"
          busy={busy}
          action={{
            label: busy ? '保存中…' : '确认',
            onPress: runBulkOrganization,
            disabled: busy,
          }}
          close={() => setBulk(null)}
        >
          <Label>将已选的 {selected.length} 篇文章设为：</Label>
          <Choices
            items={ARTICLE_ORG_OPTIONS}
            value={bulkOrg}
            onChange={(value) => setBulkOrg(value as ArticleOrganizationState)}
          />
        </Sheet>
      )}
      {bulk === 'tags' && (
        <Sheet
          title={bulkTagMode === 'add' ? '批量添加标签' : '批量移除标签'}
          busy={busy}
          action={{
            label: busy ? '保存中…' : '确认',
            onPress: runBulkTags,
            disabled: busy,
          }}
          close={() => setBulk(null)}
        >
          <Label>选择要{bulkTagMode === 'add' ? '添加' : '移除'}的标签（可多选）</Label>
          <View style={[s.row, { flexWrap: 'wrap' }]}>
            {tags.map((tag) => (
              <Chip
                key={tag.id}
                label={tag.name}
                active={bulkTagIds.includes(tag.id)}
                onPress={() =>
                  setBulkTagIds((current) =>
                    current.includes(tag.id)
                      ? current.filter((id) => id !== tag.id)
                      : [...current, tag.id],
                  )
                }
              />
            ))}
            {tags.length === 0 && <Label>暂无标签</Label>}
          </View>
        </Sheet>
      )}
      {bulk === 'visibility' && (
        <Sheet
          title="批量设置可见性"
          busy={busy}
          action={{
            label: busy ? '保存中…' : '确认',
            onPress: runBulkVisibility,
            disabled: busy,
          }}
          close={() => setBulk(null)}
        >
          <Label>将已选的 {selected.length} 篇文章设为：</Label>
          <Choices
            items={ARTICLE_VISIBILITY_OPTIONS}
            value={bulkVisibility}
            onChange={(value) => setBulkVisibility(value as ArticleStatus)}
          />
          <Label>公开或登录可见会以当前版本发布博客；私有会撤下已发布的博客。</Label>
        </Sheet>
      )}
    </Page>
  )
}
