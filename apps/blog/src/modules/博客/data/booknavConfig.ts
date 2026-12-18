/** 书签导航页数据配置：从 Firefly 移植，按权重降序展示。 */
export interface 书签项 {
  title: string
  url: string
  desc?: string
  icon?: string
  weight?: number
}

export interface 书签分组 {
  id: string
  name: string
  icon?: string
  desc?: string
  weight?: number
  items: 书签项[]
}

export interface 书签页配置 {
  title: string
  description: string
  favicon: { enabled: boolean; api: string }
}

export const 书签页配置: 书签页配置 = {
  title: '书签导航',
  description: '收藏常用站点与工具，随用随取',
  favicon: {
    enabled: true,
    api: 'https://a.favicon.im/{domain}',
  },
}

export const 书签导航配置: 书签分组[] = [
  {
    id: 'dev',
    name: '开发',
    icon: 'material-symbols:code-rounded',
    desc: '写代码时离不开的站点',
    weight: 100,
    items: [
      { title: 'GitHub', url: 'https://github.com', desc: '全球最大的代码托管平台', icon: 'fa7-brands:github', weight: 10 },
      { title: 'MDN Web Docs', url: 'https://developer.mozilla.org', desc: '最权威的 Web 技术文档', weight: 9 },
      { title: 'Vue.js', url: 'https://cn.vuejs.org', desc: '渐进式 JavaScript 框架', weight: 8 },
      { title: 'Vite', url: 'https://vite.dev', desc: '下一代前端构建工具', weight: 7 },
      { title: 'Element Plus', url: 'https://element-plus.org', desc: '基于 Vue 3 的组件库', weight: 6 },
    ],
  },
  {
    id: 'opensource',
    name: '项目',
    icon: 'material-symbols:code-rounded',
    desc: '好用的开源项目',
    weight: 90,
    items: [
      { title: 'Firefly', url: 'https://github.com/CuteLeaf/Firefly', desc: '清晰美观的 Astro 个人博客主题模板', weight: 10 },
      { title: 'FeatherNest', url: 'https://github.com/sakurakugu/FeatherNest', desc: '个人多端系统', weight: 9 },
    ],
  },
  {
    id: 'design',
    name: '设计',
    icon: 'material-symbols:palette-outline-rounded',
    desc: '配色、图标与灵感来源',
    weight: 90,
    items: [
      { title: 'Iconify', url: 'https://icon-sets.iconify.design', desc: '海量开源图标集合搜索', weight: 10 },
      { title: 'iconfont', url: 'https://www.iconfont.cn', desc: '阿里巴巴矢量图标库', weight: 9 },
    ],
  },
  {
    id: 'tools',
    name: '工具',
    icon: 'material-symbols:build-outline-rounded',
    desc: '顺手的在线小工具',
    weight: 80,
    items: [
      { title: 'TinyPNG', url: 'https://tinypng.com', desc: '在线压缩 PNG / JPEG 图片', weight: 10 },
      { title: 'Squoosh', url: 'https://squoosh.app', desc: 'Google 出品的图片压缩与格式转换', weight: 9 },
      { title: 'Carbon', url: 'https://carbon.now.sh', desc: '把代码片段生成漂亮的图片', weight: 8 },
    ],
  },
  {
    id: 'resources',
    name: '资源',
    icon: 'material-symbols:auto-stories-outline-rounded',
    desc: '文档、教程与阅读',
    weight: 70,
    items: [
      { title: 'Firefly Docs', url: 'https://docs-firefly.cuteleaf.cn', desc: 'Firefly 主题模板文档', weight: 10 },
      { title: '夏夜流萤', url: 'https://blog.cuteleaf.cn', desc: '飞萤之火自无梦的长夜亮起', weight: 9 },
    ],
  },
]
