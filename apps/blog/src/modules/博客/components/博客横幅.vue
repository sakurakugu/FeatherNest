<script setup lang="ts">
import { Icon } from '@iconify/vue'
import { 使用文章存储, type CategoryRecord } from '@feathernest/module-articles'
import { 使用博客外观存储 } from '@feathernest/module-blog/store'
import type { BlogViewMode } from '@feathernest/module-blog/view'
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { siBilibili } from 'simple-icons'
import { 使用横幅图片 } from '../composables/使用横幅图片'
import SubscriptionIcon from './订阅图标.vue'
import TypewriterText from './打字机效果.vue'

const appearance = 使用博客外观存储()
const articleStore = 使用文章存储()
const route = useRoute()

const props = defineProps<{
  viewMode: BlogViewMode
  activeCategory?: string | null
  categories?: CategoryRecord[]
}>()

const articleSlug = computed(() => {
  const slug = route.params.slug
  return typeof slug === 'string' ? slug : ''
})

const isBannerMode = computed(() => appearance.wallpaperMode === 'banner')
const isOverlayMode = computed(() => appearance.wallpaperMode === 'overlay')
const isFullscreenMode = computed(() => appearance.wallpaperMode === 'fullscreen')
const isFullscreenHero = computed(() => isFullscreenMode.value && appearance.fullscreenLayout === 'hero')
const isFullscreenClassic = computed(() => isFullscreenMode.value && appearance.fullscreenLayout === 'classic')
const hasWallpaper = computed(() => appearance.wallpaperMode !== 'none')

/* ==================== Banner 轮播 ==================== */
const { images: bannerImages } = 使用横幅图片()
const currentBannerIndex = ref(0)
let bannerTimer: number | null = null

function stopBannerCarousel() {
  if (bannerTimer !== null) {
    window.clearInterval(bannerTimer)
    bannerTimer = null
  }
}

function startBannerCarousel() {
  stopBannerCarousel()
  if (!appearance.bannerCarouselEnabled || !hasWallpaper.value || bannerImages.value.length <= 1) return

  bannerTimer = window.setInterval(() => {
    if (bannerImages.value.length === 0) return
    currentBannerIndex.value = (currentBannerIndex.value + 1) % bannerImages.value.length
  }, 6000)
}

const scrollY = ref(0)
let scrollRaf = 0

function 更新滚动位置() {
  scrollY.value = window.scrollY || document.documentElement.scrollTop || 0
}

function 处理滚动() {
  if (scrollRaf) return
  scrollRaf = window.requestAnimationFrame(() => {
    scrollRaf = 0
    更新滚动位置()
  })
}

onMounted(() => {
  startBannerCarousel()
  更新滚动位置()
  window.addEventListener('scroll', 处理滚动, { passive: true })
})

watch(
  [bannerImages, () => appearance.bannerCarouselEnabled, () => appearance.wallpaperMode],
  () => {
    if (currentBannerIndex.value >= bannerImages.value.length) {
      currentBannerIndex.value = 0
    }
    startBannerCarousel()
  },
)

onUnmounted(() => {
  stopBannerCarousel()
  window.removeEventListener('scroll', 处理滚动)
  if (scrollRaf) window.cancelAnimationFrame(scrollRaf)
})

/* ==================== 页面类型判断 ==================== */
const isHomePage = computed(() => !articleSlug.value && props.viewMode === 'feed' && !props.activeCategory)
const isCategoryPage = computed(() => !articleSlug.value && props.viewMode === 'feed' && !!props.activeCategory)
const isPostPage = computed(() => !!articleSlug.value)
const isOtherPage = computed(() => !isHomePage.value && !isCategoryPage.value && !isPostPage.value)

const pageTitleMap: Record<string, string> = {
  archive: '归档',
  announcements: '公告',
  friends: '友情链接',
  about: '关于我',
  guestbook: '留言板',
  sponsor: '赞助支持',
  media: '作品推荐列表',
  gallery: '相册',
  rss: 'RSS / Atom 订阅',
  dynamic: '动态',
  categories: '分类',
  tags: '标签',
  booknav: '书签导航',
  projects: '项目',
}
const pageTitle = computed(() => pageTitleMap[props.viewMode] || '')

const categoryName = computed(() => {
  if (!props.activeCategory || !props.categories) return ''
  const cat = props.categories.find((c) => c.slug === props.activeCategory)
  return cat?.name || props.activeCategory
})

