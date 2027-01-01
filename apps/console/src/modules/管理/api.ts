import api from '../../shared/api'
import type { paths } from '@feathernest/api/generated/system'
import type {
  AdminSettings,
  AuthSettings,
  AuthSettingsUpdatePayload,
  AICallLogListResponse,
  AIConfigPayload,
  AIModel,
  AISettings,
  AITestResponse,
  AIToolModule,
  AnnouncementListQuery,
  AnnouncementListResponse,
  AnnouncementPayload,
  AnnouncementRecord,
  MCPTokenCreatePayload,
  MCPTokenCreateResponse,
  MCPTokenInfo,
  PushChannel,
  PushRecord,
  PushResult,
  PushContentType,
  PushSendMode,
  PushProvider,
  PushToken,
  PushTokenCreated,
  SSGRebuildResponse,
  SSGStatus,
  站点内容,
  评论管理列表查询,
  评论管理列表响应,
  评论管理信息,
  评论批量操作,
  评论批量操作结果,
  评论状态,
  访客访问列表响应,
  访客访问列表查询,
} from './types'

export async function 获取公告列表(query: AnnouncementListQuery): Promise<AnnouncementListResponse> {
  const { data } = await api.get<AnnouncementListResponse>('/announcements', {
    params: {
      page: query.page,
      page_size: query.pageSize,
      is_deleted: query.isDeleted ?? false,
      is_active: query.isActive,
      search: query.search?.trim() || undefined,
      content_state: query.contentState ?? 'all',
      sort_by: query.sortBy ?? 'created_at',
      sort_order: query.sortOrder ?? 'desc',
    },
  })
  return data
}

export async function 创建公告(payload: AnnouncementPayload): Promise<AnnouncementRecord> {
  const { data } = await api.post<AnnouncementRecord>('/announcements', payload)
  return data
}

export async function 更新公告(id: string, payload: AnnouncementPayload): Promise<AnnouncementRecord> {
  const { data } = await api.patch<AnnouncementRecord>(`/announcements/${id}`, payload)
  return data
}

export async function 删除公告(id: string, permanent = false): Promise<void> {
  await api.delete(`/announcements/${id}`, { params: { permanent } })
}

export async function 清空公告回收站(): Promise<void> {
  await api.delete('/announcements/trash')
}

export async function 恢复公告(id: string): Promise<AnnouncementRecord> {
  const { data } = await api.post<AnnouncementRecord>(`/announcements/${id}/restore`)
  return data
}

export async function 获取管理设置(): Promise<AdminSettings> {
  const { data } = await api.get<AdminSettings>('/system/settings')
  return data
}

export async function 获取站点内容(): Promise<站点内容> {
  const { data } = await api.get<站点内容>('/site/content')
  return data
}

export async function 保存站点内容(payload: 站点内容): Promise<站点内容> {
  const { data } = await api.put<站点内容>('/site/content', payload)
  return data
}

export async function 更新管理设置(
  payload: Partial<
    Pick<
      AdminSettings,
      | 'site_author'
      | 'comments_enabled'
      | 'comments_hidden'
      | 'comments_require_approval'
      | 'tools_enabled'
      | 'ai_chat_enabled'
      | 'feed_show_unpublished'
      | 'ssg_update_mode'
      | 'ssg_schedule_interval_minutes'
    >
  >,
): Promise<AdminSettings> {
  const { data } = await api.patch<AdminSettings>('/system/settings', payload)
  return data
}

export async function 获取认证设置(): Promise<AuthSettings> {
  const { data } = await api.get<AuthSettings>('/auth/settings')
  return data
}

export async function 更新认证设置(payload: AuthSettingsUpdatePayload): Promise<AuthSettings> {
  const { data } = await api.put<AuthSettings>('/auth/settings', payload)
  return data
}

export async function 获取SSG状态(): Promise<SSGStatus> {
  const { data } = await api.get<SSGStatus>('/system/ssg/status')
  return data
}

