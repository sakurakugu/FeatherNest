<script setup lang="ts">
import { Icon } from '@iconify/vue'
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { 获取所有文章元数据, type ArticleMetaRecord } from '@feathernest/module-articles'
import { 按系列分组文章, type 系列分组 } from '@feathernest/module-blog/utils/系列'
import '../styles/页面公共.css'

const route = useRoute()
const loading = ref(true)
const loadFailed = ref(false)
const articles = ref<ArticleMetaRecord[]>([])
const expandedName = ref<string | null>(null)
const pageRef = ref<HTMLElement | null>(null)
const columnCount = ref(1)
const 搜索词 = ref(typeof route.query.search === 'string' ? route.query.search : '')
let resizeObserver: ResizeObserver | null = null

watch(
  () => route.query.search,
  (value) => {
    搜索词.value = typeof value === 'string' ? value : ''
  },
)

const 系列列表 = computed(() => {
  const 查询 = 搜索词.value.trim().toLowerCase()
  return 按系列分组文章(articles.value).filter((series) => (
    !查询 || series.name.toLowerCase().includes(查询)
  ))
})
const 总文章数 = computed(() => 系列列表.value.reduce((sum, series) => sum + series.count, 0))
// 按列分配，保证同一列卡片独立向下排布，展开某列卡片不会影响其它列。
const 系列列 = computed<系列分组[][]>(() => {
  const count = Math.max(1, columnCount.value)
  const columns: 系列分组[][] = Array.from({ length: count }, () => [])
  系列列表.value.forEach((series, index) => {
    columns[index % count]!.push(series)
  })
  return columns
})

function 更新列数(width: number) {
  const gap = 16
  const minColumnWidth = 320
  columnCount.value = Math.max(1, Math.floor((width + gap) / (minColumnWidth + gap)))
}

function 切换系列(name: string) {
  expandedName.value = expandedName.value === name ? null : name
}

async function 加载系列() {
  loading.value = true
  loadFailed.value = false
  try {
    articles.value = await 获取所有文章元数据()
  } catch (error) {
    console.warn('[博客] 加载系列列表失败', error)
    loadFailed.value = true
  } finally {
    loading.value = false
  }
}

onMounted(() => {
  void 加载系列()
  if (typeof ResizeObserver !== 'undefined' && pageRef.value) {
    resizeObserver = new ResizeObserver((entries) => {
      const width = entries[0]?.contentRect.width
      if (typeof width === 'number') 更新列数(width)
    })
    resizeObserver.observe(pageRef.value)
  } else if (pageRef.value) {
    更新列数(pageRef.value.clientWidth)
  }
})

onBeforeUnmount(() => {
  resizeObserver?.disconnect()
  resizeObserver = null
})
</script>

<template>
  <div ref="pageRef" class="ff-page series-page">
    <header class="ff-card ff-page-header">
      <div class="ff-page-heading">
        <div class="ff-page-icon" aria-hidden="true">
          <Icon icon="material-symbols:layers-rounded" />
        </div>
        <div>
          <h2>系列</h2>
          <p>全部系列 · {{ 总文章数 }} 篇文章</p>
        </div>
        <div class="ff-page-count" aria-label="系列总数">
          <Icon icon="material-symbols:layers-rounded" />
          <strong>{{ 系列列表.length }}</strong>
          <span>个系列</span>
        </div>
      </div>
      <div class="ff-page-filter">
        <label class="ff-search">
          <Icon icon="material-symbols:search-rounded" />
          <input v-model="搜索词" type="search" placeholder="搜索系列名称…" aria-label="搜索系列" />
        </label>
      </div>
    </header>

    <div v-if="loading" class="ff-card ff-empty">
      <p>加载中...</p>
    </div>

    <div v-else-if="系列列表.length > 0" class="series-grid">
      <div v-for="(column, columnIndex) in 系列列" :key="columnIndex" class="series-column">
        <div
          v-for="(series, rowIndex) in column"
          :key="series.name"
          class="ff-card series-card"
          :class="{ 'is-expanded': expandedName === series.name }"
          :style="{ animationDelay: `${Math.min(columnIndex + rowIndex * 系列列.length, 8) * 40}ms` }"
        >
          <button
            type="button"
            class="series-card-header"
            :aria-expanded="expandedName === series.name"
            @click="切换系列(series.name)"
          >
            <span class="series-card-icon" aria-hidden="true">
              <Icon icon="material-symbols:layers-rounded" />
            </span>
            <span class="series-card-body">
              <span class="series-card-name" :title="series.name">{{ series.name }}</span>
              <span class="series-card-count">{{ series.count }} 篇文章</span>
            </span>
            <Icon
              icon="material-symbols:keyboard-arrow-down-rounded"
              class="series-card-arrow"
              :class="{ 'is-rotated': expandedName === series.name }"
              aria-hidden="true"
            />
          </button>

          <div class="series-card-panel" :class="{ 'is-open': expandedName === series.name }">
            <div class="series-card-inner">
              <ol class="series-post-list">
                <li v-for="(post, postIndex) in series.posts" :key="post.id" class="series-post-row">
                  <router-link :to="`/blog/${post.slug}`" class="series-post-link">
                    <span class="series-post-index">{{ postIndex + 1 }}</span>
                    <span class="series-post-title" :title="post.title">{{ post.title }}</span>
                    <Icon
                      icon="material-symbols:chevron-right-rounded"
                      class="series-post-arrow"
                      aria-hidden="true"
                    />
                  </router-link>
                </li>
              </ol>
            </div>
          </div>
        </div>
      </div>
    </div>

    <div v-else-if="loadFailed" class="ff-card ff-empty">
      <Icon icon="material-symbols:layers-rounded" />
      <p>系列列表加载失败，请稍后重试</p>
    </div>

    <div v-else class="ff-card ff-empty">
      <Icon icon="material-symbols:layers-rounded" />
      <p>{{ 搜索词.trim() ? '没有找到相关系列' : '暂无系列' }}</p>
    </div>
  </div>
