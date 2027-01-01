<script setup lang="ts">
import { Icon } from '@iconify/vue'
import { 使用站点内容存储, type 书签项 } from '@feathernest/module-blog'
import { computed, reactive, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import '../styles/页面公共.css'

const route = useRoute()
const siteContent = 使用站点内容存储()
const 书签页配置 = computed(() => siteContent.content.bookmarks.page)
const 书签导航配置 = computed(() => siteContent.content.bookmarks.groups)
const 搜索词 = ref(typeof route.query.search === 'string' ? route.query.search : '')
const 图标加载失败 = reactive(new Set<string>())

watch(
  () => route.query.search,
  (value) => {
    搜索词.value = typeof value === 'string' ? value : ''
  },
)

const 排序后的分组 = computed(() =>
  [...书签导航配置.value]
    .filter((group) => group.enabled !== false)
    .map((group) => ({
      ...group,
      items: group.items.filter((item) => item.enabled !== false),
    }))
    .filter((group) => group.items.length > 0)
    .sort((a, b) => (b.weight ?? 0) - (a.weight ?? 0)),
)

const 总书签数 = computed(() =>
  排序后的分组.value.reduce((sum, group) => sum + group.items.length, 0),
)

function 规范化(value: string) {
  return value.toLowerCase().trim()
}

function 获取域名(url: string) {
  try {
    return new URL(url).hostname.replace(/^www\./, '').toLowerCase()
  } catch {
    return url
  }
}

function 获取首字母(title: string) {
  return (title.trim().charAt(0) || '?').toUpperCase()
}

function 获取图标地址(item: 书签项) {
  const icon = item.icon?.trim()
  if (icon && (icon.startsWith('http://') || icon.startsWith('https://') || icon.startsWith('/'))) {
    return icon
  }
  if (icon && icon.includes(':')) {
    return ''
  }
  const 页配置 = 书签页配置.value
  if (!页配置.favicon_enabled || !页配置.favicon_api.trim()) return ''
  return 页配置.favicon_api.replace('{domain}', 获取域名(item.url))
}

function 是图标库图标(item: 书签项) {
  const icon = item.icon?.trim()
  return Boolean(icon && !icon.startsWith('http://') && !icon.startsWith('https://') && !icon.startsWith('/') && icon.includes(':'))
}

const 筛选后的分组 = computed(() => {
  const 查询 = 规范化(搜索词.value)
  if (!查询) return 排序后的分组.value
  return 排序后的分组.value
    .map((group) => ({
      ...group,
      items: group.items.filter((item) => {
        const 文本 = [item.title, item.desc || '', 获取域名(item.url)].join(' ').toLowerCase()
        return 文本.includes(查询)
      }),
    }))
    .filter((group) => group.items.length > 0)
})

const 筛选结果数量 = computed(() =>
  筛选后的分组.value.reduce((sum, group) => sum + group.items.length, 0),
)

function 跳转分组(groupId: string) {
  const section = document.getElementById(`booknav-group-${groupId}`)
  section?.scrollIntoView({ behavior: 'smooth', block: 'start' })
}

function 标记图标失败(key: string) {
  图标加载失败.add(key)
}
</script>

<template>
  <div class="ff-page booknav-page">
    <header class="ff-card ff-page-header">
      <div class="ff-page-heading">
        <div class="ff-page-icon" aria-hidden="true">
          <Icon icon="material-symbols:bookmarks" />
        </div>
        <div>
          <h2 v-if="书签页配置.title">{{ 书签页配置.title }}</h2>
          <p v-if="书签页配置.description">{{ 书签页配置.description }}</p>
        </div>
        <div class="ff-page-count" aria-label="书签总数">
          <Icon icon="material-symbols:bookmarks" />
          <strong>{{ 总书签数 }}</strong>
          <span>个书签</span>
        </div>
      </div>

      <div class="ff-page-filter">
        <label class="ff-search">
          <Icon icon="material-symbols:search-rounded" />
          <input v-model="搜索词" type="search" placeholder="搜索书签名称、描述或域名…" aria-label="搜索书签" />
        </label>
      </div>

      <div v-if="排序后的分组.length > 0" class="ff-pills" role="navigation" aria-label="书签分组">
        <button
          v-for="group in 排序后的分组"
          :key="group.id"
          type="button"
          class="ff-pill"
          @click="跳转分组(group.id)"
        >
          <Icon v-if="group.icon" :icon="group.icon" />
          {{ group.name }}
          <span class="ff-pill-count">{{ group.items.length }}</span>
        </button>
      </div>
    </header>

    <div v-if="筛选后的分组.length > 0" class="booknav-groups">
      <section
        v-for="group in 筛选后的分组"
        :id="`booknav-group-${group.id}`"
        :key="group.id"
        class="booknav-group"
      >
        <div class="booknav-group-heading">
          <Icon v-if="group.icon" :icon="group.icon" class="booknav-group-icon" />
          <div class="booknav-group-title">
            <h3>{{ group.name }}</h3>
            <span v-if="group.desc">{{ group.desc }}</span>
          </div>
        </div>
        <div class="booknav-grid">
          <a
            v-for="item in group.items"
            :key="item.url"
            :href="item.url"
            target="_blank"
            rel="noopener noreferrer"
            :title="item.desc || item.title"
            class="ff-card booknav-card"
          >
            <span class="booknav-icon" aria-hidden="true">
              <Icon v-if="是图标库图标(item)" :icon="item.icon!.trim()" class="booknav-icon-svg" />
              <img
                v-else-if="获取图标地址(item) && !图标加载失败.has(item.url)"
                :src="获取图标地址(item)"
                :alt="item.title"
                loading="lazy"
                decoding="async"
                referrerpolicy="no-referrer"
                @error="标记图标失败(item.url)"
              />
              <span v-else class="booknav-letter">{{ 获取首字母(item.title) }}</span>
            </span>
            <span class="booknav-card-body">
              <span class="booknav-card-title">{{ item.title }}</span>
              <span class="booknav-card-desc">{{ item.desc || 获取域名(item.url) }}</span>
            </span>
            <Icon icon="material-symbols:arrow-outward-rounded" class="booknav-card-arrow" aria-hidden="true" />
          </a>
        </div>
      </section>
    </div>

    <div v-else-if="总书签数 > 0" class="ff-card ff-empty">
      <Icon icon="material-symbols:search-off-rounded" />
      <p>没有找到相关书签（{{ 筛选结果数量 }} 条）</p>
    </div>

    <div v-else class="ff-card ff-empty">
      <Icon icon="material-symbols:bookmarks" />
      <p>书签导航为空</p>
    </div>
  </div>
</template>

<style scoped>
.booknav-groups {
  display: flex;
  flex-direction: column;
  gap: 24px;
}

.booknav-group {
  scroll-margin-top: 6rem;
}

.booknav-group-heading {
  display: flex;
  align-items: center;
  gap: 8px;
  padding-bottom: 8px;
  margin-bottom: 12px;
  border-bottom: 1px solid var(--line-divider);
}

.booknav-group-icon {
  font-size: 1.25rem;
  color: var(--primary);
  flex-shrink: 0;
}

.booknav-group-title {
  display: flex;
  align-items: baseline;
  gap: 8px;
  min-width: 0;
}

.booknav-group-title h3 {
  margin: 0;
  font-size: 1.05rem;
  font-weight: 700;
  color: var(--text-primary);
  flex-shrink: 0;
}

.booknav-group-title span {
  font-size: 0.75rem;
  color: var(--text-tertiary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.booknav-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
  gap: 12px;
}

.booknav-card {
  position: relative;
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px;
  color: inherit;
  text-decoration: none;
  overflow: hidden;
}

.booknav-card:hover {
  border-color: var(--primary);
  box-shadow: 0 12px 24px rgba(148, 163, 184, 0.18);
  transform: translateY(-2px);
}

.dark .booknav-card:hover {
  box-shadow: 0 12px 24px rgba(2, 6, 23, 0.35);
}

.booknav-icon {
  width: 52px;
  height: 52px;
  flex: 0 0 52px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
  border-radius: 12px;
  border: 1px solid rgba(0, 0, 0, 0.05);
  background: rgba(127, 127, 127, 0.08);
  transition: transform 0.3s ease;
}

.dark .booknav-icon {
  border-color: rgba(255, 255, 255, 0.06);
}

.booknav-card:hover .booknav-icon {
  transform: scale(1.05);
}

.booknav-icon-svg {
  font-size: 2rem;
  color: var(--text-secondary);
}

.booknav-icon img {
  width: 100%;
  height: 100%;
  object-fit: contain;
}

.booknav-letter {
  font-size: 1.4rem;
  font-weight: 700;
  color: var(--text-secondary);
}

.booknav-card-body {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.booknav-card-title {
  font-size: 0.975rem;
  font-weight: 700;
  color: var(--text-primary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  padding-right: 18px;
  transition: color 0.2s;
}

.booknav-card:hover .booknav-card-title {
  color: var(--primary);
}

.booknav-card-desc {
  font-size: 0.8125rem;
  color: var(--text-tertiary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.booknav-card-arrow {
  position: absolute;
  top: 12px;
  right: 12px;
  font-size: 1.05rem;
  color: var(--primary);
  opacity: 0;
  transform: translateX(-6px);
  transition: opacity 0.25s ease, transform 0.25s ease;
}

.booknav-card:hover .booknav-card-arrow {
  opacity: 1;
  transform: translateX(0);
}

@media (max-width: 640px) {
  .booknav-grid {
    grid-template-columns: 1fr;
  }
}
</style>
