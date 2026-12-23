import { defineStore } from 'pinia'
import { ref } from 'vue'

/** 挂在 body 上用于切换沉浸阅读样式的类名。 */
const 页面类名 = 'immersive-reading'

/** 浏览器端文章页的沉浸阅读状态。 */
export const 使用沉浸阅读存储 = defineStore('blogImmersiveReading', () => {
  const 已开启 = ref(false)
  /** 进入沉浸阅读前的窗口滚动位置，退出时恢复。 */
  const 进入前滚动位置 = ref(0)

  function 同步页面类() {
    if (typeof document === 'undefined') return
    document.body.classList.toggle(页面类名, 已开启.value)
  }

  function 进入() {
    if (已开启.value || typeof window === 'undefined') return
    进入前滚动位置.value = window.scrollY
    已开启.value = true
    同步页面类()
    // 与 PDF 阅读一致，进入后从文章顶部开始阅读。
    window.scrollTo(0, 0)
  }

  function 退出(options: { 恢复滚动位置?: boolean } = {}) {
    if (!已开启.value) return
    已开启.value = false
    同步页面类()
    if (options.恢复滚动位置 !== false && typeof window !== 'undefined') {
      window.scrollTo(0, 进入前滚动位置.value)
    }
  }

  function 切换() {
    if (已开启.value) {
      退出()
    } else {
      进入()
    }
  }

  return { 已开启, 进入, 退出, 切换 }
})
