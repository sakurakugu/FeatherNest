<script setup lang="ts">
/* global HTMLElement, SVGUseElement, SVGPathElement, ResizeObserver, requestAnimationFrame, cancelAnimationFrame, getComputedStyle, performance */
import { computed, nextTick, onBeforeUnmount, onMounted, ref, useId, watch } from 'vue'

/** 单个目录条目，和目录组件保持同一结构 */
interface TocItem {
  id: string
  text: string
  level: number
}

interface Point {
  x: number
  y: number
}

interface RailNode extends Point {
  numberWidth: number
  numberHeight: number
  numberRadius: number
}

interface RailGeometry {
  nodes: RailNode[]
  points: Point[]
  cum: number[]
  nodeLengths: number[]
  total: number
  d: string
  width: number
  height: number
}

interface SpringConfig {
  k: number
  c: number
  m: number
}

const props = defineProps<{
  toc: TocItem[]
  /** 目录内容容器，指针会绝对定位在它的坐标体系里 */
  container: HTMLElement | null
  /** 目录所在的滚动容器，留空表示跟随窗口滚动 */
  scrollRoot?: HTMLElement | null
}>()

const emit = defineEmits<{
  (e: 'covered-change', count: number): void
}>()

/** 指针最多需要移动这么多才允许调头，避免在折点附近来回翻转 */
const TURN_THRESHOLD = 2
/** 顶部阅读线相对顶栏向下偏移的上限 */
const READING_OFFSET = 96
/** 指针弹簧：跟手又不生硬 */
const TRAVEL_SPRING: SpringConfig = { k: 140, c: 26, m: 0.6 }
/** 调头弹簧 */
const TURN_SPRING: SpringConfig = { k: 260, c: 30, m: 1 }

class Spring {
  value = 0
  target = 0
  velocity = 0
  private readonly config: SpringConfig

  constructor(config: SpringConfig) {
    this.config = config
  }

  jump(value: number) {
    this.value = value
    this.target = value
    this.velocity = 0
  }

  step(dt: number) {
    const steps = Math.max(1, Math.ceil(dt * 240))
    const h = dt / steps
    for (let i = 0; i < steps; i++) {
      const acceleration =
        (-this.config.k * (this.value - this.target) - this.config.c * this.velocity) /
        this.config.m
      this.velocity += acceleration * h
      this.value += this.velocity * h
    }
    if (this.settled) this.jump(this.target)
  }

  get settled() {
    return Math.abs(this.value - this.target) < 0.01 && Math.abs(this.velocity) < 0.01
  }
}

/** 按节点位置生成一条带折角的轨道 */
function buildGeometry(nodes: RailNode[], height: number): RailGeometry {
  const points: Point[] = [{ x: nodes[0].x, y: 0 }, nodes[0]]
  const nodePointIndexes = [1]

  for (let i = 1; i < nodes.length; i++) {
    const previous = nodes[i - 1]
    const next = nodes[i]
    if (previous.x !== next.x) {
      const bend = (next.y - previous.y) * 0.3
      points.push({ x: previous.x, y: previous.y + bend }, { x: next.x, y: next.y - bend })
    }
    points.push(next)
    nodePointIndexes.push(points.length - 1)
  }

  const cum = [0]
  for (let i = 1; i < points.length; i++) {
    cum.push(cum[i - 1] + Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y))
  }

  return {
    nodes,
    points,
    cum,
    nodeLengths: nodePointIndexes.map((index) => cum[index]),
    total: cum[cum.length - 1],
    d: points.map((point, index) => `${index ? 'L' : 'M'}${point.x} ${point.y}`).join(' '),
    width: Math.max(...nodes.map((node) => node.x)) + 9,
    height,
  }
}

/** 取出轨道上距离起点为 distance 的坐标 */
function pointAt(geometry: RailGeometry, distance: number): Point {
  const { points, cum } = geometry
  let index = 1
  while (index < cum.length - 1 && cum[index] < distance) index++

  const segmentLength = cum[index] - cum[index - 1]
  const ratio =
    segmentLength > 0 ? Math.min(1, Math.max(0, (distance - cum[index - 1]) / segmentLength)) : 0

  return {
    x: points[index - 1].x + (points[index].x - points[index - 1].x) * ratio,
    y: points[index - 1].y + (points[index].y - points[index - 1].y) * ratio,
  }
}

