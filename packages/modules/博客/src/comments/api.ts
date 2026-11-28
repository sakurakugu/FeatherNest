import api from '@feathernest/api'
import type {
  CommentLikeResult,
  CommentListQuery,
  CommentPage,
  CommentSubmitPayload,
  CommentSubmitResult,
} from './types'

/**
 * 获取指定路径下的评论列表（分页，按一级评论计数）。
 * 后端会按访客标识计算 `liked`，站长登录后可通过 include_pending 取回待审核评论。
 */
export async function 获取评论列表(
  path: string,
  查询: CommentListQuery = {},
): Promise<CommentPage> {
  const { data } = await api.get<CommentPage>('/comments', {
    params: {
      path,
      page: 查询.page ?? 1,
      page_size: 查询.pageSize ?? 10,
      sort: 查询.sort ?? 'newest',
      include_pending: 查询.includePending ?? false,
    },
  })
  return data
}

/** 发表评论；站长登录时后端会忽略身份字段并以站长身份直接通过 */
export async function 发表评论(payload: CommentSubmitPayload): Promise<CommentSubmitResult> {
  const { data } = await api.post<CommentSubmitResult>('/comments', payload)
  return data
}

/** 点赞评论（幂等，重复点赞返回 changed: false） */
export async function 点赞评论(id: string): Promise<CommentLikeResult> {
  const { data } = await api.post<CommentLikeResult>(`/comments/${id}/like`)
  return data
}

/** 取消点赞评论（幂等，未点赞过返回 changed: false） */
export async function 取消点赞评论(id: string): Promise<CommentLikeResult> {
  const { data } = await api.delete<CommentLikeResult>(`/comments/${id}/like`)
  return data
}
