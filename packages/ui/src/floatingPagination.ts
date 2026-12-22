/** 页面分页器的视口可见性登记，用于离屏时在右下角显示简化分页。 */

import { computed, ref } from 'vue'

export interface 浮动分页实例 {
  当前页: number
  总页数: number
  标签: string
  原始元素: globalThis.HTMLElement | null
  /** 原分页器的水平中心（视口坐标）；浮动层按这个位置居中，保持原位置而不是靠右。 */
  中心X: number
  在视口内: boolean
  转到: (page: number) => void
}

const 实例表 = new Map<symbol, 浮动分页实例>()
const 状态版本 = ref(0)

function 读取状态版本(): number {
  return 状态版本.value
}

function 通知变更() {
  状态版本.value += 1
}

export function 注册浮动分页(实例: 浮动分页实例): symbol {
  const id = Symbol('分页器')
  实例表.set(id, 实例)
  通知变更()
  return id
}

export function 更新浮动分页(id: symbol, 变更: Partial<浮动分页实例>): void {
  const 实例 = 实例表.get(id)
  if (!实例) return
  Object.assign(实例, 变更)
  通知变更()
}

export function 注销浮动分页(id: symbol): void {
  if (实例表.delete(id)) {
    通知变更()
  }
}

function 比较文档顺序(左: 浮动分页实例, 右: 浮动分页实例): number {
  if (左.原始元素 === 右.原始元素) return 0
  if (!左.原始元素 || !右.原始元素) return 0
  return 左.原始元素.compareDocumentPosition(右.原始元素) & 4 ? -1 : 1
}

/** 当前分页器都不在视口内时，返回文档中最靠前的分页器用于浮动展示。 */
export const 当前浮动分页 = computed<浮动分页实例 | null>(() => {
  读取状态版本()
  const 可浮动实例 = [...实例表.values()].filter(
    (实例) => 实例.总页数 > 1 && Boolean(实例.原始元素?.isConnected),
  )
  if (可浮动实例.length === 0) return null
  if (可浮动实例.some((实例) => 实例.在视口内)) return null
  const 目标 = [...可浮动实例].sort(比较文档顺序)[0]
  return { ...目标 }
})
