<script setup lang="ts">
import { Icon } from '@iconify/vue'
import { 格式化站点日期 } from '@feathernest/domain/site-config'
import { 使用站点内容存储, type 项目外链 } from '@feathernest/module-blog'
import { computed, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import '../styles/页面公共.css'

/** 项目状态的展示样式（低频定义，保存在代码中；项目内容由后台维护）。 */
const 项目状态元信息: Record<string, { label: string; icon: string; tone: string }> = {
  planning: { label: '计划中', icon: 'material-symbols:schedule', tone: 'neutral' },
  developing: { label: '开发中', icon: 'material-symbols:code', tone: 'amber' },
  published: { label: '已发布', icon: 'material-symbols:rocket-launch', tone: 'green' },
  archived: { label: '已归档', icon: 'material-symbols:archive', tone: 'neutral' },
}

const route = useRoute()
const siteContent = 使用站点内容存储()
const 项目列表 = computed(() => siteContent.content.projects.items)
const 搜索词 = ref(typeof route.query.search === 'string' ? route.query.search : '')
const 当前状态 = ref('all')

watch(
  () => route.query.search,
  (value) => {
    搜索词.value = typeof value === 'string' ? value : ''
  },
)

const 状态筛选项 = computed(() => {
  const 已知 = Object.entries(项目状态元信息).map(([key, meta]) => ({
    key,
    label: meta.label,
    icon: meta.icon,
  }))
  const 额外 = Array.from(
    new Set(
      项目列表.value
        .map((项目) => 项目.status)
        .filter((status): status is string => typeof status === 'string' && status.length > 0 && !(status in 项目状态元信息)),
    ),
  ).map((key) => ({ key, label: key, icon: '' }))
  return [...已知, ...额外]
})

const 筛选后项目 = computed(() => {
  const 查询 = 搜索词.value.trim().toLowerCase()
  return [...项目列表.value]
    .filter((项目) => 当前状态.value === 'all' || 项目.status === 当前状态.value)
    .filter((项目) => {
      if (!查询) return true
      return (
        项目.title.toLowerCase().includes(查询) ||
        项目.description.toLowerCase().includes(查询) ||
        项目.tags.some((tag) => tag.toLowerCase().includes(查询))
      )
    })
    .sort((a, b) => {
      const 权重差 = (b.weight ?? 0) - (a.weight ?? 0)
      if (权重差 !== 0) return 权重差
      return b.published.localeCompare(a.published)
    })
})

const 没有筛选结果 = computed(() => 筛选后项目.value.length === 0 && 项目列表.value.length > 0)

function 获取状态元信息(status?: string) {
  if (!status) return null
  return 项目状态元信息[status] ?? { label: status, icon: '', tone: 'neutral' }
}

function 格式化项目日期(value: string) {
  return 格式化站点日期(value) || value
}

function 获取外链图标(外链: 项目外链) {
  return 外链.icon || ''
}
</script>

<template>
  <div class="ff-page project-page">
    <header class="ff-card ff-page-header">
      <div class="ff-page-heading">
        <div class="ff-page-icon" aria-hidden="true">
          <Icon icon="material-symbols:rocket-launch" />
        </div>
        <div>
          <h2>项目</h2>
          <p>做过的事、正在做的想法与开源作品</p>
        </div>
        <div class="ff-page-count" aria-label="项目总数">
          <Icon icon="material-symbols:rocket-launch" />
          <strong>{{ 筛选后项目.length }}</strong>
          <span>个项目</span>
        </div>
      </div>

      <div class="ff-page-filter">
        <label class="ff-search">
          <Icon icon="material-symbols:search-rounded" />
          <input v-model="搜索词" type="search" placeholder="搜索项目名称、描述或标签…" aria-label="搜索项目" />
        </label>
        <div class="ff-pills" role="group" aria-label="按状态筛选项目">
          <button
            type="button"
            class="ff-pill"
            :class="{ 'is-active': 当前状态 === 'all' }"
            @click="当前状态 = 'all'"
          >
            全部
          </button>
          <button
            v-for="状态 in 状态筛选项"
            :key="状态.key"
            type="button"
            class="ff-pill"
            :class="{ 'is-active': 当前状态 === 状态.key }"
            @click="当前状态 = 状态.key"
          >
            <Icon v-if="状态.icon" :icon="状态.icon" />
            {{ 状态.label }}
          </button>
        </div>
      </div>
    </header>

    <div v-if="筛选后项目.length > 0" class="project-grid">
      <article v-for="项目 in 筛选后项目" :id="`project-${项目.id}`" :key="项目.id" class="ff-card project-card">
        <div class="project-cover" :class="{ 'has-image': Boolean(项目.image) }">
          <img
            v-if="项目.image"
            :src="项目.image"
            :alt="项目.title"
            loading="lazy"
            decoding="async"
          />
          <div v-else class="project-cover-placeholder" aria-hidden="true">
            <Icon icon="material-symbols:rocket-launch" />
          </div>
          <span
            v-if="获取状态元信息(项目.status)"
            class="project-status"
            :class="`tone-${获取状态元信息(项目.status)?.tone}`"
          >
            <Icon v-if="获取状态元信息(项目.status)?.icon" :icon="获取状态元信息(项目.status)!.icon" />
            {{ 获取状态元信息(项目.status)?.label }}
          </span>
        </div>

        <div class="project-content">
          <h3 class="project-title">{{ 项目.title }}</h3>
          <div class="project-meta">
            <span class="project-meta-item">
              <Icon icon="material-symbols:calendar-today-outline-rounded" />
              {{ 格式化项目日期(项目.published) }}
            </span>
            <span v-if="项目.tags.length" class="project-tags">
              <Icon icon="material-symbols:tag-rounded" />
              <span v-for="(tag, index) in 项目.tags.slice(0, 3)" :key="tag">
                {{ index > 0 ? ' / ' : '' }}{{ tag }}
              </span>
              <span v-if="项目.tags.length > 3"> +{{ 项目.tags.length - 3 }}</span>
            </span>
          </div>
          <p class="project-description">{{ 项目.description }}</p>

          <div v-if="项目.link?.length" class="project-links">
            <a
              v-for="外链 in 项目.link"
              :key="外链.url"
              class="project-link"
              :href="外链.url"
              target="_blank"
              rel="noopener noreferrer"
            >
              <Icon v-if="获取外链图标(外链)" :icon="获取外链图标(外链)" />
              <span v-else class="project-link-letter">{{ 外链.label.slice(0, 1) }}</span>
              {{ 外链.label }}
            </a>
          </div>
        </div>
      </article>
    </div>

    <div v-else-if="没有筛选结果" class="ff-card ff-empty">
      <Icon icon="material-symbols:search-off-rounded" />
      <p>没有找到匹配的项目</p>
    </div>

    <div v-else class="ff-card ff-empty">
      <Icon icon="material-symbols:rocket-launch" />
      <p>暂无项目</p>
    </div>
  </div>
</template>

<style scoped>
.project-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(320px, 1fr));
  gap: 16px;
}

