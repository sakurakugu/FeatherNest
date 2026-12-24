<script setup lang="ts">
import { 使用认证存储 } from '@feathernest/domain/auth'
import { Icon } from '@iconify/vue'
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { 使用顶栏玻璃 } from '../../composables/使用顶栏玻璃'
import { 使用设置存储 } from '../../../shared/stores/settings'

/** 二级导航项定义 */
type 导航子项 = {
  label: string
  to: string
  icon: string
  /** 额外的匹配路径前缀，用于别名路由 */
  aliases?: string[]
}

/** 一级导航项定义（有 children 时为可展开分组） */
type 导航项 = {
  label: string
  icon: string
  to?: string
  aliases?: string[]
  children?: 导航子项[]
}

const props = defineProps<{
  open: boolean
  /** 顶栏是否仍有内联导航项（部分项可能已收进抽屉） */
  顶栏横向: boolean
  /** 顶栏导航隐藏左侧图标（保留下拉箭头） */
  收起图标: boolean
  /** 顶栏导航隐藏下拉箭头（纯文字） */
  收起箭头: boolean
  /** 已收进抽屉的导航项名称，如：工具、关于、我的、社交、文章、首页 */
  隐藏项: string[]
  /** 抽屉内是否展示账号入口（进入后台/退出登录） */
  显示账号入口: boolean
  /** 抽屉内是否展示“打开桌面端”入口 */
  显示打开桌面端入口: boolean
}>()

const emit = defineEmits<{
  'update:open': [value: boolean]
  'show-login': []
  'open-desktop': []
}>()

const route = useRoute()
const router = useRouter()
const auth = 使用认证存储()
const settings = 使用设置存储()

const 导航项列表 = computed<导航项[]>(() => {
  const 社交子项: 导航子项[] = [
    { label: '友链', to: '/friends', icon: 'material-symbols:link-2-rounded' },
  ]
  if (!settings.commentsHidden) {
    社交子项.push({ label: '留言', to: '/guestbook', icon: 'material-symbols:chat' })
  }
  return [
    { label: '首页', to: '/blog', icon: 'material-symbols:home-rounded' },
    {
      label: '文章',
      icon: 'material-symbols:article',
      children: [
        { label: '分类', to: '/categories', icon: 'material-symbols:folder-open-rounded' },
        { label: '系列', to: '/series', icon: 'material-symbols:layers' },
        { label: '标签', to: '/tags', icon: 'material-symbols:tag-rounded' },
      ],
    },
    { label: '社交', icon: 'material-symbols:group', children: 社交子项 },
    {
      label: '我的',
      icon: 'material-symbols:person',
      children: [
        {
          label: '动态',
          to: '/dynamic',
          icon: 'material-symbols:forum-rounded',
          aliases: ['/moments'],
        },
        { label: '项目', to: '/projects', icon: 'material-symbols:rocket-launch' },
        { label: '书签导航', to: '/booknav', icon: 'material-symbols:bookmarks' },
        { label: '已阅', to: '/media', icon: 'material-symbols:video-library' },
        { label: '相册', to: '/gallery', icon: 'material-symbols:photo-library' },
      ],
    },
    {
      label: '关于',
      icon: 'material-symbols:info-rounded',
      children: [
        { label: '关于我', to: '/about', icon: 'material-symbols:person-rounded' },
        { label: '打赏', to: '/sponsor', icon: 'material-symbols:favorite' },
      ],
    },
  ]
})

/** 已登录且开启了工具入口时，在导航列表底部补一个工具入口 */
const 是否显示工具入口 = computed(() => auth.isAuthenticated && settings.toolsEnabled)

/** 顶栏内联区域仍保留的导航项 */
const 顶栏可见导航项 = computed(() => (
  导航项列表.value.filter((item) => !props.隐藏项.includes(item.label))
))
/** 顶栏内联区域是否保留工具入口 */
const 是否显示顶栏工具入口 = computed(() => (
  是否显示工具入口.value && !props.隐藏项.includes('工具')
))

/** 抽屉与顶栏、顶栏菜单共用同一套玻璃样式 */
const { 玻璃样式: 顶栏玻璃样式 } = 使用顶栏玻璃()

