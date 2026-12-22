import { computed, onBeforeUnmount, ref, watch, type ComputedRef, type Ref } from 'vue'
import type {
  FileExplorerData,
  FileSearchData,
  FileTrashData,
} from '../../types'
import {
  刷新当前视图数据,
  执行全局搜索 as 执行全局搜索动作,
  重置全局搜索结果 as 重置全局搜索结果动作,
} from '../../core/data-actions'
import type {
  排序方式,
  搜索范围,
} from '../../core/shared'

import { ElMessage } from 'element-plus'
import { 获取API错误消息 } from '@feathernest/api'
import { 获取文件浏览器数据, 获取文件回收站, 获取资源分页 } from '../../api'
import type { 文件资源视图 } from './page-navigation-upload'

export function 使用文件页面数据(options: {
  当前排序: Ref<排序方式>
  当前资源视图: Ref<文件资源视图>
  搜索关键词: Ref<string> | ComputedRef<string>
  搜索范围值: Ref<搜索范围> | ComputedRef<搜索范围>
  是否全局搜索模式: Ref<boolean> | ComputedRef<boolean>
  清空选择: () => void
}) {
  const 资源数据 = ref<FileExplorerData | null>(null)
  const 首次加载中 = ref(true)
  const 刷新中 = ref(false)
  const 全局搜索中 = ref(false)
  const 全局搜索结果 = ref<FileSearchData>({ folders: [], files: [] })
  const 回收站数据 = ref<FileTrashData>({ items: [] })
  const 当前目录ID = ref<string | null>(null)
  let 全局搜索定时器: number | null = null
  let 全局搜索序号 = 0

  const 文件总数 = ref(0)
  const 文件夹总数 = ref(0)
  const 正在加载分页 = ref(false)
  const 分页失败 = ref(false)
  const 已加载数量 = computed(() => (资源数据.value?.files.length ?? 0) + (资源数据.value?.folders.length ?? 0))
  const 还有下一页 = computed(() => !options.是否全局搜索模式.value && options.当前资源视图.value !== 'trash'
    && 已加载数量.value < 文件总数.value + 文件夹总数.value)
  const 文件ID = new Set<string>()
  const 文件夹ID = new Set<string>()
  let 请求 = new AbortController()
  let 目标目录: string | null = null
  let 下一页: Promise<boolean> | null = null
  let 筛选定时器: number | undefined

  function 取消请求() {
    window.clearTimeout(筛选定时器)
    请求.abort()
    请求 = new AbortController()
    下一页 = null
    正在加载分页.value = false
    分页失败.value = false
  }

  function 请求分页(offset: number, signal: AbortSignal, limit = 100) {
    const view = options.当前资源视图.value
    return 获取资源分页({
      folder_id: 目标目录,
      view: view === 'trash' ? 'files' : view,
      sort: options.当前排序.value,
      keyword: options.是否全局搜索模式.value ? '' : options.搜索关键词.value.trim(),
      offset,
      limit,
    }, signal)
  }

  async function 拉取资源(folderId: string | null = 当前目录ID.value, config: { 复用目录?: boolean } = {}) {
    取消请求()
    const { signal } = 请求
    目标目录 = folderId
    刷新中.value = true
    options.清空选择()
    if (资源数据.value) {
      资源数据.value = { ...资源数据.value, files: [], folders: [] }
    }
    文件ID.clear()
    文件夹ID.clear()
    文件总数.value = 0
    文件夹总数.value = 0
    try {
      const [data, page] = await Promise.all([
        config.复用目录 && folderId === 当前目录ID.value && 资源数据.value
          ? 资源数据.value : 获取文件浏览器数据(folderId),
        请求分页(0, signal),
      ])
      if (signal.aborted) return
      资源数据.value = { ...data, files: page.files, folders: page.folders }
      page.files.forEach((item) => 文件ID.add(item.id))
      page.folders.forEach((item) => 文件夹ID.add(item.id))
      文件总数.value = page.file_count
      文件夹总数.value = page.folder_count
      当前目录ID.value = folderId
    } catch (error) {
      if (signal.aborted) return
      分页失败.value = true
      ElMessage.error(获取API错误消息(error, '加载资源失败'))
    } finally {
      if (!signal.aborted) {
        刷新中.value = false
        首次加载中.value = false
      }
    }
  }

  async function 追加分页(signal: AbortSignal, limit: number) {
    正在加载分页.value = true
    分页失败.value = false
    try {
      const page = await 请求分页(已加载数量.value, signal, limit)
      const data = 资源数据.value
      if (signal.aborted || !data) return false
      if (page.file_count !== 文件总数.value || page.folder_count !== 文件夹总数.value
        || page.files.some((item) => 文件ID.has(item.id)) || page.folders.some((item) => 文件夹ID.has(item.id))
        || (!page.files.length && !page.folders.length)) {
        ElMessage.info('目录内容已变化，正在重新加载')
        await 拉取资源(目标目录)
        return false
      }
      page.files.forEach((item) => 文件ID.add(item.id))
      page.folders.forEach((item) => 文件夹ID.add(item.id))
      data.files.push(...page.files)
      data.folders.push(...page.folders)
      return true
    } catch (error) {
      if (!signal.aborted) {
        分页失败.value = true
        ElMessage.error(获取API错误消息(error, '加载下一页失败'))
      }
      return false
    } finally {
      if (!signal.aborted) {
        正在加载分页.value = false
        下一页 = null
      }
    }
  }

  function 加载更多资源(limit = 100) {
    if (分页失败.value && !已加载数量.value) {
      return 拉取资源(目标目录).then(() => false)
    }
    if (刷新中.value || !还有下一页.value) return Promise.resolve(false)
    下一页 ??= 追加分页(请求.signal, limit)
    return 下一页
  }

  async function 加载全部资源() {
    const { signal } = 请求
    while (还有下一页.value) {
      if (!await 加载更多资源(500) || signal.aborted) return false
    }
    return !signal.aborted
  }

  async function 拉取回收站() {
    取消请求()
    const { signal } = 请求
    刷新中.value = true
    try {
      const data = await 获取文件回收站()
      if (signal.aborted) return
      回收站数据.value = data
      options.清空选择()
    } catch (error) {
      if (!signal.aborted) ElMessage.error(获取API错误消息(error, '加载回收站失败'))
    } finally {
      if (!signal.aborted) 刷新中.value = false
    }
  }

  watch([options.搜索关键词, options.搜索范围值, options.当前排序], () => {
    if (options.当前资源视图.value === 'trash') return
    取消请求()
    options.清空选择()
    刷新中.value = false
    if (options.是否全局搜索模式.value) {
      首次加载中.value = false
      return
    }
    刷新中.value = true
    筛选定时器 = window.setTimeout(() => {
      void 拉取资源(目标目录, { 复用目录: true })
    }, 180)
  }, { flush: 'sync' })

  function 重置全局搜索结果() {
    重置全局搜索结果动作({
      设置全局搜索中: (value) => {
        全局搜索中.value = value
      },
      设置全局搜索结果: (data) => {
        全局搜索结果.value = data
      },
    })
  }

  async function 执行全局搜索(keyword: string, requestId: number) {
    await 执行全局搜索动作({
      keyword,
      requestId,
      获取当前请求序号: () => 全局搜索序号,
      设置全局搜索中: (value) => {
        全局搜索中.value = value
      },
      设置全局搜索结果: (data) => {
        全局搜索结果.value = data
      },
    })
  }

  async function 刷新当前视图(folderId: string | null = 当前目录ID.value) {
    await 刷新当前视图数据({
      folderId,
      是否全局搜索模式: options.是否全局搜索模式.value,
      keyword: options.搜索关键词.value,
      拉取资源,
      重置全局搜索结果,
      设置全局搜索中: (value) => {
        全局搜索中.value = value
      },
      创建全局搜索请求: () => {
        全局搜索序号 += 1
        return 全局搜索序号
      },
      执行全局搜索,
    })
  }

  watch([options.搜索关键词, options.搜索范围值], ([keyword, scope]) => {
    if (全局搜索定时器 !== null) {
      window.clearTimeout(全局搜索定时器)
      全局搜索定时器 = null
    }

    全局搜索序号 += 1
    const requestId = 全局搜索序号
    if (scope !== 'global') {
      重置全局搜索结果()
      return
    }

    const normalizedKeyword = keyword.trim()
    if (!normalizedKeyword) {
      重置全局搜索结果()
      return
    }

    全局搜索中.value = true
    全局搜索定时器 = window.setTimeout(() => {
      全局搜索定时器 = null
      void 执行全局搜索(normalizedKeyword, requestId)
    }, 280)
  })

  onBeforeUnmount(() => {
    取消请求()
    全局搜索序号 += 1
    if (全局搜索定时器 !== null) {
      window.clearTimeout(全局搜索定时器)
      全局搜索定时器 = null
    }
  })

  return {
    文件总数,
    文件夹总数,
    还有下一页,
    正在加载分页,
    分页失败,
    加载更多资源,
    加载全部资源,
    资源数据,
    首次加载中,
    刷新中,
    全局搜索中,
    全局搜索结果,
    回收站数据,
    当前目录ID,
    拉取资源,
    拉取回收站,
    刷新当前视图,
  }
}
