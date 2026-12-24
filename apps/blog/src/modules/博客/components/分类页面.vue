<script setup lang="ts">
import { Icon } from '@iconify/vue'
import { storeToRefs } from 'pinia'
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { 使用文章分类存储, type CategoryRecord } from '@feathernest/module-articles'
import '../styles/页面公共.css'

const router = useRouter()
const route = useRoute()
const 分类存储 = 使用文章分类存储()
const { categories } = storeToRefs(分类存储)
const 搜索词 = ref(typeof route.query.search === 'string' ? route.query.search : '')

watch(
  () => route.query.search,
  (value) => {
    搜索词.value = typeof value === 'string' ? value : ''
  },
)

const 总文章数 = computed(() =>
  categories.value.reduce((sum, category) => sum + (category.article_count || 0), 0),
)

const 分类列表 = computed(() => {
  const 查询 = 搜索词.value.trim().toLowerCase()
  return [...categories.value]
    .filter((category) => (
      !查询 ||
      category.name.toLowerCase().includes(查询) ||
      category.slug.toLowerCase().includes(查询)
    ))
    .sort((a, b) => (b.article_count || 0) - (a.article_count || 0))
})

function 打开分类(category: CategoryRecord) {
  void router.push({ name: 'BlogHome', query: { category: category.slug } })
}

onMounted(() => {
  void 分类存储.ensureLoaded()
})
</script>

<template>
  <div class="ff-page category-page">
    <header class="ff-card ff-page-header">
      <div class="ff-page-heading">
        <div class="ff-page-icon" aria-hidden="true">
          <Icon icon="material-symbols:folder-open-rounded" />
        </div>
        <div>
          <h2>分类</h2>
          <p>全部分类 · {{ 总文章数 }} 篇文章</p>
        </div>
        <div class="ff-page-count" aria-label="分类总数">
          <Icon icon="material-symbols:folder-open-rounded" />
          <strong>{{ 分类列表.length }}</strong>
          <span>个分类</span>
        </div>
      </div>
      <div class="ff-page-filter">
        <label class="ff-search">
          <Icon icon="material-symbols:search-rounded" />
          <input v-model="搜索词" type="search" placeholder="搜索分类名称或标识…" aria-label="搜索分类" />
        </label>
      </div>
    </header>

    <div v-if="分类列表.length > 0" class="category-grid">
      <button
        v-for="(category, index) in 分类列表"
        :key="category.id"
        type="button"
        class="ff-card category-card"
        :style="{ animationDelay: `${Math.min(index, 8) * 40}ms` }"
        @click="打开分类(category)"
      >
        <span class="category-card-icon" aria-hidden="true">
          <Icon icon="material-symbols:folder-open" />
        </span>
        <span class="category-card-body">
          <span class="category-card-name" :title="category.name">{{ category.name }}</span>
          <span class="category-card-count">{{ category.article_count || 0 }} 篇文章</span>
        </span>
        <Icon icon="material-symbols:chevron-right-rounded" class="category-card-arrow" aria-hidden="true" />
      </button>
    </div>

    <div v-else class="ff-card ff-empty">
      <Icon icon="material-symbols:folder-off" />
      <p>{{ 搜索词.trim() ? '没有找到相关分类' : '暂无分类' }}</p>
    </div>
  </div>
</template>

<style scoped>
.category-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
  gap: 16px;
}

.category-card {
  display: flex;
  align-items: center;
  gap: 16px;
  width: 100%;
  padding: 22px 20px;
  text-align: left;
  cursor: pointer;
  color: var(--text-primary);
  animation: category-rise 0.35s ease-out both;
}

.category-card:hover {
  transform: translateY(-2px);
  border-color: color-mix(in srgb, var(--primary) 45%, transparent);
  box-shadow: 0 18px 36px rgba(148, 163, 184, 0.18);
}

.dark .category-card:hover {
  box-shadow: 0 18px 36px rgba(2, 6, 23, 0.35);
}

.category-card-icon {
  width: 52px;
  height: 52px;
  flex: 0 0 52px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: 9999px;
  background: color-mix(in srgb, var(--primary) 10%, transparent);
  color: var(--primary);
  font-size: 1.75rem;
  transition: background-color 0.2s;
}

.category-card:hover .category-card-icon {
  background: color-mix(in srgb, var(--primary) 20%, transparent);
}

.category-card-body {
  display: flex;
  flex-direction: column;
  gap: 4px;
  flex: 1;
  min-width: 0;
}

.category-card-name {
  font-size: 1.05rem;
  font-weight: 700;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  color: var(--text-primary);
  transition: color 0.2s;
}

.category-card-count {
  font-size: 0.8125rem;
  color: var(--text-secondary);
}

.category-card:hover .category-card-name,
.category-card:hover .category-card-arrow {
  color: var(--primary);
}

.category-card-arrow {
  font-size: 1.5rem;
  color: var(--text-tertiary);
  transition: color 0.2s, transform 0.2s;
}

.category-card:hover .category-card-arrow {
  transform: translateX(2px);
}

@keyframes category-rise {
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
  .category-grid {
    grid-template-columns: 1fr;
  }
}
</style>
