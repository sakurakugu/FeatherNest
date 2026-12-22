<script setup lang="ts">
import { defineAsyncComponent, nextTick, ref } from 'vue'
import MarkdownRenderer from '@feathernest/module-articles/components/Markdown渲染器.vue'
import type { RenderedArticleMarkdown } from '@feathernest/module-articles/markdown'
import type { ArticleMetaRecord } from '@feathernest/module-articles'
import { 使用文章音频 } from '../composables/使用文章音频'

const props = defineProps<{
  title: string
  content: string
  articleViewMode: 'markdown' | 'mindmap'
  wikiLinkArticles?: ArticleMetaRecord[]
}>()

const emit = defineEmits<{
  rendered: [result: RenderedArticleMarkdown]
}>()

const contentRef = ref<HTMLElement | null>(null)
const { 扫描文章音频, 处理文章音频点击 } = 使用文章音频(() => props.title)
const MarkdownMindmap = defineAsyncComponent(() => import('@feathernest/module-articles/components/Markdown思维导图.vue'))

async function 处理Markdown渲染(result: RenderedArticleMarkdown) {
  emit('rendered', result)
  await nextTick()
  if (contentRef.value) {
    扫描文章音频(contentRef.value)
  }
}
</script>

<template>
  <div ref="contentRef" class="post-content-wrap" @click="处理文章音频点击">
    <MarkdownRenderer
      v-if="articleViewMode === 'markdown'"
      class="article-markdown-preview"
      :content="content"
      :wiki-link-articles="wikiLinkArticles"
      @rendered="处理Markdown渲染"
    />
    <MarkdownMindmap
      v-else
      class="article-mindmap"
      :content="content"
      :title="title"
      :height="640"
    />
  </div>
</template>

<style scoped>
.post-content-wrap {
  padding: 1.25rem;
  border-radius: var(--radius-large);
  background: var(--card-bg-transparent);
  border: 1px solid rgba(255, 255, 255, 0.45);
  backdrop-filter: blur(18px);
  box-shadow: 0 12px 28px rgba(148, 163, 184, 0.14);
  background-color: rgba(255, 255, 255, var(--overlay-card-opacity)) !important;
  transition: transform var(--transition-base), box-shadow var(--transition-base), background-color var(--transition-base), border-color var(--transition-base);
}

.dark .post-content-wrap {
  border-color: rgba(148, 163, 184, 0.16);
  box-shadow: 0 12px 28px rgba(2, 6, 23, 0.28);
  background-color: rgba(15, 23, 42, var(--overlay-card-opacity)) !important;
}

.article-markdown-preview {
  width: 100%;
}

.article-markdown-preview h2,
.article-markdown-preview h3 {
  scroll-margin-top: 80px;
}

.article-mindmap {
  width: 100%;
  min-height: 640px;
}

/* 文章内音频链接：保留原链接跳转，仅在链接前增加一个独立的播放按钮。 */
/* 只让播放圆钮参与行内排版，链接文字保持与普通链接相同的基线，避免整段下移。 */
.post-content-wrap :deep(.article-audio-link) {
  display: inline;
  vertical-align: baseline;
}

.post-content-wrap :deep(.article-audio-button) {
  box-sizing: border-box;
  display: inline-grid;
  flex: 0 0 auto;
  place-items: center;
  width: 1.55em;
  height: 1.55em;
  margin: 0 0.32em 0 0;
  padding: 0;
  /* 圆钮底边与链接下划线对齐，文字仍保持普通链接基线。 */
  vertical-align: baseline;
  border: 1px solid color-mix(in srgb, var(--primary) 28%, transparent);
  border-radius: 50%;
  color: var(--primary);
  background: color-mix(in srgb, var(--primary) 9%, transparent);
  box-shadow: 0 1px 2px rgba(15, 23, 42, 0.04);
  font: inherit;
  line-height: 0;
  cursor: pointer;
  transition:
    transform 0.18s ease,
    color 0.18s ease,
    background-color 0.18s ease,
    border-color 0.18s ease,
    box-shadow 0.18s ease;
}

.post-content-wrap :deep(.article-audio-button:hover) {
  border-color: var(--primary);
  color: #ffffff;
  background: var(--primary);
  box-shadow: 0 4px 12px color-mix(in srgb, var(--primary) 26%, transparent);
  transform: translateY(-1px);
}

.post-content-wrap :deep(.article-audio-button:active) {
  transform: scale(0.94);
}

.post-content-wrap :deep(.article-audio-button:focus-visible) {
  outline: 2px solid color-mix(in srgb, var(--primary) 48%, transparent);
  outline-offset: 2px;
}

.post-content-wrap :deep(.article-audio-button.is-current:not(.is-playing)) {
  border-color: var(--primary);
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--primary) 14%, transparent);
}

.post-content-wrap :deep(.article-audio-button.is-playing) {
  border-color: var(--primary);
  color: #ffffff;
  background: var(--primary);
  box-shadow: 0 4px 12px color-mix(in srgb, var(--primary) 30%, transparent);
}

/* 从音乐播放器点击曲目标题跳转后，短暂高亮正文中对应的音频。 */
.post-content-wrap :deep(.article-audio-link--located .article-audio-button) {
  animation: article-audio-located-pulse 1.2s ease-out;
}

@keyframes article-audio-located-pulse {
  0% {
    box-shadow: 0 0 0 0 color-mix(in srgb, var(--primary) 45%, transparent);
  }
  70% {
    box-shadow: 0 0 0 7px transparent;
  }
  100% {
    box-shadow: 0 0 0 0 transparent;
  }
}

@media (prefers-reduced-motion: reduce) {
  .post-content-wrap :deep(.article-audio-link--located .article-audio-button) {
    animation: none;
  }
}

.post-content-wrap :deep(.article-audio-icon) {
  display: block;
  width: 0.98em;
  height: 0.98em;
  pointer-events: none;
}

.post-content-wrap :deep(.article-audio-icon--pause) {
  display: none;
}

.post-content-wrap :deep(.article-audio-button.is-playing .article-audio-icon--play) {
  display: none;
}

.post-content-wrap :deep(.article-audio-button.is-playing .article-audio-icon--pause) {
  display: block;
}
</style>
