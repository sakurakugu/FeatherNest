<script setup lang="ts">
import { Icon } from '@iconify/vue'
import { computed } from 'vue'
import ArticleCoverImage from '@feathernest/module-articles/components/文章封面图片.vue'
import { 解析文章署名链接, type ArticleRecord } from '@feathernest/module-articles'
import { 站点作者名 } from '../constants/siteProfile'
import ArticleMeta from './文章元信息.vue'
import { 格式化阅读时间 } from '../utils/阅读时间'

const props = defineProps<{
  article: ArticleRecord
  readingTimeInfo: { minutes: number; words: number } | null
  articleViewMode: 'markdown' | 'mindmap'
  articleViewModeOptions: readonly { label: string; value: 'markdown' | 'mindmap' }[]
}>()

const emit = defineEmits<{
  tagClick: [name: string]
  'update:articleViewMode': [value: 'markdown' | 'mindmap']
}>()

const 阅读模式图标: Record<'markdown' | 'mindmap', string> = {
  markdown: 'material-symbols:article-outline-rounded',
  mindmap: 'material-symbols:account-tree-outline-rounded',
}

const authorLink = computed(() => 解析文章署名链接(props.article.author_name))
const authorName = computed(() => authorLink.value.text || 站点作者名)
const sourceLink = computed(() => 解析文章署名链接(props.article.source_url))

const articleViewModeModel = computed(() => props.articleViewMode)

function 切换阅读模式(value: 'markdown' | 'mindmap') {
  if (props.articleViewMode === value) return
  emit('update:articleViewMode', value)
}
</script>

<template>
  <header class="post-header">
    <div class="post-header-top">
      <div class="header-top-item">
        <span class="header-top-icon">
          <Icon icon="material-symbols:person-outline-rounded" class="header-top-icon-svg" />
        </span>
        <a
          v-if="authorLink.href"
          :href="authorLink.href"
          target="_blank"
          rel="noopener noreferrer nofollow"
          class="header-author-link"
          :title="authorName"
        >
          {{ authorName }}
        </a>
        <span v-else>{{ authorName }}</span>
      </div>
      <div v-if="typeof article.view_count === 'number'" class="header-top-item">
        <span class="header-top-icon">
          <Icon icon="material-symbols:visibility-outline-rounded" class="header-top-icon-svg" />
        </span>
        <span>{{ article.view_count }} 次阅读</span>
      </div>
      <div v-if="readingTimeInfo" class="header-top-item">
        <span class="header-top-icon">
          <Icon icon="material-symbols:schedule-outline-rounded" class="header-top-icon-svg" />
        </span>
        <span>约 {{ 格式化阅读时间(readingTimeInfo.minutes) }} · {{ readingTimeInfo.words }} 字</span>
      </div>
    </div>

    <h1 class="post-title" itemprop="headline">{{ article.title }}</h1>

    <ArticleMeta
      :published-at="article.published_at || article.created_at"
      :article-created-at="article.article_created_at"
      :updated-at="article.last_edited_at || article.updated_at"
      :category="article.category"
      :tags="article.tags"
      :status="article.status"
      @tag-click="emit('tagClick', $event)"
    >
      <template #extra>
        <div class="article-view-switch" role="group" aria-label="文章查看模式">
          <button
            v-for="option in articleViewModeOptions"
            :key="option.value"
            type="button"
            class="view-switch-btn"
            :class="{ 'is-active': articleViewModeModel === option.value }"
            :aria-pressed="articleViewModeModel === option.value"
            :title="option.label"
            @click="切换阅读模式(option.value)"
          >
            <span class="view-switch-icon">
              <Icon :icon="阅读模式图标[option.value]" class="view-switch-icon-svg" />
            </span>
            <span class="view-switch-label">{{ option.label }}</span>
          </button>
        </div>
      </template>
    </ArticleMeta>

    <div v-if="sourceLink.text" class="post-source">
      <Icon icon="material-symbols:link-rounded" class="post-source-icon" />
      <span>转载自</span>
      <a
        v-if="sourceLink.href"
        :href="sourceLink.href"
        target="_blank"
        rel="noopener noreferrer nofollow"
        :title="sourceLink.text"
      >{{ sourceLink.text }}</a>
      <span v-else>{{ sourceLink.text }}</span>
    </div>

    <div v-if="article.cover_url" class="post-cover">
      <ArticleCoverImage :url="article.cover_url" :alt="article.title" :seed="article.slug" preview />
    </div>
  </header>
</template>

<style scoped>
.post-header {
  padding: 0 0 1rem;
  border-bottom: 1px dashed var(--line-divider);
}

