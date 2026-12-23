<script setup lang="ts">
import type { ArticleMetaRecord, ArticleNavigationRecord } from '@feathernest/module-articles'
import ArticleNav from './文章导航.vue'
import ArticleRelated from './相关文章.vue'

defineProps<{
  prevArticle: ArticleNavigationRecord | null
  nextArticle: ArticleNavigationRecord | null
  relatedArticles: ArticleMetaRecord[]
  randomArticles: ArticleMetaRecord[]
}>()

const emit = defineEmits<{
  navigate: [slug: string]
  articleClick: [slug: string]
}>()
</script>

<template>
  <div class="article-footer-section">
    <ArticleNav
      :prev="prevArticle"
      :next="nextArticle"
      @nav-click="emit('navigate', $event)"
    />

    <ArticleRelated
      :related-articles="relatedArticles"
      :random-articles="randomArticles"
      @article-click="emit('articleClick', $event)"
    />
  </div>
</template>

<style scoped>
.article-footer-section {
  display: flex;
  flex-direction: column;
  gap: 1rem;
}
</style>