const geometry = ref<RailGeometry | null>(null)
const numberNodes = computed(() => geometry.value?.nodes.filter((node) => node.numberWidth > 0) ?? [])
const planeRef = ref<SVGUseElement | null>(null)
const planeOutlineRef = ref<SVGUseElement | null>(null)
const progressRef = ref<SVGPathElement | null>(null)
const trackCoverRef = ref<SVGPathElement | null>(null)
/** 让虚线轨道在节点内部断开，也避免圆点里露出虚线 */
const railMaskId = `toc-rail-mask-${useId()}`
/** 隐藏已走过的虚线，避免从实线的抗锯齿边缘透出 */
const trackMaskId = `toc-track-mask-${useId()}`
/** 数字方框使用固定坐标遮罩，让箭头与方框实际重叠的部分渐变为半透明 */
const planeMaskId = `toc-plane-mask-${useId()}`
const numberClipId = `toc-number-clip-${useId()}`
const numberFeatherId = `toc-number-feather-${useId()}`
const planeShapeId = `toc-plane-shape-${useId()}`

const travel = new Spring(TRAVEL_SPRING)
const turn = new Spring(TURN_SPRING)
turn.jump(180)

let planeX = 0
let planeY = 0
let facing = 1
let turnFrom = 0
let placed = false
let pinned: number | null = null
let userScrolled = false
let raf = 0
let lastFrame = 0
let resizeObserver: ResizeObserver | null = null
let observedContainer: HTMLElement | null = null
let contentObserver: ResizeObserver | null = null
let watchedContent: HTMLElement | null = null
/** 已经通知给父组件的已走过节点数 */
let reportedCovered = -1

function 获取徽章相对位置(badge: HTMLElement, container: HTMLElement) {
  // 使用 offset 链路计算相对坐标，避免面板入场缩放动画让测量的导轨坐标偏小。
  let x = 0
  let y = 0
  let current: HTMLElement | null = badge
  while (current && current !== container) {
    x += current.offsetLeft
    y += current.offsetTop
    current = current.offsetParent instanceof HTMLElement ? current.offsetParent : null
  }
  if (current === container) {
    return { x: x + badge.offsetWidth / 2, y: y + badge.offsetHeight / 2 }
  }
  const rect = badge.getBoundingClientRect()
  const base = container.getBoundingClientRect()
  return {
    x: rect.left + rect.width / 2 - base.left,
    y: rect.top + rect.height / 2 - base.top,
  }
}

function measure() {
  const container = props.container
  if (!container || !container.offsetParent) return

  const badges = Array.from(container.querySelectorAll<HTMLElement>('.toc-badge'))
  if (!badges.length || badges.length !== props.toc.length) return

  const nodes = badges.map((badge) => {
    const center = 获取徽章相对位置(badge, container)
    const numbered = badge.classList.contains('toc-badge-index')
    const style = getComputedStyle(badge)
    return {
      x: center.x,
      y: center.y,
      numberWidth: numbered ? Number.parseFloat(style.width) || badge.offsetWidth : 0,
      numberHeight: numbered ? Number.parseFloat(style.height) || badge.offsetHeight : 0,
      numberRadius: numbered ? Number.parseFloat(style.borderTopLeftRadius) || 0 : 0,
    }
  })

  const next = buildGeometry(nodes, container.offsetHeight)
  const current = geometry.value
  if (
    current &&
    current.height === next.height &&
    current.nodes.length === next.nodes.length &&
    current.nodes.every(
      (node, index) =>
        node.x === next.nodes[index].x &&
        node.y === next.nodes[index].y &&
        node.numberWidth === next.nodes[index].numberWidth &&
        node.numberHeight === next.nodes[index].numberHeight &&
        node.numberRadius === next.nodes[index].numberRadius,
    )
  ) {
    return
  }
  geometry.value = next
}

/** 正文区（图片加载、折叠展开等）尺寸变化时重新同步指针 */
function watchContent() {
  const first = props.toc[0]
  const content = first ? document.getElementById(first.id)?.parentElement : null
  if (!content || content === watchedContent) return
  contentObserver?.disconnect()
  contentObserver = new ResizeObserver(() => sync())
  contentObserver.observe(content)
  watchedContent = content
}

function readHeaderHeight() {
  return (
    Number.parseFloat(
      getComputedStyle(document.documentElement).getPropertyValue('--app-header-height'),
    ) || 0
  )
}

