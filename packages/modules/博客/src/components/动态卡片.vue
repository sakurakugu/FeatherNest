<script setup lang="ts">
import { Icon } from '@iconify/vue'
import { useIntersectionObserver } from '@vueuse/core'
import { ElImageViewer, ElMessage } from 'element-plus'
import { computed, ref, watch } from 'vue'
import { 点赞动态, 记录动态浏览, 取消点赞动态 } from '@feathernest/module-moments'
import { 解析管理文件URL地址 } from '@feathernest/module-files'
import MarkdownRenderer from '@feathernest/module-articles/components/Markdown渲染器.vue'
import { UniversalAvatar, 默认头像地址 } from '@feathernest/ui'
import { 站点作者名 } from '../constants/siteProfile'
import type { FeedMomentRecord } from '../feed'

const props = defineProps<{
  moment: FeedMomentRecord
}>()

const emit = defineEmits<{
  click: [id: string]
}>()

const cardRef = ref<globalThis.HTMLElement | null>(null)
const likeLoading = ref(false)
const localLikeCount = ref(props.moment.like_count)
const localLiked = ref(props.moment.liked)
const localViewCount = ref(props.moment.view_count)
const hasTrackedView = ref(false)
const 图片预览索引 = ref<number | null>(null)

watch(() => props.moment.like_count, (value) => {
  localLikeCount.value = value
})

watch(() => props.moment.liked, (value) => {
  localLiked.value = value
})

watch(() => props.moment.view_count, (value) => {
  localViewCount.value = value
})

