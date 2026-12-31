import { DEFAULT_SITE_AUTHOR } from '../siteProfile'
import type { AdminSettings, SSGUpdateMode } from './types'

/** 后台系统设置草稿：间隔保留为文本，便于提交前校验是否为合法整数。 */
export type AdminDraft = Omit<AdminSettings, 'ssg_schedule_interval_minutes'> & {
  ssg_schedule_interval_minutes: string
}

/** 静态页面生成的增量更新方式选项。 */
export const SSG_UPDATE_MODES: string[][] = [
  ['on_publish', '发布后更新'],
  ['scheduled', '定时更新'],
]

/** 云端页面提供的常用定时检查间隔。 */
export const SSG_INTERVAL_PRESETS: string[][] = [
  ['15', '每 15 分钟'],
  ['30', '每 30 分钟'],
  ['60', '每 1 小时'],
  ['360', '每 6 小时'],
  ['720', '每 12 小时'],
  ['1440', '每 24 小时'],
]

/** 将云端设置整理为可编辑草稿，缺失字段按云端页面默认值处理。 */
export function adminDraftFromSettings(data: AdminSettings): AdminDraft {
  return {
    site_author: (data.site_author || '').trim() || DEFAULT_SITE_AUTHOR,
    comments_enabled: data.comments_enabled !== false,
    comments_hidden: data.comments_hidden === true,
    comments_require_approval: data.comments_require_approval !== false,
    tools_enabled: data.tools_enabled !== false,
    ai_chat_enabled: data.ai_chat_enabled !== false,
    feed_show_unpublished: data.feed_show_unpublished === true,
    ssg_update_mode: data.ssg_update_mode === 'scheduled' ? 'scheduled' : 'on_publish',
    ssg_schedule_interval_minutes: String(data.ssg_schedule_interval_minutes || 60),
  }
}

/** 比较草稿与基准设置是否一致（忽略间隔两侧空白）。 */
export function adminDraftEquals(left: AdminDraft, right: AdminDraft): boolean {
  return (
    left.site_author.trim() === right.site_author.trim() &&
    left.comments_enabled === right.comments_enabled &&
    left.comments_hidden === right.comments_hidden &&
    left.comments_require_approval === right.comments_require_approval &&
    left.tools_enabled === right.tools_enabled &&
    left.ai_chat_enabled === right.ai_chat_enabled &&
    left.feed_show_unpublished === right.feed_show_unpublished &&
    left.ssg_update_mode === right.ssg_update_mode &&
    left.ssg_schedule_interval_minutes.trim() === right.ssg_schedule_interval_minutes.trim()
  )
}

/** 提交前校验，镜像后端对更新模式与定时检查间隔的约束。 */
export function validateAdminDraft(draft: AdminDraft): string[] {
  const problems: string[] = []
  const 作者名 = draft.site_author.trim()
  if (!作者名) problems.push('站点作者名不能为空')
  else if (作者名.length > 40) problems.push('站点作者名不能超过 40 个字符')
  if (draft.ssg_update_mode !== 'on_publish' && draft.ssg_update_mode !== 'scheduled')
    problems.push('增量更新方式只能是「发布后更新」或「定时更新」')
  const text = draft.ssg_schedule_interval_minutes.trim()
  const minutes = /^\d+$/.test(text) ? Number(text) : Number.NaN
  if (!Number.isSafeInteger(minutes) || minutes < 5 || minutes > 1440)
    problems.push('定时检查间隔需为 5 到 1440 之间的整数分钟')
  return problems
}

/** 生成全站设置的 PATCH 请求体（调用前须通过 validateAdminDraft）。 */
export function buildAdminPayload(draft: AdminDraft): AdminSettings {
  const mode: SSGUpdateMode = draft.ssg_update_mode === 'scheduled' ? 'scheduled' : 'on_publish'
  return {
    site_author: draft.site_author.trim(),
    comments_enabled: draft.comments_enabled,
    comments_hidden: draft.comments_hidden,
    comments_require_approval: draft.comments_require_approval,
    tools_enabled: draft.tools_enabled,
    ai_chat_enabled: draft.ai_chat_enabled,
    feed_show_unpublished: draft.feed_show_unpublished,
    ssg_update_mode: mode,
    ssg_schedule_interval_minutes: Number(draft.ssg_schedule_interval_minutes.trim()),
  }
}
