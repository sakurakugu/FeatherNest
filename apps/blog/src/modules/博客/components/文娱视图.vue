<script setup lang="ts">
import {
  MediaRating,
  获取文娱状态标签,
  获取文娱状态筛选选项,
  获取公开文娱详情,
  获取公开文娱列表,
  构建公开文娱缓存键,
  读取公开文娱列表缓存,
  写入公开文娱列表缓存,
  公开文娱缓存新鲜时长,
  type MediaListQuery,
  type MediaListResponse,
  type MediaRecord,
  type MediaStatus,
  type MediaType,
} from '@feathernest/module-media'
import { ContentPagination } from '@feathernest/module-blog'
import { BlogCommentsPanel } from '@feathernest/module-blog/widgets'
import { ContentTabs, type ContentTabItem } from '@feathernest/ui'
import { ElEmpty, ElIcon } from 'element-plus'
import { Film } from '@element-plus/icons-vue'
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { 格式化站点中文日期时间带秒 } from '@feathernest/domain/site-config'
import { 使用设置存储 } from '../../../shared/stores/settings'
import MediaDetailDrawer from './文娱详情抽屉.vue'

const loading = ref(false)
const activeType = ref<MediaType | ''>('anime')
const activeStatus = ref<MediaStatus | ''>('')
const items = ref<MediaRecord[]>([])
const 每页数量 = 48
const 当前页 = ref(1)
const 总页数 = ref(0)
const 当前结果总数 = ref(0)
const 分类数量映射 = ref<Record<string, number>>({})
const 状态数量映射 = ref<Record<string, number>>({})
const 全部数据最后更新时间 = ref('')
const 当前分类总数 = computed(() => 分类数量映射.value[activeType.value] || 0)
const 媒体容器引用 = ref<globalThis.HTMLElement | null>(null)
let 加载请求序号 = 0
const selectedItem = ref<MediaRecord | null>(null)
const drawerVisible = ref(false)
const route = useRoute()
const router = useRouter()
const settings = 使用设置存储()
let 已处理指定条目 = ''
const 搜索关键词 = computed(() => {
  return typeof route.query.search === 'string' ? route.query.search.trim() : ''
})

const 主分类选项: Array<{ label: string, value: MediaType }> = [
  { label: '动画', value: 'anime' },
  { label: '游戏', value: 'game' },
  { label: '小说', value: 'novel' },
  { label: '书籍', value: 'book' },
  { label: '漫画', value: 'comic' },
  { label: '电影', value: 'movie' },
  { label: '剧集', value: 'tv' },
  { label: '音乐', value: 'music' },
  { label: '其他', value: 'other' },
]

const 状态选项 = computed(() => 获取文娱状态筛选选项(activeType.value))
const 主分类标签映射 = computed<Record<string, string>>(() => Object.fromEntries(主分类选项.map((item) => [item.value, item.label])))

const 当前分类列表 = computed(() => items.value)
const 主分类标签页 = computed<ContentTabItem[]>(() => 主分类选项.map((item) => ({
  label: item.label,
  value: item.value,
  count: 分类数量映射.value[item.value] || 0,
})))
const 状态筛选项 = computed(() => 状态选项.value.filter((item) => item.value === '' || (状态数量映射.value[item.value] || 0) > 0))

function 格式化日期时间(value: string) {
  return 格式化站点中文日期时间带秒(value)
}

function 应用列表响应(listResponse: MediaListResponse) {
  items.value = listResponse.items
  总页数.value = listResponse.pages
  当前结果总数.value = listResponse.total
  分类数量映射.value = Object.fromEntries((listResponse.media_type_counts ?? []).map((item) => [item.name, item.count]))
  状态数量映射.value = Object.fromEntries((listResponse.status_counts ?? []).map((item) => [item.name, item.count]))
  全部数据最后更新时间.value = listResponse.all_data_updated_at ? 格式化日期时间(listResponse.all_data_updated_at) : ''
  尝试打开指定条目()
}

