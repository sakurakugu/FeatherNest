import React, { useEffect, useState } from 'react'
import { Alert, Text, View } from 'react-native'
import { useTheme } from '@react-navigation/native'
import type {
  FriendLinkAdminPayload,
  FriendLinkListResponse,
  FriendLinkRecord,
  FriendLinkSortField,
  FriendLinkStatus,
} from '../../../packages/modules/博客/src/friend-links/types'
import { Button, Field, styles as s } from './ui'
import { Card, Choices, Label, Page, Pager, Sheet, confirm, useData, useService } from './parts'
import { SearchFilterRow, SearchInput } from './searchFilter'
import {
  UNCATEGORIZED_CATEGORY,
  categoryFilterChoice,
  createCharacterIcon,
  friendLinkListPath,
  nameInitial,
  readCharacterIcon,
} from './content-admin/friendLinks'
import { LinkIcon } from './content-admin/LinkIcon'
import { formatDateTime, openExternalUrl } from './content-admin/common'

type IconMode = 'auto' | 'image' | 'character'
type FriendLinkDraft = {
  id: string
  name: string
  url: string
  description: string
  category: string
  status: FriendLinkStatus
  contactName: string
  contactEmail: string
  iconMode: IconMode
  imageUrl: string
}

const STATUS_LABEL: Record<FriendLinkStatus, string> = {
  pending: '待审核',
  approved: '已通过',
  rejected: '已拒绝',
}

