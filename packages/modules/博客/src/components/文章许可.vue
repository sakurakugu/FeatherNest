<script setup lang="ts">
import { Icon } from '@iconify/vue'
import { computed } from 'vue'
import { 解析文章署名链接 } from '@feathernest/module-articles'

const props = defineProps<{
  title: string
  author?: string
  authorHref?: string | null
  sourceUrl?: string | null
  pubDate: string | null | undefined
  url?: string
}>()

const sourceLink = computed(() => 解析文章署名链接(props.sourceUrl))
const 是转载 = computed(() => Boolean(sourceLink.value.text))

function formatDate(date: string | null | undefined) {
  if (!date) return ''
  return new Date(date).toISOString().slice(0, 10)
}
</script>

<template>
  <div class="article-license">
    <div class="license-title">{{ title }}</div>
    <a v-if="url" :href="url" target="_blank" class="license-url">{{ url }}</a>
    <div class="license-flex">
      <div>
        <div class="license-label">作者</div>
        <a
          v-if="authorHref"
          :href="authorHref"
          target="_blank"
          rel="noopener noreferrer nofollow"
          class="license-value license-author-link"
          >{{ author || 'Sakurakugu' }}</a
        >
        <div v-else class="license-value">{{ author || 'Sakurakugu' }}</div>
      </div>
      <div>
        <div class="license-label">发布于</div>
        <div class="license-value">{{ formatDate(pubDate) }}</div>
      </div>
      <div v-if="是转载">
        <div class="license-label">转载于</div>
        <a
          v-if="sourceLink.href"
          :href="sourceLink.href"
          target="_blank"
          rel="noopener noreferrer nofollow"
          class="license-link license-source-link"
          :title="sourceLink.text"
          >{{ sourceLink.text }}</a
        >
        <span v-else class="license-value">{{ sourceLink.text }}</span>
      </div>
      <div v-else>
        <div class="license-label">许可协议</div>
        <a
          href="https://creativecommons.org/licenses/by-nc-sa/4.0/"
          target="_blank"
          class="license-link"
        >CC BY-NC-SA 4.0</a>
      </div>
    </div>
    <Icon v-if="!是转载" icon="fa6-brands:creative-commons" class="license-bg-icon" />
    <svg
      v-else
      class="license-bg-icon license-bg-icon--reprint"
      viewBox="0 0 1024 1024"
      aria-hidden="true"
      focusable="false"
    >
      <path
        d="M567.213726 836.857143a35.805714 35.805714 0 0 0 10.097143 30.228571l0.309714 0.248a36.548571 36.548571 0 0 0 26.328 11.274286c11.460571 0 21.248-5.573714 28-13.690286l364.626286-398.077714a36.115429 36.115429 0 0 0 10.531428-27.876571c0.674286-10.376-3.165714-20.537143-10.531428-27.876572L629.904011 10.779429c-14.609143-14.372571-38.045714-14.372571-52.654857 0a35.929143 35.929143 0 0 0-10.035428 30.230857v215.579428C262.802297 256.589714 16.000011 502.274286 16.000011 805.446857A544.522286 544.522286 0 0 0 61.717726 1024C105.206869 795.412571 324.377154 621.772571 566.594297 621.772571l0.619429 215.083429z"
        fill="currentColor"
      />
    </svg>
  </div>
</template>

<style scoped>
.article-license {
  position: relative;
  overflow: hidden;
  border-radius: var(--radius-large);
  background: var(--card-bg-transparent);
  border: 1px solid rgba(255, 255, 255, 0.45);
  backdrop-filter: blur(18px);
  box-shadow: 0 12px 28px rgba(148, 163, 184, 0.14);
  background-color: rgba(255, 255, 255, var(--overlay-card-opacity)) !important;
  padding: 1.25rem 1.5rem;
  margin: 0;
  transition: transform var(--transition-base), box-shadow var(--transition-base), background-color var(--transition-base), border-color var(--transition-base);
}

.dark .article-license {
  border-color: rgba(148, 163, 184, 0.16);
  box-shadow: 0 12px 28px rgba(2, 6, 23, 0.28);
  background-color: rgba(15, 23, 42, var(--overlay-card-opacity)) !important;
}

.license-title {
  font-weight: 700;
  color: rgba(0, 0, 0, 0.75);
  margin-bottom: 0.25rem;
  position: relative;
  z-index: 1;
}

.dark .license-title {
  color: rgba(255, 255, 255, 0.75);
}

.license-url {
  display: block;
  font-size: 0.875rem;
  font-weight: 500;
  color: var(--el-color-primary);
  text-decoration: none;
  margin-bottom: 0.5rem;
  position: relative;
  z-index: 1;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.license-url:hover {
  text-decoration: underline;
}

.license-flex {
  display: flex;
  flex-wrap: wrap;
  gap: 1.5rem;
  position: relative;
  z-index: 1;
}

.license-label {
  font-size: 0.875rem;
  color: rgba(0, 0, 0, 0.3);
  margin-bottom: 0.125rem;
}

.dark .license-label {
  color: rgba(255, 255, 255, 0.3);
}

.license-value {
  font-size: 0.875rem;
  color: rgba(0, 0, 0, 0.75);
  font-weight: 500;
  line-clamp: 2;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  display: -webkit-box;
  overflow: hidden;
}

.dark .license-value {
  color: rgba(255, 255, 255, 0.75);
}

.license-link {
  font-size: 0.875rem;
  color: var(--el-color-primary);
  font-weight: 500;
  text-decoration: none;
  line-clamp: 2;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  display: -webkit-box;
  overflow: hidden;
}

.license-link:hover {
  text-decoration: underline;
}

.article-license .license-author-link {
  color: var(--el-color-primary);
  text-decoration: none;
}

.article-license .license-author-link:hover {
  text-decoration: underline;
}

.article-license .license-source-link {
  display: block;
  max-width: min(26rem, calc(100vw - 6rem));
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.license-bg-icon {
  position: absolute;
  right: 1.5rem;
  top: 50%;
  transform: translateY(-50%);
  font-size: 15rem;
  color: rgba(0, 0, 0, 0.05);
  opacity: 1;
  pointer-events: none;
  z-index: 0;
}

.license-bg-icon--reprint {
  width: 14rem;
  height: 14rem;
}

.dark .license-bg-icon {
  color: rgba(255, 255, 255, 0.05);
}
</style>
