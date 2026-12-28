/** 赞赏管理页共用的类型辅助与文件目录查找。 */
import type { 赞赏方式 } from '../../../../packages/modules/博客/src/sponsor/types'

export type SponsorTab = 'methods' | 'records' | 'settings'

export type SponsorSettingsForm = {
  title: string
  description: string
  usage: string
  show_sponsors_list: boolean
  show_button_in_post: boolean
}

export const EMPTY_SPONSOR_SETTINGS: SponsorSettingsForm = {
  title: '',
  description: '',
  usage: '',
  show_sponsors_list: true,
  show_button_in_post: true,
}

export function copyMethod(method: 赞赏方式): 赞赏方式 {
  return {
    name: method.name,
    icon: method.icon,
    qr_code: method.qr_code,
    link: method.link,
    description: method.description,
    enabled: method.enabled,
  }
}

/** 无二维码时用名称首字占位，与云端赞赏方式卡片保持一致。 */
export function methodMark(name: string): string {
  return (Array.from(name.trim())[0] || '?').toUpperCase()
}

export type FileFolderNode = {
  id: string
  name: string
  system_key?: string | null
  children?: FileFolderNode[]
}

export function findSystemFolder(
  nodes: FileFolderNode[],
  systemKey: string,
): FileFolderNode | null {
  for (const node of nodes) {
    if (node.system_key === systemKey) return node
    const child = findSystemFolder(node.children || [], systemKey)
    if (child) return child
  }
  return null
}
