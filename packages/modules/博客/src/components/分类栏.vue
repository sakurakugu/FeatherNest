<script setup lang="ts">
/* global HTMLElement, WheelEvent */
import { Icon } from '@iconify/vue'
import { ElBadge } from 'element-plus'
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import type { CategoryRecord } from '@feathernest/module-articles'
import type { BlogFeedType, BlogViewMode } from '../view'
import { 使用公告中心 } from '../stores/announcement-center'

const props = defineProps<{
  categories: CategoryRecord[]
  activeCategory: string | null
  totalArticles: number
  viewMode?: BlogViewMode
  feedType?: BlogFeedType
  isAuthenticated?: boolean
  showMomentComposer?: boolean
  showAnnouncements?: boolean
  showFilterBar?: boolean
  hasActiveFilters?: boolean
  articleSlug?: string
  momentId?: string
}>()

const emit = defineEmits<{
  select: [slug: string | null]
  archive: []
  media: []
  'write-moment': []
  'toggle-announcements': []
  'announcement-click': []
  'toggle-filter': []
  'feed-type-change': [value: BlogFeedType]
  home: []
}>()

const { hasUnreadAnnouncement, announcements } = 使用公告中心()

// 仅首页展示内容类型切换器，其余页面展示返回首页按钮
const 是否首页 = computed(
  () =>
    (props.viewMode ?? 'feed') === 'feed'
    && !props.activeCategory
    && !props.articleSlug
    && !props.momentId,
)
const 当前Feed类型 = computed<BlogFeedType>(() => props.feedType ?? 'all')
const 显示文章总数 = computed(
  () => props.totalArticles || props.categories.reduce((sum, cat) => sum + (cat.article_count || 0), 0),
)
const feed类型选项: Array<{ value: BlogFeedType; label: string; icon: string; tip: string }> = [
  { value: 'all', label: '全部', icon: 'material-symbols:dynamic-feed-rounded', tip: '文章和动态' },
  { value: 'article', label: '文章', icon: 'material-symbols:article-rounded', tip: '仅文章' },
  { value: 'moment', label: '动态', icon: 'material-symbols:forum-rounded', tip: '仅动态' },
]
const 当前Feed类型选项 = computed(
  () => feed类型选项.find((item) => item.value === 当前Feed类型.value) ?? feed类型选项[0]!,
)
const feed切换提示 = computed(() =>
  `左右滑动或点击切换首页内容（当前：${当前Feed类型选项.value.tip}）`,
)

let 滑动起点X: number | null = null
let 滑动起点Y = 0
let 刚完成滑动 = false
let 滑动重置定时器: number | null = null

function 开始Feed滑动(event: PointerEvent) {
  if (event.pointerType === 'mouse' && event.button !== 0) return
  滑动起点X = event.clientX
  滑动起点Y = event.clientY
}

function 结束Feed滑动(event: PointerEvent) {
  if (滑动起点X === null) return
  const dx = event.clientX - 滑动起点X
  const dy = event.clientY - 滑动起点Y
  滑动起点X = null
  if (Math.abs(dx) < 24 || Math.abs(dx) <= Math.abs(dy)) return
  刚完成滑动 = true
  if (滑动重置定时器 !== null) window.clearTimeout(滑动重置定时器)
  滑动重置定时器 = window.setTimeout(() => { 刚完成滑动 = false }, 80)
  切换相邻Feed(dx < 0 ? 1 : -1)
}

function 取消Feed滑动() {
  滑动起点X = null
}

function 切换相邻Feed(direction: number) {
  const index = feed类型选项.findIndex((item) => item.value === 当前Feed类型.value)
  const next = feed类型选项[(index + direction + feed类型选项.length) % feed类型选项.length]
  if (next && next.value !== 当前Feed类型.value) {
    emit('feed-type-change', next.value)
  }
}

function 点击切换Feed类型() {
  if (刚完成滑动) return
  切换相邻Feed(1)
}

function 按方向切换Feed(direction: number) {
  if (刚完成滑动) return
  切换相邻Feed(direction)
}

const LONG_PRESS_DURATION = 600
let pressTimer: number | null = null
let longPressTriggered = false

function onAnnouncementPointerDown() {
  longPressTriggered = false
  pressTimer = window.setTimeout(() => {
    longPressTriggered = true
    emit('toggle-announcements')
  }, LONG_PRESS_DURATION)
}

