/** 站点作者名（昵称）默认值：通用名称，仅作公开设置未返回时的兜底。 */
export const DEFAULT_SITE_AUTHOR = 'FeatherNest'

export interface PublicSettings {
  /** 站点作者名（昵称），后台可配置，不跟随登录用户名。 */
  site_author: string
  comments_enabled: boolean
  comments_hidden: boolean
  tools_enabled: boolean
  ai_chat_enabled: boolean
}

export const DEFAULT_PUBLIC_SETTINGS: PublicSettings = {
  site_author: DEFAULT_SITE_AUTHOR,
  comments_enabled: false,
  comments_hidden: true,
  tools_enabled: false,
  ai_chat_enabled: false,
}

export type CommentVisibilityMode = 'enabled' | 'closed' | 'hidden'

export interface RecentViewItem {
  date: string
  count: number
}

export interface BlogStats {
  total_articles: number
  total_categories: number
  total_tags: number
  total_words: number
  last_published_at: string | null
}

export interface DashboardStats {
  total_articles: number
  total_views: number
  total_todos: number
  current_month_bill_income_cent: number
  current_month_bill_expense_cent: number
  current_month_bill_net_cent: number
  current_month_bill_record_count: number
  recent_views: RecentViewItem[]
}

export interface AnnouncementRecord {
  id: string
  title: string
  content: string
  created_at: string
}

export interface HealthComponentStatus {
  status: string
  detail: string | null
}

export interface HealthCheckRead {
  status: string
  checked_at: string
  database: HealthComponentStatus
  redis: HealthComponentStatus
  minio: HealthComponentStatus
}

export interface PageViewPayload {
  path: string
  article_id?: string
}

/** 单次请求事件（错误 / 慢请求明细） */
export interface SystemRequestEvent {
  method: string
  path: string
  status_code: number
  duration_ms: number
  happened_at: string
  detail: string | null
}

/** 按接口聚合后的请求摘要 */
export interface SystemRequestAggregate {
  method: string
  path: string
  count: number
  last_status_code: number
  last_happened_at: string
  max_duration_ms: number
  avg_duration_ms: number
  detail: string | null
}

/** 后端运行时监控快照 */
export interface SystemRuntimeSnapshot {
  recent_window_minutes: number
  slow_request_threshold_ms: number
  error_count: number
  slow_request_count: number
  top_error_routes: SystemRequestAggregate[]
  top_slow_routes: SystemRequestAggregate[]
  recent_errors: SystemRequestEvent[]
  recent_slow_requests: SystemRequestEvent[]
}

/** 系统状态：资源占用、依赖健康度与运行摘要 */
export interface SystemStatus {
  cpu_percent: number
  memory_total_gb: number
  memory_used_gb: number
  memory_percent: number
  disk_total_gb: number
  disk_used_gb: number
  disk_percent: number
  uptime_seconds: number
  health: HealthCheckRead
  runtime: SystemRuntimeSnapshot
}