/* ==================== 全屏壁纸模式 ==================== */
const showBannerContent = computed(() => (
  isBannerMode.value
  || isFullscreenClassic.value
  || (isFullscreenHero.value && isHomePage.value)
))
const showWaves = computed(() => (
  appearance.bannerWavesEnabled && (isBannerMode.value || isFullscreenClassic.value)
))

// 全屏 Hero 壁纸模糊：首页从 0 随滚动渐变到设置的最大模糊，非首页固定为最大值
const 全屏壁纸模糊 = computed(() => {
  if (!isFullscreenHero.value) return 0
  const 最大模糊 = appearance.overlayBlur
  if (最大模糊 <= 0) return 0
  if (!isHomePage.value) return 最大模糊
  const 比例 = Math.min(scrollY.value / 300, 1)
  return Math.floor((比例 * 最大模糊) / 2) * 2
})
const 壁纸容器样式 = computed(() => (
  isFullscreenHero.value ? { '--fullscreen-blur': `${全屏壁纸模糊.value}px` } : undefined
))
// 全屏 Hero 首页标题随滚动上移并淡出
const 全屏标题样式 = computed(() => {
  if (!isFullscreenHero.value || !isHomePage.value) return undefined
  const 视口高度 = typeof window !== 'undefined' ? window.innerHeight : 800
  const 淡出距离 = Math.max(视口高度 * 0.5, 1)
  const 比例 = Math.min(scrollY.value / 淡出距离, 1)
  return {
    transform: `translateY(-${scrollY.value}px)`,
    opacity: String(1 - 比例),
  }
})
const 显示滚动指示器 = computed(() => (
  isFullscreenHero.value && isHomePage.value && scrollY.value < 80
))

function 滚动到主内容() {
  document.getElementById('blog-main-panel')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
}

/* ==================== Typewriter 打字机效果 ==================== */
const defaultTypewriterTexts = [
  '欢迎来到我的小窝',
  '记录生活，分享技术',
  '愿每一天都充满阳光',
]
const typewriterTexts = computed(() => {
  if (isPostPage.value && articleStore.current) {
    return [articleStore.current.title]
  }
  return defaultTypewriterTexts
})

/* ==================== 横幅快捷链接 ==================== */
interface 横幅链接项 {
  name: string
  icon: string
  url: string
  /** 自定义图标类型 */
  iconType?: 'rss' | 'bilibili'
  /** 是否默认常驻显示名称（其他链接悬停时仍会收起） */
  showName?: boolean
}

const 横幅链接列表: 横幅链接项[] = [
  { name: 'GitHub', icon: 'fa7-brands:github', url: 'https://github.com/sakurakugu', showName: true },
  { name: '邮箱', icon: 'fa7-solid:envelope', url: 'mailto:blog@sakurakugu.com' },
  { name: '哔哩哔哩', icon: 'fa7-brands:bilibili', url: 'https://space.bilibili.com/22731248', iconType: 'bilibili' },
  { name: '赞助', icon: 'material-symbols:favorite', url: '/sponsor' },
  { name: 'RSS', icon: 'fa7-solid:rss', url: '/rss', iconType: 'rss' },
]

function 是否站内链接(url: string) {
  return url.startsWith('/')
}

function 是否外链(url: string) {
  return url.startsWith('http')
}

</script>

