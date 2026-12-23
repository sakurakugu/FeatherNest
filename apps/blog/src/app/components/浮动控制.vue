<script setup lang="ts">
/* global HTMLElement, MouseEvent, Node */
import { Icon } from '@iconify/vue'
import { computed, defineAsyncComponent, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { storeToRefs } from 'pinia'
import { 使用博客外观存储 } from '@feathernest/module-blog/store'
import { 使用音乐播放器 } from '@feathernest/module-music'
import { 使用浮动文章目录存储 } from '../stores/浮动文章目录'
import { 使用视口 } from '../../shared/composables/使用视口'

const BlogTocPanel = defineAsyncComponent(() =>
  import('@feathernest/module-blog/widgets').then((module) => module.BlogTocPanel),
)
const MusicPlayerWidget = defineAsyncComponent(() =>
  import('@feathernest/module-music').then((module) => module.MusicPlayerWidget),
)

const route = useRoute()
const router = useRouter()
const { width, isMobileViewport } = 使用视口()
const { toc: 文章目录 } = storeToRefs(使用浮动文章目录存储())
const { state: 音乐播放器状态 } = 使用音乐播放器()
const 博客外观 = 使用博客外观存储()

const showBackToTop = ref(false)
const showTocPanel = ref(false)
const showMusicPanel = ref(false)
const floatingRootRef = ref<HTMLElement | null>(null)
const tocPanelRef = ref<{ refresh: () => void } | null>(null)

const 显示音乐按钮 = computed(() => width.value < 768 && 音乐播放器状态.value.playlist.length > 0)
// 宽屏右侧栏已经展示文章目录，仅在窄屏时由悬浮栏提供目录入口。
const 显示目录按钮 = computed(() => width.value < 1280 && 文章目录.value.length > 0)
const 存在展开面板 = computed(() => showTocPanel.value || showMusicPanel.value)
const 浮层样式 = computed(() => ({
  '--overlay-card-opacity': String(博客外观.overlayCardOpacity / 100),
  '--overlay-card-opacity-strong': String(Math.min(博客外观.overlayCardOpacity / 100 + 0.08, 1)),
}))
const 浮层类 = computed(() => ({
  'is-overlay-mode': 博客外观.wallpaperMode === 'overlay'
    || (博客外观.wallpaperMode === 'fullscreen' && 博客外观.fullscreenLayout === 'hero'),
}))

function isHome() {
  return route.path === '/blog' || route.path === '/'
}

function handleScroll() {
  const scrollTop = window.pageYOffset || document.documentElement.scrollTop
  showBackToTop.value = scrollTop > 200
}

function backToTop() {
  window.scroll({ top: 0, behavior: 'smooth' })
}

function 关闭面板() {
  showTocPanel.value = false
  showMusicPanel.value = false
}

function backToHome() {
  关闭面板()
  void router.push('/blog')
}

function 切换目录() {
  const next = !showTocPanel.value
  showMusicPanel.value = false
  showTocPanel.value = next
  if (next) {
    void nextTick(() => tocPanelRef.value?.refresh())
  }
}

function 切换音乐() {
  const next = !showMusicPanel.value
  showTocPanel.value = false
  showMusicPanel.value = next
}

function 处理外部点击(event: MouseEvent) {
  if (floatingRootRef.value && !floatingRootRef.value.contains(event.target as Node)) {
    关闭面板()
  }
}

watch(存在展开面板, (open) => {
  document.removeEventListener('click', 处理外部点击)
  if (open) document.addEventListener('click', 处理外部点击)
})

watch(() => route.fullPath, () => {
  关闭面板()
})
watch(显示目录按钮, (visible) => {
  if (!visible) showTocPanel.value = false
})
watch(显示音乐按钮, (visible) => {
  if (!visible) showMusicPanel.value = false
})

onMounted(() => {
  window.addEventListener('scroll', handleScroll, { passive: true })
  handleScroll()
})

onBeforeUnmount(() => {
  window.removeEventListener('scroll', handleScroll)
  document.removeEventListener('click', 处理外部点击)
})
</script>

<template>
  <div
    ref="floatingRootRef"
    class="floating-controls"
    :class="浮层类"
    :style="浮层样式"
  >
    <button
      v-if="显示目录按钮"
      class="floating-btn"
      :class="{ 'is-open': showTocPanel }"
      type="button"
      aria-label="文章目录"
      :aria-expanded="showTocPanel"
      @click.stop="切换目录"
    >
      <Icon icon="material-symbols:format-list-bulleted" />
    </button>
    <button
      v-if="显示音乐按钮"
      class="floating-btn music-trigger"
      :class="{ 'is-open': showMusicPanel, 'is-playing': 音乐播放器状态.isPlaying }"
      type="button"
      aria-label="音乐播放器"
      :aria-expanded="showMusicPanel"
      :title="音乐播放器状态.isPlaying ? '正在播放 · 打开音乐播放器' : '打开音乐播放器'"
      @click.stop="切换音乐"
    >
      <Icon
        :icon="音乐播放器状态.isPlaying ? 'material-symbols:graphic-eq-rounded' : 'material-symbols:music-note-rounded'"
      />
    </button>
    <button
      v-if="!isHome()"
      class="floating-btn"
      type="button"
      aria-label="回到首页"
      @click="backToHome"
    >
      <Icon icon="material-symbols:home-outline-rounded" />
    </button>
    <!-- 与分页浮层一致：从视口底部边缘滑入 / 滑出，时长 300ms、缓动 easeOutCubic -->
    <Transition name="back-to-top">
      <button
        v-if="showBackToTop"
        class="floating-btn"
        type="button"
        aria-label="回到顶部"
        @click="backToTop"
      >
        <Icon icon="material-symbols:keyboard-arrow-up-rounded" />
      </button>
    </Transition>

    <Transition name="toc-panel">
      <BlogTocPanel
        v-show="showTocPanel"
        ref="tocPanelRef"
        :toc="文章目录"
        :pointer-default-enabled="!isMobileViewport"
        @item-click="关闭面板"
      />
    </Transition>

    <Transition name="music-panel">
      <div v-show="showMusicPanel" class="floating-music-panel">
        <MusicPlayerWidget v-if="showMusicPanel" />
      </div>
    </Transition>
  </div>
</template>

<style scoped>
.floating-controls {
  --radius-large: 1rem;
  --primary: var(--el-color-primary);
  --card-bg-transparent: rgba(255, 255, 255, 0.68);
  --text-primary: #333333;
  --text-secondary: #666666;
  --text-tertiary: #888888;
  --btn-regular-bg: var(--theme-accent-surface);
  --btn-regular-bg-hover: var(--theme-accent-surface-hover);
  --btn-regular-bg-active: var(--theme-accent-surface-active);
  --btn-plain-bg-hover: oklch(0.95 0.025 var(--hue));
  --line-divider: rgba(0, 0, 0, 0.08);
  --floating-controls-bottom: calc(4rem + var(--app-safe-area-bottom, 0px));
  position: fixed;
  right: 1rem;
  /* 与浮动分页共用底部基准，保证两者处在同一行并垂直居中对齐 */
  bottom: var(--pagination-floating-bottom, var(--floating-controls-bottom));
  z-index: 1200;
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  align-items: flex-end;
  pointer-events: none;
}
.dark .floating-controls {
  --card-bg-transparent: rgba(15, 23, 42, 0.62);
  --text-primary: #f1f5f9;
  --text-secondary: #cbd5e1;
  --text-tertiary: #94a3b8;
  --btn-regular-bg: #334155;
  --btn-regular-bg-hover: #3d5168;
  --btn-regular-bg-active: #475d75;
  --btn-plain-bg-hover: oklch(0.30 0.035 var(--hue));
  --line-divider: rgba(255, 255, 255, 0.08);
}
.floating-controls.is-overlay-mode {
  --card-bg-transparent: rgba(255, 255, 255, var(--overlay-card-opacity));
}
.dark .floating-controls.is-overlay-mode {
  --card-bg-transparent: rgba(15, 23, 42, var(--overlay-card-opacity));
}
.floating-btn {
  /* 与分页条按钮保持同尺寸，确保两个浮层控件垂直居中对齐 */
  width: 2.75rem;
  height: 2.75rem;
  border-radius: 1rem;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 1.5rem;
  color: var(--el-color-primary);
  /* 液态玻璃：与页面卡片一致的半透明磨砂底色，不加高光与外部阴影 */
  background-color: var(--liquid-glass-bg, rgba(255, 255, 255, 0.68));
  border: 1px solid var(--liquid-glass-border, rgba(255, 255, 255, 0.45));
  -webkit-backdrop-filter: var(--liquid-glass-blur, blur(18px) saturate(160%));
  backdrop-filter: var(--liquid-glass-blur, blur(18px) saturate(160%));
  cursor: pointer;
  pointer-events: auto;
  /* 与分页条按钮保持完全一致的过渡与按压动效：悬停只变底色，不位移 */
  transition:
    background-color 0.2s ease-in-out,
    border-color 0.2s ease-in-out,
    box-shadow 0.2s ease-in-out,
    color 0.2s ease-in-out,
    opacity 0.2s ease-in-out,
    transform 0.15s ease-in-out;
  box-shadow: none;
}
.floating-btn:hover:not(.is-open) {
  background-color: var(--liquid-glass-bg-hover, rgba(255, 255, 255, 0.72));
}
.floating-btn:active:not(.is-open) {
  background-color: var(--liquid-glass-bg-active, rgba(255, 255, 255, 0.86));
  transform: scale(0.92);
}
.floating-btn:focus-visible {
  outline: 2px solid var(--el-color-primary);
  outline-offset: 2px;
}
.floating-btn.is-open {
  border-color: color-mix(in srgb, var(--el-color-primary) 38%, var(--liquid-glass-border, transparent));
  background-color: color-mix(in srgb, var(--el-color-primary) 22%, var(--liquid-glass-bg, rgba(255, 255, 255, 0.68)));
}
@supports not ((backdrop-filter: blur(1px)) or (-webkit-backdrop-filter: blur(1px))) {
  .floating-btn {
    background-color: var(--liquid-glass-fallback-bg, rgba(255, 255, 255, 0.9));
  }
}
.dark .floating-btn {
  color: var(--el-color-primary-light-3);
}
.dark .floating-btn.is-open {
  background-color: color-mix(in srgb, var(--el-color-primary) 26%, var(--liquid-glass-bg, rgba(15, 23, 42, 0.62)));
}
.floating-music-panel {
  position: absolute;
  right: 0;
  bottom: calc(100% + 0.5rem);
  width: min(20rem, calc(100vw - 1rem));
  max-height: calc(var(--app-viewport-height) - 6rem);
  overflow-y: auto;
  border-radius: var(--radius-large);
  pointer-events: auto;
  transform-origin: bottom right;
}
.music-panel-enter-active,
.music-panel-leave-active {
  transition: opacity 0.2s ease, transform 0.2s ease;
}
.music-panel-enter-from,
.music-panel-leave-to {
  opacity: 0;
  transform: translateY(8px) scale(0.96);
}
/* 回到顶部按钮的浮现 / 消失过渡：与分页浮层一样只做位移，不改透明度 */
.back-to-top-enter-active,
.back-to-top-leave-active {
  transition: transform 0.3s cubic-bezier(0.215, 0.61, 0.355, 1);
}
.back-to-top-enter-from,
.back-to-top-leave-to {
  /* 位移到视口底部边缘之外，如同从底边浮上来 */
  transform: translateY(calc(var(--floating-controls-bottom, 4rem) + 2.75rem));
}
@media (prefers-reduced-motion: reduce) {
  .floating-btn {
    transition: none;
  }
  .back-to-top-enter-active,
  .back-to-top-leave-active {
    transition: none;
  }
}
@media (max-width: 768px) {
  .floating-controls {
    --floating-controls-bottom: calc(3.5rem + var(--app-safe-area-bottom, 0px));
    right: 0.75rem;
  }
  .floating-btn {
    font-size: 1.375rem;
  }
}
@media (max-width: 480px) {
  .floating-controls {
    --floating-controls-bottom: calc(3rem + var(--app-safe-area-bottom, 0px));
    right: 0.5rem;
  }
  .floating-btn {
    font-size: 1.25rem;
  }
}
</style>
