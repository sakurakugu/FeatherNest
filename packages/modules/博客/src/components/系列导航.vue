<script setup lang="ts">
import { Icon } from '@iconify/vue'
import { ref } from 'vue'
import type { ArticleMetaRecord } from '@feathernest/module-articles'

defineProps<{
  seriesName: string
  posts: ArticleMetaRecord[]
  currentSlug: string
}>()

const emit = defineEmits<{
  articleClick: [slug: string]
}>()

const expanded = ref(false)
</script>

<template>
  <div v-if="posts.length > 0" class="series-nav" :class="{ 'is-expanded': expanded }">
    <button
      type="button"
      class="series-nav-toggle"
      :aria-expanded="expanded"
      @click="expanded = !expanded"
    >
      <Icon icon="material-symbols:format-list-bulleted-rounded" class="series-nav-icon" aria-hidden="true" />
      <span class="series-nav-title">所属系列：{{ seriesName }}</span>
      <span class="series-nav-count">{{ posts.length }}</span>
      <Icon
        icon="material-symbols:keyboard-arrow-down-rounded"
        class="series-nav-arrow"
        :class="{ 'is-rotated': expanded }"
        aria-hidden="true"
      />
    </button>

    <div class="series-nav-panel" :class="{ 'is-open': expanded }">
      <div class="series-nav-inner">
        <ol class="series-list">
          <li v-for="(post, idx) in posts" :key="post.id" class="series-row">
            <div v-if="post.slug === currentSlug" class="series-item is-current" aria-current="page">
              <span class="series-index">{{ idx + 1 }}</span>
              <span class="series-item-title">{{ post.title }}</span>
              <span class="series-current-badge">本文</span>
            </div>
            <button
              v-else
              type="button"
              class="series-item"
              :title="`第 ${idx + 1} 篇`"
              :aria-label="`第 ${idx + 1} 篇：${post.title}`"
              @click="emit('articleClick', post.slug)"
            >
              <span class="series-index">{{ idx + 1 }}</span>
              <span class="series-item-title">{{ post.title }}</span>
              <Icon
                icon="material-symbols:chevron-right-rounded"
                class="series-item-arrow"
                aria-hidden="true"
              />
            </button>
          </li>
        </ol>
      </div>
    </div>
  </div>
</template>

<style scoped>
.series-nav {
  border: 1px solid color-mix(in srgb, var(--primary) 25%, transparent);
  border-radius: var(--radius-large);
  background: var(--card-bg-transparent);
  backdrop-filter: blur(18px);
  box-shadow: 0 12px 28px rgba(148, 163, 184, 0.12);
  overflow: hidden;
  transition: border-radius 0.2s ease, box-shadow 0.2s ease;
}

.dark .series-nav {
  box-shadow: 0 12px 28px rgba(2, 6, 23, 0.26);
}

.series-nav-toggle {
  display: flex;
  width: 100%;
  align-items: center;
  gap: 0.5rem;
  padding: 0.5rem 0.75rem;
  border: none;
  border-radius: var(--radius-large);
  background: var(--btn-regular-bg);
  color: var(--text-primary);
  cursor: pointer;
  text-align: left;
  transition: background-color 0.2s ease, border-radius 0.2s ease;
}

.series-nav.is-expanded .series-nav-toggle {
  border-bottom-left-radius: 0;
  border-bottom-right-radius: 0;
}

.series-nav-toggle:hover {
  background: var(--btn-regular-bg-hover);
}

.series-nav-icon {
  flex-shrink: 0;
  font-size: 1.15rem;
  color: var(--primary);
}

.series-nav-title {
  flex: 1;
  min-width: 0;
  font-size: 1rem;
  font-weight: 700;
  color: var(--text-primary);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  transition: color 0.2s ease;
}

.series-nav-toggle:hover .series-nav-title {
  color: var(--primary);
}

.series-nav-count {
  flex-shrink: 0;
  font-size: 0.75rem;
  padding: 0.125rem 0.5rem;
  border-radius: 999px;
  background: var(--card-bg);
  color: var(--btn-content);
}

.series-nav-arrow {
  flex-shrink: 0;
  font-size: 1.25rem;
  color: var(--primary);
  transition: transform 0.3s ease;
}

.series-nav-arrow.is-rotated {
  transform: rotate(180deg);
}

.series-nav-panel {
  display: grid;
  grid-template-rows: 0fr;
  opacity: 0;
  transition: grid-template-rows 0.3s ease, opacity 0.3s ease;
}

.series-nav-panel.is-open {
  grid-template-rows: 1fr;
  opacity: 1;
}

.series-nav-inner {
  min-height: 0;
  overflow: hidden;
}

.series-list {
  list-style: none;
  margin: 0;
  padding: 0.25rem 0.75rem 0.75rem;
}

.series-row + .series-row {
  border-top: 1px dashed var(--line-divider);
}

.series-item {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  width: 100%;
  padding: 0.5rem 0.75rem;
  margin: 0 -0.75rem;
  border: none;
  border-radius: 0.5rem;
  background: transparent;
  color: var(--text-primary);
  text-align: left;
  cursor: pointer;
  transition: background-color 0.2s ease, transform 0.12s ease, color 0.2s ease;
}

button.series-item:hover {
  background: rgba(0, 0, 0, 0.05);
}

.dark button.series-item:hover {
  background: rgba(255, 255, 255, 0.05);
}

button.series-item:active {
  transform: scale(0.98);
}

.series-item.is-current {
  cursor: default;
}

.series-index {
  flex-shrink: 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 1.5rem;
  height: 1.5rem;
  border-radius: 0.375rem;
  background: var(--btn-regular-bg);
  color: var(--primary);
  font-size: 0.8125rem;
  font-weight: 700;
}

.series-item-title {
  flex: 1;
  min-width: 0;
  font-size: 0.875rem;
  font-weight: 700;
  color: var(--text-secondary);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  transition: color 0.2s ease;
}

.series-item:hover .series-item-title {
  color: var(--primary);
}

.series-item.is-current .series-item-title {
  color: var(--text-primary);
}

.series-item-arrow {
  flex-shrink: 0;
  font-size: 1.25rem;
  color: var(--text-tertiary);
  opacity: 0.5;
  transition: color 0.2s ease, transform 0.2s ease, opacity 0.2s ease;
}

.series-item:hover .series-item-arrow {
  color: var(--primary);
  opacity: 1;
  transform: translateX(2px);
}

.series-current-badge {
  flex-shrink: 0;
  font-size: 0.75rem;
  padding: 0.125rem 0.375rem;
  border-radius: 0.25rem;
  background: var(--btn-regular-bg);
  color: var(--primary);
}
</style>