<template>
  <Transition name="wallpaper">
    <div v-if="hasWallpaper && !isFullscreenHero" class="top-gradient-highlight" aria-hidden="true" />
  </Transition>

  <!-- Wallpaper Wrapper -->
  <Transition name="wallpaper">
    <div
      v-if="hasWallpaper"
      id="wallpaper-wrapper"
      :class="{
        'wallpaper-overlay': isOverlayMode,
        'banner-mode': isBannerMode,
        'wallpaper-fullscreen': isFullscreenMode,
        'wallpaper-fullscreen--hero': isFullscreenHero,
        'wallpaper-fullscreen--classic': isFullscreenClassic,
        'wallpaper-home': isHomePage,
        'wallpaper-subpage': !isHomePage,
      }"
      :style="壁纸容器样式"
      aria-hidden="true"
    >
      <div class="wallpaper-image-container">
        <div
          v-for="(src, idx) in bannerImages"
          :key="src"
          class="wallpaper-slide"
          :class="{ active: idx === currentBannerIndex }"
        >
          <img :src="src" :alt="`banner-${idx}`">
        </div>
      </div>

      <!-- Banner / 全屏专属效果 -->
      <Transition name="banner-content">
        <div v-if="showBannerContent" class="banner-exclusive-content">
          <div class="banner-dim-overlay" />
          <div v-if="!isFullscreenHero" class="banner-bottom-fade" aria-hidden="true" />
          <!-- 首页文字 -->
          <Transition name="banner-fade-up">
            <div
              v-if="isHomePage && appearance.bannerTitleEnabled"
              class="banner-home-text-overlay"
              :style="全屏标题样式"
            >
              <div class="banner-text-content">
                <h1 class="banner-title">Hello, 你们好呀!</h1>
                <p class="banner-subtitle">
                  <TypewriterText :texts="typewriterTexts" />
                </p>
                <!-- 标题下方快捷链接：独立于副标题节点，避免被打字机覆盖 -->
                <div v-if="appearance.bannerLinksEnabled" class="banner-links">
                  <template v-for="link in 横幅链接列表" :key="link.name">
                    <router-link
                      v-if="是否站内链接(link.url)"
                      :to="link.url"
                      class="banner-link"
                      :class="{ 'banner-link-text': link.showName }"
                      :aria-label="link.name"
                    >
                      <SubscriptionIcon v-if="link.iconType === 'rss'" />
                      <svg
                        v-else-if="link.iconType === 'bilibili'"
                        viewBox="0 0 24 24"
                        width="24"
                        height="24"
                        fill="currentColor"
                        aria-hidden="true"
                        v-html="siBilibili.svg"
                      />
                      <Icon v-else :icon="link.icon" />
                      <span class="banner-link-name">{{ link.name }}</span>
                    </router-link>
                    <a
                      v-else
                      :href="link.url"
                      class="banner-link"
                      :class="{ 'banner-link-text': link.showName }"
                      :aria-label="link.name"
                      :target="是否外链(link.url) ? '_blank' : undefined"
                      :rel="是否外链(link.url) ? 'noopener noreferrer' : undefined"
                    >
                      <svg
                        v-if="link.iconType === 'bilibili'"
                        viewBox="0 0 24 24"
                        width="24"
                        height="24"
                        fill="currentColor"
                        aria-hidden="true"
                        v-html="siBilibili.svg"
                      />
                      <Icon v-else :icon="link.icon" />
                      <span class="banner-link-name">{{ link.name }}</span>
                    </a>
                  </template>
                </div>
              </div>
            </div>
          </Transition>

          <!-- 文章页元信息 -->
          <Transition name="banner-fade-up">
            <div v-if="isPostPage && articleStore.current" class="banner-post-meta-overlay">
              <div class="banner-text-content">
                <div class="banner-post-title">{{ articleStore.current.title }}</div>
                <div v-if="articleStore.current.excerpt" class="banner-post-description-wrap">
                  <div class="banner-post-description-divider" aria-hidden="true" />
                  <div class="banner-post-description">
                    <Icon
                      icon="material-symbols:format-quote-rounded"
                      class="banner-post-description-quote banner-post-description-quote-start"
                      aria-hidden="true"
                    />
                    {{ articleStore.current.excerpt }}
                    <Icon
                      icon="material-symbols:format-quote-rounded"
                      class="banner-post-description-quote banner-post-description-quote-end"
                      aria-hidden="true"
                    />
                  </div>
                </div>
              </div>
            </div>
          </Transition>

          <!-- 分类页面标题 -->
          <Transition name="banner-fade-up">
            <div v-if="isCategoryPage && categoryName" class="banner-page-title-overlay">
              <div class="banner-text-content">
                <div class="banner-page-title">{{ categoryName }}</div>
              </div>
            </div>
          </Transition>

          <!-- 其他页面标题 -->
          <Transition name="banner-fade-up">
            <div v-if="isOtherPage && pageTitle" class="banner-page-title-overlay">
              <div class="banner-text-content">
                <div class="banner-page-title">{{ pageTitle }}</div>
              </div>
            </div>
          </Transition>
          <!-- Waves -->
          <Transition name="banner-fade-up">
            <div
              v-if="showWaves"
              id="header-waves"
              class="waves"
            >
              <svg
                class="waves"
                xmlns="http://www.w3.org/2000/svg"
                xmlns:xlink="http://www.w3.org/1999/xlink"
                viewBox="0 24 150 28"
                preserveAspectRatio="none"
                shape-rendering="geometricPrecision"
              >
                <defs>
                  <path
                    id="gentle-wave"
                    d="M-160 44c30 0 58-18 88-18s 58 18 88 18 58-18 88-18 58 18 88 18 v48h-352z"
                  />
                </defs>
                <g class="parallax">
                  <use
                    xlink:href="#gentle-wave"
                    x="48"
                    y="0"
                    class="wave-layer wave-layer-1"
                  />
                  <use
                    xlink:href="#gentle-wave"
                    x="48"
                    y="3"
                    class="wave-layer wave-layer-2"
                  />
                  <use
                    xlink:href="#gentle-wave"
                    x="48"
                    y="5"
                    class="wave-layer wave-layer-3"
                  />
                  <use
                    xlink:href="#gentle-wave"
                    x="48"
                    y="7"
                    class="wave-layer wave-layer-4"
                  />
                </g>
              </svg>
            </div>
          </Transition>
        </div>
      </Transition>
    </div>
  </Transition>

  <!-- 全屏 Hero 首页向下滚动指示器 -->
  <button
    v-if="显示滚动指示器"
    type="button"
    class="scroll-down-indicator"
    aria-label="向下滚动到正文"
    title="向下滚动"
    @click="滚动到主内容"
  >
    <Icon icon="material-symbols:keyboard-double-arrow-down-rounded" />
  </button>
