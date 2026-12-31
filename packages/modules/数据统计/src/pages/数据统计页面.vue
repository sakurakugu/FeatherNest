<script setup lang="ts">
import '@feathernest/ui/styles/manager.css'
import { 获取API错误消息 } from '@feathernest/api'
import {
  获取博客统计,
  获取仪表盘统计,
  type BlogStats,
  type DashboardStats,
} from '@feathernest/domain/system'
import { 使用待办存储 } from '@feathernest/domain/todos'
import { TodoHeatmap } from '@feathernest/module-todos'
import { RefreshButton, 格式化短日期, 格式化完整时间, 补足刷新时长 } from '@feathernest/ui'
import { ArrowLeft } from '@element-plus/icons-vue'
import { ElAlert, ElIcon, ElSkeleton } from 'element-plus'
import { storeToRefs } from 'pinia'
import { computed, nextTick, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import SystemStatusPanel from '../components/系统状态面板.vue'

withDefaults(
  defineProps<{
    showBack?: boolean
    backTo?: string
    /** 是否在统计内容下方展示系统状态（控制台开启，手机端保持关闭） */
    showSystemStatus?: boolean
  }>(),
  {
    showBack: false,
    backTo: '/',
    showSystemStatus: false,
  },
)

/** 访问趋势的展示天数，与后端返回的最近访问区间保持一致 */
const 趋势天数 = 365
/** 单根柱子占用的横向宽度（柱宽 + 间距），用于计算滑动区域的宽度 */
const 柱子步长 = 9

const router = useRouter()
const loading = ref(false)
const loadError = ref('')
const 更新时间 = ref('')
/** 系统状态面板引用，用于让页头刷新按钮同步刷新系统状态 */
const 系统状态引用 = ref<InstanceType<typeof SystemStatusPanel> | null>(null)
const todoStore = 使用待办存储()
const { todos } = storeToRefs(todoStore)
const stats = ref<Pick<
  DashboardStats,
  | 'total_todos'
  | 'total_articles'
  | 'total_views'
  | 'recent_views'
  | 'current_month_bill_income_cent'
  | 'current_month_bill_expense_cent'
  | 'current_month_bill_net_cent'
  | 'current_month_bill_record_count'
> | null>(null)
const blogStats = ref<BlogStats | null>(null)
const blogStatsError = ref(false)

const 数字格式 = new Intl.NumberFormat('zh-CN')

function 格式化数字(值: number): string {
  return 数字格式.format(Number.isFinite(值) ? 值 : 0)
}

/** 金额按分转成带千分位的元 */
function 格式化金额(分值: number): string {
  return `¥${(分值 / 100).toLocaleString('zh-CN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`
}

/** 取本地时区下的日期键，用于比较待办到期日 */
function 本地日期键(值: string | null | undefined): string {
  if (!值) return ''
  const 日期 = new Date(值)
  if (Number.isNaN(日期.getTime())) return ''
  const 月 = String(日期.getMonth() + 1).padStart(2, '0')
  const 日 = String(日期.getDate()).padStart(2, '0')
  return `${日期.getFullYear()}-${月}-${日}`
}

const 今天日期键 = computed(() => 本地日期键(new Date().toISOString()))

/* ==========================================================================
   内容
   ========================================================================== */
const 趋势数据 = computed(() => stats.value?.recent_views ?? [])

const 近七天访问 = computed(() => 趋势数据.value.slice(-7).reduce((合计, 项) => 合计 + 项.count, 0))

const 访问合计 = computed(() => 趋势数据.value.reduce((合计, 项) => 合计 + 项.count, 0))

const 访问日均 = computed(() => {
  const 天数 = 趋势数据.value.length
  return 天数 > 0 ? Math.round(访问合计.value / 天数) : 0
})

const 文章平均字数 = computed(() => {
  const 篇数 = blogStats.value?.total_articles ?? 0
  if (篇数 <= 0) return 0
  return Math.round((blogStats.value?.total_words ?? 0) / 篇数)
})

/* ==========================================================================
   效率
   ========================================================================== */
const 未完成待办 = computed(() =>
  todos.value.filter((项) => !项.is_deleted && 项.status === 'todo'),
)

const 逾期待办数 = computed(
  () =>
    未完成待办.value.filter((项) => {
      const 到期键 = 本地日期键(项.end_date)
      return 到期键 !== '' && 到期键 < 今天日期键.value
    }).length,
)

const 今日到期待办数 = computed(
  () => 未完成待办.value.filter((项) => 本地日期键(项.end_date) === 今天日期键.value).length,
)

const 已完成待办数 = computed(
  () => todos.value.filter((项) => !项.is_deleted && 项.status === 'done').length,
)

/* ==========================================================================
   财务
   ========================================================================== */
const 本月标签 = computed(() => {
  const 现在 = new Date()
  return `${现在.getFullYear()} 年 ${现在.getMonth() + 1} 月`
})

const 本月结余 = computed(() => stats.value?.current_month_bill_net_cent ?? 0)

/* ==========================================================================
   访问趋势图
   ========================================================================== */
/** 生成 5 档纵轴刻度（含 0），从高到低 */
function 生成刻度(最大值: number): number[] {
  if (最大值 <= 0) return [4, 3, 2, 1, 0]
  const 原始步长 = 最大值 / 4
  const 量级 = 10 ** Math.floor(Math.log10(原始步长))
  const 基准 = 原始步长 / 量级
  const 倍数 = 基准 <= 1 ? 1 : 基准 <= 2 ? 2 : 基准 <= 3 ? 3 : 基准 <= 5 ? 5 : 10
  const 步长 = Math.max(1, 倍数 * 量级)
  return [步长 * 4, 步长 * 3, 步长 * 2, 步长, 0]
}

const 纵轴刻度 = computed(() =>
  生成刻度(趋势数据.value.reduce((最大, 项) => Math.max(最大, 项.count), 0)),
)

const 纵轴上限 = computed(() => 纵轴刻度.value[0] || 1)

const 趋势区域宽度 = computed(() => Math.max(趋势数据.value.length * 柱子步长 - 3, 0))

/** 柱子高度按纵轴上限换算成百分比，非零数据保证最矮也有一点点高度 */
function 柱高样式(次数: number): Record<string, string> {
  if (次数 <= 0) return {}
  const 比例 = (次数 / 纵轴上限.value) * 100
  return { height: `${Math.max(比例, 1.2)}%` }
}

const trendScrollRef = ref<HTMLElement | null>(null)
const dragging = ref(false)
let 拖动起点X = 0
let 拖动起点滚动 = 0

/** 数据就绪后默认贴到最右侧，先看到最近的日子 */
function 滚动到最右端() {
  nextTick(() => {
    const 容器 = trendScrollRef.value
    if (!容器) return
    容器.scrollLeft = 容器.scrollWidth
  })
}

/** 桌面端支持按住拖动横向滑动，触屏交给系统原生惯性滚动 */
function 开始拖动(event: PointerEvent) {
  const 容器 = trendScrollRef.value
  if (!容器 || event.pointerType !== 'mouse') return
  dragging.value = true
  拖动起点X = event.clientX
  拖动起点滚动 = 容器.scrollLeft
}

function 拖动中(event: PointerEvent) {
  const 容器 = trendScrollRef.value
  if (!容器 || !dragging.value) return
  容器.scrollLeft = 拖动起点滚动 - (event.clientX - 拖动起点X)
}

function 结束拖动() {
  dragging.value = false
}

/* ==========================================================================
   加载
   ========================================================================== */
async function loadStats() {
  if (loading.value) return

  const 开始时刻 = performance.now()
  loading.value = true
  loadError.value = ''
  console.info('[数据统计] 开始加载')
  try {
    const [仪表盘结果, , 博客结果] = await Promise.allSettled([
      获取仪表盘统计(),
      todoStore.fetchTodos(),
      获取博客统计(),
    ])
    if (仪表盘结果.status === 'rejected') throw 仪表盘结果.reason

    stats.value = 仪表盘结果.value
    blogStatsError.value = 博客结果.status === 'rejected'
    blogStats.value = 博客结果.status === 'fulfilled' ? 博客结果.value : null
    if (博客结果.status === 'rejected') {
      console.error('[数据统计] 博客统计加载失败', 博客结果.reason)
    }

    更新时间.value = 格式化完整时间(new Date().toISOString())
    console.info('[数据统计] 加载完成', {
      趋势天数: 趋势数据.value.length,
      博客统计失败: blogStatsError.value,
    })
  } catch (error) {
    loadError.value = 获取API错误消息(error, '数据统计加载失败，请重试')
    console.error('[数据统计] 加载失败', error)
  } finally {
    await 补足刷新时长(开始时刻)
    loading.value = false
    // 骨架屏撤下、图表真正渲染之后再贴到最右端，否则拿不到滚动容器
    if (stats.value) 滚动到最右端()
  }
}

/** 页头刷新：统计与系统状态一起更新，系统状态走静默刷新避免两个按钮同时转圈 */
function 刷新全部() {
  void loadStats()
  void 系统状态引用.value?.refreshSilently()
}

onMounted(() => {
  void loadStats()
})
</script>

<template>
  <div class="manager-page stats-page">
    <header class="manager-head">
      <div>
        <button v-if="showBack" class="manager-back" type="button" @click="router.push(backTo)">
          <ElIcon><ArrowLeft /></ElIcon>
          <span>返回</span>
        </button>
        <h1>数据统计</h1>
        <p>
          内容、待办、账单与系统状态一页汇总<template v-if="更新时间">
            · 数据更新于 {{ 更新时间 }}</template
          >
        </p>
      </div>
      <div class="manager-head-actions">
        <RefreshButton :loading="loading" :label="loadError ? '重试' : '刷新'" @click="刷新全部" />
      </div>
    </header>

    <div class="stats-body">
      <ElAlert v-if="loadError" :title="loadError" type="error" :closable="false" show-icon />
      <ElSkeleton v-else :loading="loading" animated>
        <ElAlert
          v-if="blogStatsError"
          class="stats-alert"
          title="博客统计加载失败，分类、标签与字数暂时无法显示"
          type="warning"
          :closable="false"
          show-icon
        />

        <div v-if="stats" class="overview-grid">
          <section class="manager-panel content-panel">
            <header>
              <span>内容</span>
              <div class="manager-panel-actions">
                <span class="manager-muted"
                  >最近发布 {{ 格式化短日期(blogStats?.last_published_at) }}</span
                >
              </div>
            </header>

            <div class="metric-hero">
              <div class="metric">
                <span>已发布文章</span>
                <strong>{{ 格式化数字(stats.total_articles) }}</strong>
                <small>平均每篇 {{ 格式化数字(文章平均字数) }} 字</small>
              </div>
              <div class="metric">
                <span>文章浏览量</span>
                <strong>{{ 格式化数字(stats.total_views) }}</strong>
                <small>近 7 天 {{ 格式化数字(近七天访问) }} 次</small>
              </div>
            </div>

            <div class="metric-mini">
              <div class="metric">
                <span>文章分类</span>
                <strong>{{ 格式化数字(blogStats?.total_categories ?? 0) }}</strong>
              </div>
              <div class="metric">
                <span>文章标签</span>
                <strong>{{ 格式化数字(blogStats?.total_tags ?? 0) }}</strong>
              </div>
              <div class="metric">
                <span>文章总字数</span>
                <strong>{{ 格式化数字(blogStats?.total_words ?? 0) }}</strong>
              </div>
            </div>
          </section>

          <section class="manager-panel todo-panel">
            <header>
              <span>效率</span>
              <div class="manager-panel-actions">
                <span class="panel-tag" :class="逾期待办数 > 0 ? 'is-warning' : 'is-success'">
                  {{ 逾期待办数 > 0 ? `逾期 ${逾期待办数} 项` : '暂无逾期' }}
                </span>
              </div>
            </header>

            <div class="metric metric-hero-single">
              <span>待办总数</span>
              <strong>{{ 格式化数字(stats.total_todos) }}</strong>
              <small>逾期 {{ 逾期待办数 }} 项 · 今日到期 {{ 今日到期待办数 }} 项</small>
            </div>

            <div class="metric-mini metric-mini--two">
              <div class="metric">
                <span>进行中</span>
                <strong>{{ 格式化数字(未完成待办.length) }}</strong>
              </div>
              <div class="metric">
                <span>已完成</span>
                <strong>{{ 格式化数字(已完成待办数) }}</strong>
              </div>
            </div>
          </section>

          <section class="manager-panel bill-panel">
            <header>
              <span>财务 · 本月</span>
              <div class="manager-panel-actions">
                <span class="manager-muted">{{ 本月标签 }}</span>
              </div>
            </header>

            <div class="metric metric-hero-single">
              <span>本月结余</span>
              <strong :class="本月结余 < 0 ? 'is-negative' : 'is-positive'">
                {{ 格式化金额(本月结余) }}
              </strong>
              <small>本月共 {{ 格式化数字(stats.current_month_bill_record_count) }} 笔记录</small>
            </div>

            <div class="metric-mini metric-mini--two">
              <div class="metric">
                <span>本月收入</span>
                <strong>{{ 格式化金额(stats.current_month_bill_income_cent) }}</strong>
              </div>
              <div class="metric">
                <span>本月支出</span>
                <strong>{{ 格式化金额(stats.current_month_bill_expense_cent) }}</strong>
              </div>
            </div>
          </section>
        </div>

        <section class="manager-panel trend-panel">
          <header>
            <span>最近 {{ 趋势天数 }} 天文章访问趋势</span>
            <div class="manager-panel-actions">
              <span class="manager-muted"
                >合计 {{ 格式化数字(访问合计) }} 次 · 日均 {{ 格式化数字(访问日均) }} 次</span
              >
              <span class="trend-hint">左右滑动查看</span>
            </div>
          </header>

          <div v-if="访问合计 <= 0" class="trend-empty">
            近 {{ 趋势天数 }} 天还没有文章访问记录，打开博客文章后就会开始统计。
          </div>
          <div v-else class="trend-chart">
            <div class="trend-axis" aria-hidden="true">
              <span
                v-for="(刻度, 索引) in 纵轴刻度"
                :key="刻度"
                :style="{ top: `${(索引 / (纵轴刻度.length - 1)) * 100}%` }"
              >
                {{ 格式化数字(刻度) }}
              </span>
            </div>

            <div class="trend-body">
              <div class="trend-grid" aria-hidden="true">
                <i v-for="刻度 in 纵轴刻度" :key="刻度" />
              </div>

              <div
                ref="trendScrollRef"
                class="trend-scroll"
                :class="{ 'is-dragging': dragging }"
                @pointerdown="开始拖动"
                @pointermove="拖动中"
                @pointerup="结束拖动"
                @pointercancel="结束拖动"
                @pointerleave="结束拖动"
              >
                <div class="trend-track" :style="{ width: `${趋势区域宽度}px` }">
                  <div class="trend-bars">
                    <div
                      v-for="(项, 索引) in 趋势数据"
                      :key="项.date"
                      class="trend-col"
                      :class="{ 'is-today': 索引 === 趋势数据.length - 1 }"
                      :title="`${项.date} · ${项.count} 次`"
                    >
                      <div
                        class="trend-bar"
                        :class="{ 'is-zero': 项.count <= 0 }"
                        :style="柱高样式(项.count)"
                      />
                      <span v-if="项.date.endsWith('-01')" class="trend-label">
                        {{ Number(项.date.slice(5, 7)) }}月
                      </span>
                      <span v-else-if="索引 === 趋势数据.length - 1" class="trend-label">今天</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        <div class="heatmap-section">
          <TodoHeatmap :todos="todos" />
        </div>
      </ElSkeleton>

      <!-- 系统状态合并到统计页下方，独立加载，统计失败时也能正常展示 -->
      <SystemStatusPanel v-if="showSystemStatus" ref="系统状态引用" />
    </div>
  </div>
</template>

<style scoped>
@import '@feathernest/ui/styles/media.css';

.stats-page .stats-body {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 14px 0 24px;
}

.stats-page :deep(.el-skeleton) {
  padding-top: 0;
}

.stats-page .stats-alert {
  margin-bottom: 14px;
}

/* ==========================================================================
   概览面板
   ========================================================================== */
.stats-page .overview-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.45fr) minmax(210px, 0.8fr) minmax(0, 1.25fr);
  gap: 14px;
}

