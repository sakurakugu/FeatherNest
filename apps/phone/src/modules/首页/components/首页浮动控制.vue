<script setup lang="ts">
/* global HTMLElement, MouseEvent, Node */
import { Icon } from '@iconify/vue'
import { BlogTocPanel } from '@feathernest/module-blog/widgets'
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'

const props = defineProps<{
  isDetailView: boolean
  toc: Array<{ id: string; text: string; level: number }>
}>()

const router = useRouter()
const showBackToTop = ref(false)
const showTocPanel = ref(false)
const scrollContainer = ref<HTMLElement | globalThis.Window | null>(null)
const tocPanelRef = ref<{ refresh: () => void } | null>(null)

const hasToc = computed(() => props.toc.length > 0)
const 目录滚动容器 = computed<HTMLElement | null>(() =>
  scrollContainer.value instanceof HTMLElement ? scrollContainer.value : null,
)

function 获取滚动容器() {
  return document.querySelector<HTMLElement>('.shell-main') ?? window
}

function 是元素滚动容器(target: globalThis.Window | HTMLElement | null): target is HTMLElement {
  return Boolean(target && target !== window)
}

function 获取滚动位置() {
  const target = scrollContainer.value
  if (是元素滚动容器(target)) return target.scrollTop
  return window.pageYOffset || document.documentElement.scrollTop
}

function 处理滚动() {
  showBackToTop.value = 获取滚动位置() > 160
}

function 滚动到顶部() {
  const target = scrollContainer.value
  if (是元素滚动容器(target)) {
    target.scrollTo({ top: 0, behavior: 'smooth' })
    return
  }
  window.scrollTo({ top: 0, behavior: 'smooth' })
}

function 回到主页() {
  showTocPanel.value = false
  void router.push('/blog')
}

function 切换目录() {
  showTocPanel.value = !showTocPanel.value
}

function 关闭目录() {
  showTocPanel.value = false
}

function 处理外部点击(event: MouseEvent) {
  const wrapper = document.querySelector('.phone-floating-controls')
  if (wrapper && !wrapper.contains(event.target as Node)) {
    关闭目录()
  }
}

function 绑定滚动监听() {
  scrollContainer.value = 获取滚动容器()
  scrollContainer.value.addEventListener('scroll', 处理滚动, { passive: true })
  处理滚动()
}

function 解绑滚动监听() {
  scrollContainer.value?.removeEventListener('scroll', 处理滚动)
}

onMounted(() => {
  void nextTick(绑定滚动监听)
})

onBeforeUnmount(() => {
  解绑滚动监听()
  document.removeEventListener('click', 处理外部点击)
})

watch(showTocPanel, (visible) => {
  if (visible) {
    document.addEventListener('click', 处理外部点击)
    void nextTick(() => tocPanelRef.value?.refresh())
  } else {
    document.removeEventListener('click', 处理外部点击)
  }
})

watch(() => props.isDetailView, () => {
  关闭目录()
  处理滚动()
})

watch(() => props.toc, () => {
  if (!hasToc.value) 关闭目录()
  if (showTocPanel.value) void nextTick(() => tocPanelRef.value?.refresh())
})
</script>

<template>
  <div class="phone-floating-controls">
    <Transition name="toc-panel">
      <BlogTocPanel
        v-show="showTocPanel && hasToc"
        ref="tocPanelRef"
        :toc="toc"
        :scroll-container="目录滚动容器"
        :pointer-default-enabled="false"
        @item-click="关闭目录"
      />
    </Transition>

    <button
      v-if="isDetailView"
      class="floating-btn"
      type="button"
      aria-label="回到首页"
      @click="回到主页"
    >
      <Icon icon="material-symbols:home-outline-rounded" />
    </button>
    <button
      v-if="isDetailView && hasToc"
      class="floating-btn"
      type="button"
      aria-label="文章目录"
      @click.stop="切换目录"
    >
      <Icon icon="material-symbols:format-list-bulleted" />
    </button>
    <button
      v-show="showBackToTop"
      class="floating-btn"
      type="button"
      aria-label="回到顶部"
      @click="滚动到顶部"
    >
      <Icon icon="material-symbols:keyboard-arrow-up-rounded" />
    </button>
  </div>
</template>

<style scoped>
.phone-floating-controls {
  position: fixed;
  right: 12px;
  /* 与浮动分页共用底部基准，保证两者在同一行对齐 */
  bottom: var(--pagination-floating-bottom, calc(76px + env(safe-area-inset-bottom)));
  z-index: 80;
  display: flex;
  flex-direction: column;
  gap: 8px;
  align-items: flex-end;
  pointer-events: none;
}

.floating-btn {
  width: 44px;
  height: 44px;
  display: grid;
  place-items: center;
  border: 1px solid var(--liquid-glass-border, rgba(255, 255, 255, 0.45));
  border-radius: 1rem;
  color: var(--el-color-primary);
  /* 液态玻璃：与页面卡片一致的半透明磨砂底色，不加高光与外部阴影 */
  background-color: var(--liquid-glass-bg, rgba(255, 255, 255, 0.68));
  box-shadow: none;
  -webkit-backdrop-filter: var(--liquid-glass-blur, blur(18px) saturate(160%));
  backdrop-filter: var(--liquid-glass-blur, blur(18px) saturate(160%));
  cursor: pointer;
  pointer-events: auto;
}

.floating-btn:active {
  transform: scale(0.94);
}

.floating-btn svg {
  width: 24px;
  height: 24px;
}

.dark .floating-btn {
  color: var(--el-color-primary-light-3);
}
</style>