</template>

<style scoped>
.top-gradient-highlight {
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  height: 180px;
  background: linear-gradient(to bottom, rgba(255, 255, 255, 0.5) 0%, rgba(255, 255, 255, 0.3) 30%, rgba(255, 255, 255, 0.15) 60%, rgba(255, 255, 255, 0.05) 80%, transparent 100%);
  pointer-events: none;
  z-index: 20;
  transition: all 0.2s cubic-bezier(0.4, 0, 0.2, 1);
}

.wallpaper-enter-active,
.wallpaper-leave-active {
  transition: opacity 0.6s ease, transform 0.6s ease;
}

.wallpaper-enter-from,
.wallpaper-leave-to {
  opacity: 0;
  transform: translateY(-10px);
}

.banner-exclusive-content {
  position: absolute;
  inset: 0;
  pointer-events: none;
  overflow: hidden;
}

.banner-content-enter-active,
.banner-content-leave-active {
  transition: opacity 0.4s ease;
}

.banner-content-enter-from,
.banner-content-leave-to {
  opacity: 0;
}

.banner-fade-up-enter-active,
.banner-fade-up-leave-active {
  transition: opacity 0.4s cubic-bezier(0.4, 0, 0.2, 1), transform 0.4s cubic-bezier(0.4, 0, 0.2, 1);
}

.banner-fade-up-enter-from,
.banner-fade-up-leave-to {
  opacity: 0;
  transform: translateY(20px);
}

.dark .top-gradient-highlight {
  background: linear-gradient(to bottom, rgba(0, 0, 0, 0.5) 0%, rgba(0, 0, 0, 0.3) 30%, rgba(0, 0, 0, 0.15) 60%, rgba(0, 0, 0, 0.05) 80%, transparent 100%);
}

/* Wallpaper Wrapper */
#wallpaper-wrapper {
  position: relative;
  width: 100%;
  overflow: hidden;
  z-index: 0;
}

/* 全屏壁纸模式 - Hero：固定全屏壁纸 */
#wallpaper-wrapper.wallpaper-fullscreen--hero {
  position: fixed;
  inset: 0;
  width: 100%;
  height: 100vh;
  height: 100lvh;
  min-height: unset;
  max-height: unset;
  z-index: -1;
  opacity: 1;
  pointer-events: none;
  overflow: hidden;
  transform: none;
}

#wallpaper-wrapper.wallpaper-fullscreen--hero .wallpaper-slide img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  object-position: center;
  transform: scale(1.05);
  filter: blur(var(--fullscreen-blur, 0px));
  opacity: 1;
  transition: filter 0.12s linear, transform 6s ease-out;
}

/* 全屏壁纸模式 - 经典：文档流全屏壁纸 */
#wallpaper-wrapper.wallpaper-fullscreen--classic {
  position: relative;
  width: 100%;
  height: 100vh;
  opacity: 1;
  z-index: 0;
}

#wallpaper-wrapper.wallpaper-fullscreen--classic.wallpaper-subpage {
  height: max(45vh, 380px);
  display: flex;
  align-items: center;
  justify-content: center;
}