async function 加载列表() {
  const 查询: MediaListQuery = {
    page: 当前页.value,
    page_size: 每页数量,
    media_type: activeType.value,
    status: activeStatus.value,
    keyword: 搜索关键词.value,
  }
  // 缓存工具在开发模式直接返回空值/不做写入，只有生产构建生效。
  const 缓存键 = 构建公开文娱缓存键(查询)
  const 缓存 = 读取公开文娱列表缓存(缓存键)
  const 请求序号 = ++加载请求序号

  if (缓存) {
    应用列表响应(缓存.数据)
    loading.value = false
    if (Date.now() - 缓存.保存时间 < 公开文娱缓存新鲜时长) {
      return
    }
  } else {
    loading.value = true
  }

  try {
    const listResponse = await 获取公开文娱列表(查询)
    if (请求序号 !== 加载请求序号) return
    应用列表响应(listResponse)
    写入公开文娱列表缓存(缓存键, listResponse)
  } catch (error) {
    if (请求序号 === 加载请求序号) {
      console.error('[media-view] 加载公开文娱失败', error)
      if (!缓存) {
        items.value = []
        总页数.value = 0
        当前结果总数.value = 0
      }
    }
  } finally {
    if (请求序号 === 加载请求序号) loading.value = false
  }
}

function 打开详情(item: MediaRecord) {
  selectedItem.value = item
  drawerVisible.value = true
}

/** 根据路由 query.item 自动打开搜索结果对应的作品详情 */
function 尝试打开指定条目() {
  const 指定ID = typeof route.query.item === 'string' ? route.query.item : ''
  if (!指定ID || 指定ID === 已处理指定条目) return
  已处理指定条目 = 指定ID
  const 目标 = items.value.find((item) => item.id === 指定ID)
  if (目标) {
    打开详情(目标)
    return
  }
  void 获取公开文娱详情(指定ID)
    .then((item) => {
      if (route.query.item === 指定ID) {
        打开详情(item)
      }
    })
    .catch(() => {
      // 条目不存在或不可见时保持列表展示
    })
}

function 详情抽屉离场后处理() {
  selectedItem.value = null
  已处理指定条目 = ''
  if (typeof route.query.item === 'string') {
    const query = { ...route.query }
    delete query.item
    void router.replace({ query })
  }
}

watch(
  () => route.query.item,
  () => {
    已处理指定条目 = ''
    尝试打开指定条目()
  },
)

function 获取作者信息(item: MediaRecord) {
  if (!item.creator) {
    return ''
  }
  return item.creator.trim()
}

function 获取状态徽标颜色(status: MediaStatus) {
  switch (status) {
    case 'planned':
      return '#3b82f6'
    case 'doing':
      return '#22c55e'
    case 'done':
      return '#f59e0b'
    case 'paused':
      return '#64748b'
    case 'dropped':
      return '#ef4444'
    default:
      return '#6b7280'
  }
}

function 选择分类(type: MediaType, event?: globalThis.MouseEvent) {
  void event
  activeType.value = type
  activeStatus.value = ''
}

function 选择状态(status: MediaStatus | '') {
  activeStatus.value = status
}

function 切换页(page: number) {
  if (page === 当前页.value) return
  当前页.value = page
  媒体容器引用.value?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  void 加载列表()
}

watch([activeType, activeStatus, 搜索关键词], () => {
  当前页.value = 1
  void 加载列表()
})

onMounted(() => {
  void 加载列表()
})
</script>