function aim(distance: number) {
  if ((distance - turnFrom) * facing > 0) {
    turnFrom = distance
  } else if (Math.abs(distance - turnFrom) > TURN_THRESHOLD) {
    facing = facing > 0 ? -1 : 1
    turnFrom = distance
  }
  travel.target = distance
  kick()
}

function pose(distance: number) {
  const current = geometry.value
  if (!current || !current.total) return

  const point = pointAt(current, distance)
  const behind = pointAt(current, Math.max(0, distance - 1))
  const ahead = pointAt(current, Math.min(current.total, distance + 1))

  planeX = point.x
  planeY = point.y
  const dashOffset = String(1 - distance / current.total)
  progressRef.value?.setAttribute('stroke-dashoffset', dashOffset)
  trackCoverRef.value?.setAttribute('stroke-dashoffset', dashOffset)

  const covered = current.nodeLengths.filter((length) => length <= distance + 0.5).length
  if (covered !== reportedCovered) {
    reportedCovered = covered
    emit('covered-change', covered)
  }

  const angle =
    (Math.atan2(ahead.y - behind.y, ahead.x - behind.x) * 180) / Math.PI +
    90 +
    (facing < 0 ? 180 : 0)
  turn.target = angle + 360 * Math.round((turn.target - angle) / 360)
}

function renderPlane() {
  const plane = planeRef.value
  const outline = planeOutlineRef.value
  if (!plane || !outline || !placed) return
  const transform = `translate(${planeX} ${planeY}) rotate(${turn.value})`
  plane.setAttribute('transform', transform)
  outline.setAttribute('transform', transform)
  plane.style.visibility = 'visible'
  outline.style.visibility = 'visible'
}

function tick(now: number) {
  const dt = Math.min(0.05, (now - lastFrame) / 1000)
  lastFrame = now

  travel.step(dt)
  pose(travel.value)
  turn.step(dt)
  renderPlane()

  if (travel.settled && turn.settled) {
    raf = 0
    return
  }
  raf = requestAnimationFrame(tick)
}

function kick() {
  if (raf) return
  lastFrame = performance.now()
  raf = requestAnimationFrame(tick)
}

function 获取滚动状态() {
  const root = props.scrollRoot
  if (root) {
    return {
      scrollTop: root.scrollTop,
      viewportHeight: root.clientHeight,
      maxScrollRemaining: root.scrollHeight - root.scrollTop - root.clientHeight,
      topOffset: root.getBoundingClientRect().top,
    }
  }
  return {
    scrollTop: window.scrollY,
    viewportHeight: window.innerHeight,
    maxScrollRemaining: document.documentElement.scrollHeight - window.innerHeight - window.scrollY,
    topOffset: 0,
  }
}

function sync() {
  const current = geometry.value
  const container = props.container
  if (!current || !container || !container.offsetParent) return

  watchContent()

  if (pinned !== null) {
    aim(current.nodeLengths[pinned] ?? current.nodeLengths[0])
    return
  }

  const 滚动状态 = 获取滚动状态()
  const scrollY = 滚动状态.scrollTop
  const viewportHeight = 滚动状态.viewportHeight
  const maxScroll = Math.max(0, 滚动状态.maxScrollRemaining)
  const readingLine = Math.min(READING_OFFSET, scrollY) + readHeaderHeight()
  const threshold = readingLine + Math.max(0, viewportHeight - readingLine - maxScroll)

  const tops = props.toc.map((item) => {
    const element = document.getElementById(item.id)
    return element ? element.getBoundingClientRect().top - 滚动状态.topOffset : Number.POSITIVE_INFINITY
  })

  let currentIndex = -1
  for (let i = tops.length - 1; i >= 0; i--) {
    if (tops[i] <= threshold) {
      currentIndex = i
      break
    }
  }

  let distance: number
  if (currentIndex === -1) {
    // 还没到第一个标题时，指针停在轨道起点（标题上方），而不是停在标题上
    distance = 0
  } else if (currentIndex === current.nodeLengths.length - 1) {
    distance = current.nodeLengths[currentIndex]
  } else {
    const span = tops[currentIndex + 1] - tops[currentIndex]
    const ratio = span > 0 ? (threshold - tops[currentIndex]) / span : 0
    distance =
      current.nodeLengths[currentIndex] +
      Math.min(1, Math.max(0, ratio)) *
        (current.nodeLengths[currentIndex + 1] - current.nodeLengths[currentIndex])
  }

  aim(distance)

  if (!placed && current.nodeLengths.length) {
    placed = true
    travel.jump(distance)
    pose(distance)
    turn.jump(turn.target)
    renderPlane()
  }
}

