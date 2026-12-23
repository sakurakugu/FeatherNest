<script setup lang="ts">
import { Icon } from '@iconify/vue'
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { 使用认证存储 } from '@feathernest/domain/auth'
import { 获取站点日期时间部件 } from '@feathernest/domain/site-config'
import { MomentComposeCard, 获取已发布动态, type PublishedMoment } from '@feathernest/module-moments'
import { BlogMomentCard, ContentPagination } from '@feathernest/module-blog'
import '../styles/页面公共.css'

const 每页数量 = 10

const route = useRoute()
const router = useRouter()
const auth = 使用认证存储()

const 加载中 = ref(true)
const 加载失败 = ref(false)
const 动态列表 = ref<PublishedMoment[]>([])
const 搜索词 = ref(typeof route.query.search === 'string' ? route.query.search : '')
const 选中年份 = ref('all')
const 当前页 = ref(1)
const 页面引用 = ref<globalThis.HTMLElement | null>(null)

watch(
  () => route.query.search,
  (value) => {
    搜索词.value = typeof value === 'string' ? value : ''
    当前页.value = 1
  },
)

watch(搜索词, () => {
  当前页.value = 1
})

watch(选中年份, () => {
  当前页.value = 1
})

const 年份选项 = computed(() => {
  const 年份集合 = new Set<number>()
  for (const item of 动态列表.value) {
    if (!item.published_at) continue
    const 部件 = 获取站点日期时间部件(item.published_at)
    if (部件) 年份集合.add(部件.year)
  }
  return Array.from(年份集合).sort((a, b) => b - a)
})

const 筛选结果 = computed(() => {
  const 查询 = 搜索词.value.trim().toLowerCase()
  return 动态列表.value.filter((item) => {
    if (选中年份.value !== 'all') {
      const 部件 = 获取站点日期时间部件(item.published_at || item.last_edited_at)
      if (!部件 || String(部件.year) !== 选中年份.value) return false
    }
    if (!查询) return true
    return (
      item.content.toLowerCase().includes(查询) ||
      (item.location || '').toLowerCase().includes(查询)
    )
  })
})

const 总页数 = computed(() => Math.max(1, Math.ceil(筛选结果.value.length / 每页数量)))

const 当前页动态 = computed(() => {
  const start = (当前页.value - 1) * 每页数量
  return 筛选结果.value.slice(start, start + 每页数量)
})

watch(总页数, (total) => {
  if (当前页.value > total) 当前页.value = total
})

async function 加载动态() {
  加载中.value = true
  加载失败.value = false
  try {
    const 全部: PublishedMoment[] = []
    let page = 1
    while (true) {
      const 数据 = await 获取已发布动态(page, 50)
      全部.push(...数据.items)
      if (page >= 数据.pages || 数据.items.length === 0) break
      page += 1
    }
    动态列表.value = 全部
  } catch (error) {
    console.error('[动态页] 加载动态失败', error)
    加载失败.value = true
    动态列表.value = []
  } finally {
    加载中.value = false
  }
}

function 发布后刷新() {
  当前页.value = 1
  void 加载动态()
}

function 打开动态详情(id: string) {
  void router.push(`/moments/${id}`)
}

function 切换页(page: number) {
  当前页.value = page
  页面引用.value?.scrollIntoView({ behavior: 'smooth', block: 'start' })
}

function 重置筛选() {
  搜索词.value = ''
  选中年份.value = 'all'
  当前页.value = 1
  if (typeof route.query.search === 'string') {
    const query = { ...route.query }
    delete query.search
    void router.replace({ query })
  }
}

watch(
  () => auth.isAuthenticated,
  () => {
    当前页.value = 1
    void 加载动态()
  },
)

onMounted(() => {
  void 加载动态()
})
</script>

<template>
  <div ref="页面引用" class="ff-page dynamic-page">
    <header class="ff-card ff-page-header">
      <div class="ff-page-heading">
        <div class="ff-page-icon" aria-hidden="true">
          <Icon icon="material-symbols:forum-rounded" />
        </div>
        <div>
          <h2>动态</h2>
          <p>记录生活与随想</p>
        </div>
        <div class="ff-page-count" aria-label="动态总数">
          <Icon icon="material-symbols:dynamic-feed-rounded" />
          <strong>{{ 动态列表.length }}</strong>
          <span>条动态</span>
        </div>
      </div>

      <div class="ff-page-filter">
        <label class="ff-search">
          <Icon icon="material-symbols:search-rounded" />
          <input
            v-model="搜索词"
            type="search"
            placeholder="搜索动态内容或位置…"
            aria-label="搜索动态"
          />
        </label>
        <label class="ff-year-select">
          <Icon icon="material-symbols:calendar-month-rounded" />
          <select v-model="选中年份" aria-label="按年份筛选动态">
            <option value="all">全部年份</option>
            <option v-for="year in 年份选项" :key="year" :value="String(year)">
              {{ year }}
            </option>
          </select>
          <Icon icon="material-symbols:arrow-drop-down-rounded" />
        </label>
      </div>
    </header>

    <MomentComposeCard
      v-if="auth.isAuthenticated"
      title="发布动态"
      overlay-mode
      @published="发布后刷新"
    />

    <div v-if="加载中" class="ff-card ff-loading" role="status">
      <span class="ff-spinner" aria-hidden="true" />
      <span>正在加载动态…</span>
    </div>

    <div v-else-if="加载失败" class="ff-card ff-empty">
      <Icon icon="material-symbols:cloud-off-rounded" />
      <p>动态加载失败，请稍后重试</p>
      <button type="button" class="ff-pill" @click="加载动态">重新加载</button>
    </div>

    <div v-else-if="动态列表.length === 0" class="ff-card ff-empty">
      <Icon icon="material-symbols:forum-rounded" />
      <p>还没有发布过动态</p>
    </div>

    <div v-else-if="筛选结果.length === 0" class="ff-card ff-empty">
      <Icon icon="material-symbols:search-off-rounded" />
      <p>没有找到匹配的动态</p>
      <button type="button" class="ff-pill" @click="重置筛选">清除筛选</button>
    </div>

    <template v-else>
      <div class="dynamic-list">
        <BlogMomentCard
          v-for="item in 当前页动态"
          :key="item.id"
          :moment="item"
          @click="打开动态详情"
        />
      </div>
      <div class="ff-pagination-wrap">
        <ContentPagination
          :current-page="当前页"
          :total-pages="总页数"
          @update:current-page="切换页"
        />
      </div>
    </template>
  </div>
</template>

<style scoped>
.dynamic-page {
  scroll-margin-top: 6rem;
}

.dynamic-list {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.dynamic-page :deep(.moment-compose-card) {
  margin: 0;
}
</style>
