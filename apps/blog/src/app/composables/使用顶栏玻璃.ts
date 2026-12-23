import { 使用博客外观存储 } from '@feathernest/module-blog/store'
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useRoute } from 'vue-router'
import { 使用主题存储 } from '../../shared/stores/theme'

/**
 * 顶栏与所有顶栏菜单（下拉面板、二级导航、移动端导航抽屉）共用的玻璃外观。
 * 统一由“导航栏样式”设置决定模糊开关、模糊度、透明模式，避免两处各算一套导致不一致。
 */
export function 使用顶栏玻璃() {
  const route = useRoute()
  const blogAppearance = 使用博客外观存储()
  const theme = 使用主题存储()

  const isScrolled = ref(false)

  function updateScroll() {
    isScrolled.value = window.scrollY > 10
  }

  onMounted(() => {
    updateScroll()
    window.addEventListener('scroll', updateScroll, { passive: true })
  })

  onBeforeUnmount(() => {
    window.removeEventListener('scroll', updateScroll)
  })

  const 首页 = computed(() => route.path === '/blog' || route.path === '/')
  // 仅首页的横幅/全屏壁纸模式下，顶栏才启用“导航栏样式”设置
  const 启用壁纸玻璃 = computed(() => (
    首页.value
    && (blogAppearance.wallpaperMode === 'banner' || blogAppearance.wallpaperMode === 'fullscreen')
  ))
  const 毛玻璃启用 = computed(() => (
    启用壁纸玻璃.value ? blogAppearance.navbarBlurEnabled : true
  ))
  const 模糊值 = computed(() => (
    启用壁纸玻璃.value ? blogAppearance.navbarBlur : 20
  ))
  const 表面全透明 = computed(() => {
    if (!启用壁纸玻璃.value) return false
    if (blogAppearance.navbarTransparentMode === 'full') return true
    return blogAppearance.navbarTransparentMode === 'semifull' && !isScrolled.value
  })

  const 玻璃样式 = computed<Record<string, string>>(() => {
    const 模糊 = 毛玻璃启用.value ? `blur(${模糊值.value}px) saturate(180%)` : 'none'
    if (表面全透明.value) {
      return {
        '--navbar-glass-bg': 'transparent',
        '--navbar-glass-border': 'transparent',
        '--navbar-glass-shadow': 'none',
        '--navbar-glass-blur': 模糊,
      }
    }
    const 深色 = theme.isDark
    return {
      '--navbar-glass-bg': 深色 ? 'rgba(30, 41, 59, 0.55)' : 'rgba(255, 255, 255, 0.55)',
      '--navbar-glass-border': 深色 ? 'rgba(255, 255, 255, 0.08)' : 'rgba(0, 0, 0, 0.06)',
      '--navbar-glass-shadow': 深色
        ? '0 6px 30px rgba(0, 0, 0, 0.2)'
        : '0 6px 30px rgba(0, 0, 0, 0.05)',
      '--navbar-glass-blur': 模糊,
    }
  })

  return { isScrolled, 表面全透明, 玻璃样式 }
}
