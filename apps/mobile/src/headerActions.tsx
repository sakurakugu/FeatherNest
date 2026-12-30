import React, { useLayoutEffect, useRef } from 'react'
import { Pressable, Text, View } from 'react-native'
import { useNavigation, useTheme } from '@react-navigation/native'
import Ionicons from '@expo/vector-icons/Ionicons'

/** 原生标题栏右侧按钮描述：筛选、搜索或页面自定义操作。 */
export type HeaderAction = {
  key: string
  icon: string
  label: string
  active?: boolean
  badge?: number
  disabled?: boolean
  /** 实心主色圆按钮，用于新建等主要操作。 */
  primary?: boolean
  onPress: () => void
  anchorRef?: React.Ref<any>
}

/** 判断当前页面是否有原生标题栏；底部标签页没有标题栏。 */
export function useHasTitleBar() {
  const navigation = useNavigation()
  return navigation.getState()?.type === 'stack'
}

/** 把筛选 / 搜索按钮放到标题栏右侧，替代旧版的刷新按钮。 */
export function useHeaderActions(actions: HeaderAction[], enabled = true) {
  const navigation = useNavigation()
  const { colors: c, dark } = useTheme()
  const actionsRef = useRef(actions)
  actionsRef.current = actions
  const signature = JSON.stringify(
    actions.map((item) => [
      item.key,
      item.icon,
      item.label,
      !!item.active,
      item.badge ?? 0,
      !!item.disabled,
      !!item.primary,
    ]),
  )

  useLayoutEffect(() => {
    if (!enabled || actionsRef.current.length === 0) {
      navigation.setOptions({ headerRight: undefined })
      return
    }
    navigation.setOptions({
      headerRight: () => (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 2 }}>
          {actionsRef.current.map((action) => (
            <Pressable
              key={action.key}
              ref={action.anchorRef as never}
              accessibilityRole="button"
              accessibilityLabel={action.label}
              accessibilityState={{ expanded: action.active }}
              disabled={action.disabled}
              onPress={action.onPress}
              hitSlop={8}
              style={{
                width: action.primary ? 34 : 40,
                height: action.primary ? 34 : 40,
                marginHorizontal: action.primary ? 4 : 0,
                alignItems: 'center',
                justifyContent: 'center',
                borderRadius: action.primary ? 17 : 0,
                backgroundColor: action.primary ? c.primary : 'transparent',
                opacity: action.disabled ? 0.4 : 1,
              }}
            >
              <Ionicons
                name={action.icon as never}
                size={action.primary ? 22 : 22}
                color={
                  action.primary
                    ? dark
                      ? '#10332c'
                      : '#ffffff'
                    : action.active
                      ? c.primary
                      : c.text
                }
              />
              {!!action.badge && action.badge > 0 ? (
                <View
                  style={{
                    position: 'absolute',
                    top: 4,
                    right: 4,
                    minWidth: 16,
                    height: 16,
                    paddingHorizontal: 3,
                    borderRadius: 8,
                    alignItems: 'center',
                    justifyContent: 'center',
                    backgroundColor: c.primary,
                  }}
                >
                  <Text style={{ fontSize: 10, fontWeight: '700', color: c.background }}>
                    {action.badge > 99 ? '99+' : action.badge}
                  </Text>
                </View>
              ) : null}
            </Pressable>
          ))}
        </View>
      ),
    })
  }, [navigation, enabled, signature, c.text, c.primary, c.background, dark])
}
