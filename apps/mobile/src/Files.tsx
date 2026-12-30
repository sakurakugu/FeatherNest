import React, { useEffect, useRef, useState } from 'react'
import {
  Alert,
  Clipboard,
  Linking,
  NativeModules,
  Pressable,
  ScrollView,
  Share,
  Text,
  View,
} from 'react-native'
import { useTheme } from '@react-navigation/native'
import Ionicons from '@expo/vector-icons/Ionicons'
import { Button, Field, styles as s } from './ui'
import { SearchFilterRow, SearchInput } from './searchFilter'
import { Choices, Label, Page, Sheet, confirm, useData } from './parts'
import { AuthImage, errorText, formatTime, resolveFileUrl } from './content/mmShared'
import { Unauthorized } from './cloud'
import { BatchRenameSheet } from './files-browser/BatchRenameSheet'
import { FolderPickerSheet } from './files-browser/FolderPickerSheet'
import { ImageViewer } from './files-browser/ImageViewer'
import {
  PAGE_SIZE,
  PURPOSE_LABELS,
  SEARCH_SCOPE_OPTIONS,
  SORT_OPTIONS,
  VIEW_LABELS,
  VIEW_OPTIONS,
  buildBatchName,
  buildListEntries,
  entryKey,
  entryRef,
  extractFilePath,
  fileAffiliate,
  fileBadge,
  filesById,
  formatByteSize,
  invalidResourceNameMessage,
  isEditableEntry,
  isEditableFile,
  isImageFile,
  isReadonlyContentFile,
  isVideoFile,
  matchesKeyword,
  orderForBatchRename,
  sortListEntries,
  type BatchRenameConfig,
} from './files-browser/logic'
import type {
  BrowseData,
  FileBreadcrumbItem,
  FileExplorerData,
  FileFolderItem,
  FileItem,
  FilePageData,
  FileSearchData,
  FileSort,
  FileTrashData,
  FileTrashItem,
  FileView,
  ListEntry,
  ListFile,
  ListFolder,
  ResourceRef,
  ResourceType,
  SearchScope,
} from './files-browser/types'

export type FilesProps = {
  /** 由主代理注入的协议与凭证入口；不传时不显示。 */
  onOpenProtocols?: () => void
}

type MoreState = {
  key: string
  base: BrowseData | null
  folders: FileFolderItem[]
  files: FileItem[]
}

type RenameTarget = { type: ResourceType; id: string; name: string }
type ViewerState = { files: ListFile[]; index: number }
type PickedFile = { name?: string; type?: string; uri: string }

