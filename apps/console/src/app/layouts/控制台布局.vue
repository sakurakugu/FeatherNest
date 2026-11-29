<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { 获取待办列表 } from '@feathernest/domain/todos'
import { 获取想在做作品数量 } from '@feathernest/module-media'
import { 获取资料列表 } from '@feathernest/module-materials'
import { 获取账单汇总 } from '@feathernest/module-bills'
import { 获取全部登录会话 } from '@feathernest/domain/auth'
import { 获取评论管理列表 } from '../../modules/管理/api'
import { 获取脚本任务 } from '../../modules/管理/scheduled-tasks'
import { 获取已发布博客总数 } from '@feathernest/module-blog/publication'
import { 获取友链列表 } from '../../modules/友链/api'
import { RouterView, useRoute, useRouter } from 'vue-router'
import AppConsoleLayout from '../components/layout/应用控制台布局.vue'
import ConsoleTabBar from '../components/layout/控制台标签栏.vue'
import type { 控制台菜单项 } from '../components/layout/ConsoleLayout'
import { 过滤仪表盘菜单项 } from '../navigation/dashboard-navigation'
import { 是否控制台标签操作进行中 } from '../router/dashboard-tab-operation'
import { 控制台标签缓存上限, 使用控制台标签存储 } from '../stores/dashboard-tabs'

const route = useRoute()
const router = useRouter()
const tabsStore = 使用控制台标签存储()

const todoCount = ref<number>()
const friendLinkCount = ref<number>()
const mediaCount = ref<number>()
const publishedBlogCount = ref<number>()
/** 资料库待整理数量 */
const materialPendingCount = ref<number>()
const activeDeviceCount = ref<number>()
/** 评论管理角标显示待审核数量 */
const commentPendingCount = ref<number>()
/** 账单管理角标显示今日收支净额（带正负号） */
const billTodayNetText = ref<string>()
/** 定时任务角标显示今天待执行的任务数 */
const scheduledTaskCount = ref<number>()
const menuOptions = computed<控制台菜单项[]>(() =>
  过滤仪表盘菜单项().map((item) => ({
    ...item,
    count: ({
      '/admin/todos': todoCount.value,
      '/admin/announcements': undefined,
      '/admin/friend-links': friendLinkCount.value,
      '/admin/media': mediaCount.value,
      '/admin/blog': publishedBlogCount.value,
      '/admin/moments': undefined,
      '/admin/materials': materialPendingCount.value,
      '/admin/account': activeDeviceCount.value,
      '/admin/comments': commentPendingCount.value,
      '/admin/bills': billTodayNetText.value,
      '/admin/scheduled-tasks': scheduledTaskCount.value,
      '/admin/articles': undefined,
      '/admin/push': undefined,
    } as Record<string, number | string | undefined>)[item.key],
  })),
)

