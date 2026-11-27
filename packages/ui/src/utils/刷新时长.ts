/** 刷新按钮转圈的最短时长（毫秒），请求太快时也能看到刷新反馈 */
export const 刷新最短时长 = 450

/**
 * 让一次刷新动作至少持续到最短刷新时长。
 * 在加载函数的 finally 里 `await 补足刷新时长(开始时刻)`，按钮图标就会完整转一圈以上。
 */
export async function 补足刷新时长(开始时刻: number, 最短时长 = 刷新最短时长) {
  const 已用时 = performance.now() - 开始时刻
  if (已用时 < 最短时长) {
    await new Promise((完成) => setTimeout(完成, 最短时长 - 已用时))
  }
}
