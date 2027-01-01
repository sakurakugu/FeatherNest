<script setup lang="ts">
import { Monitor, Moon, Sunny } from '@element-plus/icons-vue'
import { 使用认证存储 } from '@feathernest/domain/auth'
import { 樱花图标视图框, 樱花图标路径列表 } from '@feathernest/module-blog/cherry-blossom'
import { 顶栏搜索框 as TopbarSearchInput, 使用下拉面板, type 顶栏搜索结果项 } from '@feathernest/ui'
import { Icon } from '@iconify/vue'
import { ElButton, ElIcon } from 'element-plus'
import { computed, defineAsyncComponent, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { 使用站点内容存储 } from '@feathernest/module-blog'
import { 使用顶栏玻璃 } from '../../composables/使用顶栏玻璃'
import { 使用视口 } from '../../../shared/composables/使用视口'
import { 使用设置存储 } from '../../../shared/stores/settings'
import { 使用主题存储 } from '../../../shared/stores/theme'
import { 使用打开桌面端 } from '../../composables/使用打开桌面端'
import { 判断是否控制台路由 } from '../../router/route-meta'
import { 执行前台搜索 } from '../../search/前台搜索'
import type { 搜索结果项 } from '../../search/types'
import { 执行后台搜索 } from '../../../../../console/src/app/search/后台搜索'

const HeaderPalettePanel = defineAsyncComponent(() => import('./顶栏调色板.vue'))
const HeaderThemePanel = defineAsyncComponent(() => import('./顶栏主题面板.vue'))
const HeaderNavDrawer = defineAsyncComponent(() => import('./顶栏导航抽屉.vue'))

const emit = defineEmits<{ 'show-login': [] }>()
const auth = 使用认证存储()
const settings = 使用设置存储()
const siteContent = 使用站点内容存储()
const theme = 使用主题存储()
const router = useRouter()
const route = useRoute()

const showThemePanel = ref(false)
const showPlusPanel = ref(false)
const showPalettePanel = ref(false)
const showNavDrawer = ref(false)

const themeDropdownRef = ref<globalThis.HTMLElement>()
const plusDropdownRef = ref<globalThis.HTMLElement>()
const paletteDropdownRef = ref<globalThis.HTMLElement>()

使用下拉面板([
  { isOpen: showThemePanel, wrapperRef: themeDropdownRef },
  { isOpen: showPlusPanel, wrapperRef: plusDropdownRef },
  { isOpen: showPalettePanel, wrapperRef: paletteDropdownRef },
])

const searchKeyword = ref('')
const 搜索加载中 = ref(false)
const 搜索预览结果 = ref<顶栏搜索结果项[]>([])
const 搜索总数 = ref(0)
let 当前结果映射 = new Map<string, 搜索结果项>()
let 搜索请求序号 = 0
let 搜索防抖定时器: number | null = null
let 上次预览上下文键 = ''
const 搜索防抖时间 = 280

function 获取路由搜索词() {
  return typeof route.query.search === 'string' ? route.query.search : ''
}

const 搜索框占位文案 = computed(() => {
  if (typeof route.meta.searchPlaceholder === 'string') {
    return route.meta.searchPlaceholder
  }
  return '搜索'
})

onMounted(() => {
  void settings.ensurePublicSettingsLoaded()
})

onBeforeUnmount(() => {
  清理搜索防抖()
})

function 清理搜索防抖() {
  if (搜索防抖定时器 !== null) {
    window.clearTimeout(搜索防抖定时器)
    搜索防抖定时器 = null
  }
}

function 清空搜索预览() {
  搜索加载中.value = false
  搜索预览结果.value = []
  搜索总数.value = 0
  当前结果映射 = new Map()
}

function 获取搜索上下文键() {
  return isDashboardPage.value
    ? 'admin'
    : `blog:${auth.isAuthenticated ? 'authenticated' : 'guest'}`
}

async function 执行预览搜索(关键词: string) {
  const 词 = 关键词.trim()
  const 请求序号 = ++搜索请求序号
  if (!词) {
    清空搜索预览()
    return
  }
  搜索加载中.value = true
  搜索预览结果.value = []
  搜索总数.value = 0
  const 上下文键 = 获取搜索上下文键()
  try {
    const 结果 = isDashboardPage.value && auth.isAuthenticated
      ? await 执行后台搜索(词, 5)
      : await 执行前台搜索(词, 5)
    if (请求序号 !== 搜索请求序号) return
    上次预览上下文键 = 上下文键
    当前结果映射 = new Map(结果.items.map((item) => [item.id, item]))
    搜索预览结果.value = 结果.items.map(({ id, title, excerpt, badge }) => ({
      id,
      title,
      excerpt,
      badge,
    }))
    搜索总数.value = 结果.total
  } catch (error) {
    if (请求序号 !== 搜索请求序号) return
    console.warn('[顶栏搜索] 搜索预览失败', error)
    清空搜索预览()
  } finally {
    if (请求序号 === 搜索请求序号) {
      搜索加载中.value = false
    }
  }
}

function 处理搜索结果选择(item: 顶栏搜索结果项) {
  const 完整结果 = 当前结果映射.get(item.id)
  if (!完整结果) return
  if (完整结果.href) {
    window.open(完整结果.href, '_blank', 'noopener,noreferrer')
    return
  }
  if (完整结果.to) {
    void router.push(完整结果.to)
  }
}

function 处理查看更多搜索() {
  const 词 = searchKeyword.value.trim()
  if (!词) return
  if (isDashboardPage.value && auth.isAuthenticated) {
    void router.push({ path: '/admin/search', query: { search: 词 } })
    return
  }
  void router.push({ path: '/search', query: { search: 词 } })
}

watch(searchKeyword, (value, oldValue) => {
  if (value === oldValue) return
  清理搜索防抖()
  搜索防抖定时器 = window.setTimeout(() => {
    void 执行预览搜索(value)
  }, 搜索防抖时间)
})

watch(
  () => 获取路由搜索词(),
  (value) => {
    if (searchKeyword.value === value) return
    searchKeyword.value = value
  },
  { immediate: true },
)

watch(
  () => route.fullPath,
  () => {
    清理搜索防抖()
    if (!searchKeyword.value.trim()) {
      清空搜索预览()
      return
    }
    if (获取搜索上下文键() !== 上次预览上下文键) {
      void 执行预览搜索(searchKeyword.value)
    }
  },
)

watch(
  () => auth.isAuthenticated,
  () => {
    if (!searchKeyword.value.trim()) return
    void 执行预览搜索(searchKeyword.value)
  },
)

const isAuthed = computed(() => auth.isAuthenticated)
const isDashboardPage = computed(() => 判断是否控制台路由(route))
const { width } = 使用视口()

/**
 * 顶栏逐级收敛阶段（前一阶段空间刚好排满后再进入下一阶段）：
 * 0 完整：导航图标 + 文字 + 下拉箭头，完整 logo，右侧全部按钮
 * 1 隐藏导航左侧图标（保留下拉箭头）
 * 2 隐藏下拉箭头，纯文字导航
 * 3 左侧产品收敛成只剩图标（隐藏站名文字）
 * 4 产品图标变三横线，工具收进抽屉
 * 5~9 导航项逐个收进抽屉：关于、我的、社交、文章、首页
 * 10 合并外观按钮：画板 + 主题 → 单个外观按钮
 * 11 退出登录收进抽屉
 * 12 进入后台收进抽屉（右侧只剩外观按钮）
 */
const 顶栏阶段断点 = [1268, 1095, 1015, 830, 758, 700, 642, 584, 525, 414, 372, 330]
const 是否显示工具入口 = computed(() => auth.isAuthenticated && settings.toolsEnabled)
const 顶栏阶段 = computed(() => {
  const 账号富余 = auth.isAuthenticated ? 0 : 92
  const 无工具富余 = [78, 54, 58]
  const w = width.value
  for (let i = 0; i < 顶栏阶段断点.length; i++) {
    let 富余 = 账号富余
    if (i <= 2 && !是否显示工具入口.value) 富余 += 无工具富余[i]
    if (w + 富余 >= 顶栏阶段断点[i]) return i
  }
  return 顶栏阶段断点.length
})

/** 顶栏是否仍有内联导航（阶段 9 时全部导航项已收进抽屉） */
const 导航顶栏展开 = computed(() => 顶栏阶段.value <= 8)
/** 导航是否已隐藏左侧图标 */
const 收起导航图标 = computed(() => 顶栏阶段.value >= 1)
/** 导航是否已隐藏下拉箭头（纯文字） */
const 收起导航箭头 = computed(() => 顶栏阶段.value >= 2)
/** 左侧产品图标是否还在（阶段 4 起换成三横线菜单按钮） */
const 是否显示Logo = computed(() => 顶栏阶段.value <= 3)
/** logo 只留樱花符号 */
const logo仅符号 = computed(() => 顶栏阶段.value === 3)
/** 三横线菜单按钮（阶段 4 起出现） */
const 是否显示菜单按钮 = computed(() => 顶栏阶段.value >= 4)
/** 已逐个收进抽屉的导航项（从工具开始） */
const 已收起导航项 = computed(() => {
  const 阶段 = 顶栏阶段.value
  const 列表: string[] = []
  if (阶段 >= 4) 列表.push('工具')
  if (阶段 >= 5) 列表.push('关于')
  if (阶段 >= 6) 列表.push('我的')
  if (阶段 >= 7) 列表.push('社交')
  if (阶段 >= 8) 列表.push('文章')
  if (阶段 >= 9) 列表.push('首页')
  return 列表
})

const { 正在打开桌面端, 打开桌面端 } = 使用打开桌面端()
// 搜索右侧按钮逐个收敛：先合并画板/主题，再逐个收账号入口进抽屉
const 是否显示打开桌面端 = computed(() => (
  isDashboardPage.value && auth.isAuthenticated && 顶栏阶段.value <= 10
))
const 是否显示打开桌面端入口 = computed(() => (
  isDashboardPage.value && auth.isAuthenticated && 顶栏阶段.value >= 11
))
const 是否显示进入后台入口 = computed(() => (
  !isDashboardPage.value && 顶栏阶段.value <= 11 && auth.isAuthenticated
))
const 是否显示桌面退出入口 = computed(() => (
  顶栏阶段.value <= 10 && auth.isAuthenticated
))
const 是否显示分散外观按钮 = computed(() => 顶栏阶段.value <= 9)
const 是否显示合并外观按钮 = computed(() => 顶栏阶段.value >= 10)
const 是否显示抽屉账号入口 = computed(() => 顶栏阶段.value >= 11)

// 导航恢复横向展开时自动关闭抽屉
watch(顶栏阶段, (阶段) => {
  if (阶段 < 4 && showNavDrawer.value) showNavDrawer.value = false
})

async function 退出登录() {
  try {
    await auth.登出()
  } catch {
    // 后端不可达时也要允许本地退出并回到博客页
  }
  await router.push('/blog')
}

// 顶栏与所有顶栏菜单共用同一套玻璃样式
const { 玻璃样式 } = 使用顶栏玻璃()
</script>

<template>
  <div
    id="top-row"
    class="header-top-row"
    :class="{ 'dashboard-header': isDashboardPage }"
  >
    <div
      id="navbar-wrapper"
      class="header-navbar-wrapper"
      :class="{ 'sticky-navbar': !isDashboardPage }"
    >
      <header class="app-header" :class="{ 'dashboard-header': isDashboardPage }">
        <div
          class="header-inner"
          :class="{
            'dashboard-header-inner': isDashboardPage,
            'header-inner-nav-expanded': 导航顶栏展开,
            'header-inner-nav-collapsed': !导航顶栏展开,
          }"
          :style="玻璃样式"
        >
          <!-- 左侧区域 -->
          <div class="header-left">
            <!-- 三横线菜单按钮（阶段 3 起替代产品图标） -->
            <button
              v-if="是否显示菜单按钮"
              type="button"
              class="header-btn nav-menu-btn"
              :class="{ 'is-active': showNavDrawer }"
              aria-label="打开导航菜单"
              aria-controls="header-nav-drawer"
              :aria-expanded="showNavDrawer"
              @click.stop="showNavDrawer = !showNavDrawer"
            >
              <Icon icon="material-symbols:menu-rounded" class="nav-menu-icon" />
            </button>
            <router-link v-if="是否显示Logo && isAuthed" to="/blog" class="logo logo-desktop" :class="{ 'logo--mark-only': logo仅符号 }" :title="siteContent.站点标题">
              <svg class="logo-mark" :viewBox="樱花图标视图框" aria-hidden="true">
                <path v-for="(path, index) in 樱花图标路径列表" :key="index" :d="path" />
              </svg>
              <span v-if="!logo仅符号" class="logo-text">{{ siteContent.站点标题 }}</span>
            </router-link>
            <div v-else-if="是否显示Logo" class="logo logo-desktop logo-static" :class="{ 'logo--mark-only': logo仅符号 }" :aria-label="siteContent.站点标题" :title="siteContent.站点标题">
              <svg class="logo-mark" :viewBox="樱花图标视图框" aria-hidden="true">
                <path v-for="(path, index) in 樱花图标路径列表" :key="index" :d="path" />
              </svg>
              <span v-if="!logo仅符号" class="logo-text">{{ siteContent.站点标题 }}</span>
            </div>
          </div>

          <!-- 宽屏展开的顶栏导航 / 窄屏抽屉 -->
          <HeaderNavDrawer
            v-model:open="showNavDrawer"
            :顶栏横向="导航顶栏展开"
            :收起图标="收起导航图标"
            :收起箭头="收起导航箭头"
            :隐藏项="已收起导航项"
            :显示账号入口="是否显示抽屉账号入口"
            :显示打开桌面端入口="是否显示打开桌面端入口"
            @show-login="emit('show-login')"
            @open-desktop="打开桌面端"
          />

          <!-- 中间搜索框 -->
          <div class="header-search">
            <TopbarSearchInput
              v-model="searchKeyword"
              :placeholder="搜索框占位文案"
              input-name="global-site-search"
              :route-full-path="route.fullPath"
              :results="搜索预览结果"
              :total="搜索总数"
              :loading="搜索加载中"
              @select="处理搜索结果选择"
              @more="处理查看更多搜索"
            />
          </div>

          <!-- 右侧功能区 -->
          <div class="header-right">
            <ElButton
              v-if="是否显示打开桌面端"
              class="desktop-launch-btn header-btn"
              :disabled="正在打开桌面端"
              title="打开桌面端"
              aria-label="打开桌面端"
              @click="打开桌面端"
            >
              <ElIcon :size="20"><Monitor /></ElIcon>
            </ElButton>

            <RouterLink
              v-if="是否显示进入后台入口"
              to="/admin/"
              class="header-btn desktop-account-btn"
              title="进入后台"
              aria-label="进入后台"
            >
              <Icon icon="material-symbols:dashboard-rounded" class="desktop-account-icon" />
            </RouterLink>
            <button
              v-if="是否显示桌面退出入口"
              type="button"
              class="header-btn desktop-account-btn"
              title="退出登录"
              aria-label="退出登录"
              @click="退出登录"
            >
              <Icon icon="material-symbols:logout-rounded" class="desktop-account-icon" />
            </button>

            <div
              v-if="是否显示分散外观按钮"
              ref="paletteDropdownRef"
              class="dropdown-wrapper dropdown-wrapper--align-end palette-dropdown"
              @mouseenter="showPalettePanel = true"
              @mouseleave="showPalettePanel = false"
            >
              <ElButton class="palette-btn header-btn" @click.stop="showPalettePanel = !showPalettePanel">
                <Icon icon="material-symbols:palette-outline" class="palette-icon" />
              </ElButton>
              <Transition name="dropdown">
                <div v-if="showPalettePanel" class="custom-dropdown-panel palette-panel">
                  <HeaderPalettePanel />
                </div>
              </Transition>
            </div>

            <div
              v-if="是否显示分散外观按钮"
              ref="themeDropdownRef"
              class="dropdown-wrapper dropdown-wrapper--align-end theme-dropdown desktop-theme-dropdown"
              @mouseenter="showThemePanel = true"
              @mouseleave="showThemePanel = false"
            >
              <ElButton
                class="theme-btn header-btn"
                @click="theme.toggleTheme"
              >
                <ElIcon :size="20">
                  <Moon v-if="theme.isDark" />
                  <Sunny v-else />
                </ElIcon>
              </ElButton>
              <Transition name="dropdown">
                <div v-if="showThemePanel" class="custom-dropdown-panel">
                  <HeaderThemePanel />
                </div>
              </Transition>
            </div>

            <div
              v-if="是否显示合并外观按钮"
              ref="plusDropdownRef"
              class="dropdown-wrapper dropdown-wrapper--align-end header-plus-dropdown"
              @mouseenter="showPlusPanel = true"
              @mouseleave="showPlusPanel = false"
            >
              <ElButton class="plus-btn header-btn" aria-label="打开外观设置">
                <Icon icon="material-symbols:palette-outline" class="palette-icon" />
              </ElButton>
              <Transition name="dropdown">
                <div v-if="showPlusPanel" class="custom-dropdown-panel plus-dropdown-panel">
                  <HeaderPalettePanel />
                  <div class="custom-divider" role="separator" />
                  <HeaderThemePanel compact />
                </div>
              </Transition>
            </div>
          </div>
        </div>
      </header>
    </div>
  </div>