function scrollToIndex(index: number) {
  pinned = index
  userScrolled = false
  sync()
}

function handleScroll() {
  if (pinned !== null && userScrolled) pinned = null
  sync()
}

function markUserScrolled() {
  userScrolled = true
}

function handleResize() {
  measure()
  sync()
}

let 已绑定滚动目标: HTMLElement | Window = window

function bindEvents() {
  已绑定滚动目标 = props.scrollRoot ?? window
  const target = 已绑定滚动目标 as EventTarget
  target.addEventListener('scroll', handleScroll as EventListener, { passive: true })
  target.addEventListener('wheel', markUserScrolled as EventListener, { passive: true })
  target.addEventListener('touchstart', markUserScrolled as EventListener, { passive: true })
  target.addEventListener('pointerdown', markUserScrolled as EventListener)
  target.addEventListener('keydown', markUserScrolled as EventListener)
  window.addEventListener('resize', handleResize)
}

function unbindEvents() {
  const target = 已绑定滚动目标 as EventTarget
  target.removeEventListener('scroll', handleScroll as EventListener)
  target.removeEventListener('wheel', markUserScrolled as EventListener)
  target.removeEventListener('touchstart', markUserScrolled as EventListener)
  target.removeEventListener('pointerdown', markUserScrolled as EventListener)
  target.removeEventListener('keydown', markUserScrolled as EventListener)
  window.removeEventListener('resize', handleResize)
}

function bindContainer(container: HTMLElement | null) {
  if (observedContainer === container) return
  if (observedContainer) resizeObserver?.unobserve(observedContainer)
  observedContainer = container
  if (!container) return

  if (!resizeObserver) {
    resizeObserver = new ResizeObserver(() => {
      measure()
      sync()
    })
  }
  resizeObserver.observe(container)
}

watch(
  () => props.container,
  (container) => {
    bindContainer(container)
    measure()
    sync()
  },
  { flush: 'post' },
)

watch(
  () => props.toc,
  () => {
    placed = false
    pinned = null
    reportedCovered = -1
    measure()
    sync()
  },
  { flush: 'post' },
)

watch(
  () => props.scrollRoot,
  () => {
    unbindEvents()
    bindEvents()
    placed = false
    pinned = null
    reportedCovered = -1
    measure()
    sync()
  },
  { flush: 'post' },
)

watch(geometry, () => {
  if (!geometry.value) return
  nextTick(() => {
    if (!geometry.value) return
    sync()
    pose(travel.value)
    renderPlane()
  })
})

onMounted(() => {
  bindEvents()
  bindContainer(props.container)
  measure()
  sync()
})

onBeforeUnmount(() => {
  unbindEvents()
  resizeObserver?.disconnect()
  resizeObserver = null
  contentObserver?.disconnect()
  contentObserver = null
  watchedContent = null
  if (raf) {
    cancelAnimationFrame(raf)
    raf = 0
  }
})

function refresh() {
  measure()
  sync()
}

defineExpose({ scrollToIndex, refresh })
</script>

