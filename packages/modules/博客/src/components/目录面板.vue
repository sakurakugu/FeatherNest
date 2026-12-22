<script setup lang="ts">
/* global HTMLElement, IntersectionObserver, MouseEvent */
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import BlogTocPointer from './目录指针.vue'
import { 使用目录指针设置 } from '../composables/使用目录指针设置'

interface 目录项 { id: string; text: string; level: number }

const props = withDefaults(defineProps<{
  toc: 目录项[]
  /** 目录所在的滚动容器，留空表示跟随窗口滚动 */
  scrollContainer?: HTMLElement | null
  /** 未保存偏好时的箭头开关默认值：电脑端开启，手机端关闭 */
  pointerDefaultEnabled?: boolean
}>(), {
  scrollContainer: null,
  pointerDefaultEnabled: true,
})

const emit = defineEmits<{
  itemClick: [id: string, index: number]
}>()

const { 已启用: 目录箭头已启用 } = 使用目录指针设置(() => props.pointerDefaultEnabled)
const tocContentRef = ref<HTMLElement | null>(null)
const tocScrollRef = ref<HTMLElement | null>(null)
const indicatorRef = ref<HTMLElement | null>(null)
const pointerRef = ref<{ scrollToIndex: (index: number) => void; refresh: () => void } | null>(null)
const coveredCount = ref(0)
const activeIds = ref<Set<string>>(new Set())
const observer = ref<IntersectionObserver | null>(null)
const scrollTimeout = ref<number | null>(null)

const minLevel = computed(() => {
  if (!props.toc.length) return 2
  return Math.min(...props.toc.map((item) => item.level))
})

function levelDepth(level: number) {
  return Math.min(Math.max(level - minLevel.value, 0), 2)
}

function badgeFor(item: { level: number }, h2Index: number) {
  if (levelDepth(item.level) === 0) {
    return { type: 'index', text: String(h2Index) } as const
  }
  return { type: 'dot', small: true } as const
}

const tocWithBadge = computed(() => {
  let h2Count = 1
  return props.toc.map((item) => {
    const badge = badgeFor(item, h2Count)
    if (levelDepth(item.level) === 0) h2Count++
    return { ...item, badge }
  })
})

function 获取可视区域() {
  const root = props.scrollContainer
  if (root) {
    const rect = root.getBoundingClientRect()
    return { top: rect.top, bottom: rect.bottom }
  }
  return { top: 0, bottom: window.innerHeight }
}

function 获取标题元素列表(): HTMLElement[] {
  const list: HTMLElement[] = []
  for (const item of props.toc) {
    const element = document.getElementById(item.id)
    if (element) list.push(element)
  }
  return list
}

function 滚动到活动目录项(activeItem: HTMLElement) {
  const container = tocScrollRef.value
  if (!container) return
  if (scrollTimeout.value) window.clearTimeout(scrollTimeout.value)
  scrollTimeout.value = window.setTimeout(() => {
    const containerRect = container.getBoundingClientRect()
    const itemRect = activeItem.getBoundingClientRect()
    const isVisible = itemRect.top >= containerRect.top && itemRect.bottom <= containerRect.bottom
    if (!isVisible) {
      const targetTop = activeItem.offsetTop - container.clientHeight / 2 + activeItem.clientHeight / 2
      container.scrollTo({ top: targetTop, behavior: 'smooth' })
    }
  }, 100)
}

function 更新活动指示器() {
  const indicator = indicatorRef.value
  const container = tocContentRef.value
  if (!indicator || !container) return
  const activeItems = Array.from(container.querySelectorAll('.toc-item.visible')) as HTMLElement[]
  if (activeItems.length === 0) {
    indicator.style.opacity = '0'
    return
  }
  const contentRect = container.getBoundingClientRect()
  const first = activeItems[0]
  const last = activeItems[activeItems.length - 1]
  indicator.style.top = `${first.getBoundingClientRect().top - contentRect.top}px`
  indicator.style.height = `${last.getBoundingClientRect().bottom - first.getBoundingClientRect().top}px`
  indicator.style.opacity = '1'
  滚动到活动目录项(first)
}

function 更新当前目录状态() {
  const headings = 获取标题元素列表()
  const visible: string[] = []
  const viewport = 获取可视区域()
  for (const heading of headings) {
    const rect = heading.getBoundingClientRect()
    if (rect.top < viewport.bottom && rect.bottom > viewport.top) visible.push(heading.id)
  }
  if (visible.length === 0 && headings.length > 0) {
    let closest: string | null = null
    let minDistance = Number.POSITIVE_INFINITY
    for (const heading of headings) {
      const rect = heading.getBoundingClientRect()
      const distance = Math.abs(rect.top - viewport.top)
      if (distance < minDistance) {
        minDistance = distance
        closest = heading.id
      }
    }
    if (closest) visible.push(closest)
  }
  activeIds.value = new Set(visible)
  void nextTick(更新活动指示器)
}