</template>

<style scoped>
@import '@feathernest/ui/styles/media.css';
@import '@feathernest/ui/styles/dropdown.css';

/* ========== 导航栏 ========== */

.header-top-row {
  position: sticky;
  top: 0;
  z-index: 100;
  pointer-events: none;
  transition: all 0.36s cubic-bezier(0.22, 1, 0.36, 1);
  width: 100%;
  max-width: 1500px;
  margin: 0 auto;
  padding: 0 16px;
}

.header-top-row.dashboard-header {
  position: relative;
}

.header-navbar-wrapper {
  pointer-events: auto;
  transition: all 0.36s cubic-bezier(0.22, 1, 0.36, 1);
}

.app-header {
  --header-accent: var(--el-color-primary);
  --header-accent-strong: var(--el-color-primary-dark-2);
  --header-accent-soft: var(--el-color-primary-light-3);
  --header-accent-bright: var(--el-color-primary-light-5);
  --header-btn-plain-bg-hover: color-mix(in srgb, var(--header-accent) 7%, white);
  --header-btn-plain-bg-active: color-mix(in srgb, var(--header-accent) 3%, white);
  --header-accent-surface: color-mix(in srgb, var(--el-color-primary) 12%, white);
  --header-accent-surface-hover: color-mix(in srgb, var(--el-color-primary) 18%, white);
  --header-accent-surface-dark: color-mix(in srgb, var(--el-color-primary-light-5) 18%, #0f172a);
  --header-accent-surface-dark-hover: color-mix(in srgb, var(--el-color-primary-light-5) 24%, #0f172a);
  --header-accent-overlay-08: color-mix(in srgb, var(--el-color-primary) 8%, transparent);
  --header-accent-overlay-10: color-mix(in srgb, var(--el-color-primary-light-5) 10%, transparent);
  --header-accent-overlay-12: color-mix(in srgb, var(--el-color-primary) 12%, transparent);
  --header-accent-overlay-15: color-mix(in srgb, var(--el-color-primary-light-5) 15%, transparent);
  --header-accent-overlay-18: color-mix(in srgb, var(--el-color-primary) 18%, transparent);
  --header-accent-overlay-22: color-mix(in srgb, var(--el-color-primary-light-5) 22%, transparent);
  position: relative;
  z-index: 100;
  padding: 0;
  background: transparent;
  border-bottom: none;
  transition: all 0.36s cubic-bezier(0.22, 1, 0.36, 1);
}

.header-inner {
  position: relative;
  max-width: 1500px;
  margin: 0 auto;
  padding: 0 16px;
  height: 64px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  /* 毛玻璃放到伪元素上，避免顶栏成为背景根导致内部下拉面板的 backdrop-filter 失效 */
  background: transparent;
  border-radius: 0 0 14px 14px;
  border: 1px solid var(--navbar-glass-border, rgba(0, 0, 0, 0.06));
  border-top: none;
  box-shadow: var(--navbar-glass-shadow, 0 6px 30px rgba(0, 0, 0, 0.05));
  transition: all 0.36s cubic-bezier(0.22, 1, 0.36, 1);
}

.header-inner::before {
  content: '';
  position: absolute;
  inset: 0;
  z-index: -1;
  border-radius: inherit;
  background: var(--navbar-glass-bg, rgba(255, 255, 255, 0.55));
  backdrop-filter: var(--navbar-glass-blur, blur(20px) saturate(180%));
  -webkit-backdrop-filter: var(--navbar-glass-blur, blur(20px) saturate(180%));
  pointer-events: none;
  transition:
    background-color 0.36s cubic-bezier(0.22, 1, 0.36, 1),
    backdrop-filter 0.36s cubic-bezier(0.22, 1, 0.36, 1);
}

/* 左侧区域 */
.header-left {
  display: flex;
  align-items: center;
  gap: 16px;
  width: 300px;
}

.logo {
  font-size: 18px;
  font-weight: 700;
  color: var(--header-accent) !important;
  text-decoration: none !important;
  display: inline-flex;
  align-items: center;
  flex-shrink: 0;
  gap: 6px;
  padding: 8px 14px;
  border-radius: 10px;
  white-space: nowrap;
  transition: background 0.2s ease-out;
}

.logo:hover {
  background: rgba(0, 0, 0, 0.05);
}

/* 空心樱花站点图标，颜色跟随 Logo 文字，尺寸与字号联动 */
.logo-mark {
  width: 1.4em;
  height: 1.4em;
  flex-shrink: 0;
  fill: none;
  stroke: currentColor;
  stroke-width: 30;
  stroke-linejoin: round;
  stroke-linecap: round;
  overflow: visible;
}

.mobile-nav-dropdown {
  display: none;
}

/* 通用按钮风格 - btn-plain */
.header-btn {
  position: relative;
  z-index: 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 40px;
  height: 40px;
  padding: 0;
  border: none;
  border-radius: 10px;
  background: transparent;
  color: rgba(0, 0, 0, 0.7);
  cursor: pointer;
  transition: color 0.2s ease-out;
  overflow: hidden;
  outline: none;
}

.header-btn::before {
  content: '';
  position: absolute;
  inset: 0;
  border-radius: inherit;
  background: rgba(0, 0, 0, 0.06);
  transform: scale(0.85);
  opacity: 0;
  z-index: -1;
  transition: all 0.2s ease-out;
}

.header-btn:hover::before {
  transform: scale(1);
  opacity: 1;
}

.header-btn:active::before {
  background: rgba(0, 0, 0, 0.1);
}

.avatar-btn,
.avatar-btn:hover,
.avatar-btn:focus {
  background: transparent !important;
}

.avatar-btn::before,
.avatar-btn:hover::before,
.avatar-btn:active::before {
  opacity: 0;
  transform: scale(0.85);
  background: transparent;
}

.mobile-home-trigger {
  width: 40px;
  height: 40px;
  color: var(--header-accent);
}

.mobile-home-trigger:hover {
  color: var(--header-accent);
}

.nav-links {
  display: flex;
  gap: 4px;
}

.nav-links a {
  position: relative;
  z-index: 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  height: 40px;
  padding: 0 16px;
  color: rgba(0, 0, 0, 0.75);
  font-size: 14px;
  font-weight: 700;
  text-decoration: none;
  border-radius: 10px;
  white-space: nowrap;
  flex-shrink: 0;
  transition: color 0.15s ease-out;
}

.nav-links a::before {
  content: '';
  position: absolute;
  inset: 0;
  border-radius: inherit;
  background: transparent;
  transform: scale(0.85);
  opacity: 0;
  z-index: -1;
  transition: all 0.15s ease-out;
}

.nav-links a:hover {
  color: var(--header-accent);
}

.nav-links a:hover::before {
  background: var(--header-btn-plain-bg-hover);
  transform: scale(1);
  opacity: 1;
}

.nav-links a:active::before {
  background: var(--header-btn-plain-bg-active);
}

.nav-links a.is-active {
  color: var(--header-accent);
}

.nav-links a.is-active::before {
  background: var(--header-btn-plain-bg-hover);
  transform: scale(1);
  opacity: 1;
}

/* 宽屏展开导航时：导航横向占据顶栏中部，搜索放在右侧区域（参考 Firefly 顶栏） */
.header-inner-nav-expanded .header-search {
  position: static;
  top: auto;
  left: auto;
  transform: none;
  flex: 0 0 auto;
  width: clamp(160px, 17vw, 240px);
  margin-right: 4px;
}

/* 允许搜索框随顶栏一同压缩，不再被组件默认的 220px 最小宽度顶住 */
.header-inner-nav-expanded .header-search :deep(.topbar-search-input) {
  min-width: 0;
}

.header-inner-nav-expanded .header-left,
.header-inner-nav-expanded .header-right {
  width: auto;
  flex: 0 0 auto;
}

/* 中间搜索框：始终相对顶栏居中 */
.header-search {
  position: absolute;
  left: 50%;
  top: 50%;
  transform: translate(-50%, -50%);
  width: min(420px, calc(100% - 160px));
}

.header-search :deep(.topbar-search-input) {
  width: 100%;
  min-width: 0;
}

.header-center-spacer {
  flex: 1;
}

/* 右侧功能区 */
.header-right {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 6px;
  width: 300px;
}

.header-right > * {
  margin: 0;
}

/* 头像和按钮间距 */
.user-dropdown {
  margin-right: 4px;
}

/* 通知按钮 */
.notice-btn {
  color: rgba(0, 0, 0, 0.7);
}

.notice-btn.is-active,
.notice-btn:hover {
  color: var(--header-accent-soft);
}

.notice-btn.is-active::before,
.notice-btn:hover::before {
  background: var(--header-accent-overlay-12);
  opacity: 1;
  transform: scale(1);
}

.notice-btn:active::before {
  background: var(--header-accent-overlay-18);
}

/* 主题按钮 */
.theme-btn {
  color: rgba(0, 0, 0, 0.7);
}

.theme-btn:hover {
  color: var(--header-accent);
}

.theme-btn:hover::before {
  background: var(--header-accent-overlay-12);
  opacity: 1;
  transform: scale(1);
}

.theme-btn:active::before {
  background: var(--header-accent-overlay-18);
}

/* 加号按钮 */
.plus-btn {
  color: rgba(0, 0, 0, 0.7);
}

.plus-btn.is-active,
.plus-btn:hover {
  color: var(--header-accent);
}

.plus-btn.is-active::before,
.plus-btn:hover::before {
  background: var(--header-accent-overlay-12);
  opacity: 1;
  transform: scale(1);
}

.plus-btn:active::before {
  background: var(--header-accent-overlay-18);
}

/* 画板按钮 */
.palette-btn {
  color: rgba(0, 0, 0, 0.7);
}

.palette-btn:hover {
  color: var(--header-accent);
}

.palette-btn:hover::before {
  background: var(--header-accent-overlay-12);
  opacity: 1;
  transform: scale(1);
}

.palette-btn:active::before {
  background: var(--header-accent-overlay-18);
}

.palette-icon {
  width: 20px;
  height: 20px;
}

/* 导航菜单按钮（三横线） */
.nav-menu-btn {
  color: rgba(0, 0, 0, 0.7);
}

.nav-menu-btn.is-active,
.nav-menu-btn:hover {
  color: var(--header-accent);
}

.nav-menu-btn.is-active::before,
.nav-menu-btn:hover::before {
  background: var(--header-accent-overlay-12);
  opacity: 1;
  transform: scale(1);
}

.nav-menu-btn:active::before {
  background: var(--header-accent-overlay-18);
}

.nav-menu-icon {
  width: 20px;
  height: 20px;
}

/* 宽屏独立出来的账号图标按钮 */
.desktop-account-btn {
  color: rgba(0, 0, 0, 0.7);
  text-decoration: none;
}

.desktop-account-btn:hover {
  color: var(--header-accent);
}

.desktop-account-btn:hover::before {
  background: var(--header-accent-overlay-12);
  opacity: 1;
  transform: scale(1);
}

.desktop-account-btn:active::before {
  background: var(--header-accent-overlay-18);
}

.desktop-account-icon {
  width: 20px;
  height: 20px;
}

/* 打开桌面端按钮 */
.desktop-launch-btn {
  color: rgba(0, 0, 0, 0.7);
}

.desktop-launch-btn:hover {
  color: var(--header-accent);
}

.desktop-launch-btn:hover::before {
  background: var(--header-accent-overlay-12);
  opacity: 1;
  transform: scale(1);
}

.desktop-launch-btn:active::before {
  background: var(--header-accent-overlay-18);
}

.desktop-launch-btn.is-disabled {
  cursor: wait;
}

.custom-dropdown-panel.palette-panel {
  width: min(360px, calc(100vw - 24px));
  padding: 20px;
}

/* 加号菜单 */
.header-plus-dropdown {
  display: none;
}

.custom-dropdown-panel.plus-dropdown-panel {
  width: min(360px, calc(100vw - 24px));
  padding: 16px;
}

.header-plus-menu {
  padding: 6px 0;
}

.announcement-entry {
  padding: 0 !important;
}

.plus-menu-row {
  width: 100%;
  min-width: 180px;
  padding: 10px 16px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  color: var(--text-primary);
}

.plus-menu-row.is-active {
  color: var(--header-accent);
}

.plus-menu-main {
  display: inline-flex;
  align-items: center;
  gap: 8px;
}

.plus-menu-dot {
  width: 8px;
  height: 8px;
  border-radius: 999px;
  background: #f56c6c;
  flex: 0 0 auto;
}

.custom-divider {
  height: 1px;
  background: var(--el-border-color-light);
  margin: 8px 0;
}
/* 夜间模式 */
.dark .app-header {
  --header-btn-plain-bg-hover: color-mix(in srgb, var(--header-accent-bright) 14%, #111827);
  --header-btn-plain-bg-active: color-mix(in srgb, var(--header-accent-bright) 9%, #0f172a);
}

.dark .logo {
  color: var(--header-accent-bright) !important;
}

.dark .logo:hover {
  background: rgba(255, 255, 255, 0.06);
}

.dark .header-btn {
  color: rgba(255, 255, 255, 0.8);
}

.dark .header-btn::before {
  background: rgba(255, 255, 255, 0.1);
}

.dark .header-btn:active::before {
  background: rgba(255, 255, 255, 0.15);
}

.dark .avatar-btn::before,
.dark .avatar-btn:hover::before,
.dark .avatar-btn:active::before {
  opacity: 0;
  transform: scale(0.85);
  background: transparent;
}

.dark .mobile-home-trigger {
  color: var(--header-accent-bright);
}

.dark .nav-links a {
  color: rgba(255, 255, 255, 0.75);
}

.dark .nav-links a:hover {
  color: var(--header-accent-bright);
}

.dark .nav-links a:hover::before {
  background: var(--header-btn-plain-bg-hover);
}

.dark .nav-links a:active::before {
  background: var(--header-btn-plain-bg-active);
}

.dark .nav-links a.is-active {
  color: var(--header-accent-bright);
}

.dark .nav-links a.is-active::before {
  background: var(--header-btn-plain-bg-hover);
  opacity: 1;
  transform: scale(1);
}

.dark .notice-btn {
  color: rgba(255, 255, 255, 0.8);
}

.dark .notice-btn.is-active,
.dark .notice-btn:hover {
  color: var(--header-accent-bright);
}

.dark .notice-btn.is-active::before,
.dark .notice-btn:hover::before {
  background: var(--header-accent-overlay-15);
}

.dark .notice-btn:active::before {
  background: var(--header-accent-overlay-22);
}

.dark .theme-btn:hover {
  color: var(--header-accent-bright);
}

.dark .theme-btn:hover::before {
  background: var(--header-accent-overlay-15);
}

.dark .theme-btn:active::before {
  background: var(--header-accent-overlay-22);
}

.dark .plus-btn.is-active,
.dark .plus-btn:hover {
  color: var(--header-accent-bright);
}

.dark .plus-btn.is-active::before,
.dark .plus-btn:hover::before {
  background: var(--header-accent-overlay-15);
}

.dark .plus-btn:active::before {
  background: var(--header-accent-overlay-22);
}

.dark .desktop-account-btn {
  color: rgba(255, 255, 255, 0.8);
}

.dark .desktop-account-btn:hover {
  color: var(--header-accent-bright);
}

.dark .desktop-account-btn:hover::before {
  background: var(--header-accent-overlay-15);
}

.dark .desktop-account-btn:active::before {
  background: var(--header-accent-overlay-22);
}

.dark .nav-menu-btn.is-active,
.dark .nav-menu-btn:hover {
  color: var(--header-accent-bright);
}

.dark .nav-menu-btn.is-active::before,
.dark .nav-menu-btn:hover::before {
  background: var(--header-accent-overlay-15);
}

.dark .nav-menu-btn:active::before {
  background: var(--header-accent-overlay-22);
}

.dark .palette-btn:hover {
  color: var(--header-accent-bright);
}

.dark .palette-btn:hover::before {
  background: var(--header-accent-overlay-15);
}

.dark .palette-btn:active::before {
  background: var(--header-accent-overlay-22);
}

.dark .desktop-launch-btn {
  color: rgba(255, 255, 255, 0.8);
}

.dark .desktop-launch-btn:hover {
  color: var(--header-accent-bright);
}

.dark .desktop-launch-btn:hover::before {
  background: var(--header-accent-overlay-15);
}

.dark .desktop-launch-btn:active::before {
  background: var(--header-accent-overlay-22);
}

.dark .custom-divider {
  background: rgba(255, 255, 255, 0.08);
}

/* Dashboard 页面：Header 贴边、无圆角 */
.header-top-row.dashboard-header {
  padding: 0;
  max-width: none;
}

.app-header.dashboard-header {
  padding: 0;
}

.dashboard-header-inner {
  height: var(--app-header-height);
  max-width: none;
  margin: 0;
  border-radius: 0;
}

@media (--mobile-viewport) {
  .header-top-row {
    padding: 0 12px;
  }

  .header-top-row.dashboard-header {
    padding: 0;
  }

  .header-inner {
    padding: 0 12px;
    height: 58px;
    border-radius: 0 0 12px 12px;
  }

  .dashboard-header-inner {
    border-radius: 0;
  }

  .mobile-nav-dropdown {
    display: inline-flex;
  }
}

/* logo 收敛到只剩樱花符号 */
.logo--mark-only {
  padding: 8px;
}

/* 抽屉态（导航全部收进三横线菜单）：左侧菜单、搜索、右侧按钮均为流式布局，不再绝对居中悬浮 */
.header-inner-nav-collapsed .header-left {
  width: auto;
  gap: 8px;
  flex: 0 0 auto;
}

.header-inner-nav-collapsed .header-search {
  position: static;
  top: auto;
  left: auto;
  transform: none;
  flex: 1 1 auto;
  width: auto;
  min-width: 0;
  max-width: 420px;
  margin: 0 8px;
}

.header-inner-nav-collapsed .header-search :deep(.topbar-search-input) {
  min-width: 0;
}

.header-inner-nav-collapsed .header-right {
  width: auto;
  gap: 2px;
  flex: 0 0 auto;
}

.header-inner-nav-collapsed .user-dropdown {
  margin-right: 0;
}

/* 合并后的外观按钮在抽屉态展示 */
.header-inner-nav-collapsed .header-plus-dropdown {
  display: inline-flex;
}

@media (max-width: 480px) {
  .header-top-row {
    padding: 0;
  }

  .header-inner {
    padding: 0 10px;
    border-radius: 0 0 10px 10px;
  }

  .header-right {
    gap: 0;
  }
}

</style>
