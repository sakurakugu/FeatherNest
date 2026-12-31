// 全局轻量提示：Android 使用系统原生底部 Toast，其余平台用系统弹窗兜底。
import { useEffect } from 'react'
import { Alert, Platform, ToastAndroid } from 'react-native'

/** 在屏幕底部弹出一条短暂的浮动提示。 */
export function showToast(message: string) {
  const text = message.trim()
  if (!text) return
  if (Platform.OS === 'android') {
    ToastAndroid.show(text, ToastAndroid.SHORT)
    return
  }
  Alert.alert('提示', text)
}

/** 页面数据读取失败时弹出提示，并保留下拉重试的引导。 */
export function useLoadErrorToast(error?: string) {
  useEffect(() => {
    if (error) showToast(error + '，下拉重试')
  }, [error])
}