/** 生成 YYYY-MM-DD 本地日期键 */
function 本地日期键(date: Date): string {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

/** 账单金额文案：正数带 +，负数带 -，与账单页面格式保持一致 */
function 格式化净额(amountCent: number): string {
  return `${amountCent > 0 ? '+' : '-'}¥${(Math.abs(amountCent) / 100).toFixed(2)}`
}

async function 更新菜单数量<T>(读取: () => Promise<T>, 更新: (数据: T) => void) {
  try {
    更新(await 读取())
  } catch (error) {
    console.error('读取侧栏数量失败', error)
  }
}

/** 待审核为 0 时不显示角标 */
function 更新待审核评论数(count: number) {
  commentPendingCount.value = count > 0 ? count : undefined
}

// 待办只统计未完成（含部分完成）
void 更新菜单数量(async () => (await 获取待办列表({ status: 'todo' })).length, (count) => {
  todoCount.value = count
})
// 友链只统计待审核数量
void 更新菜单数量(async () => (await 获取友链列表(1, 1)).counts.pending, (count) => {
  friendLinkCount.value = count
})
// 作品推荐只统计想做和在做
void 更新菜单数量(获取想在做作品数量, (count) => {
  mediaCount.value = count
})
void 更新菜单数量(获取已发布博客总数, (count) => {
  publishedBlogCount.value = count
})
// 资料库只统计待整理数量
void 更新菜单数量(
  async () => (await 获取资料列表({ page: 1, page_size: 1, status: 'pending' })).total,
  (count) => {
    materialPendingCount.value = count
  },
)
void 更新菜单数量(
  async () => (await 获取全部登录会话()).filter((session) => (
    new Date(session.expires_at).getTime() > Date.now()
    && (session.kind === 'browser' || !session.revoked_at)
  )).length,
  (count) => {
    activeDeviceCount.value = count
  },
)
// 评论管理角标只统计待审核数量
void 更新菜单数量(
  async () => (await 获取评论管理列表({ page: 1, pageSize: 1 })).counts.pending,
  (count) => {
    更新待审核评论数(count)
  },
)
// 账单角标统计今天收入减支出后的净额
void 更新菜单数量(
  async () => {
    const now = new Date()
    return 获取账单汇总(`${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`)
  },
  (summary) => {
    const 今日 = summary.daily_totals.find((item) => item.date === 本地日期键(new Date()))
    const 净额 = (今日?.income_cent ?? 0) - (今日?.expense_cent ?? 0)
    billTodayNetText.value = 净额 === 0 ? undefined : 格式化净额(净额)
  },
)
// 定时任务角标统计今天还会执行的任务数
void 更新菜单数量(
  async () => {
    const tasks = await 获取脚本任务()
    const 今日 = 本地日期键(new Date())
    return tasks.filter((task) => (
      task.enabled
      && task.next_run_at !== null
      && 本地日期键(new Date(task.next_run_at)) === 今日
    )).length
  },
  (count) => {
    scheduledTaskCount.value = count
  },
)

tabsStore.init(router, route)

watch(
  () => route.fullPath,
  () => {
    // 关闭标签会先导航、导航成功后再落标签状态，这段路由变化不参与标签同步
    if (是否控制台标签操作进行中()) {
      return
    }
    tabsStore.syncRoute(route)
  },
  { immediate: true },
)

/**
 * 标签页 KeepAlive 缓存键：标签 + 页面标识 + 实例版本。
 * 切换标签能命中缓存保留页面状态；刷新标签或同一标签换页面时键变化，页面会重新创建。
 */
const 标签缓存键 = computed(() => {
  const 标签 = tabsStore.getTabByPath(route.path) ?? tabsStore.activeTab
  const 页面标识 = route.matched[route.matched.length - 1]?.path ?? route.path
  return `${标签?.id ?? '未归属标签'}::${页面标识}::${标签?.实例版本 ?? 0}`
})
</script>

<template>
  <AppConsoleLayout title="控制台" storage-key="dashboard_sider_mode" :menu-items="menuOptions">
    <div class="dashboard-workspace">
      <ConsoleTabBar />
      <div class="dashboard-workspace__body">
        <RouterView v-slot="{ Component }">
          <KeepAlive :max="控制台标签缓存上限">
            <component
              :is="Component"
              :key="标签缓存键"
              @friend-link-count-change="friendLinkCount = $event"
              @media-count-change="mediaCount = $event"
              @published-blog-count-change="publishedBlogCount = $event"
              @pending-material-count-change="materialPendingCount = $event"
              @active-device-count-change="activeDeviceCount = $event"
              @comment-pending-count-change="更新待审核评论数($event)"
            />
          </KeepAlive>
        </RouterView>
      </div>
    </div>
  </AppConsoleLayout>
</template>

<style scoped>
.dashboard-workspace {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
  overflow: hidden;
}

.dashboard-workspace__body {
  flex: 1;
  min-height: 0;
  overflow: hidden;
}

.dashboard-workspace__body :deep(> *) {
  height: 100%;
}
</style>