.stats-page .manager-panel {
  min-width: 0;
  padding: 15px 17px 16px;
  border: 1px solid var(--manager-line);
  border-radius: 7px;
}

.stats-page .manager-panel > header {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-bottom: 12px;
  padding-bottom: 11px;
  border-bottom: 1px solid var(--manager-line);
}

.stats-page .manager-panel > header > span {
  color: var(--manager-ink);
  font-size: 12.5px;
  font-weight: 500;
}

.stats-page .manager-panel-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-left: auto;
  min-width: 0;
}

.stats-page .panel-tag {
  padding: 1px 7px;
  border-radius: 4px;
  font-size: 10.5px;
  white-space: nowrap;
}

.stats-page .panel-tag.is-success {
  background: var(--el-color-success-light-9);
  color: var(--manager-success);
}

.stats-page .panel-tag.is-warning {
  background: var(--el-color-warning-light-9);
  color: var(--manager-warning);
}

/* ==========================================================================
   指标
   ========================================================================== */
.stats-page .metric {
  min-width: 0;
}

.stats-page .metric > span {
  display: block;
  color: var(--manager-muted);
  font-size: 11.5px;
}

.stats-page .metric > strong {
  display: block;
  margin-top: 4px;
  color: var(--manager-ink);
  font-size: 22px;
  font-weight: 600;
  line-height: 1.25;
  letter-spacing: -0.015em;
  font-variant-numeric: tabular-nums;
  overflow-wrap: anywhere;
}

