import {
  computed,
  onBeforeUnmount,
  onMounted,
  ref,
} from 'vue'
import {
  分隔线宽度,
  最大目录树宽度,
  最小主区域宽度,
  最小目录树宽度,
} from '../../core/shared'
export function 使用文件页面视口(options: {
  关闭右键菜单: () => void
  初始化加载: () => void | Promise<void>
}) {
  const 浏览器布局容器 = ref<globalThis.HTMLElement | null>(null)
  const 目录树宽度 = ref(280)
  const 正在拖动分隔线 = ref(false)
  const 浏览器布局样式 = computed<Record<string, string>>(() => ({
    '--explorer-sidebar-width': `${目录树宽度.value}px`,
  }))

  function 计算最大目录树宽度() {
    const layoutWidth = 浏览器布局容器.value?.clientWidth ?? 0
    if (layoutWidth <= 0) {
      return 最大目录树宽度
    }
    return Math.max(
      最小目录树宽度,
      Math.min(最大目录树宽度, layoutWidth - 最小主区域宽度 - 分隔线宽度),
    )
  }

  function 约束目录树宽度(width: number) {
    return Math.min(Math.max(width, 最小目录树宽度), 计算最大目录树宽度())
  }

  function 同步目录树宽度() {
    目录树宽度.value = 约束目录树宽度(目录树宽度.value)
  }

  function 开始拖动分隔线(event: globalThis.PointerEvent) {
    if (window.innerWidth <= 960) {
      return
    }
    event.preventDefault()
    正在拖动分隔线.value = true
    document.body.style.cursor = 'col-resize'
    document.body.style.userSelect = 'none'
  }

  function 处理拖动分隔线(event: globalThis.PointerEvent) {
    if (!正在拖动分隔线.value || !浏览器布局容器.value) {
      return
    }
    const layoutRect = 浏览器布局容器.value.getBoundingClientRect()
    目录树宽度.value = 约束目录树宽度(event.clientX - layoutRect.left)
  }

  function 停止拖动分隔线() {
    if (!正在拖动分隔线.value) {
      return
    }
    正在拖动分隔线.value = false
    document.body.style.cursor = ''
    document.body.style.userSelect = ''
  }

  function 处理窗口尺寸变化() {
    options.关闭右键菜单()
    if (window.innerWidth <= 960) {
      停止拖动分隔线()
    }
    同步目录树宽度()
  }

  function 处理窗口失焦() {
    options.关闭右键菜单()
    停止拖动分隔线()
  }

  onMounted(() => {
    window.addEventListener('click', options.关闭右键菜单)
    window.addEventListener('resize', 处理窗口尺寸变化)
    window.addEventListener('blur', 处理窗口失焦)
    window.addEventListener('pointermove', 处理拖动分隔线)
    window.addEventListener('pointerup', 停止拖动分隔线)
    window.addEventListener('pointercancel', 停止拖动分隔线)
    window.requestAnimationFrame(同步目录树宽度)
    void options.初始化加载()
  })

  onBeforeUnmount(() => {
    window.removeEventListener('click', options.关闭右键菜单)
    window.removeEventListener('resize', 处理窗口尺寸变化)
    window.removeEventListener('blur', 处理窗口失焦)
    window.removeEventListener('pointermove', 处理拖动分隔线)
    window.removeEventListener('pointerup', 停止拖动分隔线)
    window.removeEventListener('pointercancel', 停止拖动分隔线)
    停止拖动分隔线()
  })

  return {
    浏览器布局容器,
    目录树宽度,
    正在拖动分隔线,
    浏览器布局样式,
    开始拖动分隔线,
  }
}