/** 竖向抽屉里展开中的分组 */
const 展开分组 = ref<Record<string, boolean>>({})

function 子项是否激活(child: 导航子项) {
  const prefixes = [child.to, ...(child.aliases ?? [])]
  return prefixes.some((prefix) => route.path.startsWith(prefix))
}

function 是否激活(item: 导航项) {
  if (!item.to) return 分组是否激活(item)
  if (item.to === '/blog') {
    return route.path === '/' || route.path.startsWith('/blog')
  }
  const prefixes = [item.to, ...(item.aliases ?? [])]
  return prefixes.some((prefix) => route.path.startsWith(prefix))
}

function 分组是否激活(item: 导航项) {
  return (item.children ?? []).some((child) => 子项是否激活(child))
}

function 分组是否展开(item: 导航项) {
  return Boolean(展开分组.value[item.label])
}

function 切换分组(item: 导航项, 抽屉内 = false) {
  if (!抽屉内 && props.顶栏横向) return
  const next: Record<string, boolean> = {}
  // 手风琴：一次只展开一个分组
  if (!展开分组.value[item.label]) {
    next[item.label] = true
  }
  展开分组.value = next
}

/** 打开竖向抽屉时自动展开当前页所在分组 */
function 同步激活分组() {
  const active = 导航项列表.value.find((item) => item.children && 分组是否激活(item))
  if (active) 展开分组.value = { [active.label]: true }
}

function 关闭() {
  emit('update:open', false)
}

function 打开登录() {
  关闭()
  emit('show-login')
}

function 打开桌面端() {
  关闭()
  emit('open-desktop')
}

async function 退出登录() {
  关闭()
  try {
    await auth.登出()
  } catch {
    // 后端不可达时也要允许本地退出并回到博客页
  }
  await router.push('/blog')
}

function 处理键盘事件(event: KeyboardEvent) {
  if (event.key === 'Escape') 关闭()
}

let 原页面溢出样式 = ''
let 原页面右内边距 = ''
function 锁定页面滚动(锁定: boolean) {
  if (typeof document === 'undefined') return
  if (锁定) {
    // 隐藏滚动条时补上同等宽度的右内边距，避免页面因滚动条消失而向右跳动
    const 滚动条宽度 = window.innerWidth - document.documentElement.clientWidth
    原页面溢出样式 = document.body.style.overflow
    原页面右内边距 = document.body.style.paddingRight
    document.body.style.overflow = 'hidden'
    if (滚动条宽度 > 0) {
      const 已有内边距 = Number.parseFloat(原页面右内边距) || 0
      document.body.style.paddingRight = `${已有内边距 + 滚动条宽度}px`
    }
    return
  }
  document.body.style.overflow = 原页面溢出样式
  document.body.style.paddingRight = 原页面右内边距
}

// 抽屉打开时锁定页面滚动并监听键盘
watch(
  () => props.open,
  (open) => {
    if (typeof document === 'undefined') return
    锁定页面滚动(open)
    document.removeEventListener('keydown', 处理键盘事件)
    if (!open) return
    同步激活分组()
    document.addEventListener('keydown', 处理键盘事件)
  },
  { immediate: true },
)

// 路由变化时自动收起抽屉并同步分组展开状态
watch(
  () => route.fullPath,
  () => {
    if (props.open) 关闭()
    if (!props.顶栏横向) 同步激活分组()
  },
)

onBeforeUnmount(() => {
  锁定页面滚动(false)
  if (typeof document === 'undefined') return
  document.removeEventListener('keydown', 处理键盘事件)
})
</script>

