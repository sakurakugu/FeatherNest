import type { AppModule } from '@feathernest/app-core'
import { Headset } from '@element-plus/icons-vue'

export default {
  id: '音乐',
  routes: [
    {
      path: 'music/settings',
      name: 'MusicSettingsManage',
      component: () => import('@feathernest/module-music/admin').then((module) => module.MusicSettingsPage),
      meta: { title: '音乐播放器' },
    },
  ],
  navigation: [
    { routeName: 'MusicSettingsManage', label: '音乐播放器', icon: Headset, order: 2.5 },
  ],
} satisfies AppModule
