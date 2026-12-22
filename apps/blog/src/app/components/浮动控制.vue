<script setup lang="ts">
import { nextTick, ref, shallowRef, watch, onMounted, onUnmounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { Icon } from '@iconify/vue'
import { ContentPagination, 当前浮动分页 as 浮动分页 } from '@feathernest/ui'

const route = useRoute()
const router = useRouter()

const showBackToTop = ref(false)
const 展示分页 = shallowRef<typeof 浮动分页.value>(null)
const 浮动容器 = ref<globalThis.HTMLElement | null>(null)
const 分页动画元素 = ref<globalThis.HTMLElement | null>(null)
let 动画帧 = 0
let 动画版本 = 0
let 还原原分页: (() => void) | null = null

function 停止分页动画() {
  if (动画帧) cancelAnimationFrame(动画帧)
  动画帧 = 0
  还原原分页?.()
  还原原分页 = null
  if (分页动画元素.value) 分页动画元素.value.style.transform = ''
}

watch(
  浮动分页,
  async (分页, 上次分页) => {
    if (分页 && 分页.原始元素 === 上次分页?.原始元素) {
      展示分页.value = 分页
      return
    }

    // 中途反向时从当前画面位置继续，原分页只隐藏内容并保留布局和可见性观察。
    const 当前矩形 = 分页动画元素.value?.getBoundingClientRect()
    const 本次版本 = ++动画版本
    停止分页动画()
    const 原始元素 = 分页?.原始元素 ?? 展示分页.value?.原始元素
    if (!原始元素?.isConnected) {
      展示分页.value = null
      return
    }
    const 原始矩形 = 原始元素.getBoundingClientRect()
    if (分页) {
      展示分页.value = 分页
    } else if (
      原始矩形.bottom <= 0 ||
      原始矩形.top >= window.innerHeight ||
      原始矩形.right <= 0 ||
      原始矩形.left >= window.innerWidth
    ) {
      展示分页.value = null
      return
    }

    await nextTick()
    if (本次版本 !== 动画版本) return
    const 容器 = 浮动容器.value
    const 动画元素 = 分页动画元素.value
    if (!容器 || !动画元素) return

    const 原可见性 = 原始元素.style.visibility
    原始元素.style.visibility = 'hidden'
    还原原分页 = () => {
      原始元素.style.visibility = 原可见性
    }
    const 完成动画 = () => {
      停止分页动画()
      if (!分页) 展示分页.value = null
    }
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      完成动画()
      return
    }

    const 起点X = 当前矩形 ? 当前矩形.left + 当前矩形.width / 2 : 原始矩形.left + 原始矩形.width / 2
    // 初次浮动时从视口边缘滑入，避免原分页离屏很远时动画长时间不可见。
    const 起点Y =
      当前矩形?.top ?? Math.max(-原始矩形.height, Math.min(原始矩形.top, window.innerHeight))
    const 开始时间 = performance.now()
    console.debug('[浮动分页] 切换位置', {
      标签: 展示分页.value?.标签,
      方向: 分页 ? '浮动' : '归位',
    })

    const 更新动画 = (时间: number) => {
      if (!原始元素.isConnected) {
        完成动画()
        展示分页.value = null
        return
      }
      const 进度 = Math.min((时间 - 开始时间) / 300, 1)
      const 缓动进度 = 1 - (1 - 进度) ** 3
      const 容器矩形 = 容器.getBoundingClientRect()
      // 归位过程中继续读取目标坐标，持续滚动时也能准确落到原分页的位置。
      const 目标矩形 = 分页 ? 容器矩形 : 原始元素.getBoundingClientRect()
      const 目标X = 目标矩形.left + 目标矩形.width / 2
      const 偏移X = 起点X + (目标X - 起点X) * 缓动进度 - (容器矩形.left + 容器矩形.width / 2)
      const 偏移Y = 起点Y + (目标矩形.top - 起点Y) * 缓动进度 - 容器矩形.top
      动画元素.style.transform = `translate3d(${偏移X}px, ${偏移Y}px, 0)`
      if (进度 >= 1) 完成动画()
      else 动画帧 = requestAnimationFrame(更新动画)
    }
    更新动画(开始时间)
  },
  { immediate: true },
)

const isHome = () => route.path === '/blog' || route.path === '/'

function handleScroll() {
  const scrollTop = window.pageYOffset || document.documentElement.scrollTop
  showBackToTop.value = scrollTop > 200
}

function backToTop() {
  window.scroll({ top: 0, behavior: 'smooth' })
}

function backToHome() {
  router.push('/blog')
}

let scrollHandler: () => void

onMounted(() => {
  scrollHandler = handleScroll
  window.addEventListener('scroll', scrollHandler, { passive: true })
  handleScroll()
})

onUnmounted(() => {
  window.removeEventListener('scroll', scrollHandler)
  动画版本 += 1
  停止分页动画()
})
</script>

<template>
  <div class="floating-controls">
    <div
      v-if="展示分页"
      ref="浮动容器"
      class="floating-pagination"
      :style="{ left: 展示分页.中心X + 'px' }"
    >
      <div ref="分页动画元素">
        <ContentPagination
          :current-page="展示分页.当前页"
          :total-pages="展示分页.总页数"
          :aria-label="展示分页.标签"
          :floating="false"
          @update:current-page="展示分页?.转到($event)"
        />
      </div>
    </div>
    <button v-if="!isHome()" class="floating-btn" aria-label="回到首页" @click="backToHome">
      <Icon icon="material-symbols:home-outline-rounded" />
    </button>
    <button v-show="showBackToTop" class="floating-btn" aria-label="回到顶部" @click="backToTop">
      <Icon icon="material-symbols:keyboard-arrow-up-rounded" />
    </button>
  </div>
</template>

<style scoped>
.floating-controls {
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

.floating-pagination {
  position: fixed;
  bottom: var(--floating-controls-bottom);
  transform: translateX(-50%);
  pointer-events: auto;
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