</template>

<style scoped>
.series-grid {
  display: flex;
  align-items: flex-start;
  gap: 16px;
}

.series-column {
  flex: 1 1 0;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.series-card {
  overflow: hidden;
  animation: series-rise 0.35s ease-out both;
}

.series-card-header {
  display: flex;
  width: 100%;
  align-items: center;
  gap: 14px;
  padding: 22px 20px;
  border: none;
  background: transparent;
  color: var(--text-primary);
  text-align: left;
  cursor: pointer;
}

.series-card-icon {
  width: 48px;
  height: 48px;
  flex: 0 0 48px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: 9999px;
  background: color-mix(in srgb, var(--primary) 12%, transparent);
  color: var(--primary);
  font-size: 1.5rem;
  transition: background-color 0.2s;
}

.series-card-header:hover .series-card-icon {
  background: color-mix(in srgb, var(--primary) 22%, transparent);
}

.series-card-body {
  display: flex;
  flex-direction: column;
  gap: 4px;
  flex: 1;
  min-width: 0;
}

.series-card-name {
  font-size: 1.05rem;
  font-weight: 700;
  color: var(--text-primary);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  transition: color 0.2s;
}

.series-card-header:hover .series-card-name {
  color: var(--primary);
}

.series-card-count {
  font-size: 0.8125rem;
  color: var(--text-secondary);
}

.series-card-arrow {
  flex-shrink: 0;
  font-size: 1.5rem;
  color: var(--text-tertiary);
  transition: transform 0.3s ease, color 0.2s ease;
}

.series-card-header:hover .series-card-arrow {
  color: var(--primary);
}

.series-card-arrow.is-rotated {
  transform: rotate(180deg);
}

.series-card-panel {
  display: grid;
  grid-template-rows: 0fr;
  opacity: 0;
  transition: grid-template-rows 0.3s ease, opacity 0.3s ease;
}

.series-card-panel.is-open {
  grid-template-rows: 1fr;
  opacity: 1;
}

.series-card-inner {
  min-height: 0;
  overflow: hidden;
}

.series-post-list {
  list-style: none;
  margin: 0;
  padding: 0 20px 16px;
}

.series-post-row + .series-post-row {
  border-top: 1px dashed var(--line-divider);
}

.series-post-link {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px;
  margin: 0 -12px;
  border-radius: 0.5rem;
  color: var(--text-primary);
  text-decoration: none;
  transition: background-color 0.2s ease, transform 0.12s ease, color 0.2s ease;
}

.series-post-link:hover {
  background: rgba(0, 0, 0, 0.05);
}

.dark .series-post-link:hover {
  background: rgba(255, 255, 255, 0.05);
}

.series-post-link:active {
  transform: scale(0.98);
}

.series-post-index {
  flex-shrink: 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 1.5rem;
  height: 1.5rem;
  border-radius: 0.375rem;
  background: var(--btn-regular-bg);
  color: var(--primary);
  font-size: 0.8125rem;
  font-weight: 700;
}

.series-post-title {
  flex: 1;
  min-width: 0;
  font-size: 0.875rem;
  font-weight: 700;
  color: var(--text-secondary);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  transition: color 0.2s;
}

.series-post-link:hover .series-post-title {
  color: var(--primary);
}

.series-post-arrow {
  flex-shrink: 0;
  font-size: 1.25rem;
  color: var(--text-tertiary);
  opacity: 0.5;
  transition: color 0.2s ease, opacity 0.2s ease, transform 0.2s ease;
}

.series-post-link:hover .series-post-arrow {
  color: var(--primary);
  opacity: 1;
  transform: translateX(2px);
}

@keyframes series-rise {
  from {
    opacity: 0;
    transform: translateY(10px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

@media (max-width: 640px) {
  .series-column {
    flex: 1 1 auto;
  }
}
</style>
