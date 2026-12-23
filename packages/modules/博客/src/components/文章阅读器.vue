<script setup lang="ts">
import { computed } from 'vue'
import { 解析文章署名链接 } from '@feathernest/module-articles'
import { 使用设置存储 } from '@feathernest/domain/system'
import { ElButton, ElEmpty, ElSkeleton } from 'element-plus'
import ArticleReaderContentSection from './阅读器内容区.vue'
import ArticleReaderFooterSection from './阅读器页脚.vue'
import ArticleActionCard from './文章互动卡片.vue'
import ArticleLicense from './文章许可.vue'
import { 站点作者名 } from '../constants/siteProfile'
import ArticleReaderHeaderSection from './阅读器标题区.vue'
import SeriesNav from './系列导航.vue'
import CommentsPanel from './评论面板.vue'
import { 使用文章阅读器 } from '../composables/使用文章阅读器'

const props = defineProps<{
  slug: string
}>()

const settings = 使用设置存储()

const emit = defineEmits<{
  back: []
  tagClick: [name: string]
  'update:toc': [items: TocItem[]]
}>()

interface TocItem {
  id: string
  text: string
  level: number
}

const {
  articleStore,
  articleAccessDenied,
  articleViewMode,
  prevArticle,
  nextArticle,
  relatedArticles,
  randomArticles,
  wikiLinkArticles,
  seriesNav,
  articleLiking,
  readingTimeInfo,
  articleViewModeOptions,
  siteTitle,
  articleUrl,
  articleCoverImage,
  articleCommentsPath,
  syncArticleToc,
  handleArticleNav,
  handleRelatedClick,
  handleLikeArticle,
  goSponsor,
  showLoginModal,
} = 使用文章阅读器({
  slug: () => props.slug,
  onTocUpdate: (items) => emit('update:toc', items),
})

const currentAuthorLink = computed(() => 解析文章署名链接(articleStore.current?.author_name))
</script>

<template>
  <div class="article-reader">
    <ElSkeleton :loading="articleStore.loading" animated>
      <template v-if="articleStore.current">
        <article
          class="post-container"
          itemscope
          itemtype="https://schema.org/BlogPosting"
        >
          <ArticleReaderHeaderSection
            :article="articleStore.current"
            :reading-time-info="readingTimeInfo"
            :article-view-mode="articleViewMode"
            :article-view-mode-options="articleViewModeOptions"
            @tag-click="emit('tagClick', $event)"
            @update:article-view-mode="articleViewMode = $event"
          />

          <SeriesNav
            v-if="seriesNav"
            :series-name="seriesNav.seriesName"
            :posts="seriesNav.posts"
            :current-slug="articleStore.current.slug"
            @article-click="handleArticleNav"
          />

          <ArticleReaderContentSection
            :title="articleStore.current.title"
            :content="articleStore.current.content"
            :article-view-mode="articleViewMode"
            :wiki-link-articles="wikiLinkArticles"
            @rendered="syncArticleToc"
          />

          <ArticleActionCard
            :article="articleStore.current"
            :author-name="currentAuthorLink.text || 站点作者名"
            :article-cover-image="articleCoverImage"
            :article-url="articleUrl"
            :site-title="siteTitle"
            :article-liking="articleLiking"
            @like="handleLikeArticle"
            @sponsor="goSponsor"
          />

          <ArticleLicense
            :title="articleStore.current.title"
            :author="currentAuthorLink.text || 站点作者名"
            :author-href="currentAuthorLink.href"
            :source-url="articleStore.current.source_url"
            :url="articleUrl"
            :pub-date="articleStore.current.published_at || articleStore.current.created_at"
          />
        </article>

        <ArticleReaderFooterSection
          :prev-article="prevArticle"
          :next-article="nextArticle"
          :related-articles="relatedArticles"
          :random-articles="randomArticles"
          @navigate="handleArticleNav"
          @article-click="handleRelatedClick"
        />

        <CommentsPanel
          :path="articleCommentsPath"
          :target-title="articleStore.current.title"
          :visibility="settings.commentVisibility"
        />
      </template>

      <ElEmpty v-else-if="!articleStore.loading && articleAccessDenied" description="该文章需要登录后查看">
        <ElButton type="primary" @click="showLoginModal">立即登录</ElButton>
      </ElEmpty>
      <ElEmpty v-else-if="!articleStore.loading" description="文章不存在" />
    </ElSkeleton>
  </div>
</template>

<style scoped>
.article-reader {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.post-container {
  display: flex;
  flex-direction: column;
  gap: 1rem;
  padding: 1.5rem 1.5rem 1.25rem;
  border-radius: var(--radius-large);
  background: var(--card-bg-transparent);
  border: 1px solid rgba(255, 255, 255, 0.45);
  backdrop-filter: blur(18px);
  box-shadow: 0 12px 28px rgba(148, 163, 184, 0.14);
  background-color: rgba(255, 255, 255, var(--overlay-card-opacity)) !important;
  transition: transform var(--transition-base), box-shadow var(--transition-base), background-color var(--transition-base), border-color var(--transition-base);
}

@media (min-width: 768px) {
  .post-container {
    padding: 1.5rem 2.25rem 1.5rem;
  }
}

.dark .post-container {
  border-color: rgba(148, 163, 184, 0.16);
  box-shadow: 0 12px 28px rgba(2, 6, 23, 0.28);
  background-color: rgba(15, 23, 42, var(--overlay-card-opacity)) !important;
}
</style>