#wallpaper-wrapper.wallpaper-fullscreen--classic .wallpaper-slide img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  object-position: center;
  transform: scale(1.05);
  filter: none;
  opacity: 1;
}

@media (max-width: 1023px) {
  #wallpaper-wrapper.wallpaper-fullscreen--classic.wallpaper-subpage {
    display: none;
  }
}

#wallpaper-wrapper.wallpaper-overlay {
  position: fixed;
  inset: 0 !important;
  width: 100% !important;
  height: 100% !important;
  z-index: -1 !important;
  opacity: var(--overlay-opacity, 0.8) !important;
  pointer-events: none !important;
  overflow: hidden !important;
  min-height: unset !important;
  max-height: unset !important;
  transform: none !important;
  transition: opacity 0.6s ease !important;
}

#wallpaper-wrapper.wallpaper-overlay .wallpaper-slide img {
  width: 100% !important;
  height: 100% !important;
  object-fit: cover !important;
  object-position: center !important;
  filter: blur(var(--overlay-blur, 0px));
}

/* Banner mode */
#wallpaper-wrapper.banner-mode {
  height: 65vh;
  min-height: 420px;
  display: flex;
  align-items: center;
  justify-content: center;
  margin-top: -64px;
  padding-top: 64px;
}

.wallpaper-image-container {
  position: absolute;
  inset: 0;
  z-index: 0;
  overflow: hidden;
  contain: paint;
}

.wallpaper-slide {
  position: absolute;
  inset: 0;
  opacity: 0;
  overflow: hidden;
  transition: opacity 1.5s ease-in-out;
}

.wallpaper-slide.active {
  opacity: 1;
}

.wallpaper-slide img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  transform: scale(1);
  transition: transform 6s ease-out, filter 0.3s ease;
}

.banner-mode .wallpaper-slide.active img {
  animation: kenBurns 6s ease-out forwards;
}

@keyframes kenBurns {
  0% { transform: scale(1); }
  100% { transform: scale(1.1); }
}

.banner-dim-overlay {
  position: absolute;
  inset: 0;
  z-index: 1;
  background: rgba(0, 0, 0, 0.15);
  pointer-events: none;
}

.banner-bottom-fade {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  height: 40%;
  z-index: 1;
  background: linear-gradient(to bottom, transparent 0%, var(--page-bg) 100%);
  pointer-events: none;
}

.banner-home-text-overlay {
  position: absolute;
  inset: 0;
  z-index: 2;
  display: flex;
  align-items: center;
  justify-content: center;
  text-align: center;
  color: #fff;
  padding: 1rem;
  user-select: none;
  pointer-events: none;
}

.banner-text-content {
  width: 80%;
  max-width: 900px;
  margin-bottom: 0;
  pointer-events: auto;
}

.banner-title {
  font-size: 3.5rem;
  font-weight: 700;
  margin-bottom: 0.75rem;
  text-shadow: 0 4px 24px rgba(0, 0, 0, 0.6);
  animation: banner-fadeInUp 0.6s ease-out both;
}

.banner-subtitle {
  font-size: 1.5rem;
  font-weight: 400;
  opacity: 0.95;
  text-shadow: 0 2px 16px rgba(0, 0, 0, 0.6);
  animation: banner-fadeInUp 0.6s ease-out 0.2s both;
  height: 2.25rem;
  line-height: 2.25rem;
}

/* 首页横幅标题下方的快捷链接行（半透明圆按钮） */
.banner-links {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 0.75rem;
  margin-top: 1.25rem;
  animation: banner-fadeInUp 0.3s ease-out 0.5s both;
}

.banner-link {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 2.75rem;
  height: 2.75rem;
  padding: 0;
  border-radius: 9999px;
  color: rgba(255, 255, 255, 0.92);
  background: rgba(255, 255, 255, 0.14);
  border: 1px solid rgba(255, 255, 255, 0.18);
  backdrop-filter: blur(8px);
  -webkit-backdrop-filter: blur(8px);
  font-size: 1.25rem;
  text-decoration: none;
  transition: background-color 0.25s ease, color 0.25s ease;
}

/* 图标跟随按钮颜色（SVG 默认 fill 为黑，需显式指定） */
.banner-link svg {
  flex-shrink: 0;
  width: 1.25em;
  height: 1.25em;
  fill: currentColor;
}

