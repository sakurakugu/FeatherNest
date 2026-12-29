import React from 'react'
import {
  RefreshControl,
  ScrollView,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native'
import { useTheme } from '@react-navigation/native'

type LoadSource = { loading: boolean; error: string; reload: () => void }

/** 设置类页面统一的滚动容器，与「设置」主页保持相同的边距和背景。 */
export function SettingsPage({
  children,
  source,
}: {
  children: React.ReactNode
  source?: LoadSource
}) {
  const { colors: c } = useTheme()
  return (
    <ScrollView
      keyboardShouldPersistTaps="handled"
      style={{ flex: 1, backgroundColor: c.background }}
      contentContainerStyle={{
        paddingHorizontal: 18,
        paddingTop: 16,
        paddingBottom: 32,
        gap: 16,
      }}
      refreshControl={
        source ? (
          <RefreshControl
            refreshing={source.loading}
            onRefresh={source.reload}
            tintColor={c.primary}
          />
        ) : undefined
      }
    >
      {!!source?.error && (
        <Text style={{ color: c.notification, fontSize: 14 }}>{source.error}，下拉重试</Text>
      )}
      {children}
    </ScrollView>
  )
}

/** 与「设置」主页一致的分组标题。 */
export function SettingsTitle({ children }: { children: React.ReactNode }) {
  const { colors: c } = useTheme()
  return (
    <Text style={{ color: c.text, fontSize: 19, fontWeight: '600', marginBottom: 10 }}>
      {children}
    </Text>
  )
}

/** 与「设置」主页一致的圆角卡片。padded=false 用于自带行内边距的列表。 */
export function SettingsCard({
  children,
  padded = true,
  style,
}: {
  children: React.ReactNode
  padded?: boolean
  style?: StyleProp<ViewStyle>
}) {
  const { colors: c, dark } = useTheme()
  return (
    <View
      style={[
        {
          borderRadius: 16,
          overflow: 'hidden',
          backgroundColor: c.card,
          borderWidth: 1,
          borderColor: dark ? c.border : 'rgba(0,0,0,0.05)',
        },
        padded ? { padding: 16, gap: 12 } : null,
        style,
      ]}
    >
      {children}
    </View>
  )
}

/** 标题 + 卡片组成的一组设置区域。 */
export function SettingsSection({
  title,
  children,
}: {
  title?: string
  children: React.ReactNode
}) {
  return (
    <View style={{ gap: 10 }}>
      {!!title && <SettingsTitle>{title}</SettingsTitle>}
      <SettingsCard>{children}</SettingsCard>
    </View>
  )
}

/** 设置页内的说明文案。 */
export function SettingsHint({ children }: { children: React.ReactNode }) {
  const { colors: c } = useTheme()
  return (
    <Text style={{ color: c.text, fontSize: 14, lineHeight: 21, opacity: 0.55 }}>{children}</Text>
  )
}