export async function 触发SSG重建(mode: 'incremental' | 'full' = 'incremental'): Promise<SSGRebuildResponse> {
  const { data } = await api.post<SSGRebuildResponse>('/system/ssg/rebuild', { mode })
  return data
}

export async function 获取AI设置(): Promise<AISettings> {
  const { data } = await api.get<AISettings>('/ai/settings')
  return data
}

export async function 更新AI设置(payload: AIConfigPayload): Promise<AISettings> {
  const { data } = await api.put<AISettings>('/ai/settings', payload)
  return data
}

export async function 获取AI工具模块(): Promise<AIToolModule[]> {
  const { data } = await api.get<AIToolModule[]>('/ai/tool-modules')
  return data
}

export async function 获取AI模型(base_url: string, secret?: string): Promise<AIModel[]> {
  const { data } = await api.post<AIModel[]>('/ai/models', { base_url, secret }, { timeout: 25000 })
  return data
}

export async function 测试AI配置(
  message: string,
  config: AIConfigPayload,
  use_tools: boolean,
): Promise<AITestResponse> {
  const { data } = await api.post<AITestResponse>(
    '/ai/test',
    { message, config, use_tools },
    { timeout: (config.timeout_seconds + 5) * 1000 },
  )
  return data
}

export async function 获取AI调用日志(
  page: number,
  pageSize: number,
  sortBy: string,
  sortOrder: 'asc' | 'desc',
  status?: string,
  source?: string,
): Promise<AICallLogListResponse> {
  const { data } = await api.get<AICallLogListResponse>('/ai/logs', {
    params: {
      page,
      page_size: pageSize,
      sort_by: sortBy,
      sort_order: sortOrder,
      status: status || undefined,
      source: source || undefined,
    },
  })
  return data
}

export async function 获取MCP令牌(): Promise<MCPTokenInfo[]> {
  const { data } = await api.get<MCPTokenInfo[]>('/auth/mcp/token')
  return data
}

export async function 创建MCP令牌(payload: MCPTokenCreatePayload): Promise<MCPTokenCreateResponse> {
  const { data } = await api.post<MCPTokenCreateResponse>('/auth/mcp/token', payload)
  return data
}

export async function 吊销MCP令牌(id: string): Promise<void> {
  await api.delete(`/auth/mcp/token/${id}`)
}

/** 后台评论管理列表（平铺，含统计与目标页面分布） */
export async function 获取评论管理列表(查询: 评论管理列表查询): Promise<评论管理列表响应> {
  const { data } = await api.get<评论管理列表响应>('/comments/admin', {
    params: {
      page: 查询.page,
      page_size: 查询.pageSize,
      status: 查询.status || undefined,
      is_deleted: 查询.isDeleted ?? false,
      path: 查询.path?.trim() || undefined,
      search: 查询.search?.trim() || undefined,
      sort_by: 查询.sortBy ?? 'created_at',
      sort_order: 查询.sortOrder ?? 'desc',
    },
  })
  return data
}

export async function 更新评论状态(id: string, status: 评论状态): Promise<评论管理信息> {
  const { data } = await api.patch<评论管理信息>(`/comments/admin/${id}`, { status })
  return data
}

/** 以站长身份回复指定评论 */
export async function 回复评论(id: string, content: string): Promise<评论管理信息> {
  const { data } = await api.post<评论管理信息>(`/comments/admin/${id}/reply`, { content })
  return data
}

export async function 删除评论(id: string, permanent = false): Promise<void> {
  await api.delete(`/comments/admin/${id}`, { params: { permanent } })
}

export async function 恢复评论(id: string): Promise<评论管理信息> {
  const { data } = await api.post<评论管理信息>(`/comments/admin/${id}/restore`)
  return data
}

export async function 批量操作评论(
  ids: string[],
  action: 评论批量操作,
): Promise<评论批量操作结果> {
  const { data } = await api.post<评论批量操作结果>('/comments/admin/batch', { ids, action })
  return data
}

type 手机设备接口 = paths['/notifications/phone/devices']
export type 手机推送配置 = 手机设备接口['get']['responses'][200]['content']['application/json']
type 手机推送更新 = 手机设备接口['put']['requestBody']['content']['application/json']

