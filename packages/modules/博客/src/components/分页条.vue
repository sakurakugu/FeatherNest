<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'

const props = withDefaults(
  defineProps<{
    currentPage: number
    totalPages: number
    ariaLabel?: string
  }>(),
  { ariaLabel: '分页导航' },
)

const emit = defineEmits<{
  'update:currentPage': [page: number]
}>()

/** 按 Firefly 的分页规则生成页码，中间用可点击的省略号折叠。 */
function 生成页码(current: number, total: number): (number | '...')[] {
  if (total <= 7) {
    return Array.from({ length: total }, (_, index) => index + 1)
  }
  const delta = 2
  const left = Math.max(2, current - delta)
  const right = Math.min(total - 1, current + delta)
  const pages: (number | '...')[] = [1]
  if (left > 2) pages.push('...')
  for (let page = left; page <= right; page += 1) pages.push(page)
  if (right < total - 1) pages.push('...')
  if (total > 1) pages.push(total)
  return pages
}

const 页码列表 = computed(() => 生成页码(props.currentPage, props.totalPages))
const 根元素 = ref<globalThis.HTMLElement | null>(null)
const 跳转模式 = ref(false)
const 展开的省略号索引 = ref<number | null>(null)
const 跳转值 = ref('')
const 最大页码位数 = computed(() => String(Math.max(1, props.totalPages)).length)

function 聚焦输入框() {
  void nextTick(() => {
    // 省略号输入框在 v-for 中，直接取 ref 会得到数组；通过组件根节点查找唯一的当前输入框。
    const 输入框 = 根元素.value?.querySelector<globalThis.HTMLInputElement>('.jump-input')
    if (!输入框) return
    输入框.focus()
    输入框.select()
  })
}

function 打开省略号跳转(索引: number) {
  跳转值.value = ''
  展开的省略号索引.value = 索引
  跳转模式.value = true
  聚焦输入框()
}

function 打开当前页跳转() {
  跳转值.value = ''
  展开的省略号索引.value = null
  跳转模式.value = true
  聚焦输入框()
}

function 关闭跳转() {
  跳转模式.value = false
  展开的省略号索引.value = null
  跳转值.value = ''
}

function 跳转(page: number) {
  const 目标页 = Math.min(Math.max(page, 1), props.totalPages)
  if (目标页 !== props.currentPage) emit('update:currentPage', 目标页)
  关闭跳转()
}

function 提交跳转() {
  const page = Number.parseInt(跳转值.value, 10)
  if (Number.isNaN(page)) {
    关闭跳转()
    return
  }
  跳转(page)
}

function 处理跳转输入(event: Event) {
  const 输入框 = event.currentTarget as globalThis.HTMLInputElement
  const 清理后 = 输入框.value.replace(/\D/g, '').slice(0, 最大页码位数.value)
  输入框.value = 清理后
  跳转值.value = 清理后
}

watch(
  () => [props.currentPage, props.totalPages],
  () => {
    if (跳转模式.value) 关闭跳转()
  },
)
</script>

