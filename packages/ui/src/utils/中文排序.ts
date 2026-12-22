const 中文自然排序器 = new Intl.Collator('zh-CN', { numeric: true, sensitivity: 'base' })

/** 按中文拼音和数值比较文本，忽略大小写与重音差异。 */
export function 比较中文自然顺序(left: string, right: string): number {
  return 中文自然排序器.compare(left, right)
}