export async function 获取手机推送配置(): Promise<手机推送配置> {
  const { data } = await api.get<手机推送配置>('/notifications/phone/devices')
  return data
}

export async function 保存手机推送配置(payload: 手机推送更新): Promise<void> {
  await api.put('/notifications/phone/devices', payload)
}

export async function 获取推送记录(page: number, size: number, keyword: string) {
  const { data } = await api.get<{ items: PushRecord[]; total: number }>('/notifications/history', {
    params: { page, size, keyword },
  })
  return data
}

export async function 获取推送详情(id: string) {
  const { data } = await api.get<PushRecord & { content: string }>('/notifications/history/' + id)
  return data
}

export async function 重发推送(id: string) {
  // 顺序发送可能需要等待多个渠道逐一超时。
  const { data } = await api.post<{ results: PushResult[] }>('/notifications/history/' + id + '/resend', null, { timeout: 0 })
  return data.results
}

export async function 获取推送渠道(): Promise<PushChannel[]> {
  const { data } = await api.get<PushChannel[]>('/notifications/channels')
  return data
}

export async function 创建推送渠道(payload: { name: string; provider: Exclude<PushProvider, 'phone'>; config: Record<string, string> }): Promise<PushChannel> {
  const { data } = await api.post<PushChannel>('/notifications/channels', payload)
  return data
}

export async function 更新推送渠道(id: string, payload: { name?: string; config?: Record<string, string>; enabled?: boolean }): Promise<PushChannel> {
  const { data } = await api.patch<PushChannel>(`/notifications/channels/${id}`, payload)
  return data
}

export async function 删除推送渠道(id: string): Promise<void> {
  await api.delete(`/notifications/channels/${id}`)
}

export async function 测试推送渠道(id: string): Promise<{ success: boolean; error: string | null }> {
  const { data } = await api.post<{ success: boolean; error: string | null }>(`/notifications/channels/${id}/test`, null, { timeout: 60000 })
  return data
}

export async function 获取推送令牌(): Promise<PushToken[]> {
  const { data } = await api.get<PushToken[]>('/notifications/tokens')
  return data
}

export async function 创建推送令牌(payload: { name: string; channel_ids: string[]; default_channel_ids: string[]; send_mode: PushSendMode; default_content_type: PushContentType }): Promise<PushTokenCreated> {
  const { data } = await api.post<PushTokenCreated>('/notifications/tokens', payload)
  return data
}

export async function 更新推送令牌(id: string, payload: { name?: string; channel_ids?: string[]; default_channel_ids?: string[]; send_mode?: PushSendMode; default_content_type?: PushContentType; enabled?: boolean }): Promise<void> {
  await api.patch(`/notifications/tokens/${id}`, payload)
}

export async function 重置推送令牌(id: string): Promise<PushTokenCreated> {
  const { data } = await api.post<PushTokenCreated>(`/notifications/tokens/${id}/reset`)
  return data
}

export async function 删除推送令牌(id: string): Promise<void> {
  await api.delete(`/notifications/tokens/${id}`)
}


export interface 友链推送渠道配置 { send_mode: PushSendMode; channel_ids: string[]; default_channel_ids: string[] }

export async function 获取友链推送渠道(): Promise<友链推送渠道配置> {
  const { data } = await api.get<友链推送渠道配置>('/notifications/friend-link-channels')
  return data
}

export async function 保存友链推送渠道(config: 友链推送渠道配置): Promise<void> {
  await api.put('/notifications/friend-link-channels', config)
}

export async function 获取访客访问列表(
  query: 访客访问列表查询,
): Promise<访客访问列表响应> {
  const { data } = await api.get<访客访问列表响应>('/stats/visitors', {
    params: {
      page: query.page,
      page_size: query.pageSize,
      keyword: query.keyword?.trim() || undefined,
      sort_by: query.sortBy ?? 'last_visited_at',
      sort_order: query.sortOrder ?? 'desc',
    },
  })
  return data
}