<template>
  <nav ref="根元素" class="firefly-pagination" :aria-label="props.ariaLabel">
    <!-- 移动端简化为上一页 / 当前页 / 总页数 / 下一页，当前页可点击输入跳转。 -->
    <div class="mobile-pagination">
      <button
        type="button"
        class="page-card chevron-button"
        :disabled="props.currentPage === 1"
        aria-label="上一页"
        @click="跳转(props.currentPage - 1)"
      >
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          aria-hidden="true"
        >
          <path d="M15 18l-6-6 6-6" />
        </svg>
      </button>

      <div class="page-card current-card">
        <template v-if="跳转模式 && 展开的省略号索引 === null">
          <input
            class="jump-input current-jump-input"
            :value="跳转值"
            type="text"
            inputmode="numeric"
            autocomplete="off"
            aria-label="跳转到指定页"
            @input="处理跳转输入"
            @keydown.enter.prevent="提交跳转"
            @keydown.esc.prevent="关闭跳转"
            @blur="关闭跳转"
          />
        </template>
        <button
          v-else
          type="button"
          class="current-page-button"
          aria-label="跳转到指定页"
          title="跳转到指定页"
          @click="打开当前页跳转"
        >
          {{ props.currentPage }}
        </button>
        <span class="page-divider" aria-hidden="true">/</span>
        <span class="page-total">{{ props.totalPages }}</span>
      </div>

      <button
        type="button"
        class="page-card chevron-button"
        :disabled="props.currentPage === props.totalPages"
        aria-label="下一页"
        @click="跳转(props.currentPage + 1)"
      >
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          aria-hidden="true"
        >
          <path d="M9 18l6-6-6-6" />
        </svg>
      </button>
    </div>

    <!-- 桌面端显示页码、可点击省略号和左右箭头。 -->
    <div class="desktop-pagination">
      <button
        type="button"
        class="page-card chevron-button"
        :disabled="props.currentPage === 1"
        aria-label="上一页"
        @click="跳转(props.currentPage - 1)"
      >
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          aria-hidden="true"
        >
          <path d="M15 18l-6-6 6-6" />
        </svg>
      </button>

      <template v-for="(pageItem, index) in 页码列表" :key="`${pageItem}-${index}`">
        <template v-if="pageItem === '...'">
          <div v-if="跳转模式 && 展开的省略号索引 === index" class="page-card jump-input-card">
            <input
              class="jump-input"
              :value="跳转值"
              type="text"
              inputmode="numeric"
              autocomplete="off"
              aria-label="跳转到指定页"
              @input="处理跳转输入"
              @keydown.enter.prevent="提交跳转"
              @keydown.esc.prevent="关闭跳转"
              @blur="关闭跳转"
            />
          </div>
          <button
            v-else
            type="button"
            class="page-card page-ellipsis"
            aria-label="跳转到指定页"
            title="跳转到指定页"
            @click="打开省略号跳转(index)"
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="currentColor"
                d="M6 10c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2zm12 0c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2zm-6 0c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2z"
              />
            </svg>
          </button>
        </template>
        <button
          v-else
          type="button"
          class="page-card page-number"
          :class="{ 'is-current': pageItem === props.currentPage }"
          :aria-current="pageItem === props.currentPage ? 'page' : undefined"
          :aria-label="`第 ${pageItem} 页`"
          @click="跳转(pageItem)"
        >
          {{ pageItem }}
        </button>
      </template>

      <button
        type="button"
        class="page-card chevron-button"
        :disabled="props.currentPage === props.totalPages"
        aria-label="下一页"
        @click="跳转(props.currentPage + 1)"
      >
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          aria-hidden="true"
        >
          <path d="M9 18l6-6-6-6" />
        </svg>
      </button>
    </div>
  </nav>
</template>

<style scoped>
.firefly-pagination {
  display: flex;
  justify-content: center;
  max-width: 100%;
  overflow-x: auto;
  -webkit-overflow-scrolling: touch;
}

.mobile-pagination {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  padding: 0 0.25rem;
}

.desktop-pagination {
  display: none;
  align-items: center;
  gap: 0.75rem;
}

@media (min-width: 1024px) {
  .mobile-pagination {
    display: none;
  }

  .desktop-pagination {
    display: flex;
  }
}

