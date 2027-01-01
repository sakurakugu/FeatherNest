import type { AppModule } from '@feathernest/app-core'
import { Bell, ChatDotRound, Clock, Link, Message, Setting, View } from '@element-plus/icons-vue'

export default {
  id: '管理',
  routes: [
    {
      path: 'search',
      name: 'DashboardSearch',
      component: () => import('./dashboard/pages/全局搜索页面.vue'),
      meta: { title: '全站搜索' },
    },
    {
      path: 'scheduled-tasks',
      name: 'ScheduledTasksManage',
      component: () => import('./dashboard/pages/定时任务页面.vue'),
      meta: { title: '定时任务' },
    },
    {
      path: 'stats/blog',
      name: 'DashboardBlogStats',
      redirect: '/admin/stats/other',
      meta: { title: '数据统计' },
    },
    {
      path: 'stats/visitors',
      name: 'VisitorAccessManage',
      component: () => import('./dashboard/pages/访问记录页面.vue'),
      meta: { title: '访问记录' },
    },
    {
      path: 'settings',
      name: 'DashboardSettings',
      component: () => import('../管理/dashboard/pages/设置页面.vue'),
      meta: { title: '系统设置' },
    },
    {
      path: 'site-content',
      name: 'SiteContentManage',
      component: () => import('../管理/dashboard/pages/站点内容页面.vue'),
      meta: { title: '站点内容' },
    },
    {
      path: 'announcements',
      name: 'AnnouncementsManage',
      component: () => import('../管理/dashboard/pages/公告管理页面.vue'),
      meta: { title: '公告管理' },
    },
    {
      path: 'friend-links',
      name: 'FriendLinksManage',
      component: () => import('../友链/dashboard/pages/友链管理页面.vue'),
      meta: { title: '友链管理' },
    },
    {
      path: 'ai',
      name: 'AIManage',
      component: () => import('../管理/dashboard/pages/AI管理页面.vue'),
      meta: { title: 'AI 管理' },
    },
    {
      path: 'push',
      name: 'PushManage',
      component: () => import('../管理/dashboard/pages/推送管理页面.vue'),
      meta: { title: '推送管理' },
    },
    {
      path: 'comments',
      name: 'CommentsManage',
      component: () => import('../管理/dashboard/pages/评论管理页面.vue'),
      meta: { title: '评论管理' },
    },
  ],
  navigation: [
    { routeName: 'ScheduledTasksManage', label: '定时任务', icon: Clock, order: 18 },
    { routeName: 'VisitorAccessManage', label: '访问记录', icon: View, order: 7.5 },
    { routeName: 'DashboardSettings', label: '系统设置', icon: Setting, order: 6 },
    { routeName: 'SiteContentManage', label: '站点内容', icon: Setting, order: 6.5 },
    { routeName: 'AnnouncementsManage', label: '公告管理', icon: Bell, order: 5 },
    { routeName: 'FriendLinksManage', label: '友链管理', icon: Link, order: 3 },
    { routeName: 'AIManage', label: 'AI 管理', icon: ChatDotRound, order: 16 },
    { routeName: 'PushManage', label: '推送管理', icon: Message, order: 15 },
    { routeName: 'CommentsManage', label: '评论管理', icon: ChatDotRound, order: 4 },
  ],
} satisfies AppModule
