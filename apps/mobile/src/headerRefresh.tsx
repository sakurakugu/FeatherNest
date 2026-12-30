import React, { useLayoutEffect, useRef } from 'react'
import { ActivityIndicator, Pressable } from 'react-native'
import { useNavigation, useTheme } from '@react-navigation/native'
import Ionicons from '@expo/vector-icons/Ionicons'

/** 把刷新按钮放到原生标题栏右侧，与「手机使用」等页面保持一致。 */
export function useHeaderRefresh(refreshing: boolean, onRefresh: () => void) {
  const navigation = useNavigation()
  const { colors: c } = useTheme()
  const refreshRef = useRef(onRefresh)
  refreshRef.current = onRefresh

  useLayoutEffect(() => {
    navigation.setOptions({
      headerRight: () => (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={refreshing ? '刷新中' : '刷新'}
          disabled={refreshing}
          onPress={() => refreshRef.current()}
          hitSlop={10}
          style={{ paddingHorizontal: 6, paddingVertical: 4, opacity: refreshing ? 0.6 : 1 }}
        >
          {refreshing ? (
            <ActivityIndicator size="small" color={c.text} />
          ) : (
            <Ionicons name="refresh-outline" size={22} color={c.text} />
          )}
        </Pressable>
      ),
    })
  }, [navigation, refreshing, c.text])
}
