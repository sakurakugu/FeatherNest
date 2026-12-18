/** 项目展示页数据配置，参考 Firefly 项目展示结构并按本站数据填写。 */
export interface 项目外链 {
  label: string
  icon?: string
  url: string
}

export interface 项目项 {
  id: string
  title: string
  description: string
  image?: string
  status?: string
  tags: string[]
  published: string
  weight?: number
  link?: 项目外链[]
}

export const 项目状态元信息: Record<string, { label: string; icon: string; tone: string }> = {
  planning: { label: '计划中', icon: 'material-symbols:schedule', tone: 'neutral' },
  developing: { label: '开发中', icon: 'material-symbols:code', tone: 'amber' },
  published: { label: '已发布', icon: 'material-symbols:rocket-launch', tone: 'green' },
  archived: { label: '已归档', icon: 'material-symbols:archive', tone: 'neutral' },
}

export const 项目列表: 项目项[] = [
  {
    id: 'feathernest',
    title: 'FeatherNest',
    description: '个人使用的多端系统：统一后端、博客、后台、手机端与桌面端。',
    status: 'developing',
    tags: ['Vue 3', 'TypeScript', 'FastAPI', 'PostgreSQL'],
    published: '2026-01-01',
    weight: 100,
    link: [
      { label: 'GitHub', icon: 'fa7-brands:github', url: 'https://github.com/sakurakugu/FeatherNest' },
    ],
  },
  {
    id: 'firefly',
    title: 'Firefly 主题模板',
    description: '一款清新美观且现代化的个人博客主题模板，融合现代 Web 技术栈与丰富功能模块。',
    status: 'published',
    tags: ['Astro', 'Svelte', 'TailwindCSS'],
    published: '2025-10-01',
    weight: 90,
    link: [
      { label: 'GitHub', icon: 'fa7-brands:github', url: 'https://github.com/CuteLeaf/Firefly' },
      { label: '文档', icon: 'material-symbols:menu-book', url: 'https://docs-firefly.cuteleaf.cn' },
    ],
  },
  {
    id: 'next-idea',
    title: '下一个想法',
    description: '持续打磨更好的个人数字空间，记录并整理生活与技术。',
    status: 'planning',
    tags: ['灵感', '待办'],
    published: '2026-01-01',
    weight: 10,
  },
]
