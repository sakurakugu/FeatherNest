import type { RouteRecordRaw } from 'vue-router'

export const blogRoutes: RouteRecordRaw[] = [
  {
    path: '/blog',
    name: 'BlogHome',
    component: () => import('../../modules/博客/pages/博客首页.vue'),
    meta: { blogView: 'feed', searchPlaceholder: '搜索' },
  },
  {
    path: '/archive',
    name: 'BlogArchive',
    component: () => import('../../modules/博客/pages/博客首页.vue'),
    meta: { blogView: 'archive', searchPlaceholder: '搜索' },
  },
  {
    path: '/announcements',
    name: 'BlogAnnouncements',
    component: () => import('../../modules/博客/pages/博客首页.vue'),
    meta: { blogView: 'announcements', searchPlaceholder: '搜索' },
  },
  {
    path: '/friends',
    name: 'BlogFriends',
    component: () => import('../../modules/博客/pages/博客首页.vue'),
    meta: { blogView: 'friends', searchPlaceholder: '搜索' },
  },
  {
    path: '/about',
    name: 'BlogAbout',
    component: () => import('../../modules/博客/pages/博客首页.vue'),
    meta: { blogView: 'about', searchPlaceholder: '搜索' },
  },
  {
    path: '/guestbook',
    name: 'BlogGuestbook',
    component: () => import('../../modules/博客/pages/博客首页.vue'),
    meta: { blogView: 'guestbook', searchPlaceholder: '搜索' },
  },
  {
    path: '/sponsor',
    name: 'BlogSponsor',
    component: () => import('../../modules/博客/pages/博客首页.vue'),
    meta: { blogView: 'sponsor', searchPlaceholder: '搜索' },
  },
  {
    path: '/media',
    name: 'BlogMedia',
    component: () => import('../../modules/博客/pages/博客首页.vue'),
    meta: { blogView: 'media', searchPlaceholder: '搜索' },
  },
  {
    path: '/gallery',
    name: 'BlogGallery',
    component: () => import('../../modules/博客/pages/博客首页.vue'),
    meta: { blogView: 'gallery', searchPlaceholder: '搜索' },
  },
  {
    path: '/rss',
    name: 'BlogRss',
    component: () => import('../../modules/博客/pages/博客首页.vue'),
    meta: { blogView: 'rss', searchPlaceholder: '搜索' },
  },
  {
    path: '/dynamic',
    alias: '/moments',
    name: 'BlogDynamic',
    component: () => import('../../modules/博客/pages/博客首页.vue'),
    meta: { blogView: 'dynamic', searchPlaceholder: '搜索' },
  },
  {
    path: '/categories',
    name: 'BlogCategories',
    component: () => import('../../modules/博客/pages/博客首页.vue'),
    meta: { blogView: 'categories', searchPlaceholder: '搜索' },
  },
  {
    path: '/tags',
    name: 'BlogTags',
    component: () => import('../../modules/博客/pages/博客首页.vue'),
    meta: { blogView: 'tags', searchPlaceholder: '搜索' },
  },
  {
    path: '/series',
    name: 'BlogSeries',
    component: () => import('../../modules/博客/pages/博客首页.vue'),
    meta: { blogView: 'series', searchPlaceholder: '搜索' },
  },
  {
    path: '/booknav',
    name: 'BlogBooknav',
    component: () => import('../../modules/博客/pages/博客首页.vue'),
    meta: { blogView: 'booknav', searchPlaceholder: '搜索' },
  },
  {
    path: '/projects',
    name: 'BlogProjects',
    component: () => import('../../modules/博客/pages/博客首页.vue'),
    meta: { blogView: 'projects', searchPlaceholder: '搜索' },
  },
  {
    path: '/search',
    name: 'BlogSearch',
    component: () => import('../../modules/博客/pages/全局搜索页面.vue'),
    meta: { searchPlaceholder: '搜索' },
  },
  {
    path: '/atom',
    redirect: '/rss',
  },
  {
    path: '/blog/:slug',
    name: 'ArticleDetail',
    component: () => import('../../modules/博客/pages/博客首页.vue'),
    meta: { searchPlaceholder: '搜索' },
  },
  {
    path: '/moments/:momentId',
    name: 'MomentDetail',
    component: () => import('../../modules/博客/pages/博客首页.vue'),
    meta: { blogView: 'feed', searchPlaceholder: '搜索' },
  },
]