.banner-link:hover,
.banner-link:focus-visible {
  background: rgba(255, 255, 255, 0.26);
  color: #fff;
}

/* 名称：绝对定位浮层，默认收起，悬停/聚焦时显示，不改变按钮尺寸和位置 */
.banner-link-name {
  position: absolute;
  top: calc(100% + 0.5rem);
  left: 50%;
  padding: 0.3rem 0.6rem;
  border-radius: 0.5rem;
  border: 1px solid rgba(255, 255, 255, 0.16);
  background: rgba(15, 23, 42, 0.72);
  color: #fff;
  font-size: 0.8rem;
  line-height: 1.25;
  white-space: nowrap;
  opacity: 0;
  visibility: hidden;
  pointer-events: none;
  transform: translate(-50%, -0.25rem);
  transition: opacity 0.18s ease, transform 0.18s ease, visibility 0.18s ease;
}

.banner-link:hover .banner-link-name,
.banner-link:focus-visible .banner-link-name {
  opacity: 1;
  visibility: visible;
  transform: translate(-50%, 0);
}

/* GitHub 默认常驻显示名称 */
.banner-link-text .banner-link-name {
  opacity: 1;
  visibility: visible;
  transform: translate(-50%, 0);
}

/* 悬停或聚焦其他链接时，只隐藏常驻显示的 GitHub 名称浮层，不影响布局 */
.banner-links:has(.banner-link:hover, .banner-link:focus-visible)
  .banner-link-text:not(:hover):not(:focus-visible)
  .banner-link-name {
  opacity: 0;
  visibility: hidden;
}


/* 文章页元信息层 */
.banner-post-meta-overlay {
  position: absolute;
  inset: 0;
  z-index: 2;
  display: flex;
  align-items: center;
  justify-content: center;
  text-align: center;
  color: #fff;
  padding: 1rem;
  user-select: none;
  pointer-events: none;
}

.banner-post-title {
  font-size: clamp(2rem, 4vw, 3rem);
  font-weight: 700;
  line-height: 1.2;
  margin-bottom: 0.75rem;
  text-shadow: 0 4px 24px rgba(0, 0, 0, 0.65);
  animation: banner-fadeInUp 0.6s ease-out both;
}

.banner-post-description-wrap {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.75rem;
  animation: banner-fadeInUp 0.6s ease-out 0.2s both;
}

.banner-post-description-divider {
  height: 1px;
  width: 3rem;
  background: rgba(255, 255, 255, 0.6);
  box-shadow: 0 1px 8px rgba(0, 0, 0, 0.45);
}

.banner-post-description {
  position: relative;
  max-width: min(50rem, 78vw);
  padding: 0.85rem 2.25rem;
  border-radius: var(--radius-large);
  background: rgba(0, 0, 0, 0.16);
  font-size: 0.95rem;
  line-height: 1.7;
  font-weight: 400;
  text-align: left;
  color: rgba(255, 255, 255, 0.85);
  text-shadow: 0 2px 16px rgba(0, 0, 0, 0.6);
  text-wrap: pretty;
}

.banner-post-description-quote {
  position: absolute;
  color: rgba(255, 255, 255, 0.35);
  font-size: 1.5rem;
  pointer-events: none;
}

.banner-post-description-quote-start {
  top: 0.45rem;
  left: 0.5rem;
  transform: rotate(180deg);
}

.banner-post-description-quote-end {
  right: 0.5rem;
  bottom: 0.45rem;
}

/* 其他页面标题层 */
.banner-page-title-overlay {
  position: absolute;
  inset: 0;
  z-index: 2;
  display: flex;
  align-items: center;
  justify-content: center;
  text-align: center;
  color: #fff;
  padding: 1rem;
  user-select: none;
  pointer-events: none;
}

.banner-page-title {
  font-size: clamp(2rem, 4vw, 3rem);
  font-weight: 700;
  line-height: 1.2;
  text-shadow: 0 4px 24px rgba(0, 0, 0, 0.65);
  animation: banner-fadeInUp 0.6s ease-out both;
}