.stats-page .metric > small {
  display: block;
  margin-top: 3px;
  color: var(--manager-placeholder);
  font-size: 10.5px;
  line-height: 1.5;
}

.stats-page .metric > strong.is-positive {
  color: var(--manager-success);
}

.stats-page .metric > strong.is-negative {
  color: var(--manager-danger);
}

.stats-page .metric-hero {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 6px 16px;
}

.stats-page .metric-hero-single {
  padding-bottom: 2px;
}

.stats-page .metric-mini {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 12px;
  margin-top: 14px;
  padding-top: 12px;
  border-top: 1px solid var(--manager-line);
}

.stats-page .metric-mini--two {
  grid-template-columns: repeat(2, minmax(0, 1fr));
}

.stats-page .metric-mini .metric > strong {
  font-size: 15px;
}

/* ==========================================================================
   访问趋势
   ========================================================================== */
.stats-page .trend-panel {
  margin-top: 14px;
}

.stats-page .trend-hint {
  color: var(--manager-placeholder);
  font-size: 10.5px;
  white-space: nowrap;
}

.stats-page .trend-empty {
  padding: 40px 0;
  color: var(--manager-placeholder);
  font-size: 12px;
  line-height: 1.6;
  text-align: center;
}

.stats-page .trend-chart {
  display: flex;
  gap: 10px;
  padding: 8px 2px 0;
}