<template>
  <div class="media-view">
    <div ref="媒体容器引用" class="media-shell">
      <div class="header-wrap">
        <div class="header-title-row">
          <span class="header-title-bar" aria-hidden="true" />
          <h1 class="header-title">作品推荐</h1>
        </div>
        <p class="header-desc">推荐作品列表，集中展示看过、玩过、读过或者被推荐的作品</p>
        <p v-if="全部数据最后更新时间" class="header-updated-at">数据更新于 {{ 全部数据最后更新时间 }}</p>
      </div>

      <ContentTabs
        v-model="activeType"
        :items="主分类标签页"
        aria-label="文娱分类"
        @change="(value) => 选择分类(value as MediaType)"
      />

      <div class="media-filters">
        <button
          v-for="item in 状态筛选项"
          :key="item.value || 'all'"
          type="button"
          class="media-filter"
          :class="{ 'media-filter--active': activeStatus === item.value }"
          @click="选择状态(item.value)"
        >
          {{ item.label }}
          <span v-if="item.value" class="media-filter__count">({{ 状态数量映射[item.value] || 0 }})</span>
          <span v-else class="media-filter__count">({{ 当前分类总数 }})</span>
        </button>
        <span class="media-result-count">共 {{ 当前结果总数 }} 部</span>
      </div>

      <div v-if="loading" class="media-empty">
        <div class="media-empty__text">正在加载公开文娱记录…</div>
      </div>

      <template v-else-if="当前分类列表.length > 0">
        <div class="media-grid">
        <button
          v-for="item in 当前分类列表"
          :key="item.id"
          type="button"
          class="media-card"
          @click="打开详情(item)"
        >
          <div class="media-card__cover">
            <img
              v-if="item.primary_cover_asset?.thumbnail_url || item.primary_cover_asset?.url"
              :src="item.primary_cover_asset?.thumbnail_url || item.primary_cover_asset?.url || ''"
              :alt="item.title"
              class="media-card__image"
              loading="lazy"
              decoding="async"
              referrerpolicy="no-referrer"
            >
            <ElIcon v-else class="media-card__image media-card__image--empty"><Film /></ElIcon>

            <div class="media-card__status" :style="{ backgroundColor: 获取状态徽标颜色(item.status) }">
              {{ 获取文娱状态标签(item.media_type, item.status) }}
            </div>

            <div v-if="item.rating" class="media-card__score">
              <MediaRating :rating="item.rating" compact />
            </div>

            <div class="media-card__overlay" />

            <div class="media-card__content">
              <h2 class="media-card__title">{{ item.title }}</h2>
              <div class="media-card__footer">
                <p v-if="获取作者信息(item)" class="media-card__meta media-card__meta--creator" :title="获取作者信息(item)">
                  {{ 获取作者信息(item) }}
                </p>
                <div v-if="item.genres.length > 0 || item.tags.length > 0 || (item.personal_tags || []).length > 0" class="media-card__tags">
                  <span v-for="genre in item.genres.slice(0, 2)" :key="genre" class="media-card__tag media-card__tag--genre">{{ genre }}</span>
                  <span v-for="tag in item.tags.slice(0, 2)" :key="tag" class="media-card__tag media-card__tag--external">{{ tag }}</span>
                  <span v-for="tag in (item.personal_tags || []).slice(0, 2)" :key="tag" class="media-card__tag media-card__tag--personal">{{ tag }}</span>
                </div>
              </div>
            </div>
          </div>
        </button>
        </div>
        <div v-if="总页数 > 1" class="media-pagination">
          <ContentPagination
            :current-page="当前页"
            :total-pages="总页数"
            aria-label="作品分页"
            @update:current-page="切换页"
          />
        </div>
      </template>

      <div v-else class="media-empty">
        <ElEmpty description="暂无公开文娱记录" />
      </div>
    </div>

    <BlogCommentsPanel
      class="media-comment-panel"
      path="/media/books"
      title="推书评论区"
      target-title="推书"
      :visibility="settings.commentVisibility"
    />

    <MediaDetailDrawer
      v-model="drawerVisible"
      :条目="selectedItem"
      :分类标签映射="主分类标签映射"
      @after-leave="详情抽屉离场后处理"
    />
  </div>
</template>

<style scoped>
.media-view {
  display: flex;
  flex-direction: column;
}

