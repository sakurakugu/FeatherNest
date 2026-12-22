import 'vue-router'

declare module 'vue-router' {
  interface RouteMeta {
    consoleView?: boolean
    requiresAuth?: boolean
    blogView?: string
    /** 页面标题，用于浏览器标题与可读性展示。 */
    title?: string
    searchPlaceholder?: string
    searchTarget?: 'current' | 'blog'
  }
}