<template>
  <!-- 顶栏内联导航：可只剩部分导航项，其余已逐个收进抽屉 -->
  <div
    v-if="顶栏横向"
    class="nav-drawer-root nav-drawer-root--topbar"
    :class="{
      'nav-drawer-root--no-icons': 收起图标,
      'nav-drawer-root--text-only': 收起箭头,
    }"
    :style="顶栏玻璃样式"
  >
    <aside class="nav-drawer" role="navigation" aria-label="导航">
      <nav class="nav-drawer-list">
        <div
          v-for="item in 顶栏可见导航项"
          :key="item.label"
          class="nav-drawer-entry"
          :class="{ 'is-group': item.children && item.children.length }"
        >
          <RouterLink
            v-if="item.to"
            :to="item.to"
            :title="item.label"
            class="nav-drawer-item"
            :class="{ 'is-active': 是否激活(item) }"
          >
            <Icon :icon="item.icon" class="nav-drawer-item-icon" />
            <span class="nav-drawer-item-label">{{ item.label }}</span>
          </RouterLink>
          <template v-else>
            <button
              type="button"
              :title="item.label"
              class="nav-drawer-item nav-drawer-item--group"
              :class="{ 'is-active': 分组是否激活(item) }"
              aria-haspopup="true"
              @click="切换分组(item)"
            >
              <Icon :icon="item.icon" class="nav-drawer-item-icon" />
              <span class="nav-drawer-item-label">{{ item.label }}</span>
              <Icon
                icon="material-symbols:keyboard-arrow-down-rounded"
                class="nav-drawer-item-arrow"
              />
            </button>
            <div class="nav-drawer-submenu">
              <RouterLink
                v-for="child in item.children"
                :key="child.to"
                :to="child.to"
                class="nav-drawer-item nav-drawer-item--child"
                :class="{ 'is-active': 子项是否激活(child) }"
              >
                <Icon :icon="child.icon" class="nav-drawer-item-icon" />
                <span class="nav-drawer-item-label">{{ child.label }}</span>
              </RouterLink>
            </div>
          </template>
        </div>

        <RouterLink
          v-if="是否显示顶栏工具入口"
          to="/admin/tools"
          title="工具"
          class="nav-drawer-item"
          :class="{ 'is-active': route.path.startsWith('/admin/tools') }"
        >
          <Icon icon="fa7-solid:wrench" class="nav-drawer-item-icon" />
          <span class="nav-drawer-item-label">工具</span>
        </RouterLink>
      </nav>
    </aside>
  </div>

  <!-- 抽屉：三横线按钮打开，包含完整导航与已收起的入口 -->
  <Teleport to="body">
    <Transition name="nav-drawer">
      <div v-if="open" class="nav-drawer-root" :style="顶栏玻璃样式">
        <div
          class="nav-drawer-scrim"
          aria-hidden="true"
          @click="关闭"
        />
        <aside
          id="header-nav-drawer"
          class="nav-drawer"
          role="dialog"
          aria-modal="true"
          aria-label="导航"
        >
          <header class="nav-drawer-header">
            <span class="nav-drawer-title">导航</span>
            <button type="button" class="nav-drawer-close" aria-label="关闭导航" @click="关闭">
              <Icon icon="material-symbols:close-rounded" class="nav-drawer-close-icon" />
            </button>
          </header>
          <nav class="nav-drawer-list">
            <div
              v-for="item in 导航项列表"
              :key="item.label"
              class="nav-drawer-entry"
              :class="{ 'is-group': item.children && item.children.length }"
            >
              <RouterLink
                v-if="item.to"
                :to="item.to"
                class="nav-drawer-item"
                :class="{ 'is-active': 是否激活(item) }"
                @click="关闭"
              >
                <Icon :icon="item.icon" class="nav-drawer-item-icon" />
                <span class="nav-drawer-item-label">{{ item.label }}</span>
              </RouterLink>
              <template v-else>
                <button
                  type="button"
                  class="nav-drawer-item nav-drawer-item--group"
                  :class="{ 'is-active': 分组是否激活(item), 'is-expanded': 分组是否展开(item) }"
                  aria-haspopup="true"
                  :aria-expanded="分组是否展开(item)"
                  @click="切换分组(item, true)"
                >
                  <Icon :icon="item.icon" class="nav-drawer-item-icon" />
                  <span class="nav-drawer-item-label">{{ item.label }}</span>
                  <Icon
                    icon="material-symbols:keyboard-arrow-down-rounded"
                    class="nav-drawer-item-arrow"
                  />
                </button>
                <div
                  class="nav-drawer-submenu"
                  :class="{ 'is-expanded': 分组是否展开(item) }"
                  :inert="!分组是否展开(item)"
                >
                  <RouterLink
                    v-for="child in item.children"
                    :key="child.to"
                    :to="child.to"
                    class="nav-drawer-item nav-drawer-item--child"
                    :class="{ 'is-active': 子项是否激活(child) }"
                    @click="关闭"
                  >
                    <Icon :icon="child.icon" class="nav-drawer-item-icon" />
                    <span class="nav-drawer-item-label">{{ child.label }}</span>
                  </RouterLink>
                </div>
              </template>
            </div>

            <template v-if="是否显示工具入口">
              <div class="nav-drawer-divider" role="separator" />
              <RouterLink
                to="/admin/tools"
                class="nav-drawer-item"
                :class="{ 'is-active': route.path.startsWith('/admin/tools') }"
                @click="关闭"
              >
                <Icon icon="fa7-solid:wrench" class="nav-drawer-item-icon" />
                <span class="nav-drawer-item-label">工具</span>
              </RouterLink>
            </template>

            <template v-if="auth.isAuthenticated">
              <template v-if="显示账号入口">
                <div class="nav-drawer-divider" role="separator" />
                <RouterLink
                  to="/admin/"
                  class="nav-drawer-item"
                  :class="{
                    'is-active':
                      route.path.startsWith('/admin') && !route.path.startsWith('/admin/tools'),
                  }"
                  @click="关闭"
                >
                  <Icon
                    icon="material-symbols:dashboard-rounded"
                    class="nav-drawer-item-icon"
                  />
                  <span class="nav-drawer-item-label">进入后台</span>
                </RouterLink>
                <button
                  type="button"
                  class="nav-drawer-item nav-drawer-item--button"
                  @click="退出登录"
                >
                  <Icon icon="material-symbols:logout-rounded" class="nav-drawer-item-icon" />
                  <span class="nav-drawer-item-label">退出登录</span>
                </button>
                <button
                  v-if="显示打开桌面端入口"
                  type="button"
                  class="nav-drawer-item nav-drawer-item--button"
                  @click="打开桌面端"
                >
                  <Icon icon="material-symbols:computer-rounded" class="nav-drawer-item-icon" />
                  <span class="nav-drawer-item-label">打开桌面端</span>
                </button>
              </template>
            </template>
            <template v-else>
              <div class="nav-drawer-divider" role="separator" />
              <button
                type="button"
                class="nav-drawer-item nav-drawer-item--button"
                @click="打开登录"
              >
                <Icon icon="material-symbols:login-rounded" class="nav-drawer-item-icon" />
                <span class="nav-drawer-item-label">登录</span>
              </button>
            </template>
          </nav>
        </aside>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.nav-drawer-root {
  position: fixed;
  inset: 0;
  z-index: 1300;
  display: flex;
  justify-content: flex-start;
  pointer-events: auto;
}

