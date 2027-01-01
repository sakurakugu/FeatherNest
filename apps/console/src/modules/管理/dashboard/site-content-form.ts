import { reactive } from 'vue'
import type { 站点内容 } from '../types'

/**
 * 站点内容后台表单：各标签页共享同一份可编辑内容。
 * 这里只是加载前的空占位，不是合法的保存值；字段可空约束以后端 defaults.py 为准：
 * 必填不可空：title、profile.links[].name/url、书签分组 id/name、书签 title/url、
 * 项目 id/title、项目外链 label/url；其余字段可为空（可留空字符串或空列表）。
 */
export function 创建空站点内容(): 站点内容 {
  return {
    title: '',
    description: '',
    footer: { copyright_holder: '', icp: '', beian_list: [], started_at: '' },
    profile: { avatar: '', bio: '', email: '', links: [] },
    banner: { title: '', typewriter_texts: [] },
    license: { name: '', url: '' },
    bookmarks: {
      page: { title: '', description: '', favicon_enabled: true, favicon_api: '' },
      groups: [],
    },
    projects: { items: [] },
  }
}

export const 站点内容表单 = reactive<站点内容>(创建空站点内容())
