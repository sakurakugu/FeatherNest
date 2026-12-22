import type { AppModule } from '@feathernest/app-core'
import { Document, Money } from '@element-plus/icons-vue'

export default {
  id: '博客',
  routes: [
    {
      path: 'blog',
      name: 'DashboardBlogManage',
      component: () => import('@feathernest/module-blog').then((module) => module.BlogManagePage),
      meta: { title: '博客管理' },
    },
    {
      path: 'sponsor',
      name: 'DashboardSponsorManage',
      component: () => import('@feathernest/module-blog').then((module) => module.SponsorManagePage),
      meta: { title: '赞赏管理' },
    },
  ],
  navigation: [
    { routeName: 'DashboardBlogManage', label: '博客管理', icon: Document, order: 0 },
    { routeName: 'DashboardSponsorManage', label: '赞赏管理', icon: Money, order: 1 },
  ],
} satisfies AppModule
