import type {
  FileFolderTreeNode,
  FilePurpose,
  FileSort,
  FileView,
  FolderEntry,
  FileEntry,
  ListEntry,
  ListFile,
  ListFolder,
  ResourceRef,
  SearchScope,
} from './types'

/** 每页加载的资源数量（服务端允许 1 到 500）。 */
export const PAGE_SIZE = 50
/** 批量重命名的默认前缀。 */
export const DEFAULT_BATCH_PREFIX = '资源-'

/** 视图名称。 */
export const VIEW_LABELS: Record<FileView, string> = {
  files: '全部文件',
  'article-images': '文章图片',
  'moment-images': '动态图片',
  'media-assets': '文娱图片',
  trash: '回收站',
}

/** 文件视图选项。 */
export const VIEW_OPTIONS: [FileView, string][] = [
  ['files', '全部文件'],
  ['article-images', '文章图片'],
  ['moment-images', '动态图片'],
  ['media-assets', '文娱图片'],
  ['trash', '回收站'],
]

/** 排序选项，与服务端 sort 参数一致。 */
export const SORT_OPTIONS: [FileSort, string][] = [
  ['name-asc', '名称 A-Z'],
  ['name-desc', '名称 Z-A'],
  ['time-desc', '时间 新到旧'],
  ['time-asc', '时间 旧到新'],
  ['size-desc', '大小 大到小'],
  ['size-asc', '大小 小到大'],
]

/** 搜索范围选项。 */
export const SEARCH_SCOPE_OPTIONS: [SearchScope, string][] = [
  ['current', '当前目录'],
  ['global', '跨目录'],
]

/** 文件用途名称。 */
export const PURPOSE_LABELS: Record<FilePurpose, string> = {
  file: '普通文件',
  article_image: '文章图片',
  moment_image: '动态图片',
  media_asset: '文娱图片',
}

/** 批量重命名参数。 */
export type BatchRenameConfig = {
  prefix: string
  start: number
  digits: number
  keepExtension: boolean
}

const collator = (() => {
  try {
    return new Intl.Collator('zh-Hans-CN', { numeric: true, sensitivity: 'base' })
  } catch {
    return null
  }
})()

/** 比较中文名称，数字按自然顺序处理。 */
export function compareText(left: string, right: string): number {
  if (collator) return collator.compare(left, right)
  return left.localeCompare(right)
}

function timeValue(value: string | null | undefined): number {
  if (!value) return 0
  const parsed = Date.parse(value)
  return Number.isNaN(parsed) ? 0 : parsed
}

function kindOrder(left: ListEntry, right: ListEntry): number {
  if (left.kind === right.kind) return 0
  return left.kind === 'folder' ? -1 : 1
}

function entryTime(entry: ListEntry): number {
  return entry.kind === 'folder'
    ? timeValue(entry.folder.updated_at)
    : timeValue(entry.file.created_at)
}

/** 按云端相同的规则混合排序文件夹和文件。 */
export function sortListEntries(entries: ListEntry[], sort: FileSort): ListEntry[] {
  const next = [...entries]
  next.sort((left, right) => {
    switch (sort) {
      case 'name-desc':
        return compareText(right.name, left.name) || kindOrder(left, right)
      case 'time-desc':
        return (
          entryTime(right) - entryTime(left) ||
          kindOrder(left, right) ||
          compareText(left.name, right.name)
        )
      case 'time-asc':
        return (
          entryTime(left) - entryTime(right) ||
          kindOrder(left, right) ||
          compareText(left.name, right.name)
        )
      case 'size-desc':
      case 'size-asc': {
        if (left.kind !== 'file' || right.kind !== 'file') {
          return kindOrder(left, right) || compareText(left.name, right.name)
        }
        const diff =
          sort === 'size-desc' ? right.file.size - left.file.size : left.file.size - right.file.size
        return diff || compareText(left.name, right.name)
      }
      default:
        return compareText(left.name, right.name) || kindOrder(left, right)
    }
  })
  return next
}

/** 把接口结果转换为列表条目。 */
export function buildListEntries(folders: ListFolder[], files: ListFile[]): ListEntry[] {
  const folderEntries: FolderEntry[] = folders.map((folder) => ({
    kind: 'folder',
    id: folder.id,
    name: folder.name,
    folder,
    path: 'path' in folder ? folder.path : undefined,
  }))
  const fileEntries: FileEntry[] = files.map((file) => ({
    kind: 'file',
    id: file.id,
    name: file.original_name,
    file,
    path: 'path' in file ? file.path : undefined,
  }))
  return [...folderEntries, ...fileEntries]
}

/** 列表条目的稳定键。 */
export function entryKey(entry: ListEntry): string {
  return entry.kind + ':' + entry.id
}

/** 把列表条目转换为资源标识。 */
export function entryRef(entry: ListEntry): ResourceRef {
  return { type: entry.kind, id: entry.id }
}

/** 资源标识的稳定键。 */
export function refKey(ref: ResourceRef): string {
  return ref.type + ':' + ref.id
}