.nav-drawer-scrim {
  position: absolute;
  inset: 0;
  background: rgba(0, 0, 0, 0.5);
  transition: opacity 0.28s ease;
}

.nav-drawer {
  position: relative;
  z-index: 1;
  display: flex;
  flex-direction: column;
  width: min(78vw, 320px);
  height: 100%;
  box-sizing: border-box;
  border: 1px solid var(--navbar-glass-border, rgba(0, 0, 0, 0.06));
  border-left: none;
  border-radius: 0 18px 18px 0;
  background: var(--navbar-glass-bg, rgba(255, 255, 255, 0.55));
  backdrop-filter: var(--navbar-glass-blur, blur(20px) saturate(180%));
  -webkit-backdrop-filter: var(--navbar-glass-blur, blur(20px) saturate(180%));
  box-shadow: 8px 0 24px rgba(0, 0, 0, 0.15);
  overflow: hidden;
  transition:
    transform 0.3s cubic-bezier(0.2, 0, 0, 1),
    background-color 0.36s cubic-bezier(0.22, 1, 0.36, 1),
    border-color 0.36s cubic-bezier(0.22, 1, 0.36, 1),
    backdrop-filter 0.36s cubic-bezier(0.22, 1, 0.36, 1);
}

.nav-drawer-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  flex-shrink: 0;
  padding: max(20px, env(safe-area-inset-top, 0px)) 16px 12px max(20px, env(safe-area-inset-left, 0px));
}