function onAnnouncementPointerUp() {
  if (pressTimer !== null) {
    window.clearTimeout(pressTimer)
    pressTimer = null
  }
}

function onAnnouncementClick() {
  if (longPressTriggered) {
    longPressTriggered = false
    return
  }
  emit('announcement-click')
}

const scrollRef = ref<HTMLElement | null>(null)
const showLeftFade = ref(false)
const showRightFade = ref(false)

function selectCategory(slug: string | null) {
  emit('select', slug)
}

function updateFade() {
  const el = scrollRef.value
  if (!el) return
  const hasOverflow = el.scrollWidth > el.clientWidth + 1
  showLeftFade.value = hasOverflow && el.scrollLeft > 1
  showRightFade.value = hasOverflow && el.scrollLeft + el.clientWidth < el.scrollWidth - 1
}

function onWheel(e: WheelEvent) {
  const el = scrollRef.value
  if (!el || el.scrollWidth <= el.clientWidth) return
  e.preventDefault()
  el.scrollLeft += e.deltaY
}

function scrollActiveIntoView() {
  nextTick(() => {
    const scroll = scrollRef.value
    if (!scroll) return
    const activePill = scroll.querySelector<HTMLElement>('.category-pill.active')
    if (!activePill) return
    const left = activePill.offsetLeft - scroll.offsetLeft - (scroll.clientWidth - activePill.offsetWidth) / 2
    scroll.scrollTo({ left: Math.max(0, left), behavior: 'smooth' })
  })
}

watch(() => props.activeCategory, scrollActiveIntoView, { immediate: true })

onMounted(() => {
  updateFade()
  window.addEventListener('resize', updateFade)
})
</script>

<template>
  <div class="category-bar">
    <div class="category-bar-inner">
      <div
        v-if="是否首页"
        class="feed-switcher"
        role="group"
        :aria-label="feed切换提示"
        :title="feed切换提示"
        @pointerdown="开始Feed滑动"
        @pointerup="结束Feed滑动"
        @pointercancel="取消Feed滑动"
        @pointerleave="取消Feed滑动"
        @keydown.left.prevent="按方向切换Feed(-1)"
        @keydown.right.prevent="按方向切换Feed(1)"
      >
        <button
          type="button"
          class="feed-switcher-arrow"
          aria-label="上一个首页内容类型"
          title="上一个内容类型"
          @click.stop="按方向切换Feed(-1)"
        >
          <Icon icon="material-symbols:chevron-left-rounded" />
        </button>
        <button
          type="button"
          class="feed-switcher-current"
          :class="{ active: props.viewMode === 'feed' && !activeCategory }"
          :aria-label="`${feed切换提示}，点击切换到下一个内容类型`"
          @click.stop="点击切换Feed类型"
        >
          <Icon :icon="当前Feed类型选项.icon" class="category-pill-icon" />
          <span>{{ 当前Feed类型选项.label }}</span>
        </button>
        <button
          type="button"
          class="feed-switcher-arrow"
          aria-label="下一个首页内容类型"
          title="下一个内容类型"
          @click.stop="按方向切换Feed(1)"
        >
          <Icon icon="material-symbols:chevron-right-rounded" />
        </button>
      </div>
      <button
        v-else
        type="button"
        class="category-pill home-back-btn"
        aria-label="返回首页"
        title="返回首页"
        @click.stop="emit('home')"
      >
        <Icon icon="material-symbols:home-rounded" class="category-pill-icon" />
        <span>返回</span>
      </button>
      <button
        class="category-pill"
        :class="{ active: props.viewMode === 'archive' }"
        @click="emit('archive')"
      >
        归档
        <span class="category-pill-count">{{ 显示文章总数 }}</span>
      </button>
      <div class="category-divider" />
      <button
        v-if="当前Feed类型 !== 'moment'"
        class="category-pill category-pill--icon filter-btn"
        :class="{ active: props.showFilterBar || props.hasActiveFilters }"
        aria-label="筛选"
        @click="emit('toggle-filter')"
      >
        <Icon icon="material-symbols:filter-list" class="category-pill-icon" />
      </button>
      <div class="scroll-area">
        <div
          class="scroll-fade scroll-fade-left"
          :data-visible="showLeftFade || undefined"
          aria-hidden="true"
        />
        <div
          ref="scrollRef"
          class="category-scroll"
          @scroll="updateFade"
          @wheel="onWheel"
        >
          <button
            v-for="cat in categories"
            :key="cat.id"
            class="category-pill"
            :class="{ active: activeCategory === cat.slug }"
            @click="selectCategory(cat.slug)"
          >
            {{ cat.name }}
            <span class="category-pill-count">{{ cat.article_count || 0 }}</span>
          </button>
        </div>
        <div
          class="scroll-fade scroll-fade-right"
          :data-visible="showRightFade || undefined"
          aria-hidden="true"
        />
      </div>

      <button
        v-if="props.isAuthenticated"
        class="category-pill category-pill--icon write-moment-btn"
        :class="{ active: props.showMomentComposer }"
        aria-label="编写动态"
        data-tooltip="编写动态"
        @click="emit('write-moment')"
      >
        <Icon icon="material-symbols:edit-square-outline-rounded" class="category-pill-icon" />
      </button>

      <button
        v-if="announcements.length > 0"
        class="category-pill category-pill--icon announcement-btn"
        :class="{ 'announcement-btn--hidden': !props.showAnnouncements, active: props.viewMode === 'announcements' }"
        :data-tooltip="props.showAnnouncements ? '长按关闭公告显示' : '长按开启公告显示'"
        @pointerdown="onAnnouncementPointerDown"
        @pointerup="onAnnouncementPointerUp"
        @pointerleave="onAnnouncementPointerUp"
        @pointercancel="onAnnouncementPointerUp"
        @click="onAnnouncementClick"
        @contextmenu.prevent
      >
        <ElBadge v-if="hasUnreadAnnouncement && props.showAnnouncements" is-dot class="announcement-badge">
          <Icon icon="material-symbols:notifications-outline" class="category-pill-icon" />
        </ElBadge>
        <Icon v-else-if="props.showAnnouncements" icon="material-symbols:notifications-outline" class="category-pill-icon" />
        <Icon v-else icon="material-symbols:notifications-off-outline" class="category-pill-icon" />
      </button>
    </div>
  </div>
