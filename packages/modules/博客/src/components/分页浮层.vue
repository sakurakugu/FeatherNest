<script setup lang="ts">
import { nextTick, onBeforeUnmount, ref, watch } from 'vue'
import PaginationBar from './分页条.vue'

const props = defineProps<{
  展示: boolean
  当前页: number
  总页数: number
  标签: string
  原始元素: globalThis.HTMLElement | null
  中心横坐标: number
}>()

const emit = defineEmits<{
  'update:currentPage': [page: number]
}>()

const 显示浮层 = ref(false)
const 浮层容器 = ref<globalThis.HTMLElement | null>(null)
const 动画元素 = ref<globalThis.HTMLElement | null>(null)
let 动画帧 = 0
let 动画版本 = 0
let 还原原分页: (() => void) | null = null

function 取消动画帧() {
  if (动画帧) cancelAnimationFrame(动画帧)
  动画帧 = 0
  if (动画元素.value) 动画元素.value.style.transform = ''
}

function 恢复原分页可见性() {
  还原原分页?.()
  还原原分页 = null
}

function 停止动画() {
  取消动画帧()
  恢复原分页可见性()
}

// 浮层显隐与 300ms 位移动画：从原分页位置滑到页面底部，归位时反向滑回。
watch(
  () => props.展示,
  async (展示) => {
    const 原始元素 = props.原始元素
    const 当前矩形 = 动画元素.value?.getBoundingClientRect()
    const 本次版本 = ++动画版本
    // 取消上一段动画，但归位动画结束前不恢复原分页，避免合并过程中同时露出两个分页条。
    取消动画帧()
    if (!原始元素?.isConnected) {
      恢复原分页可见性()
      显示浮层.value = false
      return
    }
    const 原始矩形 = 原始元素.getBoundingClientRect()
    if (展示) {
      恢复原分页可见性()
      显示浮层.value = true
      // 原分页浮动期间只隐藏内容并保留布局，避免同时看到两个分页器。
      const 原可见性 = 原始元素.style.visibility
      原始元素.style.visibility = 'hidden'
      还原原分页 = () => {
        原始元素.style.visibility = 原可见性
      }
    } else if (
      原始矩形.bottom <= 0 ||
      原始矩形.top >= window.innerHeight ||
      原始矩形.right <= 0 ||
      原始矩形.left >= window.innerWidth
    ) {
      // 原分页不在视口内（例如被移除）时不播放归位动画。
      恢复原分页可见性()
      显示浮层.value = false
      return
    }

    await nextTick()
    if (本次版本 !== 动画版本) return
    const 容器 = 浮层容器.value
    const 动画元素实例 = 动画元素.value
    if (!容器 || !动画元素实例) return

    const 完成动画 = () => {
      if (动画帧) cancelAnimationFrame(动画帧)
      动画帧 = 0
      if (props.展示) {
        // 浮动展示期间保持原分页隐藏，只结束位移动画。
        if (动画元素.value) 动画元素.value.style.transform = ''
        return
      }
      // 归位完成时同一帧恢复原分页并收起浮层，确保始终只看到一个分页条。
      取消动画帧()
      显示浮层.value = false
      恢复原分页可见性()
    }
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      完成动画()
      return
    }

    const 起点X = 当前矩形
      ? 当前矩形.left + 当前矩形.width / 2
      : 原始矩形.left + 原始矩形.width / 2
    // 初次浮动时从视口边缘滑入，避免原分页离屏很远时动画长时间不可见。
    const 起点Y =
      当前矩形?.top ?? Math.max(-原始矩形.height, Math.min(原始矩形.top, window.innerHeight))
    const 开始时间 = performance.now()

    const 更新动画 = (时间: number) => {
      if (!原始元素.isConnected) {
        停止动画()
        显示浮层.value = false
        return
      }
      const 进度 = Math.min((时间 - 开始时间) / 300, 1)
      const 缓动进度 = 1 - (1 - 进度) ** 3
      const 容器矩形 = 容器.getBoundingClientRect()
      // 归位过程中继续读取目标坐标，持续滚动时也能准确落到原分页的位置。
      const 目标矩形 = 展示 ? 容器矩形 : 原始元素.getBoundingClientRect()
      const 目标X = 目标矩形.left + 目标矩形.width / 2
      const 偏移X = 起点X + (目标X - 起点X) * 缓动进度 - (容器矩形.left + 容器矩形.width / 2)
      const 偏移Y = 起点Y + (目标矩形.top - 起点Y) * 缓动进度 - 容器矩形.top
      动画元素实例.style.transform = `translate3d(${偏移X}px, ${偏移Y}px, 0)`
      if (进度 >= 1) 完成动画()
      else 动画帧 = requestAnimationFrame(更新动画)
    }
    更新动画(开始时间)
  },
  { immediate: true },
)

onBeforeUnmount(() => {
  动画版本 += 1
  停止动画()
})
</script>

<template>
  <Teleport to="body">
    <div
      v-if="显示浮层"
      ref="浮层容器"
      class="pagination-floating-layer"
      :style="{ left: props.中心横坐标 + 'px' }"
    >
      <div ref="动画元素">
        <PaginationBar
          :current-page="props.当前页"
          :total-pages="props.总页数"
          :aria-label="props.标签"
          @update:current-page="emit('update:currentPage', $event)"
        />
      </div>
    </div>
  </Teleport>
</template>

<style scoped>
.pagination-floating-layer {
  position: fixed;
  z-index: 1200;
  bottom: var(--pagination-floating-bottom, calc(4rem + var(--app-safe-area-bottom, 0px)));
  transform: translateX(-50%);
  pointer-events: auto;
}

@media (max-width: 768px) {
  .pagination-floating-layer {
    bottom: var(--pagination-floating-bottom, calc(3.5rem + var(--app-safe-area-bottom, 0px)));
  }
}

@media (max-width: 480px) {
  .pagination-floating-layer {
    bottom: var(--pagination-floating-bottom, calc(3rem + var(--app-safe-area-bottom, 0px)));
  }
}
</style>