.post-header-top {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.75rem 1.25rem;
  font-size: 0.875rem;
  color: rgba(0, 0, 0, 0.3);
  margin-bottom: 0.75rem;
}

.dark .post-header-top {
  color: rgba(255, 255, 255, 0.3);
}

.header-top-item {
  display: inline-flex;
  align-items: center;
  line-height: 1.25rem;
}

.header-top-icon {
  flex-shrink: 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 1.5rem;
  height: 1.5rem;
  border-radius: 0.375rem;
  background: rgba(0, 0, 0, 0.05);
  color: rgba(0, 0, 0, 0.5);
  margin-right: 0.5rem;
}

.header-top-icon-svg {
  display: block;
  width: 0.875rem;
  height: 0.875rem;
}

.header-top-item > span {
  font-size: 0.875rem;
}

.header-author-link {
  color: inherit;
  font-size: 0.875rem;
  text-decoration: none;
  transition: color var(--transition-base) ease;
}

.header-author-link:hover {
  color: var(--el-color-primary);
  text-decoration: underline;
}

.dark .header-top-icon {
  background: rgba(255, 255, 255, 0.1);
  color: rgba(255, 255, 255, 0.5);
}

.post-title {
  position: relative;
  font-size: 1.875rem;
  font-weight: 700;
  line-height: 1.35;
  margin: 0 0 0.75rem;
  padding-left: 0.875rem;
  color: var(--text-primary);
}

.post-title::before {
  content: '';
  position: absolute;
  top: 0.45rem;
  left: 0;
  width: 0.25rem;
  height: 1.15rem;
  border-radius: 0.375rem;
  background-color: var(--el-color-primary);
}

@media (min-width: 768px) {
  .post-title {
    font-size: 2.25rem;
    line-height: 2.75rem;
    padding-left: 0;
  }

  .post-title::before {
    top: 0.75rem;
    left: -1.125rem;
    height: 1.25rem;
  }
}

.post-cover {
  margin-top: 1rem;
  border-radius: var(--radius-large);
  overflow: hidden;
}

.post-cover :deep(img) {
  width: 100%;
  max-height: 360px;
  object-fit: cover;
  display: block;
}

.post-source {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.375rem;
  margin-top: 0.75rem;
  color: var(--text-secondary);
  font-size: 0.875rem;
}

.post-source-icon {
  flex: none;
  font-size: 1.125rem;
  color: var(--el-color-primary);
}

.post-source a {
  color: var(--el-color-primary);
  text-decoration: none;
  overflow-wrap: anywhere;
}

.post-source a:hover {
  text-decoration: underline;
}

/* 正文 / 思维导图切换：与元信息图标保持一致的浅色圆角方块风格 */
.article-view-switch {
  display: inline-flex;
  align-items: center;
  gap: 0.75rem;
  margin-left: auto;
}

.view-switch-btn {
  display: inline-flex;
  align-items: center;
  padding: 0;
  border: none;
  background: transparent;
  color: var(--text-secondary);
  font: inherit;
  font-size: 0.875rem;
  font-weight: 500;
  cursor: pointer;
  transition: color var(--transition-base) ease;
}

.view-switch-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 2rem;
  height: 2rem;
  border-radius: 0.375rem;
  background: rgba(0, 0, 0, 0.05);
  color: var(--text-secondary);
  margin-right: 0.5rem;
  transition: color var(--transition-base) ease, background-color var(--transition-base) ease;
}

.view-switch-icon-svg {
  font-size: 1.25rem;
}

.view-switch-btn:hover .view-switch-icon {
  background: rgba(var(--el-color-primary-rgb), 0.08);
  color: var(--el-color-primary);
}

.view-switch-btn.is-active {
  color: var(--el-color-primary);
}

.view-switch-btn.is-active .view-switch-icon {
  background: rgba(var(--el-color-primary-rgb), 0.1);
  color: var(--el-color-primary);
}

.dark .view-switch-icon {
  background: rgba(255, 255, 255, 0.1);
  color: rgba(255, 255, 255, 0.5);
}

.dark .view-switch-btn:hover .view-switch-icon,
.dark .view-switch-btn.is-active .view-switch-icon {
  background: rgba(var(--el-color-primary-rgb), 0.16);
  color: #fff;
}

.dark .view-switch-btn.is-active {
  color: #fff;
}

@media (max-width: 576px) {
  .post-title {
    font-size: 1.375rem;
  }

  .article-view-switch {
    gap: 0.5rem;
  }
}
</style>