.page-card {
  display: flex;
  flex: none;
  align-items: center;
  justify-content: center;
  width: 2.75rem;
  height: 2.75rem;
  padding: 0;
  border: 1px solid var(--liquid-glass-border, rgba(255, 255, 255, 0.45));
  border-radius: var(--radius-large, 1rem);
  /* 液态玻璃：与页面卡片一致的半透明磨砂底色，不加高光与外部阴影 */
  background-color: var(--liquid-glass-bg, rgba(255, 255, 255, 0.68));
  color: var(--text-primary, var(--el-text-color-primary));
  box-shadow: none;
  -webkit-backdrop-filter: var(--liquid-glass-blur, blur(18px) saturate(160%));
  backdrop-filter: var(--liquid-glass-blur, blur(18px) saturate(160%));
  font-size: 1rem;
  font-weight: 700;
  line-height: 1;
  cursor: pointer;
  transition:
    background-color 0.2s ease-in-out,
    border-color 0.2s ease-in-out,
    box-shadow 0.2s ease-in-out,
    color 0.2s ease-in-out,
    opacity 0.2s ease-in-out,
    transform 0.15s ease-in-out;
}

.page-card:hover:not(:disabled):not(.is-current) {
  background-color: var(--liquid-glass-bg-hover, rgba(255, 255, 255, 0.72));
}

.page-card:active:not(:disabled):not(.is-current) {
  background-color: var(--liquid-glass-bg-active, rgba(255, 255, 255, 0.86));
  transform: scale(0.92);
}

.page-card:disabled {
  /* 保持玻璃底色，只把箭头颜色调浅，禁用态仍能透出背景。 */
  background-color: var(--liquid-glass-bg, rgba(255, 255, 255, 0.52));
  color: color-mix(
    in srgb,
    var(--primary, var(--el-color-primary)) 32%,
    var(--text-secondary, var(--el-text-color-secondary))
  );
  cursor: not-allowed;
}

@supports not ((backdrop-filter: blur(1px)) or (-webkit-backdrop-filter: blur(1px))) {
  .page-card {
    background-color: var(--liquid-glass-fallback-bg, rgba(255, 255, 255, 0.9));
  }
}

.chevron-button {
  color: var(--primary, var(--el-color-primary));
}

.chevron-button svg {
  width: 1.75rem;
  height: 1.75rem;
}

.page-number.is-current {
  background-color: var(--primary, var(--el-color-primary));
  border-color: var(--primary, var(--el-color-primary));
  color: #fff;
  box-shadow: none;
  cursor: default;
}

.dark .page-number.is-current {
  color: rgb(0 0 0 / 70%);
}

.page-ellipsis:hover {
  color: var(--primary, var(--el-color-primary));
}

.page-ellipsis svg {
  width: 2.75rem;
  height: 2.75rem;
}

.current-card {
  width: auto;
  gap: 0.25rem;
  padding: 0 0.9rem;
  color: var(--primary, var(--el-color-primary));
  cursor: default;
}

.current-card:hover {
  background-color: var(--liquid-glass-bg, rgba(255, 255, 255, 0.52));
}

.current-page-button {
  display: flex;
  align-items: center;
  justify-content: center;
  min-width: 1.5ch;
  height: 1.75rem;
  padding: 0 0.15rem;
  border: 0;
  background: transparent;
  color: var(--primary, var(--el-color-primary));
  font: inherit;
  font-size: 1rem;
  font-weight: 700;
  cursor: pointer;
}

.page-divider {
  color: var(--text-secondary, var(--el-text-color-secondary));
  font-weight: 400;
}

.page-total {
  color: var(--text-primary, var(--el-text-color-primary));
}

.jump-input-card {
  overflow: hidden;
}

.jump-input {
  width: 100%;
  height: 100%;
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--primary, var(--el-color-primary));
  font: inherit;
  font-weight: 700;
  text-align: center;
  outline: none;
}

.current-jump-input {
  width: 2.5ch;
  height: 1.75rem;
}

.page-card:focus-visible,
.page-ellipsis:focus-visible,
.current-page-button:focus-visible {
  outline: 2px solid var(--primary, var(--el-color-primary));
  outline-offset: 2px;
}

@media (prefers-reduced-motion: reduce) {
  .page-card,
  .page-ellipsis {
    transition: none;
  }
}
</style>
