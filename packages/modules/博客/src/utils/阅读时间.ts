/** 每分钟阅读字数估算基准。 */
const 每分钟阅读字数 = 320

/** 统计 Markdown 内容的纯文本字数。 */
export function 统计纯文本字数(content: string): number {
  const 纯文本 = content
    .replaceAll(/```[\s\S]*?```/g, ' ')
    .replaceAll(/`[^`\n]+`/g, ' ')
    .replaceAll(/!\[[^\]]*]\([^)]*\)/g, ' ')
    .replaceAll(/\[[^\]]*]\([^)]*\)/g, ' ')
    .replaceAll(/<[^>]+>/g, ' ')
    .replaceAll(/[#>*_\-[\]()]/g, ' ')
    .replaceAll(/\s+/g, ' ')
    .trim()

  return 纯文本.replaceAll(/\s/g, '').length
}

/** 计算阅读时间：优先使用文章字数，缺失时统计正文纯文本字数。 */
export function 计算阅读时间(content: string, wordCount?: number | null) {
  const words = wordCount || 统计纯文本字数(content)
  return {
    minutes: Math.max(1, Math.ceil(words / 每分钟阅读字数)),
    words,
  }
}

/** 把阅读时长格式化为易读文本：不足 1 小时按分钟显示，满 1 小时后按小时和分钟显示。 */
export function 格式化阅读时间(分钟数: number): string {
  const 总分钟数 = Math.max(0, Math.round(分钟数))
  if (总分钟数 < 60) {
    return `${总分钟数} 分钟`
  }

  const 小时数 = Math.floor(总分钟数 / 60)
  const 剩余分钟数 = 总分钟数 % 60
  return 剩余分钟数 > 0 ? `${小时数} 小时 ${剩余分钟数} 分钟` : `${小时数} 小时`
}