.stats-page .trend-axis {
  position: relative;
  flex: none;
  width: 34px;
  height: 220px;
  color: var(--manager-placeholder);
  font-size: 10px;
  font-variant-numeric: tabular-nums;
}

.stats-page .trend-axis span {
  position: absolute;
  right: 0;
  line-height: 1;
  transform: translateY(-50%);
}

.stats-page .trend-body {
  position: relative;
  flex: 1;
  min-width: 0;
  /* 220px 柱区 + 18px 日期标签 + 12px 横向滚动条 */
  height: 250px;
}

.stats-page .trend-grid {
  position: absolute;
  top: 0;
  right: 0;
  left: 0;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  height: 220px;
  pointer-events: none;
}

.stats-page .trend-grid i {
  height: 1px;
  background: var(--manager-line-soft);
}

.stats-page .trend-scroll {
  position: relative;
  height: 100%;
  overflow-x: auto;
  overflow-y: hidden;
  scrollbar-width: thin;
  cursor: grab;
}

.stats-page .trend-scroll.is-dragging {
  cursor: grabbing;
  user-select: none;
}

.stats-page .trend-scroll::-webkit-scrollbar {
  height: 6px;
}

.stats-page .trend-scroll::-webkit-scrollbar-thumb {
  border-radius: 3px;
  background: var(--manager-line);
}