function setupObserver() {
  if (observer.value) observer.value.disconnect()
  if (typeof IntersectionObserver === 'undefined') return
  const headings = 获取标题元素列表()
  if (!headings.length) return
  observer.value = new IntersectionObserver(() => {
    更新当前目录状态()
  }, {
    root: props.scrollContainer ?? null,
    rootMargin: '0px 0px 0px 0px',
    threshold: 0,
  })
  headings.forEach((heading) => observer.value?.observe(heading))
}

function cleanup() {
  if (observer.value) {
    observer.value.disconnect()
    observer.value = null
  }
  if (scrollTimeout.value) {
    window.clearTimeout(scrollTimeout.value)
    scrollTimeout.value = null
  }
}

function init() {
  void nextTick(() => {
    setupObserver()
    更新当前目录状态()
  })
}

function handleClick(id: string, index: number, event: MouseEvent) {
  event.preventDefault()
  pointerRef.value?.scrollToIndex(index)
  const element = document.getElementById(id)
  if (element) {
    const root = props.scrollContainer
    if (root) {
      const rootRect = root.getBoundingClientRect()
      const top = root.scrollTop + element.getBoundingClientRect().top - rootRect.top - 16
      root.scrollTo({ top, behavior: 'smooth' })
    } else {
      const top = element.getBoundingClientRect().top + window.pageYOffset - 80
      window.scrollTo({ top, behavior: 'smooth' })
    }
  }
  emit('itemClick', id, index)
}

/** 面板从隐藏切换为显示后，重新同步活动目录与箭头位置。 */
function refresh() {
  void nextTick(() => {
    setupObserver()
    更新当前目录状态()
    pointerRef.value?.refresh()
  })
}

watch(() => props.toc, () => {
  cleanup()
  activeIds.value = new Set()
  coveredCount.value = 0
  init()
}, { immediate: true })

watch(() => props.scrollContainer, () => {
  cleanup()
  activeIds.value = new Set()
  init()
})

onMounted(init)
onBeforeUnmount(cleanup)
defineExpose({ refresh })
</script>

<template>
  <div class="toc-panel">
    <div class="panel-header">
      <h3 class="panel-title">文章目录</h3>
    </div>
    <div ref="tocScrollRef" class="toc-scroll-container">
      <div ref="tocContentRef" class="toc-content">
        <BlogTocPointer
          v-if="目录箭头已启用"
          ref="pointerRef"
          :toc="toc"
          :container="tocContentRef"
          :scroll-root="scrollContainer"
          @covered-change="coveredCount = $event"
        />
        <a
          v-for="(item, index) in tocWithBadge"
          :key="item.id"
          :href="`#${item.id}`"
          class="toc-item"
          :class="{
            [`toc-level-${levelDepth(item.level)}`]: true,
            visible: activeIds.has(item.id),
            covered: index < coveredCount,
          }"
          @click="handleClick(item.id, index, $event)"
        >
          <div class="toc-badge" :class="{ 'toc-badge-index': item.badge.type === 'index' }">
            <span v-if="item.badge.type === 'index'">{{ item.badge.text }}</span>
            <span v-else class="toc-badge-dot" :class="{ 'toc-badge-dot-sm': item.badge.small }" />
          </div>
          <div
            class="toc-label"
            :class="{
              'toc-label-primary': levelDepth(item.level) === 0,
              'toc-label-secondary': levelDepth(item.level) !== 0,
            }"
            :title="item.text"
          >
            {{ item.text }}
          </div>
        </a>
        <div ref="indicatorRef" class="toc-active-indicator" />
      </div>
    </div>
  </div>
</template>

