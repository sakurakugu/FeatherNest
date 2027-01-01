import api from '@feathernest/api'
import { defineStore } from 'pinia'
import { computed, ref } from 'vue'

/** 页脚里按访问域名匹配的一条备案信息。 */
export interface 站点备案项 {
  domain: string
  icp: string
  police_number: string
  police_code: string
}

/** 个人资料卡与首页横幅展示的社交链接。 */
export interface 站点社交链接 {
  name: string
  icon: string
  url: string
}

/** 单个书签。 */
export interface 书签项 {
  title: string
  url: string
  desc: string
  icon: string
  weight: number
  enabled: boolean
}

/** 书签分组。 */
export interface 书签分组 {
  id: string
  name: string
  icon: string
  desc: string
  weight: number
  enabled: boolean
  items: 书签项[]
}

/** 项目卡片外链。 */
export interface 项目外链 {
  label: string
  icon: string
  url: string
}

/** 项目展示项。 */
export interface 项目项 {
  id: string
  title: string
  description: string
  image: string
  status: string
  tags: string[]
  published: string
  weight: number
  link: 项目外链[]
}

/** 后台可维护的站点运营内容（公开接口 /site/public 的响应）。 */
export interface 站点内容 {
  title: string
  description: string
  author: string
  site_url: string
  footer: {
    copyright_holder: string
    icp: string
    beian_list: 站点备案项[]
    started_at: string
  }
  profile: {
    avatar: string
    bio: string
    email: string
    links: 站点社交链接[]
  }
  banner: {
    title: string
    typewriter_texts: string[]
  }
  license: {
    name: string
    url: string
  }
  bookmarks: {
    page: {
      title: string
      description: string
      favicon_enabled: boolean
      favicon_api: string
    }
    groups: 书签分组[]
  }
  projects: {
    items: 项目项[]
  }
}

export async function 获取站点内容(): Promise<站点内容> {
  const { data } = await api.get<站点内容>('/site/public')
  return data
}

/**
 * 接口返回前的空内容占位（不包含任何站点运营值，也不是合法的保存值）。
 * 必填不可空：title、profile.links[].name/url、书签分组 id/name、书签 title/url、
 * 项目 id/title、项目外链 label/url；其余字段可为空（可留空字符串或空列表）。
 */
function 创建空站点内容(): 站点内容 {
  return {
    title: '',
    description: '',
    author: '',
    site_url: '',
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

/** 站点运营内容：公开接口为唯一数据来源，接口失败时以空内容渲染。 */
export const 使用站点内容存储 = defineStore('site-content', () => {
  const content = ref<站点内容>(创建空站点内容())
  const loaded = ref(false)
  let fetchTask: Promise<void> | null = null

  const 站点标题 = computed(() => content.value.title.trim() || 'FeatherNest')
  const 站点描述 = computed(() => content.value.description.trim())

  async function fetchSiteContent() {
    try {
      content.value = await 获取站点内容()
    } catch (error) {
      console.warn('[站点内容] 读取公开站点内容失败，使用空内容渲染', error)
    } finally {
      loaded.value = true
    }
  }

  function ensureSiteContentLoaded(): Promise<void> {
    if (loaded.value) {
      return Promise.resolve()
    }
    if (fetchTask) {
      return fetchTask
    }
    fetchTask = fetchSiteContent().finally(() => {
      fetchTask = null
    })
    return fetchTask
  }

  return {
    content,
    loaded,
    站点标题,
    站点描述,
    fetchSiteContent,
    ensureSiteContentLoaded,
  }
})
