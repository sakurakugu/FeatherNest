<script setup lang="ts">
import { Icon } from '@iconify/vue'
import { UniversalAvatar, 默认头像地址 } from '@feathernest/ui'
import { ElButton, ElEmpty, ElImageViewer, ElMessage, ElSkeleton } from 'element-plus'
import axios from 'axios'
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { 根据ID获取公开动态, 点赞动态, 记录动态浏览, 取消点赞动态 } from '@feathernest/module-moments'
import type { PublishedMoment } from '@feathernest/module-moments'
import MarkdownRenderer from '@feathernest/module-articles/components/Markdown渲染器.vue'
import { 使用设置存储 } from '@feathernest/domain/system'
import { 解析管理文件URL地址 } from '@feathernest/module-files'
import { 站点作者名 } from '../constants/siteProfile'
import CommentsPanel from './评论面板.vue'

const props = defineProps<{
  momentId: string
}>()

const route = useRoute()
const router = useRouter()
const settings = 使用设置存储()

const loading = ref(false)
const likeLoading = ref(false)
const moment = ref<PublishedMoment | null>(null)
const loadErrorStatus = ref<number | null>(null)
const 图片预览索引 = ref<number | null>(null)

const commentsPath = computed(() => {
  const id = props.momentId.trim()
  return id ? `/moments/${id}` : '/moments'
})

const 图片预览列表 = computed(() =>
  (moment.value?.images ?? []).map((image) => getMomentImageUrl(image.preview_url || image.url)),
)

async function loadMoment(id: string) {
  if (!id) {
    moment.value = null
    loadErrorStatus.value = null
    return
  }

  loading.value = true
  moment.value = null
  loadErrorStatus.value = null

  try {
    const data = await 根据ID获取公开动态(id)
    moment.value = data

    if (typeof navigator === 'undefined' || !navigator.webdriver) {
      try {
        const viewResult = await 记录动态浏览(id)
        if (typeof viewResult?.view_count === 'number') {
          moment.value = {
            ...data,
            view_count: viewResult.view_count,
          }
        }
      } catch {
        // 浏览量记录失败时仍展示动态。
      }
    }
  } catch (error) {
    if (axios.isAxiosError(error)) {
      loadErrorStatus.value = error.response?.status ?? null
    } else {
      loadErrorStatus.value = 500
    }
  } finally {
    loading.value = false
  }
}

