/** 分页器的视口登记：页面滚动后（与回到顶部按钮一致），原分页不在视口内时，挑文档中最靠前的一个在页面底部浮动展示。 */

import { computed, ref } from 'vue'

// 与桌面端“回到顶部”按钮的显示阈值保持一致
const 显示滚动阈值 = 200

export interface 分页登记 {
  原始元素: globalThis.HTMLElement
  在视口内: boolean
}

const 登记表 = new Map<symbol, 分页登记>()
const 状态版本 = ref(0)
const 页面已滚动 = ref(false)

function 通知变更() {
  状态版本.value += 1
}

function 读取页面滚动距离() {
  if (typeof window === 'undefined') return 0
  const 窗口滚动距离 = window.pageYOffset || document.documentElement.scrollTop || 0
  const 手机滚动容器 = document.querySelector<globalThis.HTMLElement>('.shell-main')
  const 容器滚动距离 = 手机滚动容器?.scrollTop ?? 0
  return Math.max(窗口滚动距离, 容器滚动距离)
}

function 更新页面滚动状态() {
  const 已滚动 = 读取页面滚动距离() > 显示滚动阈值
  if (页面已滚动.value !== 已滚动) 页面已滚动.value = 已滚动
}

if (typeof window !== 'undefined') {
  // 桌面端滚动的是窗口，手机端滚动的是 .shell-main，统一用捕获监听接收滚动事件。
  window.addEventListener('scroll', 更新页面滚动状态, { passive: true })
  document.addEventListener('scroll', 更新页面滚动状态, { capture: true, passive: true })
}

export function 登记分页(原始元素: globalThis.HTMLElement, 在视口内: boolean): symbol {
  const id = Symbol('分页器')
  登记表.set(id, { 原始元素, 在视口内 })
  更新页面滚动状态()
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
  if (!页面已滚动.value) return null
  const 有效登记 = [...登记表.values()].filter((登记) => 登记.原始元素.isConnected)
  if (有效登记.length === 0) return null
  if (有效登记.some((登记) => 登记.在视口内)) return null
  return [...有效登记].sort(比较文档顺序)[0].原始元素
})
