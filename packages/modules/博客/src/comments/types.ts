/**
 * 博客评论系统的前端类型定义。
 * 字段与后端 `app/modules/comments/schemas.py` 的响应结构严格保持一致（snake_case）。
 */

/** 评论审核状态 */
export type CommentStatus = 'pending' | 'approved' | 'rejected'

/** 评论列表排序方式：最新 / 最旧 / 最热（点赞数降序） */
export type CommentSort = 'newest' | 'oldest' | 'hot'

/** 单条评论信息（一级评论与二级回复结构相同） */
export interface CommentView {
  id: string
  /** 所属一级评论 ID；一级评论为 null */
  parent_id: string | null
  /** 被直接回复的评论 ID */
  reply_to_id: string | null
  /** 被直接回复的评论昵称，用于展示“回复 @昵称” */
  reply_to_nickname: string | null
  nickname: string
  website: string | null
  /** Gravatar 地址；无邮箱时后端返回 null，前端用首字母头像兜底 */
  avatar: string | null
  /** 纯文本内容，禁止包含 HTML */
  content: string
  /** 是否站长评论 */
  is_admin: boolean
  status: CommentStatus
  like_count: number
  /** 当前访客是否已点赞 */
  liked: boolean
  created_at: string
  /** 仅一级评论携带；按创建时间升序，最多 200 条 */
  replies: CommentView[]
}

/** 评论列表分页响应 */
export interface CommentPage {
  items: CommentView[]
  total: number
  page: number
  page_size: number
  pages: number
}

/** 评论列表查询参数 */
export interface CommentListQuery {
  page?: number
  pageSize?: number
  sort?: CommentSort
  /** 仅站长生效：是否把待审核评论一起取回 */
  includePending?: boolean
}

/** 发表评论请求体 */
export interface CommentSubmitPayload {
  path: string
  /** 目标标题（文章标题 / 页面名），后台展示用，可空 */
  title?: string | null
  nickname: string
  email?: string | null
  website?: string | null
  content: string
  /** 被回复评论的 ID；一级评论不传 */
  parent_id?: string | null
}

/** 发表评论结果 */
export interface CommentSubmitResult {
  id: string
  status: 'pending' | 'approved'
  message: string
}

/** 点赞 / 取消点赞结果 */
export interface CommentLikeResult {
  like_count: number
  liked: boolean
  /** 本次操作是否真正改变了点赞状态（重复点赞时为 false） */
  changed: boolean
}