async function handleLike() {
  if (!moment.value || likeLoading.value) return

  likeLoading.value = true
  try {
    const result = moment.value.liked
      ? await 取消点赞动态(moment.value.id)
      : await 点赞动态(moment.value.id)
    moment.value = {
      ...moment.value,
      like_count: result.like_count,
      liked: result.liked,
    }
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

function formatDateTime(date: string | null) {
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

function getEditedTooltip(publishedAt: string | null, lastEditedAt: string) {
  if (!publishedAt) return ''
  if (new Date(lastEditedAt).getTime() <= new Date(publishedAt).getTime()) return ''
  return `编辑于 ${formatDateTime(lastEditedAt)}`
}

function getMomentImageUrl(url: string) {
  return 解析管理文件URL地址(url)
}

function showLoginModal() {
  void router.replace({ query: { ...route.query, login: '1' } })
}

watch(
  () => props.momentId,
  (id) => {
    void loadMoment(id)
  },
  { immediate: true },
)
</script>

<template>
  <div class="moment-reader">
    <ElSkeleton :loading="loading" animated>
      <template v-if="moment">
        <article class="moment-detail-card">
          <header class="moment-detail-header">
            <UniversalAvatar
              :src="默认头像地址"
              :text="站点作者名"
              :size="48"
              :alt="`${站点作者名}的头像`"
              class="moment-avatar"
            />
            <div class="moment-author-meta">
              <div class="moment-author-row">
                <strong>{{ 站点作者名 }}</strong>
                <span v-if="moment.pinned" class="moment-badge moment-badge--pinned">
                  <Icon icon="material-symbols:keep-rounded" />
                  置顶
                </span>
                <span v-if="moment.visibility === 'login_required'" class="moment-badge">
                  <Icon icon="material-symbols:lock-outline" />
                  仅登录可见
                </span>
              </div>
              <div class="moment-meta-row">
                <time
                  :datetime="moment.published_at || undefined"
                  :title="getEditedTooltip(moment.published_at, moment.last_edited_at) || undefined"
                >
                  {{ formatDateTime(moment.published_at) }}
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
            v-if="moment.images.length > 0"
            class="moment-gallery"
            :data-count="Math.min(moment.images.length, 6)"
          >
            <button
              v-for="(image, index) in moment.images.slice(0, 6)"
              :key="image.id"
              type="button"
              class="moment-gallery-item"
              :aria-label="`查看第 ${index + 1} 张图片：${image.original_name}`"
              :title="image.original_name"
              @click="图片预览索引 = index"
            >
              <img
                :src="getMomentImageUrl(image.thumbnail_url || image.preview_url || image.url)"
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
              class="moment-like-btn"
              :class="{ 'is-liked': moment.liked }"
              :disabled="likeLoading"
              :aria-label="moment.liked ? '取消点赞' : '点赞'"
              :title="moment.liked ? '取消点赞' : '点赞'"
              @click="handleLike"
            >
              <Icon :icon="moment.liked ? 'material-symbols:favorite-rounded' : 'material-symbols:favorite-outline-rounded'" />
              <span>{{ moment.like_count }}</span>
            </button>
            <span class="moment-stat" title="浏览量">
              <Icon icon="material-symbols:visibility-outline-rounded" />
              <span>{{ moment.view_count }}</span>
            </span>
          </footer>
        </article>

        <CommentsPanel
          :path="commentsPath"
          target-title="动态"
          :visibility="settings.commentVisibility"
        />

        <ElImageViewer
          v-if="图片预览索引 !== null"
          :url-list="图片预览列表"
          :initial-index="图片预览索引"
          teleported
          @close="图片预览索引 = null"
        />
      </template>

      <ElEmpty v-else-if="!loading && loadErrorStatus === 401" description="该动态需要登录后查看">
        <ElButton type="primary" @click="showLoginModal">立即登录</ElButton>
      </ElEmpty>
      <ElEmpty v-else-if="!loading" description="动态不存在" />
    </ElSkeleton>
  </div>
</template>

<style scoped>
.moment-reader {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.moment-detail-card {
  padding: 1.25rem 1.5rem 1rem;
  border-radius: var(--radius-large);
  background: var(--card-bg-transparent);
  border: 1px solid rgba(255, 255, 255, 0.45);
  backdrop-filter: blur(18px);
  box-shadow: 0 12px 28px rgba(148, 163, 184, 0.14);
}

.dark .moment-detail-card {
  border-color: rgba(148, 163, 184, 0.16);
  box-shadow: 0 12px 28px rgba(2, 6, 23, 0.28);
}

.moment-detail-header {
  display: flex;
  align-items: center;
  gap: 12px;
  min-width: 0;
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

.moment-avatar {
  flex: 0 0 auto;
}

.moment-author-meta {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.moment-author-row {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}

.moment-author-row strong {
  color: var(--text-primary);
  font-size: 0.95rem;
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
}

.moment-badge svg {
  font-size: 0.8rem;
}

.moment-meta-row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 4px 10px;
  color: var(--text-tertiary);
  font-size: 0.78rem;
}

.moment-location {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  min-width: 0;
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

.moment-content {
  margin: 1rem 0 0 3.75rem;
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
}

.moment-like-btn {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  min-height: 2rem;
  padding: 4px 9px;
  border: 0;
  border-radius: 8px;
  background: transparent;
  color: var(--text-tertiary);
  font-size: 0.8125rem;
  cursor: pointer;
  transition: background-color 0.2s, color 0.2s;
}

.moment-like-btn:hover {
  background: var(--btn-plain-bg-hover);
  color: var(--primary);
}

.moment-like-btn.is-liked {
  color: var(--el-color-danger, #f56c6c);
}

.moment-like-btn svg,
.moment-stat svg {
  font-size: 1.1rem;
}

.moment-stat {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 4px 6px;
  color: var(--text-tertiary);
  font-size: 0.8125rem;
}

@media (max-width: 576px) {
  .moment-detail-card {
    padding: 1rem;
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
