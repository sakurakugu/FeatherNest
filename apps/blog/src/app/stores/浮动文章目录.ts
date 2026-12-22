import { defineStore } from 'pinia'
import { ref } from 'vue'
import type { BlogTocItem } from '@feathernest/module-blog/home'

/** 供全局右侧悬浮按钮栈渲染文章目录，避免目录按钮单独定位留下空档。 */
export const 使用浮动文章目录存储 = defineStore('blogFloatingToc', () => {
  const toc = ref<BlogTocItem[]>([])

  function 设置目录(items: BlogTocItem[]) {
    toc.value = items
  }

  function 清空目录() {
    toc.value = []
  }

  return { toc, 设置目录, 清空目录 }
})