/** 友链管理：状态 / 分类导航、筛选排序搜索、审核、编辑与回收站。 */
export function FriendLinksManage() {
  const { colors: c } = useTheme()
  const { api, act, busy } = useService()
  const [page, setPage] = useState(1)
  const [trash, setTrash] = useState(false)
  const [navMode, setNavMode] = useState<'status' | 'category'>('status')
  const [statusFilter, setStatusFilter] = useState<'' | FriendLinkStatus>('')
  const [categoryFilter, setCategoryFilter] = useState('')
  const [exchangeFilter, setExchangeFilter] = useState<'' | 'manual' | 'auto'>('')
  const [searchInput, setSearchInput] = useState('')
  const [search, setSearch] = useState('')
  const [sortBy, setSortBy] = useState<'' | FriendLinkSortField>('')
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc')
  const [draft, setDraft] = useState<FriendLinkDraft | null>(null)

  const queryKey = JSON.stringify([
    page,
    trash,
    statusFilter,
    categoryFilter,
    exchangeFilter,
    search,
    sortBy,
    sortOrder,
  ])
  const list = useData(
    (request) =>
      request<FriendLinkListResponse>(
        friendLinkListPath({
          page,
          status: statusFilter,
          trash,
          search,
          category: categoryFilter,
          exchange: exchangeFilter,
          sortBy,
          sortOrder,
        }),
      ),
    queryKey,
  )
  const { data, loading, error, reload } = list
  const categoriesSource = useData(
    (request) => request<string[]>('/friend-links/categories'),
    'friend-link-categories',
  )

  useEffect(() => {
    if (!data) return
    const maxPage = Math.max(1, data.pages)
    if (page > maxPage) setPage(maxPage)
  }, [data, page])

  const counts = data?.counts
  const filterCount =
    (trash ? 1 : 0) +
    (statusFilter ? 1 : 0) +
    (categoryFilter !== '' ? 1 : 0) +
    (exchangeFilter ? 1 : 0) +
    (sortBy ? 1 : 0)

  function toggleTrash() {
    setTrash(!trash)
    if (sortBy === 'created_at' || sortBy === 'deleted_at') setSortBy('')
    setPage(1)
  }

  function chooseNavigation(value: string) {
    const next = value === 'category' ? 'category' : 'status'
    setNavMode(next)
    if (next === 'status') setCategoryFilter('')
    else setStatusFilter('')
    setPage(1)
  }

  // 与云端一致：状态和分类共用同一组筛选，切换到其中一个会清除另一个。
  function chooseStatus(value: string) {
    setNavMode('status')
    setCategoryFilter('')
    setStatusFilter(value as '' | FriendLinkStatus)
    setPage(1)
  }

  function chooseCategory(value: string) {
    setNavMode('category')
    setStatusFilter('')
    setCategoryFilter(value)
    setPage(1)
  }

  function chooseExchange(value: string) {
    setExchangeFilter(value as '' | 'manual' | 'auto')
    setPage(1)
  }

  function changeSortBy(value: string) {
    const next = value as '' | FriendLinkSortField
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
    setStatusFilter('')
    setCategoryFilter('')
    setExchangeFilter('')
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

  function countForCategory(name: string) {
    return counts?.categories.find((item) => (item.category || '') === name)?.count ?? 0
  }

  const statusChoices: string[][] = [
    ['', '全部 ' + (counts?.total ?? 0)],
    ['pending', '待审核 ' + (counts?.pending ?? 0)],
    ['approved', '已通过 ' + (counts?.approved ?? 0)],
    ['rejected', '已拒绝 ' + (counts?.rejected ?? 0)],
  ]
  const categoryChoices: string[][] = [
    ['', '全部 ' + (counts?.total ?? 0)],
    [UNCATEGORIZED_CATEGORY, '未分类 ' + countForCategory('')],
    ...(counts?.categories ?? [])
      .filter((item) => item.category)
      .map((item) => [categoryFilterChoice(item.category), item.category + ' ' + item.count]),
  ]
  const dateField: FriendLinkSortField = trash ? 'deleted_at' : 'created_at'
  const sortFields: [FriendLinkSortField, string][] = [
    ['name', '网站名称'],
    ['url', '网站链接'],
    ['description', '描述'],
    ['status', '状态'],
    ['category', '分类'],
    ['is_auto_exchange', '来源'],
    ['contact_name', '联系人'],
    [dateField, trash ? '删除时间' : '创建时间'],
    ['updated_at', '最近编辑'],
  ]
  const sortChoices: string[][] = [
    ['', '默认排序'],
    ...sortFields.map(([value, label]) => [
      value,
      label + (sortBy === value ? (sortOrder === 'asc' ? ' ↑' : ' ↓') : ''),
    ]),
  ]

  // 编辑弹窗的分类选项：现有分类 + 当前记录中的自定义分类，保证旧数据可保留。
  const knownCategories = new Set<string>()
  for (const name of categoriesSource.data ?? []) {
    if (name && name.trim()) knownCategories.add(name.trim())
  }
  for (const item of counts?.categories ?? []) {
    if (item.category && item.category.trim()) knownCategories.add(item.category.trim())
  }
  if (draft?.category.trim()) knownCategories.add(draft.category.trim())
  const dialogCategoryChoices: string[][] = [
    ['', '未分类'],
    ...Array.from(knownCategories).map((name) => [name, name]),
  ]

  function draftLogo(value: FriendLinkDraft): string {
    if (value.iconMode === 'character') return createCharacterIcon(nameInitial(value.name))
    if (value.iconMode === 'image') return value.imageUrl.trim()
    return ''
  }

  function openCreate() {
    setDraft({
      id: '',
      name: '',
      url: '',
      description: '',
      category: '',
      status: 'approved',
      contactName: '',
      contactEmail: '',
      iconMode: 'auto',
      imageUrl: '',
    })
  }

  function openEdit(link: FriendLinkRecord) {
    if (trash) return
    const character = Boolean(readCharacterIcon(link.logo_url || ''))
    setDraft({
      id: link.id,
      name: link.name,
      url: link.url,
      description: link.description || '',
      category: link.category || '',
      status: link.status,
      contactName: link.contact_name || '',
      contactEmail: link.contact_email || '',
      iconMode: character ? 'character' : link.logo_url ? 'image' : 'auto',
      imageUrl: character ? '' : link.logo_url || '',
    })
  }

  function saveDraft() {
    if (!draft || busy) return
    const name = draft.name.trim()
    const url = draft.url.trim()
    if (!name) {
      Alert.alert('请填写网站名称')
      return
    }
    if (!url) {
      Alert.alert('请填写网站链接')
      return
    }
    if (!/^https?:\/\/\S+$/i.test(url)) {
      Alert.alert('网站链接格式有误', '请输入以 http:// 或 https:// 开头的网址')
      return
    }
    if (draft.iconMode === 'image' && !draft.imageUrl.trim()) {
      Alert.alert('请填写图标图片 URL', '也可以改用自动获取或字符图标')
      return
    }
    const payload: FriendLinkAdminPayload = {
      name,
      url,
      description: draft.description.trim(),
      logo_url: draftLogo(draft),
      category: draft.category.trim(),
      status: draft.status,
      contact_name: draft.contactName.trim() || null,
      contact_email: draft.contactEmail.trim() || null,
    }
    const editingId = draft.id
    void act(async () => {
      if (editingId) await api<FriendLinkRecord>('/friend-links/' + editingId, 'PATCH', payload)
      else await api<FriendLinkRecord>('/friend-links', 'POST', payload)
      setDraft(null)
      reload()
      categoriesSource.reload()
    })
  }

  function settle(link: FriendLinkRecord, action: 'approve' | 'reject') {
    void act(async () => {
      await api('/friend-links/' + link.id + '/' + action, 'POST')
      reload()
    })
  }

  function restore(link: FriendLinkRecord) {
    void act(async () => {
      await api('/friend-links/' + link.id + '/restore', 'POST')
      reload()
    })
  }

  function remove(link: FriendLinkRecord) {
    confirm(
      trash ? '永久删除这个友链？' : '删除这个友链？',
      link.name + (trash ? '\n彻底删除后无法恢复。' : '\n删除后会移入回收站。'),
      () => {
        void act(async () => {
          await api(
            '/friend-links/' + link.id + '?permanent=' + (trash ? 'true' : 'false'),
            'DELETE',
          )
          reload()
        })
      },
    )
  }

  function emptyText() {
    if (filterCount || search) return '暂无符合条件的友链'
    if (trash) return '回收站暂无友链'
    return '暂无友链，点击「添加友链」开始整理友情链接。'
  }

  function renderRecord(link: FriendLinkRecord) {
    const contact = [link.contact_name, link.contact_email].filter(Boolean).join(' · ')
    return (
      <Card key={link.id}>
        <View style={[s.row, { alignItems: 'flex-start' }]}>
          <LinkIcon name={link.name} url={link.url} logoUrl={link.logo_url} size={40} />
          <View style={{ flex: 1 }}>
            <Text
              onPress={trash ? undefined : () => openEdit(link)}
              style={{ color: c.text, fontSize: 17, fontWeight: '600' }}
            >
              {link.name}
            </Text>
            <Label>
              {STATUS_LABEL[link.status] || link.status} · {link.category || '未分类'} ·{' '}
              {link.is_auto_exchange ? '自动交换' : '手动添加'}
            </Label>
          </View>
        </View>
        <Text
          accessibilityRole="link"
          onPress={() => openExternalUrl(link.url)}
          style={{ color: c.primary, fontSize: 14 }}
        >
          {link.url}
        </Text>
        <Label>{link.description || '暂无描述'}</Label>
        {contact ? <Label>联系人：{contact}</Label> : null}
        <Label>
          {(() => {
            if (trash) return '删除于 ' + formatDateTime(link.deleted_at)
            const created = formatDateTime(link.created_at)
            const updated = formatDateTime(link.updated_at)
            return created === updated
              ? '创建于 ' + created
              : '更新于 ' + updated + ' · 创建于 ' + created.slice(5)
          })()}
        </Label>
        <View style={[s.row, { flexWrap: 'wrap' }]}>
          {!trash && link.status === 'pending' ? (
            <>
              <Button plain label="通过" disabled={busy} onPress={() => settle(link, 'approve')} />
              <Button plain label="拒绝" disabled={busy} onPress={() => settle(link, 'reject')} />
            </>
          ) : null}
          {trash ? (
            <Button plain label="恢复" disabled={busy} onPress={() => restore(link)} />
          ) : (
            <Button plain label="编辑" disabled={busy} onPress={() => openEdit(link)} />
          )}
          <Button
            plain
            label={trash ? '彻底删除' : '删除'}
            disabled={busy}
            onPress={() => remove(link)}
          />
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
              <Label bold>列表范围</Label>
              <Choices
                items={[
                  ['active', '正常' + (trash ? '' : '（当前）')],
                  ['trash', '回收站 ' + (counts?.recycle_bin ?? 0)],
                ]}
                value={trash ? 'trash' : 'active'}
                onChange={(value) => {
                  if ((value === 'trash') !== trash) toggleTrash()
                }}
              />
              <Label bold>状态</Label>
              <Choices items={statusChoices} value={statusFilter} onChange={chooseStatus} />
              <Label bold>分类</Label>
              <Choices
                items={categoryChoices}
                value={categoryFilter}
                onChange={(value) => chooseCategory(value === categoryFilter ? '' : value)}
              />
              <Label bold>来源</Label>
              <Choices
                items={[
                  ['', '全部'],
                  ['manual', '手动添加'],
                  ['auto', '自动交换'],
                ]}
                value={exchangeFilter}
                onChange={chooseExchange}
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
              <Label>{filterCount ? '已选 ' + filterCount + ' 个条件' : '未设置筛选条件'}</Label>
              {filterCount > 0 ? (
                <Button plain label="清除筛选" disabled={loading} onPress={clearFilters} />
              ) : null}
            </>
          ),
        }}
      >
        <SearchInput
            placeholder="搜索网站、链接、描述或联系人"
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
          ? '共 ' + (counts?.recycle_bin ?? 0) + ' 个友链'
          : '共 ' + (counts?.active_total ?? 0) + ' 个友链'}
      </Label>
      {!trash ? (
        <View style={[s.row, { flexWrap: 'wrap' }]}>
          <Button label="添加友链" disabled={busy || loading} onPress={openCreate} />
        </View>
      ) : null}
      {loading && !data ? <Label>正在读取友链…</Label> : null}
      {!loading && error && !data ? <Label>友链列表暂时无法显示，请下拉重试。</Label> : null}
      {data && data.items.length === 0 ? <Label>{emptyText()}</Label> : null}
      {(data?.items ?? []).map(renderRecord)}
      {data ? <Pager page={page} total={Math.max(1, data.pages)} set={setPage} /> : null}
      {draft ? (
        <Sheet
          title={draft.id ? '编辑友链' : '添加友链'}
          busy={busy}
          action={{
            label: busy ? '保存中…' : '保存',
            onPress: saveDraft,
            disabled: busy,
          }}
          close={() => {
            if (!busy) setDraft(null)
          }}
        >
          <Label>{draft.id ? '更新网站信息与展示状态' : '添加一个新的友情链接'}</Label>
          <Label bold>网站名称（必填）</Label>
          <Field
            value={draft.name}
            onChangeText={(name) => setDraft({ ...draft, name })}
            placeholder="为这个网站起个名字"
            maxLength={100}
            editable={!busy}
          />
          <Label bold>网站链接（必填）</Label>
          <Field
            value={draft.url}
            onChangeText={(url) => setDraft({ ...draft, url })}
            placeholder="https://example.com"
            maxLength={500}
            autoCapitalize="none"
            keyboardType="url"
            editable={!busy}
          />
          <Label bold>描述</Label>
          <Field
            value={draft.description}
            onChangeText={(description) => setDraft({ ...draft, description })}
            placeholder="简单介绍这个网站，让访客了解它"
            maxLength={200}
            multiline
            editable={!busy}
            style={{ minHeight: 100, textAlignVertical: 'top' }}
          />
          <Label>{draft.description.length} / 200</Label>
          <Label bold>网站图标</Label>
          <View style={s.row}>
            <LinkIcon
              name={draft.name}
              url={draft.url}
              logoUrl={draftLogo(draft)}
              size={56}
            />
            <View style={{ flex: 1 }}>
              <Label>
                {draft.iconMode === 'character'
                  ? '用名称首字生成图标'
                  : '自动读取网站图标，失败时使用名称首字'}
              </Label>
            </View>
          </View>
          <Choices
            items={[
              ['auto', '自动获取'],
              ['image', '图片 URL'],
              ['character', '字符图标'],
            ]}
            value={draft.iconMode}
            onChange={(iconMode) => setDraft({ ...draft, iconMode: iconMode as IconMode })}
          />
          {draft.iconMode === 'image' ? (
            <Field
              value={draft.imageUrl}
              onChangeText={(imageUrl) => setDraft({ ...draft, imageUrl })}
              placeholder="https://example.com/logo.png"
              maxLength={500}
              autoCapitalize="none"
              keyboardType="url"
              editable={!busy}
            />
          ) : null}
          <Label bold>联系人</Label>
          <Field
            value={draft.contactName}
            onChangeText={(contactName) => setDraft({ ...draft, contactName })}
            placeholder="对方站长的称呼，选填"
            maxLength={100}
            editable={!busy}
          />
          <Label bold>联系邮箱</Label>
          <Field
            value={draft.contactEmail}
            onChangeText={(contactEmail) => setDraft({ ...draft, contactEmail })}
            placeholder="方便日后联系，选填"
            maxLength={255}
            autoCapitalize="none"
            keyboardType="email-address"
            editable={!busy}
          />
          <Label bold>分类</Label>
          <Choices
            items={dialogCategoryChoices}
            value={draft.category}
            onChange={(category) => setDraft({ ...draft, category })}
          />
          <Label bold>状态</Label>
          <Choices
            items={[
              ['pending', '待审核'],
              ['approved', '已通过'],
              ['rejected', '已拒绝'],
            ]}
            value={draft.status}
            onChange={(status) => setDraft({ ...draft, status: status as FriendLinkStatus })}
          />
        </Sheet>
      ) : null}
    </Page>
  )
}