function 格式化动态时间(date: string | null) {
  if (!date) return '刚刚'
  const value = new Date(date)
  if (Number.isNaN(value.getTime())) return '刚刚'
  return value.toLocaleString('zh-CN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })
}

function 获取编辑提示(publishedAt: string | null, lastEditedAt: string) {
  if (!publishedAt) return ''
  if (new Date(lastEditedAt).getTime() <= new Date(publishedAt).getTime()) return ''
  return `编辑于 ${格式化动态时间(lastEditedAt)}`
}

function 获取动态图片预览地址(url: string) {
  return 解析管理文件URL地址(url)
}

const 图片预览列表 = computed(() =>
  props.moment.images.map((image) =>
    获取动态图片预览地址(image.preview_url || image.url),
  ),
)

const 展示图片 = computed(() => props.moment.images.slice(0, 6))

async function handleLike() {
  if (likeLoading.value) return
  likeLoading.value = true
  try {
    const result = localLiked.value
      ? await 取消点赞动态(props.moment.id)
      : await 点赞动态(props.moment.id)
    localLikeCount.value = result.like_count
    localLiked.value = result.liked
    if (result.changed) {
      ElMessage.success(result.liked ? '点赞成功' : '已取消点赞')
    } else {
      ElMessage.info(result.liked ? '已经点过赞了' : '当前还没有点赞')
    }
  } catch {
    ElMessage.error('点赞失败')
  } finally {
    likeLoading.value = false
  }
}

async function handleTrackView() {
  if (typeof navigator !== 'undefined' && navigator.webdriver) return
  try {
    const result = await 记录动态浏览(props.moment.id)
    if (typeof result?.view_count === 'number') localViewCount.value = result.view_count
  } catch {
    // 浏览量记录失败时不影响内容展示。
  }
}

useIntersectionObserver(
  cardRef,
  ([entry]) => {
    if (!entry?.isIntersecting || hasTrackedView.value) return
    hasTrackedView.value = true
    void handleTrackView()
  },
  { threshold: 0.45 },
)

function handleOpenDetail() {
  emit('click', props.moment.id)
}

function handleRootClick(event: globalThis.MouseEvent) {
  const target = event.target as globalThis.HTMLElement | null
  if (target?.closest('a, button, .el-image-viewer__wrapper')) return
  handleOpenDetail()
}
</script>

<template>
  <article ref="cardRef" class="moment-entry" @click="handleRootClick">
    <header class="moment-header">
      <UniversalAvatar
        :src="默认头像地址"
        :text="站点作者名"
        :size="48"
        :alt="`${站点作者名}的头像`"
        class="moment-avatar"
      />
      <div class="moment-identity">
        <div class="moment-author-row">
          <strong class="moment-author">{{ 站点作者名 }}</strong>
          <span v-if="moment.pinned" class="moment-badge moment-badge--pinned">
            <Icon icon="material-symbols:keep-rounded" />
            置顶
          </span>
          <span v-if="moment.visibility === 'login_required'" class="moment-badge moment-badge--visibility">
            <Icon icon="material-symbols:lock-outline" />
            仅登录可见
          </span>
        </div>
        <div class="moment-meta">
          <time
            class="moment-time"
            :datetime="moment.published_at || undefined"
            :title="获取编辑提示(moment.published_at, moment.last_edited_at) || undefined"
          >
            {{ 格式化动态时间(moment.published_at) }}
          </time>
          <span v-if="moment.location" class="moment-location" :title="moment.location">
            <Icon icon="material-symbols:location-on-rounded" />
            <span>{{ moment.location }}</span>
          </span>
        </div>
      </div>
      <span class="moment-decoration" aria-hidden="true">
        <Icon icon="material-symbols:format-quote-rounded" />
      </span>
    </header>

    <div class="moment-content">
      <MarkdownRenderer :content="moment.content" :enable-enhance="false" />
    </div>

    <div
      v-if="展示图片.length > 0"
      class="moment-gallery"
      :data-count="展示图片.length"
    >
      <button
        v-for="(image, index) in 展示图片"
        :key="image.id"
        type="button"
        class="moment-gallery-item"
        :aria-label="`查看第 ${index + 1} 张图片：${image.original_name}`"
        :title="image.original_name"
        @click.stop="图片预览索引 = index"
      >
        <img
          :src="获取动态图片预览地址(image.thumbnail_url || image.preview_url || image.url)"
          :alt="image.original_name"
          loading="lazy"
          decoding="async"
        />
        <span v-if="index === 5 && moment.images.length > 6" class="moment-gallery-more">
          +{{ moment.images.length - 6 }}
        </span>
      </button>
    </div>

    <footer class="moment-actions">
      <button
        type="button"
        class="moment-action moment-action--like"
        :class="{ 'is-liked': localLiked }"
        :disabled="likeLoading"
        :aria-label="localLiked ? '取消点赞' : '点赞'"
        :title="localLiked ? '取消点赞' : '点赞'"
        @click.stop="handleLike"
      >
        <Icon :icon="localLiked ? 'material-symbols:favorite-rounded' : 'material-symbols:favorite-outline-rounded'" />
        <span>{{ localLikeCount }}</span>
      </button>
      <span class="moment-action moment-action--static" title="浏览量">
        <Icon icon="material-symbols:visibility-outline-rounded" />
        <span>{{ localViewCount }}</span>
      </span>
      <span
        v-if="获取编辑提示(moment.published_at, moment.last_edited_at)"
        class="moment-edited"
        :title="获取编辑提示(moment.published_at, moment.last_edited_at)"
      >已编辑</span>
    </footer>

    <ElImageViewer
      v-if="图片预览索引 !== null"
      :url-list="图片预览列表"
      :initial-index="图片预览索引"
      teleported
      @close="图片预览索引 = null"
    />
  </article>
</template>

<style scoped>
.moment-entry {
  background: var(--card-bg-transparent);
  border-radius: var(--radius-large);
  border: 1px solid rgba(255, 255, 255, 0.45);
  backdrop-filter: blur(18px);
  box-shadow: 0 12px 28px rgba(148, 163, 184, 0.14);
  padding: 18px 20px 14px;
  cursor: pointer;
  scroll-margin-top: 5.5rem;
  transition: transform 0.2s, box-shadow 0.2s, background-color 0.2s, border-color 0.2s;
}

.dark .moment-entry {
  border-color: rgba(148, 163, 184, 0.16);
  box-shadow: 0 12px 28px rgba(2, 6, 23, 0.28);
}

.moment-entry:hover {
  transform: translateY(-2px);
  box-shadow: 0 18px 36px rgba(148, 163, 184, 0.18);
}

.dark .moment-entry:hover {
  box-shadow: 0 18px 36px rgba(2, 6, 23, 0.35);
}

.moment-header {
  display: flex;
  align-items: center;
  gap: 12px;
  min-width: 0;
}

.moment-avatar {
  flex: 0 0 auto;
}

.moment-identity {
  display: flex;
  flex-direction: column;
  gap: 2px;
  flex: 1;
  min-width: 0;
}

.moment-author-row {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
  min-width: 0;
}

.moment-author {
  color: var(--text-primary);
  font-size: 0.95rem;
  font-weight: 700;
  line-height: 1.4;
}

.moment-badge {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  padding: 1px 6px;
  border-radius: 4px;
  background: color-mix(in srgb, var(--primary) 10%, transparent);
  color: var(--primary);
  font-size: 0.65rem;
  font-weight: 500;
  line-height: 1.35;
  white-space: nowrap;
}

.moment-badge svg {
  font-size: 0.8rem;
}

.moment-meta {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 4px 10px;
  min-width: 0;
}

.moment-time {
  font-size: 0.78rem;
  line-height: 1.5;
  color: var(--text-tertiary);
  white-space: nowrap;
}

.moment-location {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  min-width: 0;
  max-width: 100%;
  font-size: 0.78rem;
  line-height: 1.5;
  color: var(--text-tertiary);
}

.moment-location svg {
  font-size: 1rem;
  flex-shrink: 0;
}

.moment-location span {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.moment-decoration {
  width: 2.5rem;
  height: 2.5rem;
  flex: 0 0 2.5rem;
  margin-left: auto;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: var(--primary);
  opacity: 0.55;
  font-size: 1.5rem;
  pointer-events: none;
}

.moment-content {
  margin: 0.875rem 0 0 3.75rem;
  min-width: 0;
  overflow-wrap: anywhere;
  font-size: 0.98rem;
  line-height: 1.75;
  color: var(--text-primary);
}

.moment-content :deep(.article-markdown-preview) {
  background: transparent;
  padding: 0;
  margin: 0;
  max-width: none;
  color: inherit;
  font-size: inherit;
  line-height: inherit;
}

.moment-content :deep(.article-markdown-preview > :first-child) {
  margin-top: 0;
}

.moment-content :deep(.article-markdown-preview > :last-child) {
  margin-bottom: 0;
}

.moment-gallery {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  gap: 4px;
  max-width: 100%;
  margin: 0.875rem 0 0 3.75rem;
}

.moment-gallery-item {
  position: relative;
  display: block;
  flex: 0 0 auto;
  width: 9rem;
  height: 9rem;
  padding: 0;
  border: 0;
  overflow: hidden;
  border-radius: calc(var(--radius-large) - 4px);
  background: var(--btn-regular-bg);
  cursor: zoom-in;
}

.moment-gallery-item img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
  transition: transform 0.3s ease;
}

.moment-gallery-item:hover img {
  transform: scale(1.04);
}

.moment-gallery-more {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(0, 0, 0, 0.45);
  color: #fff;
  font-size: 1.35rem;
  font-weight: 700;
}

.moment-actions {
  display: flex;
  align-items: center;
  gap: 6px;
  margin: 10px 0 0 3.75rem;
  padding-top: 4px;
}

.moment-action {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  min-height: 2rem;
  padding: 4px 9px;
  border: 0;
  border-radius: 8px;
  background: transparent;
  color: var(--text-tertiary);
  font-size: 0.8125rem;
  line-height: 1;
  cursor: pointer;
  transition: background-color 0.2s, color 0.2s;
}

.moment-action svg {
  font-size: 1.1rem;
}

button.moment-action:hover {
  background: var(--btn-plain-bg-hover);
  color: var(--primary);
}

.moment-action--like.is-liked {
  color: var(--el-color-danger, #f56c6c);
}

.moment-action--static {
  cursor: default;
}

.moment-edited {
  font-size: 0.75rem;
  color: var(--text-tertiary);
  cursor: help;
}

@media (max-width: 576px) {
  .moment-entry {
    padding: 14px;
  }

  .moment-content,
  .moment-gallery,
  .moment-actions {
    margin-left: 0;
  }

  .moment-gallery {
    width: 100%;
  }

  .moment-gallery-item {
    width: 7.5rem;
    height: 7.5rem;
  }
}
</style>
