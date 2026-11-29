import type { AppModule } from '@feathernest/app-core'
import { DataAnalysis } from '@element-plus/icons-vue'

export default {
  id: '数据统计',
  routes: [
    {
      path: 'stats/other',
      name: 'DashboardDataStats',
      component: () => import('@feathernest/module-stats').then((module) => module.DataStatsPage),
      // 控制台把系统状态合并到统计页下方，手机端仍复用同一页面但不展示系统状态
      props: { showSystemStatus: true },
      meta: { title: '数据统计' },
    },
  ],
  navigation: [
    {
      routeName: 'DashboardDataStats',
      label: '数据统计',
      icon: DataAnalysis,
      order: 7,
      dividerBefore: true,
    },
  ],
} satisfies AppModule
