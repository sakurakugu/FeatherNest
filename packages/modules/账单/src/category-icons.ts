import type { Component } from 'vue'
import {
  FirstAidKit,
  Food,
  Folder,
  Headset,
  House,
  Money,
  MoreFilled,
  Present,
  Reading,
  RefreshLeft,
  ShoppingBag,
  TrendCharts,
  Van,
} from '@element-plus/icons-vue'

export interface 账单分类图标选项 {
  value: string
  label: string
  icon: Component
}

/** 账单分类图标预设：value 与后端保存的图标标识一致。 */
export const 账单分类图标选项: 账单分类图标选项[] = [
  { value: 'folder', label: '默认', icon: Folder },
  { value: 'food', label: '餐饮', icon: Food },
  { value: 'bus', label: '交通', icon: Van },
  { value: 'bag', label: '购物', icon: ShoppingBag },
  { value: 'home', label: '居住', icon: House },
  { value: 'game', label: '娱乐', icon: Headset },
  { value: 'health', label: '医疗', icon: FirstAidKit },
  { value: 'book', label: '学习', icon: Reading },
  { value: 'more', label: '其他', icon: MoreFilled },
  { value: 'salary', label: '工资', icon: Money },
  { value: 'bonus', label: '奖金', icon: Present },
  { value: 'chart', label: '理财', icon: TrendCharts },
  { value: 'refund', label: '退款', icon: RefreshLeft },
]

const 图标映射 = new Map(账单分类图标选项.map((option) => [option.value, option.icon]))

/** 把分类保存的图标标识解析为图标组件；未知标识回退为文件夹图标。 */
export function 解析账单分类图标(icon?: string | null): Component {
  return 图标映射.get((icon || '').trim().toLowerCase()) ?? Folder
}

/** 判断图标标识是否属于预设图标。 */
export function 是预设账单分类图标(icon?: string | null): boolean {
  return 图标映射.has((icon || '').trim().toLowerCase())
}