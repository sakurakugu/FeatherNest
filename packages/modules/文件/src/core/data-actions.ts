import { ElMessage } from 'element-plus'
import { 获取API错误消息 } from '@feathernest/api'
import {
  搜索文件 as requestSearchFiles,
} from '../api'
import type { FileSearchData } from '../types'

interface 重置全局搜索结果参数 {
  设置全局搜索中: (value: boolean) => void
  设置全局搜索结果: (data: FileSearchData) => void
}

interface 执行全局搜索参数 extends 重置全局搜索结果参数 {
  keyword: string
  requestId: number
  获取当前请求序号: () => number
}

interface 刷新当前视图参数 {
  folderId: string | null
  是否全局搜索模式: boolean
  keyword: string
  拉取资源: (folderId: string | null) => Promise<void>
  重置全局搜索结果: () => void
  设置全局搜索中: (value: boolean) => void
  创建全局搜索请求: () => number
  执行全局搜索: (keyword: string, requestId: number) => Promise<void>
}

export function 重置全局搜索结果({
  设置全局搜索中,
  设置全局搜索结果,
}: 重置全局搜索结果参数) {
  设置全局搜索中(false)
  设置全局搜索结果({ folders: [], files: [] })
}

export async function 执行全局搜索({
  keyword,
  requestId,
  获取当前请求序号,
  设置全局搜索中,
  设置全局搜索结果,
}: 执行全局搜索参数) {
  try {
    const data = await requestSearchFiles(keyword)
    if (requestId !== 获取当前请求序号()) {
      return
    }
    设置全局搜索结果(data)
  } catch (error) {
    if (requestId !== 获取当前请求序号()) {
      return
    }
    重置全局搜索结果({
      设置全局搜索中,
      设置全局搜索结果,
    })
    ElMessage.error(获取API错误消息(error, '跨目录搜索失败'))
    return
  }

  if (requestId === 获取当前请求序号()) {
    设置全局搜索中(false)
  }
}

export async function 刷新当前视图数据({
  folderId,
  是否全局搜索模式,
  keyword,
  拉取资源,
  重置全局搜索结果,
  设置全局搜索中,
  创建全局搜索请求,
  执行全局搜索,
}: 刷新当前视图参数) {
  await 拉取资源(folderId)
  if (!是否全局搜索模式) {
    return
  }

  const normalizedKeyword = keyword.trim()
  if (!normalizedKeyword) {
    重置全局搜索结果()
    return
  }

  const requestId = 创建全局搜索请求()
  设置全局搜索中(true)
  await 执行全局搜索(normalizedKeyword, requestId)
}