.stats-page .trend-track {
  height: 100%;
}

.stats-page .trend-bars {
  display: flex;
  align-items: flex-end;
  gap: 3px;
  height: 220px;
}

.stats-page .trend-col {
  position: relative;
  display: flex;
  flex: none;
  align-items: flex-end;
  width: 6px;
  height: 100%;
}

.stats-page .trend-bar {
  width: 100%;
  min-height: 0;
  border-radius: 2px 2px 1px 1px;
  background: var(--el-color-primary);
  opacity: 0.75;
  transition: opacity 0.14s;
}

.stats-page .trend-bar.is-zero {
  height: 2px;
  border-radius: 1px;
  background: var(--manager-line);
  opacity: 0.8;
}

.stats-page .trend-col:hover .trend-bar {
  opacity: 1;
}

.stats-page .trend-col.is-today .trend-bar {
  opacity: 1;
}

.stats-page .trend-label {
  position: absolute;
  top: calc(100% + 4px);
  left: 50%;
  color: var(--manager-placeholder);
  font-size: 10px;
  line-height: 1.2;
  white-space: nowrap;
  transform: translateX(-50%);
}

.stats-page .trend-col.is-today .trend-label {
  color: var(--el-color-primary-dark-2);
  font-weight: 500;
}

.stats-page .heatmap-section {
  margin-top: 14px;
}

/* ==========================================================================
   适配
   ========================================================================== */
@media (max-width: 1180px) {
  .stats-page .overview-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .stats-page .overview-grid > :first-child {
    grid-column: 1 / -1;
  }
}

@media (--mobile-viewport) {
  .stats-page .overview-grid {
    grid-template-columns: minmax(0, 1fr);
  }

  .stats-page .overview-grid > :first-child {
    grid-column: auto;
  }

  .stats-page .metric-hero {
    gap: 12px;
  }

  .stats-page .trend-chart {
    gap: 6px;
  }

  .stats-page .trend-axis {
    width: 28px;
  }

  .stats-page .manager-panel-actions {
    flex-wrap: wrap;
    justify-content: flex-end;
  }

  .stats-page .trend-hint {
    display: none;
  }
}
</style>
