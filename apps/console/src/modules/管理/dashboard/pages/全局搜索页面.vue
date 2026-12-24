<script setup lang="ts">
import '@feathernest/ui/styles/manager.css'
import { Icon } from '@iconify/vue'
import { ElEmpty, ElSkeleton } from 'element-plus'
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { 执行后台搜索, type 搜索分组, type 搜索结果项 } from '../../../../app/search/后台搜索'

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
  const keyword = 关键词.value
  if (!keyword) return safeText
  return safeText.replace(new RegExp(转义正则(转义HTML(keyword)), 'gi'), (match) => `<mark>${match}</mark>`)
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
    const 结果 = await 执行后台搜索(词, 20)
    if (当前序号 !== 请求序号) return
    分组列表.value = 结果.groups
  } catch (error) {
    if (当前序号 !== 请求序号) return
    console.error('[后台搜索] 搜索失败', error)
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
  <div class="manager-page global-search-page">
    <header class="manager-head">
      <div>
        <h1>全站搜索</h1>
        <p v-if="关键词">
          “{{ 关键词 }}”共找到 {{ 结果总数 }} 条结果
        </p>
        <p v-else>输入关键词搜索后台所有内容</p>
      </div>
    </header>

    <div class="manager-list-body">
      <ElSkeleton v-if="加载中" :rows="6" animated />

      <div v-else-if="失败信息" class="manager-empty">
        <p>{{ 失败信息 }}</p>
      </div>

      <div v-else-if="!关键词" class="manager-empty">
        <ElEmpty description="在顶栏搜索框输入关键词开始搜索" />
      </div>

      <div v-else-if="结果总数 === 0" class="manager-empty">
        <ElEmpty description="没有找到相关内容" />
      </div>

      <div v-else class="search-groups">
        <section v-for="group in 分组列表" :key="group.id" class="search-group">
          <div class="search-group-heading">
            <h2>{{ group.label }}</h2>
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
                <Icon class="search-page-item__chevron" icon="fa7-solid:chevron-right" />
              </span>
              <span
                v-if="item.excerpt"
                class="search-page-item__excerpt"
                v-html="高亮文本(item.excerpt)"
              />
            </button>
          </div>
          <p v-if="group.total > group.items.length" class="search-group-hint">
            仅显示前 {{ group.items.length }} 条，可进入对应页面继续筛选
          </p>
        </section>
      </div>
    </div>
  </div>
</template>

<style scoped>
@import '@feathernest/ui/styles/media.css';

.global-search-page {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
}

.search-groups {
  display: flex;
  flex-direction: column;
  gap: 20px;
  padding: 4px 0 24px;
}

.search-group-heading {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 8px;
}

.search-group-heading h2 {
  margin: 0;
  font-size: 15px;
  font-weight: 700;
  color: var(--text-primary);
}

.search-group-heading span {
  font-size: 12px;
  color: var(--text-tertiary);
}

.search-group-items {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 6px;
  border-radius: 12px;
  background: var(--bg-secondary);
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
  background: color-mix(in srgb, var(--el-color-primary) 8%, transparent);
}

.search-page-item__title {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  font-size: 14px;
  font-weight: 700;
  color: var(--text-primary);
}

.search-page-item:hover .search-page-item__title-text {
  color: var(--el-color-primary);
}

.search-page-item__badge {
  flex: none;
  padding: 1px 6px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--el-color-primary) 12%, transparent);
  color: var(--el-color-primary);
  font-size: 11px;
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
  font-size: 11px;
  color: var(--el-color-primary);
}

.search-page-item__excerpt {
  display: -webkit-box;
  margin-top: 2px;
  overflow: hidden;
  font-size: 13px;
  line-height: 1.55;
  color: var(--text-secondary);
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
}

.search-page-item :deep(mark) {
  padding: 0;
  background: transparent;
  color: var(--el-color-primary);
  font-weight: 700;
}

.search-group-hint {
  margin: 8px 4px 0;
  font-size: 12px;
  color: var(--text-tertiary);
}

.dark .search-page-item:hover .search-page-item__title-text,
.dark .search-page-item__badge,
.dark .search-page-item__chevron,
.dark .search-page-item :deep(mark) {
  color: var(--el-color-primary-light-5);
}

@media (--mobile-viewport) {
  .search-groups {
    padding-bottom: 20px;
  }
}
</style>
