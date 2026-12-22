/** 分页器的视口登记：原分页器都离屏时，挑文档中最靠前的一个在页面底部浮动展示。 */

import { computed, ref } from 'vue'

export interface 分页登记 {
  原始元素: globalThis.HTMLElement
  在视口内: boolean
}

const 登记表 = new Map<symbol, 分页登记>()
const 状态版本 = ref(0)

function 通知变更() {
  状态版本.value += 1
}

export function 登记分页(原始元素: globalThis.HTMLElement, 在视口内: boolean): symbol {
  const id = Symbol('分页器')
  登记表.set(id, { 原始元素, 在视口内 })
  通知变更()
  return id
}

export function 更新分页可见性(id: symbol, 在视口内: boolean): void {
  const 登记 = 登记表.get(id)
  if (!登记 || 登记.在视口内 === 在视口内) return
  登记.在视口内 = 在视口内
  通知变更()
}

export function 注销分页(id: symbol): void {
  if (登记表.delete(id)) 通知变更()
}

function 比较文档顺序(左: 分页登记, 右: 分页登记): number {
  if (左.原始元素 === 右.原始元素) return 0
  return 左.原始元素.compareDocumentPosition(右.原始元素) & 4 ? -1 : 1
}

/** 所有登记的分页器都不在视口内时，返回文档顺序最靠前的原分页元素。 */
export const 当前浮动分页元素 = computed<globalThis.HTMLElement | null>(() => {
  void 状态版本.value
  const 有效登记 = [...登记表.values()].filter((登记) => 登记.原始元素.isConnected)
  if (有效登记.length === 0) return null
  if (有效登记.some((登记) => 登记.在视口内)) return null
  return [...有效登记].sort(比较文档顺序)[0].原始元素
})
