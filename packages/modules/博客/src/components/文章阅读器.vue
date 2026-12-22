<script setup lang="ts">
import { computed } from 'vue'
import { 解析文章署名链接 } from '@feathernest/module-articles'
import { 使用设置存储 } from '@feathernest/domain/system'
import { ElButton, ElEmpty, ElSkeleton } from 'element-plus'
import ArticleReaderContentSection from './阅读器内容区.vue'
import ArticleReaderFooterSection from './阅读器页脚.vue'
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
        <div class="post-container">
          <ArticleReaderHeaderSection
            :article="articleStore.current"
            :reading-time-info="readingTimeInfo"
            :article-view-mode="articleViewMode"
            :article-view-mode-options="articleViewModeOptions"
            :article-cover-image="articleCoverImage"
            :article-url="articleUrl"
            :site-title="siteTitle"
            :article-liking="articleLiking"
            @tag-click="emit('tagClick', $event)"
            @like="handleLikeArticle"
            @sponsor="goSponsor"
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

          <ArticleReaderFooterSection
            :title="articleStore.current.title"
            :author="currentAuthorLink.text || 站点作者名"
            :author-href="currentAuthorLink.href"
            :source-url="articleStore.current.source_url"
            :article-url="articleUrl"
            :pub-date="articleStore.current.published_at || articleStore.current.created_at"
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
        </div>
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
}
</style>