@keyframes banner-fadeInUp {
  from {
    opacity: 0;
    transform: translateY(30px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

/* Waves */
#header-waves {
  position: absolute;
  left: 0;
  right: 0;
  bottom: -1px;
  width: 100%;
  height: 10vh;
  max-height: 150px;
  min-height: 50px;
  isolation: isolate;
  contain: layout style;
  margin-bottom: -1px;
  will-change: transform;
  transform: translateZ(0);
  backface-visibility: hidden;
}

@media (min-width: 768px) {
  #header-waves {
    height: 15vh;
  }
}

.waves {
  overflow: hidden;
  z-index: 5;
  transform: translateZ(0);
  will-change: transform;
  contain: layout style;
}

.waves svg {
  width: 100%;
  height: 100%;
  display: block;
  transform: translateZ(0);
  backface-visibility: hidden;
}

@media (max-width: 1023px) {
  .waves svg {
    min-height: 60px;
  }

  .waves {
    bottom: -1px !important;
    position: absolute !important;
  }
}

.wave-layer {
  fill: var(--page-bg);
}

.wave-layer-1 {
  opacity: 0.25;
}

.wave-layer-2 {
  opacity: 0.5;
}

.wave-layer-3 {
  opacity: 0.65;
}

.wave-layer-4 {
  opacity: 0.75;
}

#header-waves .parallax {
  will-change: transform;
  transform: translateZ(0);
  backface-visibility: hidden;
}

#header-waves .parallax use {
  animation: wave 25s cubic-bezier(0.5, 0.5, 0.45, 0.5) infinite;
  will-change: transform;
  transform: translateZ(0);
  backface-visibility: hidden;
}

#header-waves .parallax use:nth-child(1) {
  animation-delay: -2s;
  animation-duration: 7s;
}

#header-waves .parallax use:nth-child(2) {
  animation-delay: -3s;
  animation-duration: 10s;
}

#header-waves .parallax use:nth-child(3) {
  animation-delay: -4s;
  animation-duration: 13s;
}

#header-waves .parallax use:nth-child(4) {
  animation-delay: -5s;
  animation-duration: 20s;
}

@keyframes wave {
  0% {
    transform: translate3d(-90px, 0, 0);
  }
  100% {
    transform: translate3d(85px, 0, 0);
  }
}

/* 全屏 Hero 滚动指示器 */
.scroll-down-indicator {
  position: fixed;
  bottom: 5rem;
  left: 50%;
  transform: translateX(-50%);
  z-index: 30;
  width: 2.75rem;
  height: 2.75rem;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border: 1px solid rgba(255, 255, 255, 0.35);
  border-radius: 9999px;
  background: rgba(0, 0, 0, 0.28);
  color: #fff;
  font-size: 1.5rem;
  cursor: pointer;
  backdrop-filter: blur(6px);
  transition: background-color 0.2s ease;
  animation: scroll-down-bounce 1.6s ease-in-out infinite;
}

.scroll-down-indicator:hover {
  background: rgba(0, 0, 0, 0.45);
}

@keyframes scroll-down-bounce {
  0%, 100% { transform: translate(-50%, 0); }
  50% { transform: translate(-50%, 8px); }
}

@media (max-width: 768px) {
  .scroll-down-indicator {
    bottom: 3.5rem;
  }
}

/* 移动端 Banner 高度优化 */
@media (max-width: 480px) {
  #wallpaper-wrapper.banner-mode {
    height: 70vh !important;
    min-height: 450px;
  }
}

@media (min-width: 481px) and (max-width: 640px) {
  #wallpaper-wrapper.banner-mode {
    height: 75vh !important;
    min-height: 500px;
  }
}

@media (min-width: 641px) and (max-width: 767px) {
  #wallpaper-wrapper.banner-mode {
    height: 72vh !important;
    min-height: 520px;
  }
}

@media (min-width: 768px) and (max-width: 1023px) {
  #wallpaper-wrapper.banner-mode {
    height: 70vh !important;
    min-height: 500px;
  }
}

/* 横屏模式优化 */
@media (max-width: 1023px) and (orientation: landscape) {
  #wallpaper-wrapper.banner-mode {
    height: 60vh !important;
    min-height: 300px;
  }
}

/* 基于屏幕高度的 Banner 优化 */
@media (max-height: 500px) {
  #wallpaper-wrapper.banner-mode {
    height: 85vh !important;
    min-height: 350px;
  }
}

@media (min-height: 501px) and (max-height: 600px) {
  #wallpaper-wrapper.banner-mode {
    height: 80vh !important;
    min-height: 400px;
  }
}

@media (min-height: 601px) and (max-height: 700px) {
  #wallpaper-wrapper.banner-mode {
    height: 75vh !important;
    min-height: 450px;
  }
}
</style>