</template>

<style scoped>
.category-bar {
  position: relative;
  z-index: 2;
  min-width: 0;
  max-width: 100%;
  background: var(--card-bg-transparent);
  border-radius: var(--radius-large);
  border: 1px solid rgba(255, 255, 255, 0.45);
  backdrop-filter: blur(18px);
  padding: 0.75rem;
  margin-bottom: 0.1rem;
  box-shadow: 0 12px 28px rgba(148, 163, 184, 0.14);
  transition: transform 0.2s, box-shadow 0.2s, background-color 0.2s, border-color 0.2s;
}

.dark .category-bar {
  border-color: rgba(148, 163, 184, 0.16);
  box-shadow: 0 12px 28px rgba(2, 6, 23, 0.28);
}

.category-bar:hover {
  transform: translateY(-2px);
  box-shadow: 0 18px 36px rgba(148, 163, 184, 0.18);
}

.dark .category-bar:hover {
  box-shadow: 0 18px 36px rgba(2, 6, 23, 0.35);
}

.category-bar-inner {
  display: flex;
  align-items: center;
  gap: 8px;
}

.scroll-area {
  flex: 1;
  min-width: 0;
  position: relative;
}

.category-scroll {
  display: flex;
  gap: 8px;
  overflow-x: auto;
  scrollbar-width: none;
  -ms-overflow-style: none;
  scroll-behavior: smooth;
}

.category-scroll::-webkit-scrollbar {
  display: none;
}

/* 首页内容类型切换器：点击循环或左右滑动切换，样式与分类胶囊一致 */
.feed-switcher {
  display: inline-flex;
  align-items: center;
  flex-shrink: 0;
  overflow: hidden;
  height: 1.75rem;
  border-radius: 0.5rem;
  border: 1.5px solid var(--line-divider);
  color: var(--btn-content);
  background: transparent;
  touch-action: pan-y;
  user-select: none;
  transition: border-color 150ms ease-out, color 150ms ease-out;
}

.feed-switcher:hover {
  border-color: var(--primary);
  color: var(--primary);
}

