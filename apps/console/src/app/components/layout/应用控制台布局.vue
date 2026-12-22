<script setup lang="ts">
import { Close, Menu as MenuIcon } from '@element-plus/icons-vue'
import { ElIcon } from 'element-plus'
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { RouterLink, useRoute } from 'vue-router'
import type { 控制台菜单项 } from './ConsoleLayout'

const props = defineProps<{
  title: string
  menuItems: 控制台菜单项[]
}>()

const route = useRoute()
const 抽屉打开 = ref(false)
const 导航滚动容器 = ref<globalThis.HTMLDivElement | null>(null)

/** 当前激活菜单：优先精确匹配，其次按路径前缀匹配 */
const 当前激活菜单Key = computed(() => {
  const 精确匹配项 = props.menuItems.find((item) => item.exact && item.key === route.path)
  if (精确匹配项) {
    return 精确匹配项.key
  }
  const 前缀匹配项 = props.menuItems.find(
    (item) => !item.exact && (route.path === item.key || route.path.startsWith(`${item.key}/`)),
  )
  return 前缀匹配项?.key ?? route.path
})

/** 数字 0、空字符串都视为没有角标 */
function 显示数量(count: number | string | undefined): boolean {
  if (count === undefined || count === null) {
    return false
  }
  return typeof count === 'number' ? count > 0 : count.trim() !== ''
}

function 格式化数量(count: number | string | undefined): string {
  if (count === undefined || count === null) {
    return ''
  }
  return typeof count === 'number' ? count.toLocaleString() : count
}

/** 把当前激活项滚动到导航条中间，避免选中项藏在滚动区域外 */
async function 滚动激活菜单到视野(平滑 = true) {
  await nextTick()
  const 容器 = 导航滚动容器.value
  if (!容器) {
    return
  }
  const 激活元素 = 容器.querySelector<globalThis.HTMLElement>('.console-nav-item.is-active')
  if (!激活元素) {
    return
  }
  const 目标位置 = 激活元素.offsetLeft - (容器.clientWidth - 激活元素.offsetWidth) / 2
  容器.scrollTo({ left: Math.max(0, 目标位置), behavior: 平滑 ? 'smooth' : 'auto' })
}

/** 鼠标滚轮在横向导航上直接转成横向滚动 */
function 处理滚轮(事件: globalThis.WheelEvent) {
  const 容器 = 导航滚动容器.value
  if (!容器 || 容器.scrollWidth <= 容器.clientWidth) {
    return
  }
  if (Math.abs(事件.deltaY) > Math.abs(事件.deltaX)) {
    事件.preventDefault()
    容器.scrollLeft += 事件.deltaY
  }
}

function 关闭抽屉() {
  抽屉打开.value = false
}

function 处理按键(事件: globalThis.KeyboardEvent) {
  if (事件.key === 'Escape') {
    关闭抽屉()
  }
}

watch(抽屉打开, (打开) => {
  if (打开) {
    document.addEventListener('keydown', 处理按键)
  } else {
    document.removeEventListener('keydown', 处理按键)
  }
})

watch(
  () => route.path,
  () => {
    抽屉打开.value = false
  },
)

watch(当前激活菜单Key, () => {
  void 滚动激活菜单到视野()
})

onMounted(() => {
  void 滚动激活菜单到视野(false)
  导航滚动容器.value?.addEventListener('wheel', 处理滚轮, { passive: false })
})

onBeforeUnmount(() => {
  导航滚动容器.value?.removeEventListener('wheel', 处理滚轮)
  document.removeEventListener('keydown', 处理按键)
})
</script>

