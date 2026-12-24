<script setup lang="ts">
import { Search } from '@element-plus/icons-vue'
import { Icon } from '@iconify/vue'
import { onClickOutside } from '@vueuse/core'
import { ElIcon } from 'element-plus'
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import type { 顶栏搜索结果项 } from './顶栏搜索框.types'

const props = withDefaults(
  defineProps<{
    modelValue: string
    placeholder: string
    inputName: string
    routeFullPath: string
    results: 顶栏搜索结果项[]
    total: number
    loading?: boolean
    noDrag?: boolean
  }>(),
  {
    loading: false,
    noDrag: false,
  },
)

const emit = defineEmits<{
  'update:modelValue': [value: string]
  'select': [item: 顶栏搜索结果项]
  'more': []
}>()

const wrapperRef = ref<globalThis.HTMLElement | null>(null)
const inputRef = ref<globalThis.HTMLInputElement | null>(null)
const 搜索框已激活 = ref(false)
const 输入框已聚焦 = ref(false)
const 面板已打开 = ref(false)

const 关键词 = computed(() => props.modelValue.trim())
const 有关键词 = computed(() => 关键词.value.length > 0)
const 显示面板 = computed(() => 面板已打开.value && 有关键词.value)
const 剩余数量 = computed(() => Math.max(0, props.total - props.results.length))
const 显示更多 = computed(() => props.results.length > 0 && 剩余数量.value > 0)

onClickOutside(wrapperRef, () => {
  面板已打开.value = false
})

function 同步搜索框属性() {
  const input = inputRef.value
  if (!input) return
  input.type = 'search'
  input.name = props.inputName
  input.autocomplete = 'off'
  input.spellcheck = false
  input.readOnly = !搜索框已激活.value
  input.setAttribute('autocapitalize', 'off')
  input.setAttribute('autocorrect', 'off')
  input.setAttribute('enterkeyhint', 'search')
  input.setAttribute('data-form-type', 'other')
}

function 激活搜索框() {
  搜索框已激活.value = true
  同步搜索框属性()
}

function 重置搜索框防自动填充() {
  const input = inputRef.value
  if (!input || document.activeElement === input || 关键词.value) return
  搜索框已激活.value = false
  同步搜索框属性()
}

function 打开面板() {
  if (有关键词.value) {
    面板已打开.value = true
  }
}

function 处理输入(event: Event) {
  const value = (event.target as globalThis.HTMLInputElement).value
  emit('update:modelValue', value)
  面板已打开.value = value.trim().length > 0
}

function 处理聚焦() {
  激活搜索框()
  输入框已聚焦.value = true
  打开面板()
}

function 处理失焦() {
  输入框已聚焦.value = false
  重置搜索框防自动填充()
}

function 处理回车() {
  if (!有关键词.value) return
  emit('more')
}

function 处理Esc() {
  面板已打开.value = false
  inputRef.value?.blur()
}

function 选择结果(item: 顶栏搜索结果项) {
  面板已打开.value = false
  emit('select', item)
}

function 点击更多() {
  if (!有关键词.value) return
  面板已打开.value = false
  emit('more')
}

function 转义HTML(value: string) {
  return value.replace(/[&<>"']/g, (char) => {
    switch (char) {
      case '&': return '&amp;'
      case '<': return '&lt;'
      case '>': return '&gt;'
      case '"': return '&quot;'
      case '\'': return '&#39;'
      default: return char
    }
  })
}