/** 判断是否为图片。 */
export function isImageFile(file: ListFile): boolean {
  return file.mime_type.startsWith('image/')
}

/** 判断是否为视频。 */
export function isVideoFile(file: ListFile): boolean {
  return file.mime_type.startsWith('video/')
}

/** 普通文件和文章图片可以在文件管理中编辑。 */
export function isEditableFile(file: ListFile): boolean {
  return file.purpose === 'file' || file.purpose === 'article_image'
}

/** 动态图片和文娱图片由原编辑器管理，只读展示。 */
export function isReadonlyContentFile(file: ListFile): boolean {
  return file.purpose === 'moment_image' || file.purpose === 'media_asset'
}

/** 判断一个列表条目是否允许重命名、移动和删除。 */
export function isEditableEntry(entry: ListEntry): boolean {
  if (entry.kind === 'folder') return entry.folder.system_key === null
  return isEditableFile(entry.file)
}

/** 读取扩展名，最后一段点号之后的内容。 */
export function extensionOf(name: string): string {
  const dot = name.lastIndexOf('.')
  if (dot <= 0 || dot === name.length - 1) return ''
  return name.slice(dot + 1).trim().toLowerCase()
}

/** 文件的简短标签。 */
export function fileBadge(file: ListFile): string {
  if (file.purpose !== 'file') return PURPOSE_LABELS[file.purpose]
  return extensionOf(file.original_name).toUpperCase() || '文件'
}

/** 文件所属文章、动态或作品。 */
export function fileAffiliate(file: ListFile): string {
  if (file.purpose === 'article_image' && file.article_title) return '所属文章：' + file.article_title
  if (file.purpose === 'moment_image' && file.moment_title) return '所属动态：' + file.moment_title
  if (file.purpose === 'media_asset' && file.media_title) return '所属作品：' + file.media_title
  return ''
}

/** 按文件大小格式化。 */
export function formatByteSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '—'
  if (bytes < 1024) return bytes + ' B'
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB'
  if (bytes < 1024 * 1024 * 1024) return (bytes / (1024 * 1024)).toFixed(1) + ' MB'
  return (bytes / (1024 * 1024 * 1024)).toFixed(1) + ' GB'
}

/** 按名称筛选关键词，不区分大小写。 */
export function matchesKeyword(name: string, keyword: string): boolean {
  const value = keyword.trim().toLowerCase()
  if (!value) return true
  return name.toLowerCase().includes(value)
}

/** 名称的基础校验，返回空字符串表示通过。 */
export function invalidResourceNameMessage(name: string): string {
  if (!name) return '名称不能为空'
  if (name === '.' || name === '..') return '名称不合法'
  if (name.includes('/') || name.includes('\\')) return '名称不能包含斜杠'
  if (/[\u0000-\u001f\u007f]/.test(name)) return '名称不能包含控制字符'
  return ''
}

/** 从文件链接中取出站内路径，不保留临时签名参数。 */
export function extractFilePath(value: string): string {
  try {
    const parsed = new URL(value)
    if (!parsed.pathname.startsWith('/files/')) return value
    return parsed.pathname + parsed.hash
  } catch {
    return value
  }
}

/** 计算目标文件夹的禁止选择范围，移动文件夹时不能落入自身或子目录。 */
export function blockedFolderIds(tree: FileFolderTreeNode[], rootIds: string[]): Set<string> {
  const roots = new Set(rootIds)
  const result = new Set<string>()
  const collect = (node: FileFolderTreeNode) => {
    result.add(node.id)
    node.children.forEach(collect)
  }
  const visit = (nodes: FileFolderTreeNode[]) => {
    for (const node of nodes) {
      if (roots.has(node.id)) collect(node)
      else visit(node.children)
    }
  }
  visit(tree)
  return result
}

/** 批量重命名顺序：文件夹按当前排序在前，文件在后。 */
export function orderForBatchRename(entries: ListEntry[], sort: FileSort): ListEntry[] {
  const folders = entries.filter((entry): entry is FolderEntry => entry.kind === 'folder')
  const files = entries.filter((entry): entry is FileEntry => entry.kind === 'file')
  return [...sortListEntries(folders, sort), ...sortListEntries(files, sort)]
}

/** 把列表里的文件按 id 建索引，供批量重命名取扩展名。 */
export function filesById(entries: ListEntry[]): Map<string, ListFile> {
  const map = new Map<string, ListFile>()
  for (const entry of entries) {
    if (entry.kind === 'file') map.set(entry.id, entry.file)
  }
  return map
}

/** 按配置生成批量重命名后的名称。 */
export function buildBatchName(
  ref: ResourceRef,
  index: number,
  sources: Map<string, ListFile>,
  config: BatchRenameConfig,
): string {
  const serial = String(config.start + index).padStart(config.digits, '0')
  if (ref.type === 'folder') return config.prefix + serial
  const file = sources.get(ref.id)
  const extension = file ? extensionOf(file.original_name) : ''
  if (!config.keepExtension || !extension) return config.prefix + serial
  return config.prefix + serial + '.' + extension
}
