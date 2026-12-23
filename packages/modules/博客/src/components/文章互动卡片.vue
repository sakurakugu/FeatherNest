<script setup lang="ts">
import type { ArticleRecord } from '@feathernest/module-articles'
import { Icon } from '@iconify/vue'
import { ElButton } from 'element-plus'
import { 使用赞赏存储 } from '../sponsor/store'
import SharePoster from './分享海报.vue'

const 赞赏 = 使用赞赏存储()
void 赞赏.ensureSponsorLoaded()

defineProps<{
  article: ArticleRecord
  authorName: string
  articleCoverImage: string | null
  articleUrl: string
  siteTitle: string
  articleLiking: boolean
}>()

const emit = defineEmits<{
  like: []
  sponsor: []
}>()
</script>

<template>
  <div class="post-action-card">
    <div class="action-main">
      <span class="action-icon" aria-hidden="true">
        <Icon icon="material-symbols:volunteer-activism-outline-rounded" />
      </span>
      <div class="action-text">
        <div class="action-title">喜欢这篇文章就支持一下吧</div>
        <div class="action-desc">分享给朋友，或请作者喝杯咖啡</div>
      </div>
    </div>

    <div class="action-buttons">
      <SharePoster
        :title="article.title"
        :author="authorName"
        :description="article.excerpt || ''"
        :pub-date="article.published_at || article.created_at"
        :cover-image="articleCoverImage"
        :url="articleUrl"
        :site-title="siteTitle"
        avatar="/头像.avif"
      />
      <ElButton
        v-if="赞赏.data.show_button_in_post"
        size="small"
        class="sponsor-btn"
        aria-label="赞助支持"
        title="赞助支持"
        @click="emit('sponsor')"
      >
        <Icon icon="material-symbols:local-cafe-outline-rounded" class="action-btn-icon" />
      </ElButton>
      <div v-if="article.status !== 'private'" class="like-group">
        <ElButton
          size="small"
          class="like-btn"
          :class="{ 'is-liked': article.liked }"
          :loading="articleLiking"
          :aria-label="article.liked ? '取消点赞' : '点赞文章'"
          :title="article.liked ? '取消点赞' : '点赞文章'"
          @click="emit('like')"
        >
          <Icon
            :icon="article.liked ? 'material-symbols:favorite-rounded' : 'material-symbols:favorite-outline-rounded'"
            class="action-btn-icon"
          />
        </ElButton>
        <span class="like-count" :title="`${article.like_count} 人喜欢`">{{ article.like_count }}</span>
      </div>
    </div>
  </div>
</template>

<style scoped>
.post-action-card {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 1rem;
  padding: 1.25rem 1.5rem;
  border-radius: 0.75rem;
  background: rgba(0, 0, 0, 0.03);
}

.dark .post-action-card {
  background: rgba(255, 255, 255, 0.06);
}

.action-main {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  min-width: 0;
}

.action-icon {
  flex-shrink: 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 3rem;
  height: 3rem;
  border-radius: 0.5rem;
  background: var(--el-color-primary);
  color: #fff;
  font-size: 1.5rem;
}

.action-text {
  min-width: 0;
}

.action-title {
  font-size: 1rem;
  font-weight: 600;
  line-height: 1.5;
  color: rgba(0, 0, 0, 0.75);
}

.dark .action-title {
  color: rgba(255, 255, 255, 0.8);
}

.action-desc {
  font-size: 0.875rem;
  line-height: 1.5;
  color: var(--text-secondary);
}

.action-buttons {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  flex-wrap: wrap;
}

.action-buttons :deep(.share-poster-btn) {
  width: 2.5rem;
  height: 2.5rem;
  border-radius: 0.5rem;
}

.action-buttons :deep(.share-poster-btn-icon) {
  font-size: 1.5rem;
}

.action-buttons :deep(.el-button) {
  margin-left: 0;
}

.sponsor-btn,
.like-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 2.5rem;
  height: 2.5rem;
  padding: 0;
  border: none;
  border-radius: 0.5rem;
  color: var(--el-color-primary);
  background: rgba(var(--el-color-primary-rgb), 0.1);
  transition: color var(--transition-base) ease, background-color var(--transition-base) ease, transform var(--transition-base) ease;
}

.like-group {
  display: inline-flex;
  align-items: center;
  gap: 0.75rem;
}

.like-count {
  min-width: 0.75rem;
  font-size: 0.9375rem;
  font-weight: 600;
  line-height: 1;
  color: var(--el-color-primary);
  user-select: none;
}

.dark .like-count {
  color: rgba(255, 255, 255, 0.92);
}

.sponsor-btn:hover,
.like-btn:hover {
  color: var(--el-color-primary);
  background: rgba(var(--el-color-primary-rgb), 0.16);
}

.dark .sponsor-btn,
.dark .like-btn {
  color: rgba(255, 255, 255, 0.92);
  background: rgba(var(--el-color-primary-rgb), 0.16);
}

.dark .sponsor-btn:hover,
.dark .like-btn:hover {
  color: #fff;
  background: rgba(var(--el-color-primary-rgb), 0.22);
}

.action-btn-icon {
  font-size: 1.5rem;
  line-height: 1;
}

@media (max-width: 576px) {
  .post-action-card {
    padding: 1rem 1.25rem;
  }
}
</style>