function 转义正则(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function 高亮文本(text: string) {
  const safeText = 转义HTML(text)
  if (!关键词.value) return safeText
  const safeKeyword = 转义HTML(关键词.value)
  return safeText.replace(new RegExp(转义正则(safeKeyword), 'gi'), (match) => `<mark>${match}</mark>`)
}

onMounted(() => {
  void nextTick(() => {
    同步搜索框属性()
  })
})

watch(
  () => props.routeFullPath,
  async () => {
    面板已打开.value = false
    await nextTick()
    同步搜索框属性()
    重置搜索框防自动填充()
  },
)

watch(
  () => props.modelValue,
  () => {
    同步搜索框属性()
  },
)
</script>

<template>
  <div
    ref="wrapperRef"
    class="topbar-search-input"
    :class="{ 'topbar-search-input--no-drag': noDrag }"
    data-form-type="other"
  >
    <input
      class="search-autofill-decoy"
      type="text"
      name="username"
      autocomplete="username"
      tabindex="-1"
      aria-hidden="true"
    >
    <input
      class="search-autofill-decoy"
      type="password"
      name="password"
      autocomplete="current-password"
      tabindex="-1"
      aria-hidden="true"
    >
    <div class="topbar-search-bar" :class="{ 'is-focused': 输入框已聚焦 }">
      <ElIcon class="topbar-search-icon" aria-hidden="true">
        <Search />
      </ElIcon>
      <input
        ref="inputRef"
        class="topbar-search-native"
        type="search"
        :value="modelValue"
        :name="inputName"
        :placeholder="placeholder"
        autocomplete="off"
        spellcheck="false"
        autocapitalize="off"
        autocorrect="off"
        enterkeyhint="search"
        data-form-type="other"
        :readonly="!搜索框已激活"
        aria-label="站内搜索"
        :aria-expanded="显示面板"
        @input="处理输入"
        @focus="处理聚焦"
        @blur="处理失焦"
        @pointerdown.capture="激活搜索框"
        @keydown.enter.prevent="处理回车"
        @keydown.esc.prevent="处理Esc"
      >
    </div>

    <Transition name="topbar-search-panel">
      <div
        v-if="显示面板"
        class="topbar-search-panel"
        role="listbox"
        aria-label="搜索结果"
      >
        <div v-if="loading && results.length === 0" class="topbar-search-panel__state">
          搜索中...
        </div>
        <template v-else-if="results.length > 0">
          <button
            v-for="item in results"
            :key="item.id"
            type="button"
            class="topbar-search-result"
            role="option"
            @click="选择结果(item)"
          >
            <span class="topbar-search-result__title">
              <span v-if="item.badge" class="topbar-search-result__badge">{{ item.badge }}</span>
              <span class="topbar-search-result__title-text" v-html="高亮文本(item.title)" />
              <Icon class="topbar-search-result__chevron" icon="fa7-solid:chevron-right" />
            </span>
            <span
              v-if="item.excerpt"
              class="topbar-search-result__excerpt"
              v-html="高亮文本(item.excerpt)"
            />
          </button>
          <button
            v-if="显示更多"
            type="button"
            class="topbar-search-more"
            @click="点击更多"
          >
            <span>查看更多结果（{{ 剩余数量 }} 个更多）</span>
            <Icon class="topbar-search-more__icon" icon="fa7-solid:arrow-right" />
          </button>
        </template>
        <div v-else class="topbar-search-panel__state">
          没有找到相关内容
        </div>
      </div>
    </Transition>
  </div>
</template>

<style scoped>
.topbar-search-input {
  position: relative;
  width: 100%;
  min-width: 0;
  max-width: 100%;
}

.topbar-search-input--no-drag {
  -webkit-app-region: no-drag;
}

.search-autofill-decoy {
  position: absolute;
  top: 0;
  left: 0;
  width: 1px;
  height: 1px;
  padding: 0;
  border: 0;
  opacity: 0;
  pointer-events: none;
  transform: translateY(-200vh);
}

.topbar-search-bar {
  position: relative;
  display: flex;
  align-items: center;
  height: 44px;
  border-radius: 10px;
  background: rgba(0, 0, 0, 0.04);
  transition: background-color 0.2s ease-out;
}

.topbar-search-bar:hover,
.topbar-search-bar.is-focused {
  background: rgba(0, 0, 0, 0.06);
}

.topbar-search-icon {
  position: absolute;
  left: 12px;
  font-size: 20px;
  color: rgba(0, 0, 0, 0.3);
  pointer-events: none;
  transition: color 0.2s ease-out;
}

.topbar-search-native {
  box-sizing: border-box;
  width: 100%;
  height: 100%;
  padding: 0 14px 0 40px;
  border: none;
  outline: none;
  background: transparent;
  font: inherit;
  font-size: 14px;
  color: rgba(0, 0, 0, 0.55);
  appearance: none;
  -webkit-appearance: none;
}

.topbar-search-native::placeholder {
  color: rgba(0, 0, 0, 0.32);
}

.topbar-search-native::-webkit-search-cancel-button,
.topbar-search-native::-webkit-search-decoration {
  -webkit-appearance: none;
  appearance: none;
  display: none;
}

.topbar-search-native::-ms-clear {
  display: none;
}

.topbar-search-panel {
  position: absolute;
  top: calc(100% + 18px);
  right: 0;
  z-index: 4100;
  box-sizing: border-box;
  width: min(460px, calc(100vw - 24px));
  max-height: min(70vh, calc(100dvh - 96px));
  overflow-x: hidden;
  overflow-y: auto;
  overscroll-behavior: contain;
  padding: 8px;
  border-radius: 14px;
  border: 1px solid var(--navbar-glass-border, rgba(0, 0, 0, 0.06));
  background-color: var(--navbar-glass-bg, rgba(255, 255, 255, 0.85));
  backdrop-filter: var(--navbar-glass-blur, blur(16px) saturate(180%));
  -webkit-backdrop-filter: var(--navbar-glass-blur, blur(16px) saturate(180%));
  box-shadow: var(--navbar-glass-shadow, 0 12px 40px rgba(0, 0, 0, 0.12));
  transition:
    background-color 0.36s cubic-bezier(0.22, 1, 0.36, 1),
    border-color 0.36s cubic-bezier(0.22, 1, 0.36, 1),
    box-shadow 0.36s cubic-bezier(0.22, 1, 0.36, 1),
    backdrop-filter 0.36s cubic-bezier(0.22, 1, 0.36, 1);
}

.topbar-search-panel__state {
  padding: 12px;
  font-size: 15px;
  line-height: 1.5;
  color: color-mix(in srgb, var(--text-primary, #333) 55%, transparent);
}

.topbar-search-result {
  display: block;
  width: 100%;
  padding: 10px 12px;
  border: none;
  border-radius: 12px;
  background: transparent;
  color: inherit;
  font: inherit;
  text-align: left;
  cursor: pointer;
  transition: background-color 0.16s ease-out;
}

.topbar-search-result:hover {
  background: color-mix(in srgb, var(--el-color-primary) 9%, transparent);
}

.topbar-search-result__title {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  font-size: 15px;
  font-weight: 700;
  line-height: 1.45;
  color: var(--text-primary, rgba(0, 0, 0, 0.9));
}

.topbar-search-result:hover .topbar-search-result__title-text {
  color: var(--el-color-primary);
}

.topbar-search-result__badge {
  flex: none;
  padding: 1px 6px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--el-color-primary) 14%, transparent);
  color: var(--el-color-primary);
  font-size: 11px;
  font-weight: 600;
  line-height: 1.5;
}

.topbar-search-result__title-text {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  transition: color 0.16s ease-out;
}

.topbar-search-result__chevron {
  flex: none;
  font-size: 12px;
  color: var(--el-color-primary);
}

.topbar-search-result__excerpt {
  display: -webkit-box;
  margin-top: 2px;
  overflow: hidden;
  font-size: 13px;
  line-height: 1.55;
  color: color-mix(in srgb, var(--text-primary, #333) 60%, transparent);
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
}

.topbar-search-more {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  width: 100%;
  margin-top: 2px;
  padding: 10px 12px;
  border: none;
  border-radius: 12px;
  background: transparent;
  color: var(--el-color-primary);
  font: inherit;
  font-size: 15px;
  font-weight: 700;
  cursor: pointer;
  transition: background-color 0.16s ease-out;
}

.topbar-search-more:hover {
  background: color-mix(in srgb, var(--el-color-primary) 9%, transparent);
}

.topbar-search-more__icon {
  font-size: 12px;
}

.topbar-search-panel :deep(mark) {
  padding: 0;
  background: transparent;
  color: var(--el-color-primary);
  font-weight: 700;
}

.topbar-search-panel-enter-active,
.topbar-search-panel-leave-active {
  transition: opacity 0.16s ease-out, transform 0.16s ease-out;
}

.topbar-search-panel-enter-from,
.topbar-search-panel-leave-to {
  opacity: 0;
  transform: translateY(-4px);
}

.dark .topbar-search-bar {
  background: rgba(255, 255, 255, 0.05);
}

.dark .topbar-search-bar:hover,
.dark .topbar-search-bar.is-focused {
  background: rgba(255, 255, 255, 0.1);
}

.dark .topbar-search-icon {
  color: rgba(255, 255, 255, 0.3);
}

.dark .topbar-search-native {
  color: rgba(255, 255, 255, 0.55);
}

.dark .topbar-search-native::placeholder {
  color: rgba(255, 255, 255, 0.32);
}

.dark .topbar-search-panel {
  border-color: var(--navbar-glass-border, rgba(255, 255, 255, 0.08));
  background-color: var(--navbar-glass-bg, rgba(30, 41, 59, 0.88));
  box-shadow: var(--navbar-glass-shadow, 0 12px 40px rgba(0, 0, 0, 0.35));
}

.dark .topbar-search-panel__state {
  color: color-mix(in srgb, var(--text-primary, #fff) 55%, transparent);
}

.dark .topbar-search-result__title {
  color: var(--text-primary, rgba(255, 255, 255, 0.9));
}

.dark .topbar-search-result:hover .topbar-search-result__title-text,
.dark .topbar-search-result__chevron,
.dark .topbar-search-more,
.dark .topbar-search-panel :deep(mark) {
  color: var(--el-color-primary-light-5);
}

.dark .topbar-search-result__badge {
  background: color-mix(in srgb, var(--el-color-primary-light-5) 18%, transparent);
  color: var(--el-color-primary-light-5);
}

.dark .topbar-search-result__excerpt {
  color: color-mix(in srgb, var(--text-primary, #fff) 60%, transparent);
}

.dark .topbar-search-result:hover,
.dark .topbar-search-more:hover {
  background: color-mix(in srgb, var(--el-color-primary-light-5) 12%, transparent);
}

@media (prefers-reduced-motion: reduce) {
  .topbar-search-bar,
  .topbar-search-result,
  .topbar-search-more,
  .topbar-search-panel-enter-active,
  .topbar-search-panel-leave-active {
    transition: none;
  }
}
</style>
