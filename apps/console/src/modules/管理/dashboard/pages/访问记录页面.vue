<script setup lang="ts">
import '@feathernest/ui/styles/manager.css'
import { RefreshButton, SortDirectionIcon, 补足刷新时长 } from '@feathernest/ui'
import { Search } from '@element-plus/icons-vue'
import { ElButton, ElIcon, ElOption, ElPagination, ElSelect } from 'element-plus'
import { onMounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { watchDebounced } from '@vueuse/core'
import { 获取API错误消息 } from '../../../../shared/api'
import { 获取访客访问列表 } from '../../api'
import type { 访客访问记录 } from '../../types'

type 访客排序字段 = 'last_visited_at' | 'first_visited_at' | 'visit_count'

/** 每页条数，与后端分页参数保持一致 */
const 每页条数 = 20

const 记录列表 = ref<访客访问记录[]>([])
const 加载中 = ref(false)
const 加载失败 = ref('')
const route = useRoute()
const 搜索词 = ref('')
const 已应用搜索 = ref('')

// 支持从顶栏全站搜索结果带入关键词
watch(
  () => route.query.search,
  (值, 旧值) => {
    const 关键词 = typeof 值 === 'string' ? 值 : ''
    if (搜索词.value === 关键词 && 已应用搜索.value === 关键词.trim()) return
    搜索词.value = 关键词
    已应用搜索.value = 关键词.trim()
    if (旧值 !== undefined) {
      void 加载(true)
    }
  },
  { immediate: true },
)
const 排序字段 = ref<访客排序字段>('last_visited_at')
const 排序方向 = ref<'asc' | 'desc'>('desc')
const 页码 = ref(1)
const 汇总 = ref({ total: 0, pages: 0, totalVisits: 0, uniqueVisitors: 0 })

const 排序选项: Array<{ value: 访客排序字段; label: string }> = [
  { value: 'last_visited_at', label: '最近访问' },
  { value: 'visit_count', label: '访问次数' },
  { value: 'first_visited_at', label: '首次访问' },
]

const 数字格式 = new Intl.NumberFormat('zh-CN')

function 格式化数字(值: number): string {
  return 数字格式.format(Number.isFinite(值) ? 值 : 0)
}

/** 将接口时间格式化为本地可读时间 */
function 格式化时间(值: string): string {
  if (!值) return '—'
  const 日期 = new Date(值)
  if (Number.isNaN(日期.getTime())) return '—'
  return 日期.toLocaleString('zh-CN', { hour12: false })
}

let 请求序号 = 0

async function 加载(重置页码 = false) {
  if (重置页码) 页码.value = 1
  const 当前序号 = ++请求序号
  const 开始时刻 = performance.now()
  加载中.value = true
  加载失败.value = ''
  console.info('[访问记录] 开始加载', {
    页码: 页码.value,
    搜索词: 已应用搜索.value,
    排序字段: 排序字段.value,
    排序方向: 排序方向.value,
  })
  try {
    const 结果 = await 获取访客访问列表({
      page: 页码.value,
      pageSize: 每页条数,
      keyword: 已应用搜索.value,
      sortBy: 排序字段.value,
      sortOrder: 排序方向.value,
    })
    if (当前序号 !== 请求序号) return
    // 记录被清空或筛选后页码越界时回退到最后一页重新加载
    if (结果.pages > 0 && 页码.value > 结果.pages) {
      页码.value = 结果.pages
      void 加载()
      return
    }
    记录列表.value = 结果.items
    汇总.value = {
      total: 结果.total,
      pages: 结果.pages,
      totalVisits: 结果.total_visits,
      uniqueVisitors: 结果.unique_visitors,
    }
    console.info('[访问记录] 加载完成', { 本页条数: 结果.items.length, 总记录数: 结果.total })
  } catch (error) {
    if (当前序号 !== 请求序号) return
    加载失败.value = 获取API错误消息(error, '访问记录加载失败，请重试')
    console.error('[访问记录] 加载失败', error)
  } finally {
    if (当前序号 === 请求序号) {
      await 补足刷新时长(开始时刻)
      加载中.value = false
    }
  }
}

/** 切换排序方向 */
function 切换排序方向() {
  排序方向.value = 排序方向.value === 'asc' ? 'desc' : 'asc'
  void 加载(true)
}

/** 点击表头切换排序字段：同一列再次点击切换升序 / 降序 */
function 切换列排序(字段: 访客排序字段) {
  if (排序字段.value === 字段) {
    排序方向.value = 排序方向.value === 'asc' ? 'desc' : 'asc'
    void 加载(true)
    return
  }
  排序方向.value = 'desc'
  排序字段.value = 字段
}

watch(排序字段, () => {
  void 加载(true)
})

watchDebounced(
  搜索词,
  (值) => {
    const 新关键词 = 值.trim()
    if (新关键词 === 已应用搜索.value) return
    已应用搜索.value = 新关键词
    void 加载(true)
  },
  { debounce: 300 },
)

onMounted(() => {
  void 加载()
})
</script>

<template>
  <div class="manager-page visitor-page">
    <header class="manager-head">
      <div>
        <h1>访问记录</h1>
        <p>
          共 {{ 格式化数字(汇总.total) }} 条记录 · 累计
          {{ 格式化数字(汇总.totalVisits) }} 次访问 · {{ 格式化数字(汇总.uniqueVisitors) }} 个独立访客
        </p>
      </div>
      <div class="manager-head-actions">
        <RefreshButton :loading="加载中" :label="加载失败 ? '重试' : '刷新'" @click="加载()" />
      </div>
    </header>

    <div class="manager-toolbar">
      <div class="manager-filters">
        <label class="manager-search">
          <ElIcon><Search /></ElIcon>
          <input
            v-model="搜索词"
            type="search"
            placeholder="搜索 IP、设备标识或路径"
            aria-label="搜索访问记录"
          />
        </label>
        <ElSelect v-model="排序字段" class="visitor-sort-select" size="small" aria-label="排序字段">
          <ElOption
            v-for="选项 in 排序选项"
            :key="选项.value"
            :label="选项.label"
            :value="选项.value"
          />
        </ElSelect>
        <button
          type="button"
          class="manager-filter-button"
          :title="排序方向 === 'asc' ? '当前升序，点击切换为降序' : '当前降序，点击切换为升序'"
          :aria-label="排序方向 === 'asc' ? '切换为降序' : '切换为升序'"
          @click="切换排序方向"
        >
          <ElIcon><SortDirectionIcon :direction="排序方向" /></ElIcon>
          <span>{{ 排序方向 === 'asc' ? '升序' : '降序' }}</span>
        </button>
      </div>
    </div>

    <div class="manager-list-body">
      <div v-if="加载失败 && !记录列表.length" class="manager-empty">
        <p>{{ 加载失败 }}</p>
        <ElButton size="small" @click="加载()">重新加载</ElButton>
      </div>

      <div v-else-if="!加载中 && !记录列表.length" class="manager-empty">
        <p>{{ 已应用搜索 ? '没有匹配的访问记录，换个关键字试试' : '还没有访客访问记录，访客打开博客页面后就会开始记录' }}</p>
      </div>

      <template v-else-if="记录列表.length">
        <div class="manager-table visitor-table">
          <div class="manager-row manager-row-head">
            <span>IP</span>
            <span>访问路径</span>
            <span>设备标识（User-Agent）</span>
            <button
              class="manager-sort-heading"
              :class="{ 'is-active': 排序字段 === 'visit_count' }"
              type="button"
              @click="切换列排序('visit_count')"
            >
              <span>次数</span
              ><ElIcon
                ><SortDirectionIcon :direction="排序字段 === 'visit_count' ? 排序方向 : ''"
              /></ElIcon>
            </button>
            <button
              class="manager-sort-heading"
              :class="{ 'is-active': 排序字段 === 'first_visited_at' }"
              type="button"
              @click="切换列排序('first_visited_at')"
            >
              <span>首次访问</span
              ><ElIcon
                ><SortDirectionIcon
                  :direction="排序字段 === 'first_visited_at' ? 排序方向 : ''"
              /></ElIcon>
            </button>
            <button
              class="manager-sort-heading"
              :class="{ 'is-active': 排序字段 === 'last_visited_at' }"
              type="button"
              @click="切换列排序('last_visited_at')"
            >
              <span>最近访问</span
              ><ElIcon
                ><SortDirectionIcon
                  :direction="排序字段 === 'last_visited_at' ? 排序方向 : ''"
              /></ElIcon>
            </button>
          </div>

          <div v-for="记录 in 记录列表" :key="记录.id" class="manager-row">
            <span class="manager-cell visitor-ip" :title="记录.ip">{{ 记录.ip }}</span>
            <span class="manager-cell manager-truncate" :title="记录.path">{{ 记录.path }}</span>
            <span class="manager-cell manager-truncate visitor-ua" :title="记录.user_agent || '未知设备'">
              {{ 记录.user_agent || '未知设备' }}
            </span>
            <span class="manager-cell visitor-count">{{ 格式化数字(记录.visit_count) }}</span>
            <span class="manager-cell manager-date" :title="记录.first_visited_at">
              {{ 格式化时间(记录.first_visited_at) }}
            </span>
            <span class="manager-cell manager-date" :title="记录.last_visited_at">
              {{ 格式化时间(记录.last_visited_at) }}
            </span>
          </div>
        </div>

        <div v-if="汇总.pages > 1" class="pagination-row">
          <ElPagination
            v-model:current-page="页码"
            :page-size="每页条数"
            :total="汇总.total"
            layout="total, prev, pager, next"
            @current-change="加载()"
          />
        </div>
      </template>
    </div>
  </div>
</template>

<style scoped>
@import '@feathernest/ui/styles/media.css';

.visitor-page {
  --visitor-grid-columns: minmax(120px, 0.8fr) minmax(150px, 1fr) minmax(220px, 1.8fr) 64px minmax(
      132px,
      0.9fr
    ) minmax(132px, 0.9fr);
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
}

.visitor-page .manager-row {
  --manager-grid-columns: var(--visitor-grid-columns);
}

.visitor-page .manager-list-body {
  /* 表头吸顶依赖容器滚动，列表容器自身负责横向滚动 */
  margin-top: 14px;
  overflow: auto;
}

.visitor-page .visitor-table {
  min-width: 860px;
}

.visitor-page .visitor-ip {
  overflow: hidden;
  color: var(--manager-ink);
  font-family: ui-monospace, 'SF Mono', Consolas, monospace;
  font-size: 12px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.visitor-page .visitor-ua {
  color: var(--manager-muted);
  font-size: 11.5px;
}

.visitor-page .visitor-count {
  color: var(--manager-ink);
  font-size: 12.5px;
  font-variant-numeric: tabular-nums;
}

.visitor-page .manager-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
}

.visitor-page .manager-empty p {
  margin: 0;
}

.visitor-page .visitor-sort-select {
  width: 112px;
}

.visitor-page .visitor-sort-select :deep(.el-select__wrapper) {
  min-height: 30px;
  border-radius: 5px;
  font-size: 12px;
}

.visitor-page .pagination-row {
  display: flex;
  justify-content: flex-end;
  padding: 14px 0;
}
</style>