.project-card {
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

.project-card:hover {
  transform: translateY(-2px);
  box-shadow: 0 18px 36px rgba(148, 163, 184, 0.18);
}

.dark .project-card:hover {
  box-shadow: 0 18px 36px rgba(2, 6, 23, 0.35);
}

.project-cover {
  position: relative;
  aspect-ratio: 2 / 1;
  overflow: hidden;
  background: color-mix(in srgb, var(--primary) 7%, transparent);
}

.project-cover.has-image {
  background: var(--btn-regular-bg);
}

.project-cover img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  transition: transform 0.3s ease;
}

.project-card:hover .project-cover img {
  transform: scale(1.05);
}

.project-cover-placeholder {
  width: 100%;
  height: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 3.5rem;
  color: color-mix(in srgb, var(--primary) 42%, transparent);
}

.project-status {
  position: absolute;
  top: 12px;
  right: 12px;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 4px 10px;
  border-radius: 9999px;
  font-size: 0.75rem;
  font-weight: 500;
  color: #fff;
  backdrop-filter: blur(8px);
  background: rgba(100, 116, 139, 0.85);
}

.project-status.tone-amber {
  background: rgba(245, 158, 11, 0.92);
}

.project-status.tone-green {
  background: rgba(22, 163, 74, 0.92);
}

.project-status svg {
  font-size: 0.9rem;
}

.project-content {
  padding: 18px 20px 20px;
  display: flex;
  flex-direction: column;
  flex: 1;
  min-width: 0;
}

.project-title {
  margin: 0;
  font-size: 1.3rem;
  font-weight: 700;
  line-height: 1.75rem;
  color: var(--text-primary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.project-meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 14px;
  margin-top: 6px;
  font-size: 0.8125rem;
  color: var(--text-tertiary);
}

.project-meta-item,
.project-tags {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  min-width: 0;
}

.project-meta svg {
  font-size: 1rem;
  color: var(--primary);
  flex-shrink: 0;
}

.project-tags {
  flex-wrap: wrap;
}

.project-description {
  margin: 10px 0 0;
  font-size: 0.875rem;
  line-height: 1.6;
  color: var(--text-secondary);
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.project-links {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: auto;
  padding-top: 16px;
}

.project-link {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 5px 10px;
  border-radius: 8px;
  background: color-mix(in srgb, var(--primary) 10%, transparent);
  color: var(--primary);
  font-size: 0.75rem;
  font-weight: 500;
  text-decoration: none;
  transition: background-color 0.2s;
}

.project-link:hover {
  background: color-mix(in srgb, var(--primary) 20%, transparent);
}

.project-link svg {
  font-size: 0.95rem;
}

.project-link-letter {
  font-weight: 700;
}

@media (max-width: 640px) {
  .project-grid {
    grid-template-columns: 1fr;
  }
}
</style>