<style scoped>
.toc-panel {
  position: absolute;
  right: 0;
  bottom: calc(100% + 0.5rem);
  width: 20rem;
  max-height: 24rem;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  border: 1px solid rgba(255, 255, 255, 0.45);
  border-radius: 1rem;
  background: var(--card-bg-transparent);
  backdrop-filter: blur(18px);
  box-shadow: 0 10px 30px rgba(148, 163, 184, 0.14);
  pointer-events: auto;
  transform-origin: bottom right;
}
.dark .toc-panel {
  border-color: rgba(148, 163, 184, 0.16);
  box-shadow: 0 12px 28px rgba(2, 6, 23, 0.28);
}
.toc-panel-enter-active,
.toc-panel-leave-active {
  transition: all 0.25s cubic-bezier(0.4, 0, 0.2, 1);
}
.toc-panel-enter-from,
.toc-panel-leave-to {
  opacity: 0;
  transform: scale(0.9) translateY(10px);
}
.panel-header {
  display: flex;
  align-items: center;
  padding: 0.75rem 1rem;
  border-bottom: 1px solid rgba(0, 0, 0, 0.06);
  flex-shrink: 0;
}
.dark .panel-header {
  border-bottom-color: rgba(255, 255, 255, 0.08);
}
.panel-title {
  position: relative;
  margin: 0 0 0 12px;
  font-size: 1rem;
  font-weight: 700;
  color: var(--text-primary);
}
.panel-title::before {
  content: '';
  position: absolute;
  left: -12px;
  top: 50%;
  transform: translateY(-50%);
  width: 4px;
  height: 16px;
  border-radius: 2px;
  background: var(--el-color-primary);
}
.toc-scroll-container {
  overflow-y: auto;
  overflow-x: hidden;
  -webkit-overflow-scrolling: touch;
  scroll-behavior: smooth;
  padding: 0.5rem 1rem 1rem;
  max-height: calc(24rem - 3.5rem);
}
.toc-content {
  display: flex;
  flex-direction: column;
  gap: 0.28rem;
  position: relative;
  overflow: visible;
  width: 100%;
  max-width: 100%;
  box-sizing: border-box;
  align-items: stretch;
}
.toc-item {
  display: flex;
  align-items: center;
  gap: 0.55rem;
  position: relative;
  width: 100%;
  min-width: 0;
  max-width: 100%;
  min-height: 2.2rem;
  padding: 0.48rem 0.62rem;
  overflow: hidden;
  box-sizing: border-box;
  flex-shrink: 0;
  border-radius: 0.875rem;
  color: inherit;
  text-decoration: none;
  transition:
    background-color 0.14s ease,
    transform 0.14s ease,
    color 0.14s ease;
}
.toc-item:hover {
  background: rgba(0, 0, 0, 0.04);
  transform: translateX(1px);
}
.toc-item:active {
  background: rgba(0, 0, 0, 0.06);
}
.dark .toc-item:hover {
  background: rgba(255, 255, 255, 0.06);
}
.dark .toc-item:active {
  background: rgba(255, 255, 255, 0.08);
}
.toc-item.toc-level-0 { padding-left: 1.08rem; }
.toc-item.toc-level-1 { padding-left: 1.62rem; }
.toc-item.toc-level-2 { padding-left: 2.16rem; }
.toc-label {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  min-width: 0;
  flex: 1;
  max-width: calc(100% - 2.4rem);
  box-sizing: border-box;
  font-size: 0.86rem;
  line-height: 1.3;
  letter-spacing: 0.01em;
}
.toc-label-primary { color: var(--text-secondary); }
.toc-label-secondary { color: var(--text-tertiary); }
.toc-badge {
  display: grid;
  place-items: center;
  flex-shrink: 0;
  width: 1.35rem;
  height: 1.35rem;
  border-radius: 0.5rem;
  font-size: 0.68rem;
  font-weight: 700;
  line-height: 1;
}
.toc-badge-index {
  background: var(--bg-hover);
  color: var(--el-color-primary);
}
.toc-badge-dot {
  width: 0.5rem;
  height: 0.5rem;
  border-radius: 999px;
  border: 1.25px solid color-mix(in srgb, var(--text-primary) 30%, transparent);
  background: transparent;
  transition:
    background-color 0.2s ease,
    border-color 0.2s ease;
}
.toc-item.visible .toc-label {
  color: var(--el-color-primary);
  opacity: 1;
}
.toc-item.covered .toc-badge-dot {
  background: var(--el-color-primary);
  border-color: var(--el-color-primary);
}
.toc-active-indicator {
  position: absolute;
  left: 0;
  right: 0;
  z-index: -1;
  border-radius: 0.875rem;
  background: rgba(0, 0, 0, 0.04);
  box-shadow: 0 6px 18px -14px rgba(0, 0, 0, 0.12);
  transition: top 0.18s ease, height 0.18s ease, opacity 0.14s ease;
}
.dark .toc-active-indicator {
  background: rgba(255, 255, 255, 0.06);
  box-shadow: 0 6px 18px -14px rgba(0, 0, 0, 0.3);
}
@media (max-width: 768px) {
  .toc-panel {
    width: calc(100vw - 2rem);
    max-width: 20rem;
    max-height: 20rem;
  }
  .toc-scroll-container { max-height: calc(20rem - 3.5rem); }
}
@media (max-width: 480px) {
  .toc-item {
    padding: 0.44rem 0.58rem;
    border-radius: 0.78rem;
  }
  .toc-item.toc-level-0 { padding-left: 0.94rem; }
  .toc-item.toc-level-1 { padding-left: 1.34rem; }
  .toc-item.toc-level-2 { padding-left: 1.74rem; }
}
</style>