<template>
  <div class="console-layout">
    <header class="console-topnav">
      <div class="console-topnav__inner">
        <div class="console-topnav__brand">
          <span class="console-topnav__brand-icon">
            <slot name="title-icon">
              <svg
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="1.6"
                stroke-linecap="round"
                stroke-linejoin="round"
                aria-hidden="true"
              >
                <rect x="3" y="4" width="8" height="7" rx="1" />
                <rect x="13" y="4" width="8" height="7" rx="1" />
                <rect x="3" y="13" width="8" height="7" rx="1" />
                <rect x="13" y="13" width="8" height="7" rx="1" />
              </svg>
            </slot>
          </span>
          <span class="console-topnav__brand-text">{{ title }}</span>
        </div>

        <nav ref="导航滚动容器" class="console-topnav__nav" aria-label="控制台导航">
          <template v-for="item in menuItems" :key="item.key">
            <span v-if="item.dividerBefore" class="console-nav-divider" aria-hidden="true" />
            <RouterLink
              v-if="!item.disabled"
              :to="item.key"
              class="console-nav-item"
              :class="{ 'is-active': item.key === 当前激活菜单Key }"
            >
              <span class="console-nav-item__label">{{ item.label }}</span>
              <span v-if="显示数量(item.count)" class="console-nav-item__count">
                {{ 格式化数量(item.count) }}
              </span>
            </RouterLink>
            <span
              v-else
              class="console-nav-item is-disabled"
              aria-disabled="true"
            >
              <span class="console-nav-item__label">{{ item.label }}</span>
              <span v-if="显示数量(item.count)" class="console-nav-item__count">
                {{ 格式化数量(item.count) }}
              </span>
            </span>
          </template>
        </nav>

        <button
          type="button"
          class="console-topnav__menu-btn"
          aria-label="打开导航菜单"
          @click="抽屉打开 = true"
        >
          <ElIcon :size="18"><MenuIcon /></ElIcon>
        </button>
      </div>
    </header>

    <main class="console-main">
      <slot />
    </main>

    <Teleport to="body">
      <Transition name="console-drawer">
        <div
          v-if="抽屉打开"
          class="console-drawer"
          role="dialog"
          aria-modal="true"
          :aria-label="`${title}导航`"
        >
          <div class="console-drawer__scrim" @click="关闭抽屉" />
          <aside class="console-drawer__panel">
            <header class="console-drawer__header">
              <span class="console-drawer__title">{{ title }}导航</span>
              <button
                type="button"
                class="console-drawer__close"
                aria-label="关闭导航菜单"
                @click="关闭抽屉"
              >
                <ElIcon :size="18"><Close /></ElIcon>
              </button>
            </header>
            <nav class="console-drawer__list">
              <template v-for="item in menuItems" :key="item.key">
                <span v-if="item.dividerBefore" class="console-drawer__divider" aria-hidden="true" />
                <RouterLink
                  v-if="!item.disabled"
                  :to="item.key"
                  class="console-drawer__item"
                  :class="{ 'is-active': item.key === 当前激活菜单Key }"
                >
                  <span class="console-drawer__item-icon">
                    <svg
                      v-if="item.iconPath"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      stroke-width="1.5"
                      stroke-linecap="round"
                      stroke-linejoin="round"
                      aria-hidden="true"
                    >
                      <path :d="item.iconPath" />
                    </svg>
                    <component :is="item.icon" v-else />
                  </span>
                  <span class="console-drawer__item-label">{{ item.label }}</span>
                  <span v-if="显示数量(item.count)" class="console-drawer__item-count">
                    {{ 格式化数量(item.count) }}
                  </span>
                </RouterLink>
                <span
                  v-else
                  class="console-drawer__item is-disabled"
                  aria-disabled="true"
                >
                  <span class="console-drawer__item-icon">
                    <svg
                      v-if="item.iconPath"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      stroke-width="1.5"
                      stroke-linecap="round"
                      stroke-linejoin="round"
                      aria-hidden="true"
                    >
                      <path :d="item.iconPath" />
                    </svg>
                    <component :is="item.icon" v-else />
                  </span>
                  <span class="console-drawer__item-label">{{ item.label }}</span>
                  <span v-if="显示数量(item.count)" class="console-drawer__item-count">
                    {{ 格式化数量(item.count) }}
                  </span>
                </span>
              </template>
            </nav>
          </aside>
        </div>
      </Transition>
    </Teleport>
  </div>
</template>

<style scoped>
.console-layout {
  height: calc(var(--app-viewport-height) - var(--app-header-height));
  display: flex;
  flex-direction: column;
  overflow: hidden;
  font-family:
    'PingFang SC',
    'HarmonyOS Sans SC',
    'Microsoft YaHei',
    'Noto Sans SC',
    system-ui,
    -apple-system,
    'Segoe UI',
    sans-serif;
  -webkit-font-smoothing: antialiased;
  text-rendering: optimizeLegibility;
}

/* 顶部导航参考 Firefly 顶栏：毛玻璃底、左侧标题、居中菜单、胶囊态高亮 */
.console-topnav {
  position: relative;
  z-index: 3;
  flex: 0 0 auto;
  background: rgba(255, 255, 255, 0.62);
  backdrop-filter: blur(20px) saturate(180%);
  -webkit-backdrop-filter: blur(20px) saturate(180%);
  border-bottom: 1px solid rgba(0, 0, 0, 0.06);
  box-shadow: 0 6px 22px rgba(0, 0, 0, 0.04);
}

.console-topnav__inner {
  display: flex;
  align-items: center;
  gap: 12px;
  height: 50px;
  padding: 0 16px;
}

.console-topnav__brand {
  display: flex;
  align-items: center;
  gap: 8px;
  flex: 0 0 auto;
  padding: 6px 10px;
  border-radius: 10px;
  color: var(--el-color-primary);
  font-size: 15px;
  font-weight: 700;
  white-space: nowrap;
}

.console-topnav__brand-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
}

