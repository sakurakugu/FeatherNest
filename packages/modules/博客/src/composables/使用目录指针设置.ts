import { computed, ref } from 'vue'

const 存储键 = 'feathernest.blog.toc-pointer-enabled'
const 已保存偏好 = ref<boolean | null | undefined>(undefined)

function 读取本地偏好(): boolean | null {
  try {
    const value = window.localStorage.getItem(存储键)
    return value === 'true' ? true : value === 'false' ? false : null
  } catch {
    return null
  }
}

/**
 * 文章目录箭头偏好：桌面端默认开启，手机端默认关闭。
 * 用户主动切换后写入本地存储，并在同一应用的多个目录之间共享。
 */
export function 使用目录指针设置(默认启用: boolean | (() => boolean)) {
  const 已启用 = computed(() => {
    if (已保存偏好.value === undefined) {
      已保存偏好.value = typeof window === 'undefined' ? null : 读取本地偏好()
    }
    if (typeof 已保存偏好.value === 'boolean') {
      return 已保存偏好.value
    }
    return typeof 默认启用 === 'function' ? 默认启用() : 默认启用
  })

  function 设置启用(value: boolean | string | number) {
    const nextValue = Boolean(value)
    已保存偏好.value = nextValue
    try {
      window.localStorage.setItem(存储键, String(nextValue))
    } catch {
      // 隐私模式等场景无法持久化时，仍保留本次页面内的切换结果。
    }
  }

  function 切换启用() {
    设置启用(!已启用.value)
  }

  return { 已启用, 设置启用, 切换启用 }
}
