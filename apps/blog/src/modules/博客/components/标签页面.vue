<script setup lang="ts">
import { Icon } from '@iconify/vue'
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { 获取所有文章元数据 } from '@feathernest/module-articles'
import '../styles/页面公共.css'

interface 标签统计项 {
  id: string
  name: string
  slug: string
  count: number
}

const router = useRouter()
const route = useRoute()
const 加载中 = ref(true)
const 标签列表 = ref<标签统计项[]>([])
const 搜索词 = ref(typeof route.query.search === 'string' ? route.query.search : '')

watch(
  () => route.query.search,
  (value) => {
    搜索词.value = typeof value === 'string' ? value : ''
  },
)

const 筛选后标签 = computed(() => {
  const 查询 = 搜索词.value.trim().toLowerCase()
  if (!查询) return 标签列表.value
  return 标签列表.value.filter((tag) => (
    tag.name.toLowerCase().includes(查询) || tag.slug.toLowerCase().includes(查询)
  ))
})
const 前十个标签 = computed(() => 筛选后标签.value.slice(0, 10))
const 最高数量 = computed(() => 前十个标签.value[0]?.count || 1)

function 按标签查找(tag: 标签统计项) {
  void router.push({ name: 'BlogHome', query: { search: tag.name } })
}

async function 加载标签() {
  加载中.value = true
  try {
    const 文章列表 = await 获取所有文章元数据()
    const 统计映射 = new Map<string, 标签统计项>()
    for (const article of 文章列表) {
      for (const tag of article.tags || []) {
        const 已有 = 统计映射.get(String(tag.id))
        if (已有) {
          已有.count += 1
        } else {
          统计映射.set(String(tag.id), {
            id: String(tag.id),
            name: tag.name,
            slug: tag.slug,
            count: 1,
          })
        }
      }
    }
    标签列表.value = Array.from(统计映射.values()).sort(
      (a, b) => b.count - a.count || a.name.localeCompare(b.name, 'zh-CN'),
    )
  } catch (error) {
    console.error('[标签页] 加载标签统计失败', error)
    标签列表.value = []
  } finally {
    加载中.value = false
  }
}

onMounted(() => {
  void 加载标签()
})
</script>

<template>
  <div class="ff-page tag-page">
    <header class="ff-card ff-page-header">
      <div class="ff-page-heading">
        <div class="ff-page-icon" aria-hidden="true">
          <Icon icon="material-symbols:tag-rounded" />
        </div>
        <div>
          <h2>标签</h2>
          <p>全部标签 · {{ 筛选后标签.length }} 个标签</p>
        </div>
        <div class="ff-page-count" aria-label="标签总数">
          <Icon icon="material-symbols:tag-rounded" />
          <strong>{{ 筛选后标签.length }}</strong>
          <span>个标签</span>
        </div>
      </div>
      <div class="ff-page-filter">
        <label class="ff-search">
          <Icon icon="material-symbols:search-rounded" />
          <input v-model="搜索词" type="search" placeholder="搜索标签名称或标识…" aria-label="搜索标签" />
        </label>
      </div>
    </header>

    <div v-if="加载中" class="ff-card ff-loading">
      <span class="ff-spinner" aria-hidden="true" />
      <span>正在加载标签…</span>
    </div>

    <template v-else-if="筛选后标签.length > 0">
      <section class="ff-card tag-cloud-card" aria-label="全部标签">
        <div class="tag-cloud">
          <button
            v-for="tag in 筛选后标签"
            :key="tag.id"
            type="button"
            class="tag-cloud-item"
            @click="按标签查找(tag)"
          >
            <span>{{ tag.name.trim() }}</span>
            <span class="tag-cloud-count">{{ tag.count }}</span>
          </button>
        </div>
      </section>

      <section class="ff-card tag-top-card" aria-label="热门标签 Top 10">
        <h3 class="tag-top-title">Top 10</h3>
        <div class="tag-top-list">
          <button
            v-for="(tag, index) in 前十个标签"
            :key="tag.id"
            type="button"
            class="tag-top-item"
            @click="按标签查找(tag)"
          >
            <span class="tag-top-rank">{{ index + 1 }}</span>
            <span class="tag-top-body">
              <span class="tag-top-row">
                <span class="tag-top-name">#{{ tag.name.trim() }}</span>
                <span class="tag-top-count">{{ tag.count }} 篇文章</span>
              </span>
              <span class="tag-top-bar">
                <span
                  class="tag-top-bar-fill"
                  :style="{ width: `${(tag.count / 最高数量) * 100}%` }"
                />
              </span>
            </span>
          </button>
        </div>
      </section>
    </template>

    <div v-else class="ff-card ff-empty">
      <Icon icon="material-symbols:tag-rounded" />
      <p>{{ 搜索词.trim() ? '没有找到相关标签' : '暂无标签' }}</p>
    </div>
  </div>
</template>

<style scoped>
.tag-cloud-card {
  padding: 22px 24px;
}

.tag-cloud {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
}

.tag-cloud-item {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 6px 12px;
  border-radius: 9999px;
  border: 1px solid color-mix(in srgb, var(--primary) 13%, transparent);
  background: color-mix(in srgb, var(--primary) 5%, transparent);
  color: var(--text-secondary);
  font-size: 0.875rem;
  font-weight: 500;
  cursor: pointer;
  transition: all 0.2s ease;
}

.tag-cloud-item:hover {
  border-color: var(--primary);
  color: var(--primary);
  background: color-mix(in srgb, var(--primary) 12%, transparent);
  transform: translateY(-1px);
}

.tag-cloud-count {
  min-width: 1.5rem;
  padding: 0 0.375rem;
  border-radius: 9999px;
  background: color-mix(in srgb, var(--primary) 12%, transparent);
  color: var(--primary);
  font-size: 0.75rem;
  font-weight: 700;
  text-align: center;
}

.tag-top-card {
  padding: 22px 24px;
}

.tag-top-title {
  margin: 0 0 16px;
  font-size: 1.05rem;
  font-weight: 700;
  color: var(--text-primary);
}

.tag-top-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.tag-top-item {
  display: flex;
  align-items: flex-start;
  gap: 12px;
  padding: 8px 12px;
  margin: 0 -12px;
  border: 0;
  border-radius: 10px;
  background: transparent;
  color: inherit;
  text-align: left;
  cursor: pointer;
  transition: background-color 0.2s;
}

.tag-top-item:hover {
  background: var(--btn-plain-bg-hover);
}

.tag-top-rank {
  width: 1.25rem;
  flex: 0 0 1.25rem;
  text-align: right;
  font-size: 0.875rem;
  font-weight: 700;
  color: var(--primary);
}

.tag-top-body {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.tag-top-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

.tag-top-name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 0.9rem;
  color: var(--text-secondary);
  transition: color 0.2s;
}

.tag-top-item:hover .tag-top-name {
  color: var(--primary);
}

.tag-top-count {
  flex-shrink: 0;
  font-size: 0.75rem;
  color: var(--primary);
}

.tag-top-bar {
  display: block;
  height: 8px;
  border-radius: 9999px;
  overflow: hidden;
  background: color-mix(in srgb, var(--primary) 10%, transparent);
}

.tag-top-bar-fill {
  display: block;
  height: 100%;
  border-radius: 9999px;
  background: var(--primary);
  transition: width 0.5s ease;
}
</style>