.console-topnav__brand-text {
  letter-spacing: 0.02em;
}

.console-topnav__nav {
  position: relative;
  display: flex;
  align-items: center;
  gap: 2px;
  flex: 1;
  min-width: 0;
  overflow-x: auto;
  overflow-y: hidden;
  scrollbar-width: none;
  -ms-overflow-style: none;
  padding: 4px 2px;
}

.console-topnav__nav::-webkit-scrollbar {
  display: none;
}

.console-nav-item {
  position: relative;
  z-index: 0;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  flex: 0 0 auto;
  height: 34px;
  padding: 0 12px;
  border-radius: 9px;
  color: rgba(0, 0, 0, 0.72);
  font-size: 13px;
  font-weight: 600;
  line-height: 1;
  text-decoration: none;
  white-space: nowrap;
  cursor: pointer;
  transition: color 0.15s ease-out;
}

.console-nav-item::before {
  content: '';
  position: absolute;
  inset: 0;
  z-index: -1;
  border-radius: inherit;
  background: transparent;
  transform: scale(0.88);
  opacity: 0;
  transition:
    transform 0.16s ease-out,
    opacity 0.16s ease-out,
    background-color 0.16s ease-out;
}

.console-nav-item:hover {
  color: var(--el-color-primary);
}

.console-nav-item:hover::before {
  background: color-mix(in srgb, var(--el-color-primary) 8%, transparent);
  transform: scale(1);
  opacity: 1;
}

.console-nav-item.is-active {
  color: var(--el-color-primary);
}

.console-nav-item.is-active::before {
  background: color-mix(in srgb, var(--el-color-primary) 13%, transparent);
  transform: scale(1);
  opacity: 1;
}

.console-nav-item:focus-visible {
  outline: 2px solid var(--el-color-primary);
  outline-offset: -2px;
}

.console-nav-item.is-disabled {
  cursor: not-allowed;
  opacity: 0.45;
}

.console-nav-item__count {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 18px;
  height: 16px;
  padding: 0 5px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--el-color-primary) 12%, transparent);
  color: var(--el-color-primary);
  font-family: ui-monospace, 'SF Mono', 'JetBrains Mono', 'Cascadia Code', Consolas, monospace;
  font-size: 10px;
  font-weight: 500;
  line-height: 1;
}

.console-nav-item.is-active .console-nav-item__count,
.console-nav-item:hover .console-nav-item__count {
  background: color-mix(in srgb, var(--el-color-primary) 22%, transparent);
}

.console-nav-divider {
  flex: 0 0 auto;
  width: 1px;
  height: 18px;
  margin: 0 6px;
  background: var(--border-color);
}

.console-topnav__menu-btn {
  display: none;
  align-items: center;
  justify-content: center;
  flex: 0 0 auto;
  width: 36px;
  height: 36px;
  border: none;
  border-radius: 10px;
  background: transparent;
  color: rgba(0, 0, 0, 0.72);
  cursor: pointer;
  transition:
    background-color 0.16s ease-out,
    color 0.16s ease-out;
}

.console-topnav__menu-btn:hover {
  background: color-mix(in srgb, var(--el-color-primary) 10%, transparent);
  color: var(--el-color-primary);
}

.console-main {
  --dashboard-panel-radius: 12px;
  flex: 1;
  min-height: 0;
  padding: 0 !important;
  overflow: hidden;
  box-sizing: border-box;
}

.console-main :deep(> *) {
  border-radius: var(--dashboard-panel-radius);
  overflow: hidden;
}

/* 移动端抽屉：右侧滑入，毛玻璃面板 + 模态遮罩 */
.console-drawer {
  position: fixed;
  inset: 0;
  z-index: 3000;
  display: flex;
  justify-content: flex-end;
}

.console-drawer__scrim {
  position: absolute;
  inset: 0;
  background: rgba(0, 0, 0, 0.5);
}

.console-drawer__panel {
  position: relative;
  z-index: 1;
  width: min(70vw, 340px);
  height: 100%;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  border-radius: 16px 0 0 16px;
  background: rgba(255, 255, 255, 0.86);
  backdrop-filter: blur(20px) saturate(180%);
  -webkit-backdrop-filter: blur(20px) saturate(180%);
  box-shadow: -8px 0 24px rgba(0, 0, 0, 0.15);
}

.console-drawer__header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex: 0 0 auto;
  padding: 18px 16px 12px 20px;
}