.media-shell {
  width: 100%;
  padding: 24px 36px;
  border: 1px solid rgba(0, 0, 0, 0.08);
  border-radius: 16px;
  background: var(--card-bg, #ffffff);
  transition: background-color 0.15s ease, border-color 0.15s ease;
}

.media-comment-panel {
  margin-top: 16px;
}

.dark .media-shell {
  border-color: rgba(255, 255, 255, 0.08);
}

.header-wrap {
  margin-bottom: 1rem;
}

.header-title-row {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 0;
  font-weight: 700;
  font-size: 1.125rem;
  color: var(--text-primary);
  border-bottom: none;
  margin-top: 16px;
  margin-bottom: 0.75rem;
}

.header-title-bar {
  flex: 0 0 auto;
  width: 4px;
  height: 16px;
  border-radius: 2px;
  background: var(--primary, var(--el-color-primary));
}

.header-title {
  margin: 0;
  font-size: 1.125rem;
  font-weight: 700;
  color: var(--text-primary);
}

.header-desc {
  margin: 0;
  font-size: 1rem;
  color: var(--text-secondary);
  line-height: 1.625;
}

.header-updated-at {
  margin: 0.3rem 0 0.35rem;
  font-size: 0.875rem;
  color: var(--el-text-color-secondary);
  line-height: 1.5;
}

.media-filters {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-bottom: 20px;
}

.media-filter {
  padding: 5px 10px;
  border: none;
  border-radius: 8px;
  background: var(--el-color-primary-light-9);
  color: var(--el-color-primary);
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
  transition: background-color 0.2s ease, color 0.2s ease;
}

.dark .media-filter {
  background: color-mix(in srgb, var(--el-color-primary) 18%, transparent);
  color: var(--el-color-primary-light-3);
}

.media-filter:hover {
  background: var(--el-color-primary-light-8);
}

.media-filter--active {
  background: var(--el-color-primary);
  color: #fff;
}

.media-filter__count {
  margin-left: 2px;
}

.media-result-count {
  align-self: center;
  margin-left: auto;
  color: var(--text-secondary);
  font-size: 12px;
  white-space: nowrap;
}

.media-grid {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 12px;
}

@media (min-width: 640px) {
  .media-grid {
    grid-template-columns: repeat(auto-fill, minmax(180px, 1fr));
  }
}

.media-pagination {
  display: flex;
  justify-content: center;
  padding: 20px 0 4px;
}

.media-card {
  display: block;
  overflow: hidden;
  padding: 0;
  border: none;
  border-radius: 12px;
  background: transparent;
  text-align: left;
  cursor: pointer;
  transition: transform 0.3s ease, box-shadow 0.3s ease;
}

.media-card:hover {
  transform: scale(1.02);
  box-shadow: 0 16px 32px rgba(0, 0, 0, 0.14);
}

.media-card__cover {
  position: relative;
  overflow: hidden;
  aspect-ratio: 2 / 3;
  border-radius: 12px;
}

.media-card__image {
  width: 100%;
  height: 100%;
  object-fit: cover;
  pointer-events: none;
  transition: transform 0.5s ease;
}

.media-card:hover .media-card__image {
  transform: scale(1.05);
}

.media-card__image--empty {
  display: flex;
  align-items: center;
  justify-content: center;
  background: #e5e7eb;
  color: #9ca3af;
  font-size: 40px;
}

.dark .media-card__image--empty {
  background: #374151;
  color: #d1d5db;
}

.media-card__status {
  position: absolute;
  top: 8px;
  left: 8px;
  display: inline-flex;
  align-items: center;
  min-height: 24px;
  padding: 4px 8px;
  border-radius: 999px;
  color: #fff;
  font-size: 12px;
  font-weight: 500;
  line-height: 1;
}

.media-card__score {
  position: absolute;
  top: 8px;
  right: 8px;
  display: flex;
  align-items: center;
  min-height: 24px;
  padding: 4px 8px;
  border-radius: 999px;
  background: rgba(0, 0, 0, 0.5);
  backdrop-filter: blur(4px);
  color: #fff;
}

.media-card__overlay {
  position: absolute;
  inset: 0;
  background: linear-gradient(to top, rgba(0, 0, 0, 0.7), rgba(0, 0, 0, 0.2), transparent);
}

.media-card__content {
  position: absolute;
  right: 0;
  bottom: 0;
  left: 0;
  padding: 12px;
}

.media-card__title {
  display: -webkit-box;
  margin: 0;
  overflow: hidden;
  color: #fff;
  font-size: 13px;
  font-weight: 700;
  line-height: 1.4;
  text-shadow: 0 2px 10px rgba(0, 0, 0, 0.3);
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
}

.media-card__meta {
  display: -webkit-box;
  margin: 4px 0 0;
  overflow: hidden;
  color: rgba(255, 255, 255, 0.6);
  font-size: 12px;
  line-height: 1.45;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 1;
}

.media-card__footer {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.media-card__meta--creator {
  color: rgba(255, 255, 255, 0.65);
}

.media-card__tags {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}

.media-card__tag {
  padding: 2px 6px;
  border-radius: 4px;
  color: rgba(255, 255, 255, 0.9);
  font-size: 10px;
  backdrop-filter: blur(4px);
}

.media-card__tag--genre {
  background: rgba(59, 130, 246, 0.38);
}

.media-card__tag--external {
  background: rgba(245, 158, 11, 0.42);
}

.media-card__tag--personal {
  background: rgba(34, 197, 94, 0.42);
}

.media-empty {
  padding: 48px 0;
  text-align: center;
}

.media-empty__text {
  color: rgba(107, 114, 128, 0.9);
}

.dark .media-empty__text {
  color: rgba(156, 163, 175, 0.9);
}

@media (max-width: 768px) {
  .media-shell {
    padding: 18px;
  }

  .header-title-row {
    margin-bottom: 0.625rem;
  }

  .header-title {
    font-size: 1.125rem;
  }

  .media-card__content {
    padding: 10px;
  }

  .media-card__tags {
    display: none;
  }
}
</style>