<template>
  <template v-if="geometry">
    <svg
      class="toc-rail"
      aria-hidden="true"
      :width="geometry.width"
      :height="geometry.height"
      :viewBox="`0 0 ${geometry.width} ${geometry.height}`"
    >
      <defs>
        <mask
          :id="railMaskId"
          maskUnits="userSpaceOnUse"
          x="-8"
          y="-8"
          :width="geometry.width + 16"
          :height="geometry.height + 16"
        >
          <rect
            x="-8"
            y="-8"
            :width="geometry.width + 16"
            :height="geometry.height + 16"
            fill="white"
          />
          <circle
            v-for="(node, index) in geometry.nodes"
            :key="index"
            :cx="node.x"
            :cy="node.y"
            r="4.5"
            fill="black"
          />
        </mask>
        <mask
          :id="trackMaskId"
          maskUnits="userSpaceOnUse"
          x="-8"
          y="-8"
          :width="geometry.width + 16"
          :height="geometry.height + 16"
        >
          <rect
            x="-8"
            y="-8"
            :width="geometry.width + 16"
            :height="geometry.height + 16"
            fill="white"
          />
          <!-- 遮罩比轨道两侧各宽 1px，完整去除虚线的抗锯齿边缘 -->
          <path
            ref="trackCoverRef"
            :d="geometry.d"
            fill="none"
            stroke="black"
            stroke-width="3.25"
            stroke-linecap="round"
            stroke-linejoin="round"
            pathLength="1"
            stroke-dasharray="1 1"
            stroke-dashoffset="1"
          />
        </mask>
      </defs>
      <g :mask="`url(#${railMaskId})`">
        <path class="toc-rail-track" :d="geometry.d" :mask="`url(#${trackMaskId})`" />
        <path
          ref="progressRef"
          class="toc-rail-progress"
          :d="geometry.d"
          pathLength="1"
          stroke-dasharray="1 1"
          stroke-dashoffset="1"
        />
      </g>
    </svg>
    <svg
      class="toc-plane"
      aria-hidden="true"
      :width="geometry.width"
      :height="geometry.height"
      :viewBox="`0 0 ${geometry.width} ${geometry.height}`"
    >
      <defs>
        <path
          :id="planeShapeId"
          d="M12 2 20.5 21 12 17.5 3.5 21z"
          transform="scale(0.6666667) translate(-12 -12)"
        />
        <filter
          :id="numberFeatherId"
          filterUnits="userSpaceOnUse"
          x="-8"
          y="-8"
          :width="geometry.width + 16"
          :height="geometry.height + 16"
        >
          <!-- 将渐变收在方框内部，进入边缘时逐渐降低不透明度 -->
          <feMorphology operator="erode" radius="1.5" />
          <feGaussianBlur stdDeviation="0.75" />
        </filter>
        <clipPath :id="numberClipId" clipPathUnits="userSpaceOnUse">
          <rect
            v-for="(node, index) in numberNodes"
            :key="index"
            :x="node.x - node.numberWidth / 2"
            :y="node.y - node.numberHeight / 2"
            :width="node.numberWidth"
            :height="node.numberHeight"
            :rx="node.numberRadius"
          />
        </clipPath>
        <mask
          :id="planeMaskId"
          maskUnits="userSpaceOnUse"
          x="-8"
          y="-8"
          :width="geometry.width + 16"
          :height="geometry.height + 16"
        >
          <rect
            x="-8"
            y="-8"
            :width="geometry.width + 16"
            :height="geometry.height + 16"
            fill="white"
          />
          <g :clip-path="`url(#${numberClipId})`" opacity="0.5">
            <rect
              v-for="(node, index) in numberNodes"
              :key="index"
              :x="node.x - node.numberWidth / 2"
              :y="node.y - node.numberHeight / 2"
              :width="node.numberWidth"
              :height="node.numberHeight"
              :rx="node.numberRadius"
              fill="black"
              :filter="`url(#${numberFeatherId})`"
            />
          </g>
        </mask>
      </defs>
      <!-- 填充和阴影一起接受遮罩，轮廓单独保留 -->
      <g :mask="`url(#${planeMaskId})`">
        <use ref="planeRef" class="toc-plane-body" :href="`#${planeShapeId}`" />
      </g>
      <use ref="planeOutlineRef" class="toc-plane-outline" :href="`#${planeShapeId}`" />
    </svg>
  </template>
</template>

<style scoped>
.toc-rail {
  position: absolute;
  left: 0;
  top: 0;
  overflow: visible;
  pointer-events: none;
}

.toc-rail-track {
  fill: none;
  stroke: color-mix(in srgb, var(--text-primary) 22%, transparent);
  stroke-width: 1.25;
  stroke-dasharray: 2 5;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.toc-rail-progress {
  fill: none;
  stroke: var(--el-color-primary);
  stroke-width: 1.25;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.toc-plane {
  position: absolute;
  left: 0;
  top: 0;
  z-index: 2;
  overflow: visible;
  color: var(--el-color-primary);
  pointer-events: none;
}

.toc-plane-body {
  fill: currentColor;
  stroke: currentColor;
  stroke-width: 1.5;
  stroke-linejoin: round;
  filter: drop-shadow(0 1px 2px rgba(0, 0, 0, 0.28));
  visibility: hidden;
}

.toc-plane-outline {
  fill: none;
  stroke: currentColor;
  stroke-opacity: 0.45;
  stroke-width: 1.5;
  stroke-linejoin: round;
  visibility: hidden;
}
</style>
