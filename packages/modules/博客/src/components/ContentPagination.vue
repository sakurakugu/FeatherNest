<script setup lang="ts">
import type { ComponentPublicInstance } from 'vue'
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import {
  当前浮动分页元素,
  登记分页,
  更新分页可见性,
  注销分页,
} from '../composables/浮动分页'
import PaginationBar from './分页条.vue'
import PaginationOverlay from './分页浮层.vue'

const props = withDefaults(
  defineProps<{
    currentPage: number
    totalPages: number
    ariaLabel?: string
    /** 页面滚动后且原分页不在视口时，是否允许在页面底部浮动展示。 */
    floating?: boolean
  }>(),
  { ariaLabel: '分页导航', floating: true },
)

const emit = defineEmits<{
  'update:currentPage': [page: number]
}>()

const 分页条实例 = ref<ComponentPublicInstance | null>(null)
const 分页根元素 = computed<globalThis.HTMLElement | null>(() => {
  const 元素 = 分页条实例.value?.$el
  return 元素 instanceof globalThis.HTMLElement ? 元素 : null
})
const 中心X = ref(0)

const 是否展示浮层 = computed(
  () =>
    props.floating &&
    props.totalPages > 1 &&
    分页根元素.value !== null &&
    当前浮动分页元素.value === 分页根元素.value,
)

let 分页标识: symbol | null = null
let 可见性观察器: IntersectionObserver | null = null
let 尺寸观察器: ResizeObserver | null = null

function 计算中心X(element: globalThis.HTMLElement): number {
  const rect = element.getBoundingClientRect()
  return rect.left + rect.width / 2
}

function 判断在视口内(element: globalThis.HTMLElement): boolean {
  const rect = element.getBoundingClientRect()
  return (
    rect.bottom > 0 &&
    rect.top < globalThis.innerHeight &&
    rect.right > 0 &&
    rect.left < globalThis.innerWidth
  )
}

function 停止跟踪() {
  可见性观察器?.disconnect()
  可见性观察器 = null
  尺寸观察器?.disconnect()
  尺寸观察器 = null
  if (分页标识) {
    注销分页(分页标识)
    分页标识 = null
  }
}

function 启动跟踪() {
  停止跟踪()
  if (!props.floating || props.totalPages <= 1) return
  const 元素 = 分页根元素.value
  if (!元素) return
  中心X.value = 计算中心X(元素)
  分页标识 = 登记分页(元素, 判断在视口内(元素))
  if (typeof ResizeObserver !== 'undefined' && 元素.parentElement) {
    // 侧栏展开/收起或窗口尺寸变化时，原分页器的水平中心也可能变化。
    尺寸观察器 = new ResizeObserver(() => {
      中心X.value = 计算中心X(元素)
    })
    尺寸观察器.observe(元素.parentElement)
  }
  if (typeof IntersectionObserver === 'undefined') return
  可见性观察器 = new IntersectionObserver(
    (entries) => {
      const 最新 = entries[entries.length - 1]
      if (!最新 || !分页标识) return
      更新分页可见性(分页标识, 最新.isIntersecting)
    },
    { threshold: 0 },
  )
  可见性观察器.observe(元素)
}

watch(
  [() => props.totalPages, () => props.floating, 分页根元素],
  () => {
    停止跟踪()
    if (props.floating && props.totalPages > 1) 启动跟踪()
  },
  { flush: 'post' },
)

onMounted(() => {
  if (props.floating && props.totalPages > 1) 启动跟踪()
})

onBeforeUnmount(停止跟踪)
</script>

<template>
  <PaginationBar
    v-if="props.totalPages > 1"
    ref="分页条实例"
    :current-page="props.currentPage"
    :total-pages="props.totalPages"
    :aria-label="props.ariaLabel"
    @update:current-page="emit('update:currentPage', $event)"
  />
  <PaginationOverlay
    v-if="props.floating && props.totalPages > 1"
    :展示="是否展示浮层"
    :当前页="props.currentPage"
    :总页数="props.totalPages"
    :标签="props.ariaLabel"
    :原始元素="分页根元素"
    :中心横坐标="中心X"
    @update:current-page="emit('update:currentPage', $event)"
  />
</template>
