<script setup lang="ts">
import { Icon } from '@iconify/vue'
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { 执行前台搜索 } from '../../../app/search/前台搜索'
import type { 搜索分组, 搜索结果项 } from '../../../app/search/types'
import '../styles/页面公共.css'

const route = useRoute()
const router = useRouter()

const 加载中 = ref(false)
const 分组列表 = ref<搜索分组[]>([])
const 失败信息 = ref('')
let 请求序号 = 0

const 关键词 = computed(() => (
  typeof route.query.search === 'string' ? route.query.search.trim() : ''
))
const 结果总数 = computed(() => 分组列表.value.reduce((sum, group) => sum + group.total, 0))

function 转义HTML(value: string) {
  return value.replace(/[&<>"']/g, (char) => {
    switch (char) {
      case '&': return '&amp;'
      case '<': return '&lt;'
      case '>': return '&gt;'
      case '"': return '&quot;'
      case '\'': return '&#39;'
      default: return char
    }
  })
}

function 转义正则(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function 高亮文本(text: string) {
  const safeText = 转义HTML(text)
  if (!关键词.value) return safeText
  const safeKeyword = 转义HTML(关键词.value)
  return safeText.replace(new RegExp(转义正则(safeKeyword), 'gi'), (match) => `<mark>${match}</mark>`)
}

async function 加载搜索(词: string) {
  const 当前序号 = ++请求序号
  if (!词) {
    分组列表.value = []
    失败信息.value = ''
    加载中.value = false
    return
  }
  加载中.value = true
  失败信息.value = ''
  try {
    const 结果 = await 执行前台搜索(词, 20)
    if (当前序号 !== 请求序号) return
    分组列表.value = 结果.groups
  } catch (error) {
    if (当前序号 !== 请求序号) return
    console.error('[前台搜索] 搜索失败', error)
    分组列表.value = []
    失败信息.value = '搜索失败，请稍后重试'
  } finally {
    if (当前序号 === 请求序号) {
      加载中.value = false
    }
  }
}

function 打开结果(item: 搜索结果项) {
  if (item.href) {
    window.open(item.href, '_blank', 'noopener,noreferrer')
    return
  }
  if (item.to) {
    void router.push(item.to)
  }
}

watch(
  关键词,
  (词) => {
    void 加载搜索(词)
  },
  { immediate: true },
)
</script>

<template>
  <div class="ff-page global-search-page">
    <header class="ff-card ff-page-header">
      <div class="ff-page-heading">
        <div class="ff-page-icon" aria-hidden="true">
          <Icon icon="material-symbols:search-rounded" />
        </div>
        <div>
          <h2>搜索</h2>
          <p v-if="关键词">“{{ 关键词 }}”共找到 {{ 结果总数 }} 条结果</p>
          <p v-else>在顶栏搜索框输入关键词搜索博客内容</p>
        </div>
      </div>
    </header>

    <div v-if="加载中" class="ff-card search-state">
      <span class="ff-spinner" aria-hidden="true" />
      <span>正在搜索…</span>
    </div>

    <div v-else-if="失败信息" class="ff-card search-state">
      <p>{{ 失败信息 }}</p>
    </div>

    <div v-else-if="!关键词" class="ff-card search-state">
      <p>支持搜索文章、动态、分类、标签、系列、友链、公告、项目、书签、已阅和关于我。</p>
    </div>

    <div v-else-if="结果总数 === 0" class="ff-card search-state">
      <Icon icon="material-symbols:search-off-rounded" />
      <p>没有找到相关内容</p>
    </div>

    <div v-else class="search-groups">
      <section v-for="group in 分组列表" :key="group.id" class="ff-card search-group">
        <div class="search-group-heading">
          <h3>{{ group.label }}</h3>
          <span>{{ group.total }} 条</span>
        </div>
        <div class="search-group-items">
          <button
            v-for="item in group.items"
            :key="item.id"
            type="button"
            class="search-page-item"
            @click="打开结果(item)"
          >
            <span class="search-page-item__title">
              <span v-if="item.badge" class="search-page-item__badge">{{ item.badge }}</span>
              <span class="search-page-item__title-text" v-html="高亮文本(item.title)" />
              <Icon class="search-page-item__chevron" icon="material-symbols:chevron-right-rounded" />
            </span>
            <span
              v-if="item.excerpt"
              class="search-page-item__excerpt"
              v-html="高亮文本(item.excerpt)"
            />
          </button>
        </div>
        <p v-if="group.total > group.items.length" class="search-group-hint">
          仅显示前 {{ group.items.length }} 条结果，可进入对应页面继续筛选
        </p>
      </section>
    </div>
  </div>
</template>

<style scoped>
.global-search-page {
  --radius-large: 1rem;
  --primary: var(--el-color-primary);
  --card-bg-transparent: rgba(255, 255, 255, 0.68);
  --text-primary: #333333;
  --text-secondary: #666666;
  --text-tertiary: #888888;
  --line-divider: rgba(0, 0, 0, 0.08);
  width: 100%;
  max-width: 1180px;
  margin: 0 auto;
  padding: 88px 16px 32px;
}

.dark .global-search-page {
  --card-bg-transparent: rgba(15, 23, 42, 0.62);
  --text-primary: #f1f5f9;
  --text-secondary: #cbd5e1;
  --text-tertiary: #94a3b8;
  --line-divider: rgba(255, 255, 255, 0.08);
}

.search-state {
  min-height: 220px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 12px;
  padding: 24px;
  color: var(--text-secondary);
  text-align: center;
}

.search-state > svg {
  font-size: 2.25rem;
  color: var(--text-tertiary);
}

.search-groups {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.search-group {
  padding: 20px;
}

.search-group-heading {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 10px;
}

.search-group-heading h3 {
  margin: 0;
  font-size: 1.05rem;
  font-weight: 700;
  color: var(--text-primary);
}

.search-group-heading span {
  font-size: 0.8125rem;
  color: var(--text-tertiary);
}

.search-group-items {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.search-page-item {
  display: block;
  width: 100%;
  padding: 10px 12px;
  border: none;
  border-radius: 10px;
  background: transparent;
  color: inherit;
  font: inherit;
  text-align: left;
  cursor: pointer;
  transition: background-color 0.16s ease-out;
}

.search-page-item:hover {
  background: color-mix(in srgb, var(--primary) 8%, transparent);
}

.search-page-item__title {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  font-size: 0.9rem;
  font-weight: 700;
  color: var(--text-primary);
}

.search-page-item:hover .search-page-item__title-text {
  color: var(--primary);
}

.search-page-item__badge {
  flex: none;
  padding: 1px 6px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--primary) 12%, transparent);
  color: var(--primary);
  font-size: 0.6875rem;
  font-weight: 600;
}

.search-page-item__title-text {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.search-page-item__chevron {
  flex: none;
  font-size: 1.05rem;
  color: var(--primary);
}

.search-page-item__excerpt {
  display: -webkit-box;
  margin-top: 2px;
  overflow: hidden;
  font-size: 0.8125rem;
  line-height: 1.55;
  color: var(--text-secondary);
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
}

.search-page-item :deep(mark) {
  padding: 0;
  background: transparent;
  color: var(--primary);
  font-weight: 700;
}

.search-group-hint {
  margin: 8px 4px 0;
  font-size: 0.75rem;
  color: var(--text-tertiary);
}

@media (--mobile-viewport) {
  .global-search-page {
    padding-top: 72px;
  }
}
</style>