.nav-drawer-title {
  font-size: 1.125rem;
  font-weight: 700;
  color: var(--text-primary, #333333);
  white-space: nowrap;
  user-select: none;
}

.nav-drawer-close {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 40px;
  height: 40px;
  padding: 0;
  border: none;
  border-radius: 10px;
  background: transparent;
  color: rgba(0, 0, 0, 0.6);
  cursor: pointer;
  transition: background-color 0.2s, color 0.2s;
}

.nav-drawer-close:hover {
  background: color-mix(in srgb, var(--el-color-primary) 8%, transparent);
  color: var(--el-color-primary);
}

.nav-drawer-list {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 8px 12px max(16px, env(safe-area-inset-bottom, 0px)) max(12px, env(safe-area-inset-left, 0px));
  overflow-y: auto;
  overscroll-behavior: contain;
}

.nav-drawer-entry {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.nav-drawer-item {
  display: flex;
  align-items: center;
  gap: 12px;
  width: 100%;
  box-sizing: border-box;
  min-height: 48px;
  padding: 8px 14px 8px 16px;
  border: none;
  border-radius: 12px;
  background: transparent;
  color: var(--text-secondary, #666666);
  font: inherit;
  text-align: left;
  text-decoration: none;
  cursor: pointer;
  appearance: none;
  transition: background-color 0.2s, color 0.2s;
}

.nav-drawer-item-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  width: 22px;
  height: 22px;
  font-size: 22px;
  color: var(--text-primary, #333333);
}

.nav-drawer-item-label {
  font-size: 0.9375rem;
  font-weight: 500;
  color: inherit;
}

.nav-drawer-item-arrow {
  flex-shrink: 0;
  width: 20px;
  height: 20px;
  margin-left: auto;
  opacity: 0.6;
  transition: transform 0.2s ease;
}

.nav-drawer-item--group.is-expanded .nav-drawer-item-arrow {
  transform: rotate(180deg);
}

.nav-drawer-item:hover {
  background: color-mix(in srgb, var(--el-color-primary) 8%, transparent);
  color: var(--text-primary, #333333);
}

.nav-drawer-item.is-active {
  background: color-mix(in srgb, var(--el-color-primary) 12%, transparent);
  color: var(--el-color-primary);
}

.nav-drawer-item.is-active .nav-drawer-item-label {
  font-weight: 700;
}

.nav-drawer-item.is-active .nav-drawer-item-icon {
  color: var(--el-color-primary);
}

/* 二级菜单（竖向手风琴） */
.nav-drawer-submenu {
  display: flex;
  flex-direction: column;
  gap: 6px;
  overflow: hidden;
  max-height: 0;
  opacity: 0;
  transition: max-height 0.28s ease, opacity 0.2s ease, margin-top 0.2s ease;
}

.nav-drawer-submenu.is-expanded {
  max-height: 420px;
  margin-top: 0;
  opacity: 1;
}

.nav-drawer-item--child {
  min-height: 42px;
  padding-left: 40px;
}

.nav-drawer-item--child .nav-drawer-item-icon {
  width: 20px;
  height: 20px;
  font-size: 20px;
}

.nav-drawer-divider {
  height: 1px;
  margin: 6px 8px;
  background: rgba(0, 0, 0, 0.08);
}

.nav-drawer-close-icon {
  width: 22px;
  height: 22px;
}

/* 宽屏：始终横向显示在顶栏里（参考 Firefly 桌面端导航栏） */
.nav-drawer-root--topbar {
  position: static;
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: center;
  padding: 0 12px;
}

.nav-drawer-root--topbar .nav-drawer {
  width: 100%;
  height: auto;
  max-height: none;
  border: none;
  border-radius: 0;
  background: transparent;
  box-shadow: none;
  backdrop-filter: none;
  -webkit-backdrop-filter: none;
  overflow: visible;
}

.nav-drawer-root--topbar .nav-drawer-header {
  display: none;
}

.nav-drawer-root--topbar .nav-drawer-list {
  flex-direction: row;
  flex-wrap: nowrap;
  align-items: center;
  gap: 2px;
  padding: 0;
  overflow: visible;
}

.nav-drawer-root--topbar .nav-drawer-entry {
  position: relative;
  flex: 0 0 auto;
  display: flex;
  flex-direction: row;
  gap: 0;
}

/* 鼠标从一级项移到下拉面板之间的过渡区域 */
.nav-drawer-root--topbar .nav-drawer-entry.is-group::after {
  content: '';
  position: absolute;
  left: 0;
  right: 0;
  top: 100%;
  height: 20px;
}

.nav-drawer-root--topbar .nav-drawer-item {
  flex: 0 0 auto;
  width: auto;
  min-height: 40px;
  height: 40px;
  gap: 6px;
  padding: 0 12px;
  border-radius: 10px;
  color: rgba(0, 0, 0, 0.75);
  font-size: 14px;
  font-weight: 700;
  white-space: nowrap;
}

.nav-drawer-root--topbar .nav-drawer-item-icon {
  width: 18px;
  height: 18px;
  font-size: 18px;
  color: currentColor;
}

.nav-drawer-root--topbar .nav-drawer-item-label {
  font-size: 14px;
  font-weight: inherit;
}

.nav-drawer-root--topbar .nav-drawer-item-arrow {
  width: 16px;
  height: 16px;
  margin-left: 0;
}

.nav-drawer-root--topbar .nav-drawer-item,
.nav-drawer-root--topbar .nav-drawer-item:hover,
.nav-drawer-root--topbar .nav-drawer-item.is-active {
  background: transparent;
}

.nav-drawer-root--topbar .nav-drawer-item:hover {
  color: var(--el-color-primary);
}

.nav-drawer-root--topbar .nav-drawer-item.is-active {
  color: var(--el-color-primary);
}

/* 宽屏：二级菜单为悬浮下拉面板 */
.nav-drawer-root--topbar .nav-drawer-submenu {
  position: absolute;
  top: calc(100% + 20px);
  left: 0;
  z-index: 40;
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 168px;
  max-height: none;
  margin-top: 0;
  padding: 8px;
  box-sizing: border-box;
  opacity: 0;
  visibility: hidden;
  pointer-events: none;
  transform: translateY(-4px);
  border: 1px solid var(--navbar-glass-border, rgba(0, 0, 0, 0.06));
  border-radius: 14px;
  background: var(--navbar-glass-bg, rgba(255, 255, 255, 0.55));
  backdrop-filter: var(--navbar-glass-blur, blur(16px) saturate(180%));
  -webkit-backdrop-filter: var(--navbar-glass-blur, blur(16px) saturate(180%));
  box-shadow: var(--navbar-glass-shadow, 0 12px 40px rgba(0, 0, 0, 0.12));
  transition:
    opacity 0.18s ease,
    transform 0.18s ease,
    visibility 0.18s,
    background-color 0.36s cubic-bezier(0.22, 1, 0.36, 1),
    border-color 0.36s cubic-bezier(0.22, 1, 0.36, 1),
    box-shadow 0.36s cubic-bezier(0.22, 1, 0.36, 1),
    backdrop-filter 0.36s cubic-bezier(0.22, 1, 0.36, 1);
  overflow: visible;
}

.nav-drawer-root--topbar .nav-drawer-entry.is-group:hover > .nav-drawer-submenu,
.nav-drawer-root--topbar .nav-drawer-entry.is-group:focus-within > .nav-drawer-submenu,
.nav-drawer-root--topbar .nav-drawer-submenu.is-expanded {
  opacity: 1;
  visibility: visible;
  pointer-events: auto;
  transform: none;
}

.nav-drawer-root--topbar .nav-drawer-entry.is-group:hover > .nav-drawer-item .nav-drawer-item-arrow,
.nav-drawer-root--topbar .nav-drawer-entry.is-group:focus-within > .nav-drawer-item .nav-drawer-item-arrow {
  transform: rotate(180deg);
}

/* 隐藏导航左侧图标，保留下拉箭头 */
.nav-drawer-root--no-icons .nav-drawer-item:not(.nav-drawer-item--child) .nav-drawer-item-icon {
  display: none;
}

/* 纯文字导航：再隐藏下拉箭头，只留文字（包括底部的工具入口） */
.nav-drawer-root--text-only .nav-drawer-item:not(.nav-drawer-item--child) .nav-drawer-item-arrow {
  display: none;
}

.nav-drawer-root--text-only .nav-drawer-item:not(.nav-drawer-item--child) {
  padding: 0 14px;
}

.nav-drawer-root--topbar .nav-drawer-item--child {
  min-height: 40px;
  padding: 8px 12px;
  border-radius: 10px;
  font-size: 14px;
  font-weight: 500;
  color: rgba(0, 0, 0, 0.75);
}

.nav-drawer-root--topbar .nav-drawer-item--child .nav-drawer-item-icon {
  width: 18px;
  height: 18px;
  font-size: 18px;
}

.nav-drawer-root--topbar .nav-drawer-item--child:hover {
  background: color-mix(in srgb, var(--el-color-primary) 8%, transparent);
  color: var(--el-color-primary);
}

.nav-drawer-root--topbar .nav-drawer-item--child.is-active {
  background: color-mix(in srgb, var(--el-color-primary) 12%, transparent);
  color: var(--el-color-primary);
}

.nav-drawer-root--topbar .nav-drawer-divider {
  display: none;
}

/* 抽屉与遮罩进出场动画 */
.nav-drawer-enter-active,
.nav-drawer-leave-active {
  transition: opacity 0.28s ease;
}

.nav-drawer-enter-active .nav-drawer,
.nav-drawer-leave-active .nav-drawer {
  transition: transform 0.3s cubic-bezier(0.2, 0, 0, 1);
}

.nav-drawer-enter-from,
.nav-drawer-leave-to {
  opacity: 0;
}

.nav-drawer-enter-from .nav-drawer,
.nav-drawer-leave-to .nav-drawer {
  transform: translateX(-100%);
}

.nav-drawer-root--topbar .nav-drawer {
  transition: opacity 0.2s ease;
}

.nav-drawer-root--topbar.nav-drawer-enter-from .nav-drawer,
.nav-drawer-root--topbar.nav-drawer-leave-to .nav-drawer {
  transform: none;
}

.dark .nav-drawer {
  box-shadow: 8px 0 24px rgba(0, 0, 0, 0.45);
}

/* 宽屏横向展示在顶栏时不套用抽屉的玻璃卡片样式 */
.dark .nav-drawer-root--topbar .nav-drawer {
  background: transparent;
  border: none;
  box-shadow: none;
}

.dark .nav-drawer-scrim {
  background: rgba(0, 0, 0, 0.62);
}

.dark .nav-drawer-title {
  color: rgba(255, 255, 255, 0.87);
}

.dark .nav-drawer-close {
  color: rgba(255, 255, 255, 0.62);
}

.dark .nav-drawer-close:hover {
  color: var(--el-color-primary-light-5);
}

.dark .nav-drawer-item {
  color: rgba(255, 255, 255, 0.62);
}

.dark .nav-drawer-item-icon {
  color: rgba(255, 255, 255, 0.78);
}

.dark .nav-drawer-item.is-active .nav-drawer-item-icon {
  color: var(--el-color-primary-light-5);
}

.dark .nav-drawer-item:hover {
  background: color-mix(in srgb, var(--el-color-primary-light-5) 12%, transparent);
  color: rgba(255, 255, 255, 0.87);
}

.dark .nav-drawer-item.is-active {
  background: color-mix(in srgb, var(--el-color-primary-light-5) 18%, transparent);
  color: var(--el-color-primary-light-5);
}

.dark .nav-drawer-divider {
  background: rgba(255, 255, 255, 0.12);
}

.dark .nav-drawer-root--topbar .nav-drawer-item {
  color: rgba(255, 255, 255, 0.75);
}

.dark .nav-drawer-root--topbar .nav-drawer-item:hover,
.dark .nav-drawer-root--topbar .nav-drawer-item.is-active {
  color: var(--el-color-primary-light-5);
}

.dark .nav-drawer-root--topbar .nav-drawer-item--child {
  color: rgba(255, 255, 255, 0.75);
}

.dark .nav-drawer-root--topbar .nav-drawer-item--child:hover,
.dark .nav-drawer-root--topbar .nav-drawer-item--child.is-active {
  color: var(--el-color-primary-light-5);
}

@media (prefers-reduced-motion: reduce) {
  .nav-drawer-root,
  .nav-drawer-scrim,
  .nav-drawer,
  .nav-drawer-submenu {
    transition: none;
  }
}
</style>
