<script setup lang="ts">
/* global HTMLElement, MouseEvent, Node */
import { Icon } from '@iconify/vue'
import { computed, defineAsyncComponent, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { storeToRefs } from 'pinia'
import { 使用博客外观存储 } from '@feathernest/module-blog/store'
import { 使用音乐播放器 } from '@feathernest/module-music'
import { 使用浮动文章目录存储 } from '../stores/浮动文章目录'
import { 使用沉浸阅读存储 } from '../stores/沉浸阅读'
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
const 沉浸阅读 = 使用沉浸阅读存储()

const showBackToTop = ref(false)
const showTocPanel = ref(false)
const showMusicPanel = ref(false)
const floatingRootRef = ref<HTMLElement | null>(null)
const tocPanelRef = ref<{ refresh: () => void } | null>(null)

const 显示音乐按钮 = computed(() => width.value < 768 && 音乐播放器状态.value.playlist.length > 0)
// 宽屏右侧栏已经展示文章目录；沉浸阅读时右侧栏隐藏，改由悬浮栏提供目录入口。
const 显示目录按钮 = computed(() => (
  (width.value < 1280 || 沉浸阅读.已开启) && 文章目录.value.length > 0
))
const 是否文章详情页 = computed(() => route.name === 'ArticleDetail' || typeof route.params.slug === 'string')
const 显示沉浸阅读按钮 = computed(() => 是否文章详情页.value)
const 存在展开面板 = computed(() => showTocPanel.value || showMusicPanel.value)
const 浮层样式 = computed(() => ({
  '--overlay-card-opacity': String(博客外观.overlayCardOpacity / 100),
  '--overlay-card-opacity-strong': String(Math.min(博客外观.overlayCardOpacity / 100 + 0.08, 1)),
}))
const 浮层类 = computed(() => ({ 'is-overlay-mode': 博客外观.wallpaperMode === 'overlay' }))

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

function 切换沉浸阅读() {
  const 将进入 = !沉浸阅读.已开启
  关闭面板()
  if (!将进入) {
    沉浸阅读.退出()
    return
  }
  沉浸阅读.进入()
  // 宽屏下原本由右侧栏展示目录，进入沉浸后自动打开悬浮目录面板保持可达。
  if (width.value >= 1280 && 文章目录.value.length > 0) {
    showTocPanel.value = true
    void nextTick(() => tocPanelRef.value?.refresh())
  }
}

function 处理按键(event: KeyboardEvent) {
  if (event.key === 'Escape' && 沉浸阅读.已开启) {
    沉浸阅读.退出()
  }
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
  if (!是否文章详情页.value && 沉浸阅读.已开启) {
    沉浸阅读.退出({ 恢复滚动位置: false })
  }
})
watch(显示目录按钮, (visible) => {
  if (!visible) showTocPanel.value = false
})
watch(显示音乐按钮, (visible) => {
  if (!visible) showMusicPanel.value = false
})

onMounted(() => {
  window.addEventListener('scroll', handleScroll, { passive: true })
  window.addEventListener('keydown', 处理按键)
  handleScroll()
})

onBeforeUnmount(() => {
  window.removeEventListener('scroll', handleScroll)
  window.removeEventListener('keydown', 处理按键)
  document.removeEventListener('click', 处理外部点击)
  沉浸阅读.退出({ 恢复滚动位置: false })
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
      v-if="显示沉浸阅读按钮"
      class="floating-btn immersive-trigger"
      :class="{ 'is-open': 沉浸阅读.已开启 }"
      type="button"
      :aria-label="沉浸阅读.已开启 ? '退出沉浸阅读' : '进入沉浸阅读'"
      :aria-pressed="沉浸阅读.已开启"
      :title="沉浸阅读.已开启 ? '退出沉浸阅读（Esc）' : '进入沉浸阅读'"
      @click.stop="切换沉浸阅读"
    >
      <Icon :icon="沉浸阅读.已开启 ? 'material-symbols:logout' : 'material-symbols:auto-stories'" />
    </button>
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
    <button
      v-show="showBackToTop"
      class="floating-btn"
      type="button"
      aria-label="回到顶部"
      @click="backToTop"
    >
      <Icon icon="material-symbols:keyboard-arrow-up-rounded" />
    </button>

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
  bottom: var(--floating-controls-bottom);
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
  width: 3rem;
  height: 3rem;
  border-radius: 1rem;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 1.5rem;
  color: var(--el-color-primary);
  background: var(--bg-card);
  border: 1px solid rgba(0, 0, 0, 0.1);
  backdrop-filter: blur(12px);
  cursor: pointer;
  pointer-events: auto;
  transition: all 0.3s cubic-bezier(0.4, 0, 0.2, 1);
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.08);
}
.floating-btn:hover {
  background: var(--bg-hover);
  transform: translateY(-2px);
  box-shadow: 0 6px 16px rgba(0, 0, 0, 0.12);
}
.floating-btn:active {
  transform: scale(0.9);
}
.floating-btn.is-open {
  border-color: color-mix(in srgb, var(--el-color-primary) 32%, transparent);
  background: var(--theme-accent-surface);
}
.dark .floating-btn {
  background: oklch(0.22 0.015 var(--hue));
  border: 1px solid rgba(255, 255, 255, 0.12);
  color: var(--el-color-primary-light-3);
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.3);
}
.dark .floating-btn:hover {
  background: oklch(0.28 0.02 var(--hue));
  box-shadow: 0 6px 16px rgba(0, 0, 0, 0.4);
}
.dark .floating-btn.is-open {
  background: color-mix(in srgb, var(--el-color-primary) 22%, oklch(0.22 0.015 var(--hue)));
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
@media (max-width: 768px) {
  .floating-controls {
    --floating-controls-bottom: calc(3.5rem + var(--app-safe-area-bottom, 0px));
    right: 0.75rem;
  }
  .floating-btn {
    width: 2.75rem;
    height: 2.75rem;
    font-size: 1.375rem;
    border-radius: 0.875rem;
  }
}
@media (max-width: 480px) {
  .floating-controls {
    --floating-controls-bottom: calc(3rem + var(--app-safe-area-bottom, 0px));
    right: 0.5rem;
  }
  .floating-btn {
    width: 2.5rem;
    height: 2.5rem;
    font-size: 1.25rem;
    border-radius: 0.75rem;
  }
}
</style>