/** 文件管理：目录浏览、搜索、上传、重命名、移动、回收站与批量操作。 */
export function Files({ onOpenProtocols }: FilesProps) {
  const { colors: c } = useTheme()
  const [view, setView] = useState<FileView>('files')
  const [folderId, setFolderId] = useState<string | null>(null)
  const [sort, setSort] = useState<FileSort>('name-asc')
  const [scope, setScope] = useState<SearchScope>('current')
  const [keyword, setKeyword] = useState('')
  const [keywordInput, setKeywordInput] = useState('')
  const [more, setMore] = useState<MoreState>({ key: '', base: null, folders: [], files: [] })
  const [moreLoading, setMoreLoading] = useState(false)
  const [multi, setMulti] = useState(false)
  const [selected, setSelected] = useState<string[]>([])
  const [actionEntry, setActionEntry] = useState<ListEntry | null>(null)
  const [renameTarget, setRenameTarget] = useState<RenameTarget | null>(null)
  const [renameValue, setRenameValue] = useState('')
  const [newFolderOpen, setNewFolderOpen] = useState(false)
  const [newFolderName, setNewFolderName] = useState('')
  const [moveRefs, setMoveRefs] = useState<ResourceRef[] | null>(null)
  const [batchRenameOpen, setBatchRenameOpen] = useState(false)
  const [viewer, setViewer] = useState<ViewerState | null>(null)
  const [uploading, setUploading] = useState(false)
  const longPressed = useRef(false)

  const globalSearch = view !== 'trash' && scope === 'global' && keyword.trim().length > 0
  const queryKey =
    view === 'trash'
      ? 'trash'
      : globalSearch
        ? 'search:' + keyword
        : JSON.stringify(['list', view, folderId, sort, keyword])

  const listSource = useData<BrowseData>(async (api) => {
    if (view === 'trash') {
      return { kind: 'trash', trash: await api<FileTrashData>('/files/trash') }
    }
    if (globalSearch) {
      return {
        kind: 'search',
        search: await api<FileSearchData>(
          '/files/search?keyword=' + encodeURIComponent(keyword.trim()),
        ),
      }
    }
    const params = [
      'view=' + encodeURIComponent(view),
      'sort=' + encodeURIComponent(sort),
      'offset=0',
      'limit=' + PAGE_SIZE,
      'keyword=' + encodeURIComponent(keyword.trim()),
    ]
    if (view === 'files' && folderId) params.push('folder_id=' + encodeURIComponent(folderId))
    const pagePath = '/files/explorer/page?' + params.join('&')
    if (view === 'files') {
      const explorerPath =
        '/files/explorer?folders_only=true' +
        (folderId ? '&folder_id=' + encodeURIComponent(folderId) : '')
      const [page, explorer] = await Promise.all([
        api<FilePageData>(pagePath),
        api<FileExplorerData>(explorerPath),
      ])
      return { kind: 'list', page, explorer }
    }
    return { kind: 'list', page: await api<FilePageData>(pagePath), explorer: null }
  }, queryKey)

  const { data, loading, error, api, act, busy, session, reload } = listSource
  const queryKeyRef = useRef(queryKey)
  queryKeyRef.current = queryKey
  const dataRef = useRef<BrowseData | undefined>(data)
  dataRef.current = data

  const moreActive = !!data && more.base === data && more.key === queryKey
  const listPage = data?.kind === 'list' ? data.page : null
  const rawFolders: ListFolder[] =
    data?.kind === 'list'
      ? [...data.page.folders, ...(moreActive ? more.folders : [])]
      : data?.kind === 'search'
        ? data.search.folders
        : []
  const rawFiles: ListFile[] =
    data?.kind === 'list'
      ? [...data.page.files, ...(moreActive ? more.files : [])]
      : data?.kind === 'search'
        ? data.search.files
        : []
  const entries: ListEntry[] = sortListEntries(buildListEntries(rawFolders, rawFiles), sort)

  const totalFolders =
    listPage?.folder_count ?? (data?.kind === 'search' ? data.search.folders.length : 0)
  const totalFiles = listPage?.file_count ?? (data?.kind === 'search' ? data.search.files.length : 0)
  const loadedCount = rawFolders.length + rawFiles.length
  const hasMore = !!listPage && loadedCount < totalFolders + totalFiles
  const crumbs: FileBreadcrumbItem[] =
    data?.kind === 'list' && data.explorer
      ? data.explorer.breadcrumbs
      : view === 'files'
        ? [{ id: null, name: '全部文件' }]
        : []
  const parentFolderId = crumbs.length > 1 ? crumbs[crumbs.length - 2].id : null
  const pathText = crumbs.map((item) => item.name).join(' / ') || '全部文件'
  const isTrashView = view === 'trash'
  const selectionEnabled = !isTrashView
  const canUpload = view === 'files' && !globalSearch
  const canCreateFolder = view === 'files' && !globalSearch
  const showSelectors = selectionEnabled && (multi || selected.length > 0)

  const trashItems = data?.kind === 'trash' ? data.trash.items : []
  const filteredTrash = isTrashView ? trashItems.filter((item) => matchesKeyword(item.name, keyword)) : []
  const entryKeysString = entries.map(entryKey).join(',')
  const selectedEntries = entries.filter((entry) => selected.includes(entryKey(entry)))
  const allLoadedSelected =
    entries.length > 0 && entries.every((entry) => selected.includes(entryKey(entry)))
  const selectedEditable = selectedEntries.length > 0 && selectedEntries.every(isEditableEntry)
  const keywordTrimmed = keyword.trim()
  const filterCount =
    (view !== 'files' ? 1 : 0) +
    (scope !== 'current' ? 1 : 0) +
    (sort !== 'name-asc' ? 1 : 0)

  useEffect(() => {
    if (!selected.length) return
    const visible = new Set(entryKeysString ? entryKeysString.split(',') : [])
    const next = selected.filter((key) => visible.has(key))
    if (next.length !== selected.length) {
      setSelected(next)
      if (!next.length) setMulti(false)
    }
    // 只按当前列表裁剪选择，防止搜索或刷新后保留看不见的条目。
  }, [entryKeysString])

  let summary = ''
  if (data?.kind === 'trash') {
    summary = keywordTrimmed
      ? '回收站筛选“' + keywordTrimmed + '”：' + filteredTrash.length + ' / ' + trashItems.length + ' 项'
      : '回收站共 ' + trashItems.length + ' 项资源'
  } else if (data?.kind === 'search') {
    summary =
      '跨目录搜索“' +
      keywordTrimmed +
      '”：' +
      data.search.folders.length +
      ' 个文件夹、' +
      data.search.files.length +
      ' 个文件'
  } else if (listPage) {
    const prefix = keywordTrimmed ? '关键词“' + keywordTrimmed + '”匹配 ' : ''
    summary =
      view === 'files'
        ? prefix + listPage.folder_count + ' 个文件夹、' + listPage.file_count + ' 个文件'
        : prefix + VIEW_LABELS[view] + ' ' + listPage.file_count + ' 个'
  }

  const emptyText = isTrashView
    ? keywordTrimmed
      ? '回收站筛选无结果'
      : '回收站为空'
    : globalSearch
      ? '没有找到匹配的资源'
      : view === 'article-images'
        ? keywordTrimmed
          ? '当前文章图片筛选无结果'
          : '当前还没有文章图片'
        : view === 'moment-images'
          ? keywordTrimmed
            ? '当前动态图片筛选无结果'
            : '当前还没有动态图片'
          : view === 'media-assets'
            ? keywordTrimmed
              ? '当前文娱图片筛选无结果'
              : '当前还没有文娱图片'
            : keywordTrimmed
              ? '当前目录筛选无结果'
              : '当前目录为空，可上传文件或新建文件夹'

  const searchPlaceholder = scope === 'global' && view !== 'trash'
    ? '跨目录搜索文件夹和文件'
    : isTrashView
      ? '搜索回收站资源'
      : view === 'article-images'
        ? '搜索当前文章图片'
        : view === 'moment-images'
          ? '搜索当前动态图片'
          : view === 'media-assets'
            ? '搜索当前文娱图片'
            : '搜索当前目录中的文件夹和文件'

  function exitSelection() {
    setMulti(false)
    setSelected([])
  }

  function applySearch() {
    if (busy) return
    const next = keywordInput.trim()
    setKeywordInput(next)
    exitSelection()
    if (next === keyword) reload()
    else setKeyword(next)
  }

  function clearSearch() {
    setKeywordInput('')
    if (keyword) {
      setKeyword('')
      exitSelection()
    }
  }

  function changeView(next: FileView) {
    if (busy) return
    if (next === view) {
      // 在目录里再次点「全部文件」视为回到根目录。
      if (next === 'files' && (folderId !== null || scope !== 'current' || !!keyword || !!keywordInput)) {
        goFolder(null)
      }
      return
    }
    exitSelection()
    setActionEntry(null)
    setView(next)
    setFolderId(null)
    setScope('current')
    setKeyword('')
    setKeywordInput('')
  }

  /** 进入某个普通目录；由面包屑、文件夹行和跨目录搜索结果共用。 */
  function goFolder(nextFolderId: string | null) {
    exitSelection()
    setActionEntry(null)
    setView('files')
    setFolderId(nextFolderId)
    setScope('current')
    setKeyword('')
    setKeywordInput('')
  }

  function enterMulti(entry: ListEntry) {
    if (!selectionEnabled) return
    setMulti(true)
    const key = entryKey(entry)
    setSelected((prev) => (prev.includes(key) ? prev : [...prev, key]))
  }

  function toggleSelected(entry: ListEntry) {
    if (!selectionEnabled) return
    const key = entryKey(entry)
    const next = selected.includes(key) ? selected.filter((item) => item !== key) : [...selected, key]
    setSelected(next)
    if (!next.length) setMulti(false)
  }

  function toggleSelectAll() {
    if (allLoadedSelected) {
      setSelected([])
      setMulti(false)
      return
    }
    setSelected(entries.map(entryKey))
    setMulti(true)
  }

  function openExternal(file: ListFile) {
    const url = resolveFileUrl(file.url, session.base)
    if (!url) {
      Alert.alert('无法打开文件', '文件链接为空')
      return
    }
    void Linking.openURL(url).catch((reason) => {
      Alert.alert('无法打开文件', errorText(reason, '请检查系统是否支持该文件类型'))
    })
  }

  function openEntry(entry: ListEntry) {
    if (busy) return
    if (entry.kind === 'folder') {
      goFolder(entry.id)
      return
    }
    const file = entry.file
    if (isImageFile(file)) {
      const images: ListFile[] = []
      for (const item of entries) {
        if (item.kind === 'file' && isImageFile(item.file)) images.push(item.file)
      }
      const index = images.findIndex((item) => item.id === file.id)
      if (index >= 0) {
        setViewer({ files: images, index })
        return
      }
    }
    openExternal(file)
  }

  function openContainingFolder(entry: ListEntry) {
    if (busy) return
    if (entry.kind === 'folder') {
      goFolder(entry.folder.parent_id)
      return
    }
    if (isReadonlyContentFile(entry.file)) {
      Alert.alert('无法打开所在目录', '该图片由原编辑器管理，没有普通文件夹位置。')
      return
    }
    goFolder(entry.file.folder_id)
  }

  function copyLink(file: ListFile) {
    const absolute = resolveFileUrl(file.url, session.base)
    const value = absolute ? extractFilePath(absolute) : ''
    if (!value) {
      Alert.alert('无法复制链接', '文件链接为空')
      return
    }
    try {
      Clipboard.setString(value)
      Alert.alert(isImageFile(file) ? '图片链接已复制' : '文件链接已复制', value)
    } catch (reason) {
      Alert.alert('复制失败', errorText(reason))
    }
  }

  function shareLink(file: ListFile) {
    const absolute = resolveFileUrl(file.url, session.base)
    if (!absolute) {
      Alert.alert('无法分享链接', '文件链接为空')
      return
    }
    void Share.share({ title: file.original_name, message: absolute }).catch((reason) => {
      Alert.alert('分享失败', errorText(reason))
    })
  }

  function beginMove(refs: ResourceRef[]) {
    if (busy && refs.length > 0) return
    if (!refs.length) return
    setActionEntry(null)
    setMoveRefs(refs)
  }

  function confirmMove(targetId: string | null, targetPath: string) {
    const refs = moveRefs
    setMoveRefs(null)
    if (!refs || !refs.length) return
    void act(async () => {
      const results = await Promise.allSettled(
        refs.map((ref) =>
          ref.type === 'folder'
            ? api('/files/folders/' + ref.id + '/move', 'PATCH', { parent_id: targetId })
            : api('/files/' + ref.id + '/move', 'PATCH', { folder_id: targetId }),
        ),
      )
      const rejected = results.filter(
        (result): result is PromiseRejectedResult => result.status === 'rejected',
      )
      const unauthorized = rejected.find((result) => result.reason instanceof Unauthorized)
      if (unauthorized) throw unauthorized.reason
      exitSelection()
      reload()
      const failed = rejected.length
      if (failed > 0) {
        Alert.alert(
          '部分资源未移动',
          results.length - failed +
            ' 项成功，' +
            failed +
            ' 项失败：' +
            errorText(rejected[0]?.reason),
        )
      } else {
        Alert.alert('移动完成', '已移动到「' + (targetPath || '全部文件') + '」')
      }
    })
  }

  function requestDeleteEntries(targets: ListEntry[]) {
    if (!targets.length) return
    const single = targets.length === 1
    const first = targets[0]
    const title = single
      ? first.kind === 'folder'
        ? '删除文件夹？'
        : '删除文件？'
      : '删除选中的 ' + targets.length + ' 项资源？'
    const detail =
      single && first.kind === 'folder'
        ? '“' + first.name + '”及其中的内容会移入回收站，之后可在回收站中恢复。'
        : single
          ? '“' + first.name + '”会移入回收站，之后可在回收站中恢复。'
          : '共 ' + targets.length + ' 项资源会移入回收站，之后可在回收站中恢复。'
    confirm(title, detail, () => {
      setActionEntry(null)
      void act(async () => {
        const results = await Promise.allSettled(
          targets.map((entry) =>
            entry.kind === 'folder'
              ? api('/files/folders/' + entry.id, 'DELETE')
              : api('/files/' + entry.id, 'DELETE'),
          ),
        )
        const rejected = results.filter(
          (result): result is PromiseRejectedResult => result.status === 'rejected',
        )
        const unauthorized = rejected.find((result) => result.reason instanceof Unauthorized)
        if (unauthorized) throw unauthorized.reason
        exitSelection()
        let jumped = false
        if (view === 'files') {
          const hit = crumbs.findIndex(
            (crumb) =>
              crumb.id !== null &&
              targets.some((entry) => entry.kind === 'folder' && entry.id === crumb.id),
          )
          if (hit >= 0) {
            const destination = hit > 0 ? crumbs[hit - 1].id : null
            goFolder(destination)
            jumped = true
          }
        }
        if (!jumped) reload()
        if (rejected.length > 0) {
          Alert.alert(
            '部分资源未删除',
            results.length - rejected.length +
              ' 项成功，' +
              rejected.length +
              ' 项失败：' +
              errorText(rejected[0]?.reason),
          )
        } else {
          Alert.alert('已移入回收站', '共处理 ' + targets.length + ' 项资源')
        }
      })
    })
  }

  function restoreTrash(item: FileTrashItem) {
    void act(async () => {
      await api(
        item.type === 'folder'
          ? '/files/folders/' + item.id + '/restore'
          : '/files/' + item.id + '/restore',
        'POST',
      )
      reload()
      Alert.alert('资源已恢复', item.name)
    })
  }

  function purgeTrash(item: FileTrashItem) {
    confirm(
      '彻底删除“' + item.name + '”？',
      '此操作不可恢复。' + (item.type === 'folder' ? '文件夹及其中的内容会被永久删除。' : ''),
      () => {
        void act(async () => {
          await api(
            item.type === 'folder'
              ? '/files/folders/' + item.id + '/purge'
              : '/files/' + item.id + '/purge',
            'DELETE',
          )
          reload()
          Alert.alert('已彻底删除', item.name)
        })
      },
    )
  }

  function beginRename(entry: ListEntry) {
    setActionEntry(null)
    setRenameValue(entry.name)
    setRenameTarget({ type: entry.kind, id: entry.id, name: entry.name })
  }

  function submitRename() {
    const target = renameTarget
    if (!target) return
    const name = renameValue.trim()
    if (!name) {
      Alert.alert('无法重命名', '名称不能为空')
      return
    }
    if (name === target.name.trim()) return
    const invalid = invalidResourceNameMessage(name)
    if (invalid) {
      Alert.alert('无法重命名', invalid)
      return
    }
    void act(async () => {
      if (target.type === 'folder') {
        await api('/files/folders/' + target.id + '/rename', 'PATCH', { name })
      } else {
        await api('/files/' + target.id + '/rename', 'PATCH', { original_name: name })
      }
      setRenameTarget(null)
      exitSelection()
      reload()
      Alert.alert('已重命名', name)
    })
  }

  function submitNewFolder() {
    const name = newFolderName.trim()
    if (!name) {
      Alert.alert('无法新建文件夹', '名称不能为空')
      return
    }
    const invalid = invalidResourceNameMessage(name)
    if (invalid) {
      Alert.alert('无法新建文件夹', invalid)
      return
    }
    void act(async () => {
      await api('/files/folders', 'POST', {
        name,
        parent_id: view === 'files' ? folderId : null,
      })
      setNewFolderOpen(false)
      setNewFolderName('')
      reload()
      Alert.alert('文件夹已创建', name)
    })
  }

  function pickAndUpload(mode: 'file' | 'image') {
    if (busy) return
    if (!canUpload) {
      Alert.alert('无法上传', '请切换到普通目录，并将搜索范围设为当前目录后再上传。')
      return
    }
    const phone = NativeModules.NestPhone as
      | { pick?: (mode: string) => Promise<PickedFile | null> }
      | undefined
    const pick = phone?.pick
    if (!pick) {
      Alert.alert('无法上传', '当前环境不支持选择文件')
      return
    }
    void act(async () => {
      setUploading(true)
      try {
        const picked = await pick(mode)
        if (!picked) return
        const body = new FormData()
        // React Native 的 FormData 运行时接受 { uri, name, type }，类型声明取自 DOM Blob。
        body.append('file', picked as unknown as Blob)
        if (folderId) body.append('folder_id', folderId)
        await api('/files', 'POST', body)
        reload()
        Alert.alert('上传成功', '已上传：' + (picked.name || '文件'))
      } finally {
        setUploading(false)
      }
    })
  }

  function batchRenameOrder(): ListEntry[] {
    return orderForBatchRename(selectedEntries, sort)
  }

  function batchNamesFor(config: BatchRenameConfig): string[] {
    const ordered = batchRenameOrder()
    const sources = filesById(entries)
    return ordered.map((entry, index) => buildBatchName(entryRef(entry), index, sources, config))
  }

  function submitBatchRename(config: BatchRenameConfig) {
    const ordered = batchRenameOrder()
    const names = batchNamesFor(config)
    const invalid = names.find((name) => invalidResourceNameMessage(name))
    if (invalid !== undefined) {
      Alert.alert('无法批量重命名', '生成的名称不合法：' + (invalid || '空名称'))
      return
    }
    if (!ordered.length) return
    void act(async () => {
      const results = await Promise.allSettled(
        ordered.map((entry, index) =>
          entry.kind === 'folder'
            ? api('/files/folders/' + entry.id + '/rename', 'PATCH', { name: names[index] })
            : api('/files/' + entry.id + '/rename', 'PATCH', {
                original_name: names[index],
              }),
        ),
      )
      const rejected = results.filter(
        (result): result is PromiseRejectedResult => result.status === 'rejected',
      )
      const unauthorized = rejected.find((result) => result.reason instanceof Unauthorized)
      if (unauthorized) throw unauthorized.reason
      exitSelection()
      reload()
      if (rejected.length > 0) {
        Alert.alert(
          '部分资源未重命名',
          results.length - rejected.length +
            ' 项成功，' +
            rejected.length +
            ' 项失败：' +
            errorText(rejected[0]?.reason),
        )
      } else {
        Alert.alert('批量重命名完成', '已重命名 ' + results.length + ' 项资源')
      }
    })
  }

  async function loadMore() {
    if (!data || data.kind !== 'list' || moreLoading || loading || busy || !hasMore) return
    const capturedData = data
    const capturedKey = queryKey
    const offset = rawFolders.length + rawFiles.length
    const params = [
      'view=' + encodeURIComponent(view),
      'sort=' + encodeURIComponent(sort),
      'offset=' + offset,
      'limit=' + PAGE_SIZE,
      'keyword=' + encodeURIComponent(keyword.trim()),
    ]
    if (view === 'files' && folderId) params.push('folder_id=' + encodeURIComponent(folderId))
    setMoreLoading(true)
    try {
      const next = await api<FilePageData>('/files/explorer/page?' + params.join('&'))
      if (queryKeyRef.current !== capturedKey || dataRef.current !== capturedData) return
      const knownFolders = new Set(rawFolders.map((item) => item.id))
      const knownFiles = new Set(rawFiles.map((item) => item.id))
      const changed =
        next.folder_count !== capturedData.page.folder_count ||
        next.file_count !== capturedData.page.file_count ||
        next.folders.some((item) => knownFolders.has(item.id)) ||
        next.files.some((item) => knownFiles.has(item.id))
      if (changed || (!next.folders.length && !next.files.length)) {
        Alert.alert('目录内容已变化', '正在重新加载当前目录')
        reload()
        return
      }
      setMore((prev) => {
        const prevFolders = prev.base === capturedData && prev.key === capturedKey ? prev.folders : []
        const prevFiles = prev.base === capturedData && prev.key === capturedKey ? prev.files : []
        return {
          key: capturedKey,
          base: capturedData,
          folders: [...prevFolders, ...next.folders],
          files: [...prevFiles, ...next.files],
        }
      })
    } catch (reason) {
      void act(async () => {
        throw reason
      })
    } finally {
      setMoreLoading(false)
    }
  }

  function canOpenContaining(entry: ListEntry): boolean {
    if (data?.kind !== 'search') return false
    if (entry.kind === 'folder') return true
    return !isReadonlyContentFile(entry.file)
  }

  function renderEntry(entry: ListEntry) {
    const key = entryKey(entry)
    const checked = selected.includes(key)
    const folder = entry.kind === 'folder' ? entry.folder : null
    const file = entry.kind === 'file' ? entry.file : null
    const systemFolder = folder !== null && folder.system_key !== null
    const editable = isEditableEntry(entry)
    const extra = file ? fileAffiliate(file) : ''
    return (
      <Pressable
        key={key}
        delayLongPress={400}
        accessibilityRole={showSelectors ? 'checkbox' : 'button'}
        accessibilityState={showSelectors ? { checked } : undefined}
        onPressIn={() => {
          longPressed.current = false
        }}
        onLongPress={() => {
          if (busy || !selectionEnabled || multi) return
          longPressed.current = true
          enterMulti(entry)
        }}
        onPress={() => {
          if (longPressed.current) {
            longPressed.current = false
            return
          }
          if (busy) return
          if (multi) toggleSelected(entry)
          else openEntry(entry)
        }}
        style={({ pressed }) => [
          s.card,
          {
            backgroundColor: c.card,
            padding: 14,
            gap: 8,
            opacity: pressed ? 0.72 : 1,
            borderWidth: checked ? 1 : 0,
            borderColor: c.primary,
          },
        ]}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          {showSelectors && (
            <Pressable
              accessibilityRole="checkbox"
              accessibilityState={{ checked }}
              accessibilityLabel={(checked ? '取消选择 ' : '选择 ') + entry.name}
              hitSlop={8}
              onPress={(event) => {
                event.stopPropagation()
                toggleSelected(entry)
              }}
              style={{
                width: 28,
                height: 28,
                borderRadius: 8,
                borderWidth: 2,
                borderColor: checked ? c.primary : c.border,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              {checked && <Ionicons name="checkmark" size={18} color={c.primary} />}
            </Pressable>
          )}
          {folder !== null ? (
            <View
              style={{
                width: 52,
                height: 52,
                borderRadius: 14,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: c.background,
              }}
            >
              <Ionicons
                name={systemFolder ? 'images-outline' : 'folder-outline'}
                size={28}
                color={c.primary}
              />
            </View>
          ) : file !== null && isImageFile(file) ? (
            <AuthImage
              uri={file.thumbnail_url || file.url}
              style={{ width: 52, height: 52, borderRadius: 14 }}
            />
          ) : (
            <View
              style={{
                width: 52,
                height: 52,
                borderRadius: 14,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: c.background,
              }}
            >
              <Ionicons
                name={file !== null && isVideoFile(file) ? 'videocam-outline' : 'document-outline'}
                size={26}
                color={c.text}
              />
            </View>
          )}
          <View style={{ flex: 1, gap: 3 }}>
            <Text style={{ fontSize: 16, fontWeight: '600', color: c.text }} numberOfLines={2}>
              {entry.name}
            </Text>
            <Text style={[s.small, { color: c.text }]} numberOfLines={2}>
              {folder !== null
                ? '文件夹' +
                  (systemFolder ? ' · 系统分类' : '') +
                  ' · 更新 ' +
                  formatTime(folder.updated_at)
                : file !== null
                  ? [
                      fileBadge(file),
                      formatByteSize(file.size),
                      file.mime_type,
                      '创建 ' + formatTime(file.created_at),
                    ].join(' · ')
                  : ''}
            </Text>
            {!!extra && (
              <Text style={[s.small, { color: c.text }]} numberOfLines={1}>
                {extra}
              </Text>
            )}
            {!!entry.path && (
              <Text style={[s.small, { color: c.text }]} numberOfLines={1}>
                {'位置：' + entry.path}
              </Text>
            )}
            {file !== null && !editable && (
              <Text style={[s.small, { color: c.text }]} numberOfLines={1}>
                只读 · 请在原编辑器中管理
              </Text>
            )}
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={entry.name + ' 的操作'}
            hitSlop={6}
            onPress={(event) => {
              event.stopPropagation()
              if (busy) return
              setActionEntry(entry)
            }}
            style={({ pressed }) => ({
              paddingHorizontal: 12,
              paddingVertical: 10,
              borderRadius: 14,
              backgroundColor: c.background,
              opacity: pressed ? 0.6 : 1,
            })}
          >
            <Text style={{ color: c.primary, fontWeight: '600' }}>操作</Text>
          </Pressable>
        </View>
      </Pressable>
    )
  }

  function renderTrashItem(item: FileTrashItem) {
    const folder = item.type === 'folder'
    return (
      <View
        key={item.type + ':' + item.id}
        style={[s.card, { backgroundColor: c.card, padding: 14, gap: 8 }]}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <View
            style={{
              width: 52,
              height: 52,
              borderRadius: 14,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: c.background,
            }}
          >
            <Ionicons
              name={folder ? 'folder-outline' : 'document-outline'}
              size={26}
              color={c.text}
            />
          </View>
          <View style={{ flex: 1, gap: 3 }}>
            <Text style={{ fontSize: 16, fontWeight: '600', color: c.text }} numberOfLines={2}>
              {item.name}
            </Text>
            <Text style={[s.small, { color: c.text }]} numberOfLines={2}>
              {(folder ? '文件夹' : '文件') +
                (item.size ? ' · ' + formatByteSize(item.size) : '') +
                (item.mime_type ? ' · ' + item.mime_type : '')}
            </Text>
            <Text style={[s.small, { color: c.text }]} numberOfLines={2}>
              {'原位置：' + (item.path || '全部文件')}
            </Text>
            <Text style={[s.small, { color: c.text }]} numberOfLines={2}>
              {'删除于 ' + formatTime(item.deleted_at) + ' · 剩余 ' + item.remaining_days + ' 天'}
            </Text>
          </View>
        </View>
        <View style={s.row}>
          <View style={{ flex: 1 }}>
            <Button plain label="恢复" disabled={busy} onPress={() => restoreTrash(item)} />
          </View>
          <View style={{ flex: 1 }}>
            <Button plain label="彻底删除" disabled={busy} onPress={() => purgeTrash(item)} />
          </View>
        </View>
      </View>
    )
  }

  return (
    <View style={{ flex: 1, backgroundColor: c.background }}>
      <Page key={view + ':' + (folderId ?? '')} source={listSource}>
        <SearchFilterRow
          filter={{
            count: filterCount,
            children: (
              <>
                <Label bold>视图</Label>
                <Choices
                  items={VIEW_OPTIONS}
                  value={view}
                  onChange={(value) => changeView(value as FileView)}
                />
                {!isTrashView && (
                  <>
                    <Label bold>搜索范围</Label>
                    <Choices
                      items={SEARCH_SCOPE_OPTIONS}
                      value={scope}
                      onChange={(value) => {
                        if (busy) return
                        setScope(value as SearchScope)
                        exitSelection()
                      }}
                    />
                    {scope === 'global' && !keywordTrimmed && (
                      <Label>输入关键词并搜索后，将在所有目录中查找文件夹和文件。</Label>
                    )}
                    <Label bold>排序</Label>
                    <Choices
                      items={SORT_OPTIONS}
                      value={sort}
                      onChange={(value) => {
                        if (busy) return
                        setSort(value as FileSort)
                      }}
                    />
                  </>
                )}
              </>
            ),
          }}
        >
          <SearchInput
              placeholder={searchPlaceholder}
              value={keywordInput}
              onChangeText={(value) => {
                setKeywordInput(value)
                if (!value && keyword) {
                  setKeyword('')
                  exitSelection()
                }
              }}
              maxLength={120}
              autoCorrect={false}
              autoCapitalize="none"
            
            onSubmit={applySearch}
            disabled={busy}
          />
        </SearchFilterRow>
        {(!!keywordInput || !!keyword) && (
          <Button plain label="清除搜索" disabled={busy} onPress={clearSearch} />
        )}
        <Label>云端资源管理器 · 当前视图：{VIEW_LABELS[view]}</Label>

        <View style={s.row}>
          <View style={{ flex: 1 }}>
            <Button
              label={uploading ? '正在上传…' : '上传文件'}
              disabled={busy || uploading || !canUpload}
              onPress={() => pickAndUpload('file')}
            />
          </View>
          <View style={{ flex: 1 }}>
            <Button
              label={uploading ? '正在上传…' : '上传图片'}
              disabled={busy || uploading || !canUpload}
              onPress={() => pickAndUpload('image')}
            />
          </View>
          <View style={{ flex: 1 }}>
            <Button
              label="新建文件夹"
              disabled={busy || !canCreateFolder}
              onPress={() => {
                setActionEntry(null)
                setNewFolderName('')
                setNewFolderOpen(true)
              }}
            />
          </View>
        </View>
        <View style={[s.row, { flexWrap: 'wrap' }]}>
          <View style={{ flexGrow: 1, flexBasis: 140 }}>
            <Button
              plain
              label={multi ? '退出多选' : '多选'}
              disabled={!selectionEnabled || busy}
              onPress={() => {
                if (!selectionEnabled) return
                if (multi) exitSelection()
                else {
                  setMulti(true)
                  setSelected([])
                }
              }}
            />
          </View>
          {onOpenProtocols && (
            <View style={{ flexGrow: 2, flexBasis: 220 }}>
              <Button plain label="协议与凭证（WebDAV / S3 / Git）" onPress={onOpenProtocols} />
            </View>
          )}
        </View>
        {!canUpload && view === 'files' && globalSearch && (
          <Label>跨目录搜索时不能上传或新建文件夹，请将搜索范围切回当前目录。</Label>
        )}
        {view === 'files' && !globalSearch && (
          <Label>每次上传选择一个文件或图片；Android 端暂不支持一次选择整个目录。</Label>
        )}

        {view === 'files' && !globalSearch && data?.kind === 'list' && (
          <>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ alignItems: 'center', gap: 4, paddingRight: 12 }}
            >
              {crumbs.map((crumb, index) => {
                const isCurrent = (crumb.id ?? null) === folderId
                return (
                  <React.Fragment key={(crumb.id ?? 'root') + '-' + index}>
                    {index > 0 && <Text style={{ color: c.text, opacity: 0.4 }}>/</Text>}
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={'进入目录：' + crumb.name}
                      disabled={busy || isCurrent}
                      onPress={() => goFolder(crumb.id)}
                      style={{ paddingVertical: 8, paddingHorizontal: 4 }}
                    >
                      <Text
                        style={{
                          color: isCurrent ? c.text : c.primary,
                          fontWeight: isCurrent ? '600' : '400',
                        }}
                      >
                        {crumb.name}
                      </Text>
                    </Pressable>
                  </React.Fragment>
                )
              })}
            </ScrollView>
            <View style={s.row}>
              <View style={{ flex: 1 }}>
                <Button
                  plain
                  label="返回上级"
                  disabled={busy || loading || crumbs.length <= 1}
                  onPress={() => goFolder(parentFolderId)}
                />
              </View>
              <View style={{ flex: 1 }}>
                <Button
                  plain
                  label="回到全部文件"
                  disabled={busy || loading || folderId === null}
                  onPress={() => goFolder(null)}
                />
              </View>
            </View>
          </>
        )}
        {view === 'article-images' && (
          <Label>汇总文章编辑器上传的图片；普通文件和文章图片可以在这里管理。</Label>
        )}
        {view === 'moment-images' && (
          <Label>动态图片只读展示，可查看、打开或复制链接；请在动态编辑器中管理。</Label>
        )}
        {view === 'media-assets' && (
          <Label>文娱图片只读展示，可查看、打开或复制链接；请在作品推荐中管理。</Label>
        )}
        {isTrashView && <Label>回收站中的文件和文件夹将在 30 天后自动删除。</Label>}
        {globalSearch && <Label>跨目录搜索：“{keywordTrimmed}”</Label>}

        {selectionEnabled && showSelectors && (
          <View style={[s.card, { backgroundColor: c.card }]}>
            <Label bold>已选择 {selected.length} 项</Label>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
              <View style={{ flexGrow: 1, flexBasis: 130 }}>
                <Button
                  label={allLoadedSelected ? '取消全选' : '全选已加载'}
                  disabled={!entries.length}
                  onPress={toggleSelectAll}
                />
              </View>
              <View style={{ flexGrow: 1, flexBasis: 130 }}>
                <Button plain label="退出多选" onPress={exitSelection} />
              </View>
              <View style={{ flexGrow: 1, flexBasis: 130 }}>
                <Button
                  label="批量移动"
                  disabled={busy || !selectedEditable}
                  onPress={() => beginMove(selectedEntries.map(entryRef))}
                />
              </View>
              {!globalSearch && (
                <View style={{ flexGrow: 1, flexBasis: 130 }}>
                  <Button
                    label="批量重命名"
                    disabled={busy || !selectedEditable}
                    onPress={() => setBatchRenameOpen(true)}
                  />
                </View>
              )}
              <View style={{ flexGrow: 1, flexBasis: 130 }}>
                <Button
                  plain
                  label="批量移入回收站"
                  disabled={busy || !selectedEditable}
                  onPress={() => requestDeleteEntries(selectedEntries)}
                />
              </View>
            </View>
            {selected.length > 0 && !selectedEditable && (
              <Label>选中的内容包含系统分类或只读资源，批量操作不可用。</Label>
            )}
            {hasMore && (
              <Label>还有未加载的资源，“全选已加载”只选择目前显示的项目。</Label>
            )}
          </View>
        )}

        {!!summary && <Label>{summary}</Label>}
        {loading && <Label>正在读取文件…</Label>}
        {!!error && (
          <Button plain label="重新加载" disabled={loading} onPress={reload} />
        )}
        {!!error && view === 'files' && folderId !== null && (
          <Button plain label="回到全部文件" onPress={() => goFolder(null)} />
        )}

        {!loading && !error && !!data && isTrashView && filteredTrash.length === 0 && (
          <Label>{emptyText}</Label>
        )}
        {!loading && !error && !!data && !isTrashView && entries.length === 0 && (
          <Label>{emptyText}</Label>
        )}

        {isTrashView && filteredTrash.map(renderTrashItem)}
        {!isTrashView && entries.map(renderEntry)}

        {!isTrashView && entries.length > 0 && (
          hasMore ? (
            <Button
              label={moreLoading ? '正在加载更多…' : '加载更多'}
              disabled={busy || loading || moreLoading}
              onPress={() => void loadMore()}
            />
          ) : (
            <Label>{'已显示全部 ' + entries.length + ' 项资源'}</Label>
          )
        )}

        {!isTrashView && (
          <Label>长按任意项目可多选；图片可全屏预览，视频和其他文件用系统应用打开。</Label>
        )}
      </Page>

      {actionEntry && (
        <Sheet
          title={actionEntry.name}
          busy={busy}
          close={() => setActionEntry(null)}
        >
          {actionEntry.kind === 'folder' ? (
            <>
              <Label>
                类型：文件夹
                {actionEntry.folder.system_key !== null ? '（系统分类，只读）' : ''}
              </Label>
              <Label>更新时间：{formatTime(actionEntry.folder.updated_at)}</Label>
              {!!actionEntry.path && <Label>位置：{actionEntry.path}</Label>}
              <Button
                label="打开文件夹"
                disabled={busy}
                onPress={() => {
                  const entry = actionEntry
                  setActionEntry(null)
                  goFolder(entry.id)
                }}
              />
              {actionEntry.folder.system_key === null && (
                <>
                  <Button
                    plain
                    label="重命名"
                    disabled={busy}
                    onPress={() => beginRename(actionEntry)}
                  />
                  <Button
                    plain
                    label="移动到…"
                    disabled={busy}
                    onPress={() => beginMove([entryRef(actionEntry)])}
                  />
                  <Button
                    plain
                    label="移入回收站"
                    disabled={busy}
                    onPress={() => requestDeleteEntries([actionEntry])}
                  />
                </>
              )}
              {canOpenContaining(actionEntry) && (
                <Button
                  plain
                  label="打开所在目录"
                  disabled={busy}
                  onPress={() => {
                    const entry = actionEntry
                    setActionEntry(null)
                    openContainingFolder(entry)
                  }}
                />
              )}
              {actionEntry.folder.system_key !== null && (
                <Label>系统分类文件夹不能重命名、移动或删除。</Label>
              )}
            </>
          ) : (
            <>
              <Label>
                类型：
                {PURPOSE_LABELS[actionEntry.file.purpose]}
                {isEditableFile(actionEntry.file) ? '' : '（只读）'}
              </Label>
              <Label>大小：{formatByteSize(actionEntry.file.size)}</Label>
              <Label>格式：{actionEntry.file.mime_type}</Label>
              <Label>创建时间：{formatTime(actionEntry.file.created_at)}</Label>
              {!!fileAffiliate(actionEntry.file) && (
                <Label>{fileAffiliate(actionEntry.file)}</Label>
              )}
              {!!actionEntry.path && <Label>位置：{actionEntry.path}</Label>}
              {isImageFile(actionEntry.file) ? (
                <>
                  <Button
                    label="查看图片"
                    disabled={busy}
                    onPress={() => {
                      const entry = actionEntry
                      setActionEntry(null)
                      openEntry(entry)
                    }}
                  />
                  <Button
                    plain
                    label="打开文件"
                    disabled={busy}
                    onPress={() => {
                      const file = actionEntry.file
                      setActionEntry(null)
                      openExternal(file)
                    }}
                  />
                </>
              ) : (
                <Button
                  label={isVideoFile(actionEntry.file) ? '用系统播放器打开' : '打开文件'}
                  disabled={busy}
                  onPress={() => {
                    const file = actionEntry.file
                    setActionEntry(null)
                    openExternal(file)
                  }}
                />
              )}
              <Button
                plain
                label={isImageFile(actionEntry.file) ? '复制图片链接' : '复制文件链接'}
                disabled={busy}
                onPress={() => {
                  const file = actionEntry.file
                  setActionEntry(null)
                  copyLink(file)
                }}
              />
              <Button
                plain
                label="分享链接"
                disabled={busy}
                onPress={() => {
                  const file = actionEntry.file
                  setActionEntry(null)
                  shareLink(file)
                }}
              />
              {canOpenContaining(actionEntry) && (
                <Button
                  plain
                  label="打开所在目录"
                  disabled={busy}
                  onPress={() => {
                    const entry = actionEntry
                    setActionEntry(null)
                    openContainingFolder(entry)
                  }}
                />
              )}
              {isEditableFile(actionEntry.file) ? (
                <>
                  <Button
                    plain
                    label="重命名"
                    disabled={busy}
                    onPress={() => beginRename(actionEntry)}
                  />
                  <Button
                    plain
                    label="移动到…"
                    disabled={busy}
                    onPress={() => beginMove([entryRef(actionEntry)])}
                  />
                  <Button
                    plain
                    label="移入回收站"
                    disabled={busy}
                    onPress={() => requestDeleteEntries([actionEntry])}
                  />
                </>
              ) : (
                <Label>动态图片和文娱图片只读展示，请在原编辑器中管理。</Label>
              )}
            </>
          )}
        </Sheet>
      )}

      {renameTarget && (
        <Sheet
          title={renameTarget.type === 'folder' ? '重命名文件夹' : '重命名文件'}
          busy={busy}
          action={{
            label: busy ? '保存中…' : '保存',
            onPress: submitRename,
            disabled:
              busy ||
              !renameValue.trim() ||
              renameValue.trim() === renameTarget.name.trim(),
          }}
          close={() => setRenameTarget(null)}
        >
          <Label>原名称：{renameTarget.name}</Label>
          <Field
            autoFocus
            value={renameValue}
            maxLength={renameTarget.type === 'folder' ? 120 : 500}
            placeholder="新名称"
            onChangeText={setRenameValue}
            onSubmitEditing={submitRename}
            returnKeyType="done"
          />
          <Label>重命名会立即保存到云端；保存前请确认新名称。</Label>
        </Sheet>
      )}

      {newFolderOpen && (
        <Sheet
          title="新建文件夹"
          busy={busy}
          action={{
            label: busy ? '创建中…' : '创建',
            onPress: submitNewFolder,
            disabled: busy || !newFolderName.trim(),
          }}
          close={() => setNewFolderOpen(false)}
        >
          <Label>创建位置：{view === 'files' ? pathText : '全部文件'}</Label>
          <Field
            autoFocus
            maxLength={120}
            placeholder="文件夹名称"
            value={newFolderName}
            onChangeText={setNewFolderName}
            onSubmitEditing={submitNewFolder}
            returnKeyType="done"
          />
          <Label>文件夹名称不能包含斜杠，同一目录下不能重名。</Label>
        </Sheet>
      )}

      {batchRenameOpen && (
        <BatchRenameSheet
          count={selectedEntries.length}
          busy={busy}
          preview={batchNamesFor}
          close={() => setBatchRenameOpen(false)}
          onConfirm={(config) => {
            setBatchRenameOpen(false)
            submitBatchRename(config)
          }}
        />
      )}

      {moveRefs && (
        <FolderPickerSheet
          title={'移动 ' + moveRefs.length + ' 项资源'}
          initialFolderId={folderId}
          blockedIds={moveRefs
            .filter((ref) => ref.type === 'folder')
            .map((ref) => ref.id)}
          close={() => setMoveRefs(null)}
          onConfirm={confirmMove}
        />
      )}

      {viewer && (
        <ImageViewer
          files={viewer.files}
          index={viewer.index}
          onIndex={(next) => setViewer((prev) => (prev ? { ...prev, index: next } : prev))}
          onClose={() => setViewer(null)}
          onOpen={(file) => openExternal(file)}
          onCopyLink={(file) => copyLink(file)}
        />
      )}
    </View>
  )
}