.feed-switcher-arrow {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 0.9rem;
  height: 100%;
  padding: 0;
  border: 0;
  background: transparent;
  color: inherit;
  cursor: pointer;
  opacity: 0.45;
  transition: opacity 150ms ease-out, background-color 150ms ease-out;
}

.feed-switcher-arrow:hover {
  opacity: 1;
  background: var(--btn-plain-bg-hover);
}

.feed-switcher-arrow :deep(svg),
.feed-switcher-arrow svg {
  width: 0.9rem;
  height: 0.9rem;
}

.feed-switcher-current {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 3px;
  height: 100%;
  padding: 0 2px;
  border: 0;
  background: transparent;
  color: inherit;
  font-size: 0.875rem;
  line-height: 1.25rem;
  white-space: nowrap;
  cursor: pointer;
}

.feed-switcher-current.active {
  color: var(--primary);
  font-weight: 600;
}

.feed-switcher-current .category-pill-icon {
  width: 1rem;
  height: 1rem;
}

.category-pill {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  padding: 0.25rem 0.75rem;
  border-radius: 0.5rem;
  border: 1.5px solid var(--line-divider);
  background: transparent;
  color: var(--btn-content);
  font-size: 0.875rem;
  line-height: 1.25rem;
  white-space: nowrap;
  flex-shrink: 0;
  cursor: pointer;
  transition: border-color 150ms ease-out, color 150ms ease-out, background-color 150ms ease-out;
}

.category-pill--icon {
  padding: 0.25rem 0.5rem;
}

.category-pill-icon {
  width: 1.125rem;
  height: 1.125rem;
}

.category-pill-count {
  font-size: 0.75rem;
  opacity: 0.6;
  margin-left: 0.25rem;
}

.category-pill:hover {
  border-color: var(--primary);
  color: var(--primary);
  background: transparent;
}

.category-pill.active {
  background: var(--primary);
  border-color: var(--primary);
  color: white;
}

.category-pill.active:hover {
  background: var(--primary);
  border-color: var(--primary);
  opacity: 0.9;
}

.category-divider {
  width: 1px;
  align-self: stretch;
  background: var(--line-divider);
  flex-shrink: 0;
}

.scroll-fade {
  position: absolute;
  top: 0;
  bottom: 0;
  width: 2.5rem;
  pointer-events: none;
  opacity: 0;
  transition: opacity 300ms ease-in-out;
  z-index: 1;
}

.scroll-fade[data-visible] {
  opacity: 1;
}

.scroll-fade-left {
  left: 0;
  background: linear-gradient(to left, transparent, var(--card-bg));
}

.scroll-fade-right {
  right: 0;
  background: linear-gradient(to right, transparent, var(--card-bg));
}

.filter-btn {
  border: 1.5px solid var(--line-divider);
}

.write-moment-btn {
  position: relative;
  border: none;
}

.write-moment-btn::after {
  content: attr(data-tooltip);
  display: none;
  position: absolute;
  top: calc(100% + 6px);
  left: 50%;
  transform: translateX(-50%);
  padding: 4px 8px;
  background: rgba(0, 0, 0, 0.75);
  color: #fff;
  font-size: 12px;
  border-radius: 4px;
  white-space: nowrap;
  opacity: 0;
  pointer-events: none;
  transition: opacity 0.15s ease;
  z-index: 10;
}

.write-moment-btn:hover::after {
  display: block;
  opacity: 1;
}

.announcement-btn {
  position: relative;
  border: none;
}

.announcement-btn--hidden {
  opacity: 0.55;
}

.announcement-badge {
  display: inline-flex;
  align-items: center;
  justify-content: center;
}

.announcement-btn::after {
  content: attr(data-tooltip);
  display: none;
  position: absolute;
  top: calc(100% + 6px);
  left: 50%;
  transform: translateX(-50%);
  padding: 4px 8px;
  background: rgba(0, 0, 0, 0.75);
  color: #fff;
  font-size: 12px;
  border-radius: 4px;
  white-space: nowrap;
  opacity: 0;
  pointer-events: none;
  transition: opacity 0.15s ease;
  z-index: 10;
}

.announcement-btn:hover::after {
  display: block;
  opacity: 1;
}

.dark .announcement-btn::after {
  background: rgba(255, 255, 255, 0.9);
  color: #0f172a;
}

.dark .write-moment-btn::after {
  background: rgba(255, 255, 255, 0.9);
  color: #0f172a;
}
</style>