.console-drawer__title {
  color: var(--text-primary);
  font-size: 17px;
  font-weight: 600;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.console-drawer__close {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 36px;
  height: 36px;
  border: none;
  border-radius: 10px;
  background: transparent;
  color: var(--text-secondary);
  cursor: pointer;
  transition:
    background-color 0.16s ease-out,
    color 0.16s ease-out;
}

.console-drawer__close:hover {
  background: color-mix(in srgb, var(--el-color-primary) 10%, transparent);
  color: var(--el-color-primary);
}

.console-drawer__list {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  overscroll-behavior: contain;
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 6px 10px 18px;
}

.console-drawer__item {
  display: flex;
  align-items: center;
  gap: 14px;
  min-height: 48px;
  padding: 0 14px;
  border-radius: 14px;
  color: var(--text-secondary);
  font-size: 15px;
  font-weight: 500;
  text-decoration: none;
  cursor: pointer;
  transition:
    background-color 0.16s ease-out,
    color 0.16s ease-out;
}

.console-drawer__item:hover {
  background: color-mix(in srgb, var(--el-color-primary) 8%, transparent);
  color: var(--text-primary);
}

.console-drawer__item.is-active {
  background: color-mix(in srgb, var(--el-color-primary) 14%, transparent);
  color: var(--el-color-primary);
}

.console-drawer__item.is-disabled {
  cursor: not-allowed;
  opacity: 0.45;
}

.console-drawer__item-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: 0 0 auto;
  width: 20px;
  height: 20px;
  font-size: 18px;
}

.console-drawer__item-icon svg {
  width: 18px;
  height: 18px;
}

.console-drawer__item-label {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.console-drawer__item-count {
  flex: 0 0 auto;
  padding: 2px 7px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--el-color-primary) 14%, transparent);
  color: var(--el-color-primary);
  font-family: ui-monospace, 'SF Mono', 'JetBrains Mono', 'Cascadia Code', Consolas, monospace;
  font-size: 11px;
  line-height: 1.4;
}

.console-drawer__divider {
  height: 1px;
  margin: 6px 12px;
  background: var(--border-color);
}

/* 展开/收起动画：面板右滑、遮罩淡入 */
.console-drawer-enter-active,
.console-drawer-leave-active {
  transition: opacity 0.24s ease;
}

.console-drawer-enter-active .console-drawer__panel,
.console-drawer-leave-active .console-drawer__panel {
  transition: transform 0.28s cubic-bezier(0.22, 1, 0.36, 1);
}

.console-drawer-enter-from,
.console-drawer-leave-to {
  opacity: 0;
}

.console-drawer-enter-from .console-drawer__panel,
.console-drawer-leave-to .console-drawer__panel {
  transform: translateX(100%);
}

/* 夜间模式：沿用站点深色面板与文字颜色 */
.dark .console-topnav {
  background: rgba(30, 41, 59, 0.62);
  border-bottom-color: var(--border-color);
  box-shadow: 0 6px 22px rgba(0, 0, 0, 0.18);
}

.dark .console-topnav__brand {
  color: var(--el-color-primary-light-5);
}

.dark .console-nav-item {
  color: rgba(255, 255, 255, 0.75);
}

.dark .console-nav-item:hover,
.dark .console-nav-item.is-active {
  color: var(--el-color-primary-light-5);
}

.dark .console-nav-item:hover::before {
  background: color-mix(in srgb, var(--el-color-primary-light-5) 14%, transparent);
}

.dark .console-nav-item.is-active::before {
  background: color-mix(in srgb, var(--el-color-primary-light-5) 18%, transparent);
}

.dark .console-nav-item__count {
  background: color-mix(in srgb, var(--el-color-primary-light-5) 18%, transparent);
  color: var(--el-color-primary-light-5);
}

.dark .console-topnav__menu-btn {
  color: rgba(255, 255, 255, 0.8);
}

.dark .console-drawer__panel {
  background: rgba(23, 23, 23, 0.72);
  box-shadow: -8px 0 24px rgba(0, 0, 0, 0.45);
}

.dark .console-drawer__item {
  color: rgba(255, 255, 255, 0.62);
}

.dark .console-drawer__item:hover {
  background: color-mix(in srgb, var(--el-color-primary-light-5) 10%, transparent);
  color: rgba(255, 255, 255, 0.87);
}

.dark .console-drawer__item.is-active {
  background: color-mix(in srgb, var(--el-color-primary-light-5) 18%, transparent);
  color: var(--el-color-primary-light-5);
}

@media (max-width: 1023px) {
  .console-topnav__nav {
    display: none;
  }

  .console-topnav__menu-btn {
    display: inline-flex;
  }

  .console-topnav__brand {
    flex: 1;
    min-width: 0;
  }
}

@media (max-width: 600px) {
  .console-topnav__inner {
    height: 48px;
    padding: 0 10px;
    gap: 8px;
  }

  .console-topnav__brand {
    padding: 6px 6px;
    font-size: 14px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .console-drawer-enter-active,
  .console-drawer-leave-active,
  .console-drawer-enter-active .console-drawer__panel,
  .console-drawer-leave-active .console-drawer__panel {
    transition: none;
  }
}
</style>
