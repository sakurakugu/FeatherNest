import type { components } from '../../../../packages/api/src/generated/system'

/** 文件读取结构。 */
export type FileItem = components['schemas']['FileRead']
/** 文件夹读取结构。 */
export type FileFolderItem = components['schemas']['FileFolderRead']
/** 目录树节点。 */
export type FileFolderTreeNode = components['schemas']['FileFolderTreeNodeRead']
/** 面包屑。 */
export type FileBreadcrumbItem = components['schemas']['FileBreadcrumbRead']
/** 资源管理器数据。 */
export type FileExplorerData = components['schemas']['FileExplorerRead']
/** 资源分页数据。 */
export type FilePageData = components['schemas']['FilePageRead']
/** 跨目录搜索到的文件夹。 */
export type FileFolderSearchItem = components['schemas']['FileFolderSearchRead']
/** 跨目录搜索到的文件。 */
export type FileSearchFileItem = components['schemas']['FileSearchItemRead']
/** 跨目录搜索结果。 */
export type FileSearchData = components['schemas']['FileSearchRead']
/** 回收站条目。 */
export type FileTrashItem = components['schemas']['FileTrashItemRead']
/** 回收站数据。 */
export type FileTrashData = components['schemas']['FileTrashRead']

/** 文件用途。 */
export type FilePurpose = FileItem['purpose']
/** 文件管理里的视图。 */
export type FileView = 'files' | 'article-images' | 'moment-images' | 'media-assets' | 'trash'
/** 服务端支持的排序方式。 */
export type FileSort = 'name-asc' | 'name-desc' | 'time-asc' | 'time-desc' | 'size-asc' | 'size-desc'
/** 搜索范围。 */
export type SearchScope = 'current' | 'global'
/** 资源类型。 */
export type ResourceType = 'file' | 'folder'
/** 指向一个文件或文件夹的标识。 */
export type ResourceRef = { type: ResourceType; id: string }

/** 分页接口或跨目录搜索返回的文件夹。 */
export type ListFolder = FileFolderItem | FileFolderSearchItem
/** 分页接口或跨目录搜索返回的文件。 */
export type ListFile = FileItem | FileSearchFileItem

/** 展示用的文件夹条目。 */
export type FolderEntry = {
  kind: 'folder'
  id: string
  name: string
  folder: ListFolder
  path?: string
}
/** 展示用的文件条目。 */
export type FileEntry = {
  kind: 'file'
  id: string
  name: string
  file: ListFile
  path?: string
}
/** 文件列表中的条目。 */
export type ListEntry = FolderEntry | FileEntry

/** 当前资源列表的加载结果。 */
export type BrowseData =
  | { kind: 'list'; page: FilePageData; explorer: FileExplorerData | null }
  | { kind: 'search'; search: FileSearchData }
  | { kind: 'trash'; trash: FileTrashData }
