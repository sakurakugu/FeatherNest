import React, { useEffect, useRef, useState } from 'react'
import {
  Dimensions,
  Modal,
  PanResponder,
  Pressable,
  RefreshControl,
  ScrollView,
  Text,
  View,
  type AccessibilityActionEvent,
  type StyleProp,
  type ViewStyle,
} from 'react-native'
import { useTheme } from '@react-navigation/native'
import Ionicons from '@expo/vector-icons/Ionicons'
import { ToggleSwitch } from '../ToggleSwitch'

type LoadSource = { loading: boolean; error: string; reload: () => void }

/** 设置类页面统一的滚动容器，与「设置」主页保持相同的边距和背景。 */
export function SettingsPage({
  children,
  source,
  scrollEnabled = true,
}: {
  children: React.ReactNode
  source?: LoadSource
  scrollEnabled?: boolean
}) {
  const { colors: c } = useTheme()
  return (
    <ScrollView
      scrollEnabled={scrollEnabled}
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
  padded = true,
  right,
}: {
  title?: string
  children: React.ReactNode
  padded?: boolean
  right?: React.ReactNode
}) {
  const { colors: c } = useTheme()
  return (
    <View style={{ gap: 10 }}>
      {!!title &&
        (right ? (
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 10,
              marginBottom: 10,
            }}
          >
            <Text style={{ flex: 1, color: c.text, fontSize: 19, fontWeight: '600' }}>{title}</Text>
            {right}
          </View>
        ) : (
          <SettingsTitle>{title}</SettingsTitle>
        ))}
      <SettingsCard padded={padded}>{children}</SettingsCard>
    </View>
  )
}

/** 设置页统一的单行样式：左侧标题与说明，右侧控件或箭头。 */
export function SettingsRow({
  title,
  description,
  icon,
  leading,
  right,
  onPress,
  disabled = false,
  last = false,
  rightOnTitle = false,
}: {
  title: string
  description?: string
  icon?: string
  /** 标题左侧的自定义标记，例如在线状态圆点。 */
  leading?: React.ReactNode
  right?: React.ReactNode
  onPress?: () => void
  disabled?: boolean
  last?: boolean
  rightOnTitle?: boolean
}) {
  const { colors: c, dark } = useTheme()
  // 标题行带右侧控件且带说明时自适应：先量出说明单行宽度，
  // 若能放进右侧控件旁则左右居中排版，否则标题与控件同行、说明独占一整行。
  const needsAdaptive = rightOnTitle && !!right && !!description
  const [rowWidth, setRowWidth] = useState(0)
  const [rightWidth, setRightWidth] = useState(0)
  const [descriptionWidth, setDescriptionWidth] = useState<number | null>(null)

  // 说明文字变化后重新测量单行宽度。
  useEffect(() => {
    setDescriptionWidth(null)
  }, [description])

  const contentWidth = rowWidth - 32
  const inlineAvailableWidth = contentWidth - (icon ? 29 : 0) - (rightWidth ? rightWidth + 10 : 0)
  // 能单行放进控件旁，或本身属于短说明（不超过内容区宽度的 60%）时保持左右居中；
  // 更长的说明改为标题同行、说明独占一整行。
  const fitsInline =
    descriptionWidth !== null &&
    inlineAvailableWidth > 0 &&
    (descriptionWidth <= inlineAvailableWidth || descriptionWidth <= contentWidth * 0.6)
  const inline = rightOnTitle && (!needsAdaptive || fitsInline)
  const onTitleRow = rightOnTitle && !inline

  const titleText = (
    <Text
      style={{
        flex: onTitleRow ? 1 : undefined,
        minWidth: 0,
        color: c.text,
        fontSize: 16,
        fontWeight: '600',
      }}
    >
      {title}
    </Text>
  )
  const descriptionText = description ? (
    <Text style={{ color: c.text, fontSize: 13, lineHeight: 19, opacity: 0.6 }}>
      {description}
    </Text>
  ) : null
  const rightNode = right ? (
    <View onLayout={(event) => setRightWidth(event.nativeEvent.layout.width)}>{right}</View>
  ) : null
  // 不可见的单行测量文本：不参与布局，只用来获取说明自然宽度。
  const measureText = needsAdaptive ? (
    <Text
      accessible={false}
      pointerEvents="none"
      style={{ position: 'absolute', left: 0, top: 0, width: 9999, opacity: 0, fontSize: 13 }}
      onTextLayout={(event) => {
        const width = event.nativeEvent.lines[0]?.width
        if (typeof width === 'number') setDescriptionWidth(width)
      }}
    >
      {description}
    </Text>
  ) : null
  const content = onTitleRow ? (
    <>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        {leading}
        {icon ? <Ionicons name={icon as never} color={c.primary} size={19} /> : null}
        {titleText}
        {rightNode}
        {!right && onPress ? (
          <Ionicons name="chevron-forward" color={c.text} size={18} style={{ opacity: 0.4 }} />
        ) : null}
      </View>
      {descriptionText}
    </>
  ) : (
    <>
      {leading}
      {icon ? <Ionicons name={icon as never} color={c.primary} size={19} /> : null}
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        {titleText}
        {descriptionText}
      </View>
      {rightNode}
      {!right && onPress ? (
        <Ionicons name="chevron-forward" color={c.text} size={18} style={{ opacity: 0.4 }} />
      ) : null}
    </>
  )
  const rowStyle = {
    flexDirection: onTitleRow ? ('column' as const) : ('row' as const),
    alignItems: onTitleRow ? ('stretch' as const) : ('center' as const),
    gap: onTitleRow ? 3 : 10,
    paddingHorizontal: 16,
    // 标题行内含下拉框等控件时略收紧上下留白，避免行高明显高于开关行。
    paddingVertical: onTitleRow ? 10 : 13,
    borderBottomWidth: last ? 0 : 1,
    borderBottomColor: dark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.07)',
  }
  const handleLayout = (event: { nativeEvent: { layout: { width: number } } }) =>
    setRowWidth(event.nativeEvent.layout.width)
  if (!onPress)
    return (
      <View style={rowStyle} onLayout={handleLayout}>
        {content}
        {measureText}
      </View>
    )
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      disabled={disabled}
      onPress={onPress}
      onLayout={handleLayout}
      style={({ pressed }) => ({
        ...rowStyle,
        opacity: disabled ? 0.45 : 1,
        backgroundColor: pressed
          ? dark
            ? 'rgba(255,255,255,0.05)'
            : 'rgba(0,0,0,0.03)'
          : 'transparent',
      })}
    >
      {content}
      {measureText}
    </Pressable>
  )
}

/** 设置页统一的开关行。 */
export function SettingsSwitchRow({
  title,
  description,
  value,
  onValueChange,
  disabled = false,
  last = false,
  rightOnTitle = false,
}: {
  title: string
  description?: string
  value: boolean
  onValueChange: (value: boolean) => void
  disabled?: boolean
  last?: boolean
  rightOnTitle?: boolean
}) {
  return (
    <SettingsRow
      title={title}
      description={description}
      last={last}
      rightOnTitle={rightOnTitle}
      right={
        <ToggleSwitch
          label={title}
          value={value}
          disabled={disabled}
          onValueChange={onValueChange}
        />
      }
    />
  )
}

/** 设置页统一的输入项：上方标题与说明，下方输入控件。 */
export function SettingsFieldRow({
  title,
  description,
  children,
  last = false,
}: {
  title: string
  description?: string
  children: React.ReactNode
  last?: boolean
}) {
  const { colors: c, dark } = useTheme()
  return (
    <View
      style={{
        paddingHorizontal: 16,
        paddingVertical: 13,
        gap: 8,
        borderBottomWidth: last ? 0 : 1,
        borderBottomColor: dark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.07)',
      }}
    >
      <View style={{ gap: 2 }}>
        <Text style={{ color: c.text, fontSize: 16, fontWeight: '600' }}>{title}</Text>
        {description ? (
          <Text style={{ color: c.text, fontSize: 13, lineHeight: 19, opacity: 0.6 }}>
            {description}
          </Text>
        ) : null}
      </View>
      {children}
    </View>
  )
}

/** 设置页统一下拉选择框：点按弹出悬浮选项列表，不撑高所在卡片。 */
export function SettingsSelect({
  value,
  items,
  onChange,
  disabled = false,
  accessibilityLabel,
  icon,
  footer,
}: {
  value: string
  items: string[][]
  onChange: (value: string) => void
  disabled?: boolean
  accessibilityLabel?: string
  /** 传入图标名时只显示紧凑的小图标按钮，选项仍通过弹出列表选择。 */
  icon?: string
  /** 选项列表底部附加内容，例如排序方向与重置操作。 */
  footer?: React.ReactNode
}) {
  const { colors: c, dark } = useTheme()
  const [open, setOpen] = useState(false)
  const [anchor, setAnchor] = useState<{ x: number; y: number; width: number; height: number } | null>(null)
  const triggerRef = useRef<React.ComponentRef<typeof Pressable> | null>(null)
  const current = items.find(([id]) => id === value)

  function toggle() {
    if (disabled) return
    if (open) {
      setOpen(false)
      return
    }
    const node = triggerRef.current
    if (!node) {
      setOpen(true)
      return
    }
    node.measureInWindow((x, y, width, height) => {
      setAnchor({ x, y, width, height })
      setOpen(true)
    })
  }

  return (
    <>
      <Pressable
        ref={triggerRef}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        accessibilityState={{ expanded: open, disabled }}
        disabled={disabled}
        onPress={toggle}
        style={
          icon
            ? {
                width: 36,
                height: 36,
                alignItems: 'center',
                justifyContent: 'center',
                borderRadius: 8,
                borderWidth: 1,
                borderColor: open ? c.primary : c.border,
                backgroundColor: c.card,
                opacity: disabled ? 0.45 : 1,
              }
            : {
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 6,
                paddingHorizontal: 10,
                paddingVertical: 6,
                borderRadius: 8,
                borderWidth: 1,
                borderColor: open ? c.primary : c.border,
                backgroundColor: c.card,
                opacity: disabled ? 0.45 : 1,
              }
        }
      >
        {icon ? (
          <Ionicons name={icon as never} size={18} color={open ? c.primary : c.text} />
        ) : (
          <>
            <Text style={{ flex: 1, color: c.text, fontSize: 14 }}>
              {current ? current[1] : value || '请选择'}
            </Text>
            <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={16} color={c.text} />
          </>
        )}
      </Pressable>
      <Modal
        transparent
        visible={open}
        animationType="fade"
        statusBarTranslucent
        onRequestClose={() => setOpen(false)}
      >
        <View style={{ flex: 1 }}>
          <Pressable
            accessibilityLabel="关闭选项列表"
            onPress={() => setOpen(false)}
            style={{
              position: 'absolute',
              left: 0,
              top: 0,
              right: 0,
              bottom: 0,
              backgroundColor: 'transparent',
            }}
          />
          {anchor && (() => {
            const screenWidth = Dimensions.get('window').width
            const width = Math.min(Math.max(anchor.width, 160), screenWidth - 16)
            // 菜单靠近屏幕右边缘时向左收回，避免弹出到屏幕外。
            const left = Math.max(8, Math.min(anchor.x, screenWidth - width - 8))
            return (
            <View
              style={{
                position: 'absolute',
                left,
                top: anchor.y + anchor.height + 4,
                width,
                maxWidth: '90%',
                borderWidth: 1,
                borderColor: c.border,
                borderRadius: 10,
                overflow: 'hidden',
                backgroundColor: c.card,
                elevation: 10,
                shadowColor: '#000',
                shadowOpacity: 0.22,
                shadowRadius: 8,
                shadowOffset: { width: 0, height: 3 },
              }}
            >
              {items.map(([id, label], index) => {
                const active = id === value
                return (
                  <Pressable
                    key={id}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: active }}
                    onPress={() => {
                      onChange(id)
                      setOpen(false)
                    }}
                    style={({ pressed }) => ({
                      flexDirection: 'row',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 8,
                      paddingHorizontal: 12,
                      paddingVertical: 10,
                      borderTopWidth: index === 0 ? 0 : 1,
                      borderTopColor: dark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.07)',
                      backgroundColor: pressed
                        ? dark
                          ? 'rgba(255,255,255,0.05)'
                          : 'rgba(0,0,0,0.03)'
                        : 'transparent',
                    })}
                  >
                    <Text
                      style={{
                        flex: 1,
                        color: active ? c.primary : c.text,
                        fontSize: 15,
                        fontWeight: active ? '600' : '400',
                      }}
                    >
                      {label}
                    </Text>
                    {active ? <Ionicons name="checkmark" size={18} color={c.primary} /> : null}
                  </Pressable>
                )
              })}
              {footer ? (
                <View
                  style={{
                    borderTopWidth: 1,
                    borderTopColor: dark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.07)',
                    padding: 8,
                    gap: 6,
                  }}
                >
                  {footer}
                </View>
              ) : null}
            </View>
            )
          })()}
        </View>
      </Modal>
    </>
  )
}

/** 设置页统一下拉选择框（多选）：点按弹出悬浮选项列表，可逐个勾选。 */
export function SettingsMultiSelect({
  values,
  items,
  onChange,
  disabled = false,
  disabledValues = [],
  accessibilityLabel,
  placeholder = '请选择',
}: {
  values: string[]
  items: string[][]
  onChange: (values: string[]) => void
  disabled?: boolean
  disabledValues?: string[]
  accessibilityLabel?: string
  placeholder?: string
}) {
  const { colors: c, dark } = useTheme()
  const [open, setOpen] = useState(false)
  const [anchor, setAnchor] = useState<{ x: number; y: number; width: number; height: number } | null>(null)
  const triggerRef = useRef<React.ComponentRef<typeof Pressable> | null>(null)
  const selectedLabels = items
    .filter(([id]) => values.includes(id))
    .map(([, label]) => label)
  const summary = selectedLabels.length ? selectedLabels.join('、') : placeholder

  function toggle() {
    if (disabled) return
    if (open) {
      setOpen(false)
      return
    }
    const node = triggerRef.current
    if (!node) {
      setOpen(true)
      return
    }
    node.measureInWindow((x, y, width, height) => {
      setAnchor({ x, y, width, height })
      setOpen(true)
    })
  }

  return (
    <>
      <Pressable
        ref={triggerRef}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        accessibilityState={{ expanded: open, disabled }}
        disabled={disabled}
        onPress={toggle}
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 6,
          paddingHorizontal: 10,
          paddingVertical: 6,
          borderRadius: 8,
          borderWidth: 1,
          borderColor: open ? c.primary : c.border,
          backgroundColor: c.card,
          opacity: disabled ? 0.45 : 1,
        }}
      >
        <Text
          numberOfLines={1}
          style={{
            flex: 1,
            color: c.text,
            fontSize: 14,
            opacity: selectedLabels.length ? 1 : 0.55,
          }}
        >
          {summary}
        </Text>
        <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={16} color={c.text} />
      </Pressable>
      <Modal
        transparent
        visible={open}
        animationType="fade"
        statusBarTranslucent
        onRequestClose={() => setOpen(false)}
      >
        <View style={{ flex: 1 }}>
          <Pressable
            accessibilityLabel="关闭选项列表"
            onPress={() => setOpen(false)}
            style={{
              position: 'absolute',
              left: 0,
              top: 0,
              right: 0,
              bottom: 0,
              backgroundColor: 'transparent',
            }}
          />
          {anchor &&
            (() => {
              const screenHeight = Dimensions.get('window').height
              const screenWidth = Dimensions.get('window').width
              const width = Math.min(Math.max(anchor.width, 200), screenWidth - 16)
              // 选项较多时限制高度，避免弹出到屏幕外。
              const spaceBelow = screenHeight - anchor.y - anchor.height - 16
              const showAbove = spaceBelow < 220 && anchor.y > spaceBelow
              const maxHeight = Math.max(160, Math.min(320, showAbove ? anchor.y - 16 : spaceBelow))
              const left = Math.max(8, Math.min(anchor.x, screenWidth - width - 8))
              return (
                <View
                  style={{
                    position: 'absolute',
                    left,
                    ...(showAbove
                      ? { bottom: screenHeight - anchor.y + 4 }
                      : { top: anchor.y + anchor.height + 4 }),
                    width,
                    maxWidth: '92%',
                    maxHeight,
                    borderWidth: 1,
                    borderColor: c.border,
                    borderRadius: 10,
                    overflow: 'hidden',
                    backgroundColor: c.card,
                    elevation: 10,
                    shadowColor: '#000',
                    shadowOpacity: 0.22,
                    shadowRadius: 8,
                    shadowOffset: { width: 0, height: 3 },
                  }}
                >
                  <ScrollView keyboardShouldPersistTaps="handled">
                    {items.map(([id, label], index) => {
                      const active = values.includes(id)
                      const off = disabledValues.includes(id)
                      return (
                        <Pressable
                          key={id}
                          accessibilityRole="checkbox"
                          accessibilityState={{ checked: active, disabled: off }}
                          disabled={off}
                          onPress={() =>
                            onChange(
                              active
                                ? values.filter((value) => value !== id)
                                : [...values, id],
                            )
                          }
                          style={({ pressed }) => ({
                            flexDirection: 'row',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: 8,
                            paddingHorizontal: 12,
                            paddingVertical: 10,
                            borderTopWidth: index === 0 ? 0 : 1,
                            borderTopColor: dark
                              ? 'rgba(255,255,255,0.08)'
                              : 'rgba(0,0,0,0.07)',
                            backgroundColor: pressed
                              ? dark
                                ? 'rgba(255,255,255,0.05)'
                                : 'rgba(0,0,0,0.03)'
                              : 'transparent',
                            opacity: off ? 0.45 : 1,
                          })}
                        >
                          <Text
                            style={{
                              flex: 1,
                              color: active ? c.primary : c.text,
                              fontSize: 15,
                              fontWeight: active ? '600' : '400',
                            }}
                          >
                            {label}
                          </Text>
                          {active ? <Ionicons name="checkmark" size={18} color={c.primary} /> : null}
                        </Pressable>
                      )
                    })}
                  </ScrollView>
                </View>
              )
            })()}
        </View>
      </Modal>
    </>
  )
}

/** 设置页统一下拉框旁的分段选择器：样式与静态生成的「更新方式」保持一致。 */
export function SettingsSegmented({
  value,
  items,
  onChange,
  disabled = false,
  accessibilityLabel,
  equal = false,
}: {
  value: string
  items: string[][]
  onChange: (value: string) => void
  disabled?: boolean
  accessibilityLabel?: string
  /** 等分整行宽度，用于页面顶部的主要分类切换。 */
  equal?: boolean
}) {
  const { colors: c } = useTheme()
  return (
    <View
      accessibilityRole="radiogroup"
      accessibilityLabel={accessibilityLabel}
      style={{
        flexDirection: 'row',
        borderWidth: 1,
        borderColor: c.border,
        borderRadius: 8,
        overflow: 'hidden',
        opacity: disabled ? 0.45 : 1,
      }}
    >
      {items.map(([id, label], index) => {
        const active = id === value
        return (
          <Pressable
            key={id}
            accessibilityRole="radio"
            accessibilityLabel={label}
            accessibilityState={{ checked: active, disabled }}
            disabled={disabled}
            onPress={() => onChange(id)}
            style={{
              ...(equal ? { flex: 1 } : null),
              alignItems: 'center',
              justifyContent: 'center',
              paddingHorizontal: 8,
              paddingVertical: 6,
              backgroundColor: active ? c.primary : 'transparent',
              borderLeftWidth: index === 0 ? 0 : 1,
              borderLeftColor: c.border,
            }}
          >
            <Text
              numberOfLines={1}
              adjustsFontSizeToFit
              style={{
                color: active ? c.background : c.text,
                fontSize: 13,
                fontWeight: active ? '600' : '400',
                textAlign: 'center',
              }}
            >
              {label}
            </Text>
          </Pressable>
        )
      })}
    </View>
  )
}

/** 设置页统一滑动条：拖动或点击轨道即可调整数值。 */
export function SettingsSlider({
  value,
  min,
  max,
  step,
  onChange,
  disabled = false,
  accessibilityLabel,
}: {
  value: number
  min: number
  max: number
  step: number
  onChange: (value: number) => void
  disabled?: boolean
  accessibilityLabel?: string
}) {
  const { colors: c } = useTheme()
  const [trackWidth, setTrackWidth] = useState(0)
  const widthRef = useRef(0)
  const startX = useRef(0)
  const latest = useRef({ value, min, max, step, onChange, disabled })
  latest.current = { value, min, max, step, onChange, disabled }
  const safeMax = Math.max(min + step, max)
  const ratio = Math.max(0, Math.min(1, (value - min) / (safeMax - min)))

  function valueFromX(x: number) {
    const width = widthRef.current
    if (width <= 0) return latest.current.value
    const ratioAtX = Math.max(0, Math.min(1, x / width))
    const { min: low, max: high, step: unit } = latest.current
    const raw = low + ratioAtX * (safeMax - low)
    const stepped = Math.max(low, Math.min(safeMax, Math.round((raw - low) / unit) * unit + low))
    return Math.round(stepped * 100) / 100
  }

  function commit(next: number) {
    const { value: current, onChange: change, disabled: off } = latest.current
    if (off) return
    if (Math.abs(next - current) > Math.max(latest.current.step / 1000, 1e-9)) change(next)
  }

  const responder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => !latest.current.disabled,
      onMoveShouldSetPanResponder: () => !latest.current.disabled,
      onPanResponderGrant: (event) => {
        startX.current = event.nativeEvent.locationX
        commit(valueFromX(startX.current))
      },
      onPanResponderMove: (_event, gesture) => {
        commit(valueFromX(startX.current + gesture.dx))
      },
    }),
  ).current

  function onAccessibilityAction(event: AccessibilityActionEvent) {
    const { value: current, min: low, max: high, step: unit } = latest.current
    if (event.nativeEvent.actionName === 'increment')
      commit(Math.min(high, Math.round((current + unit) * 100) / 100))
    else if (event.nativeEvent.actionName === 'decrement')
      commit(Math.max(low, Math.round((current - unit) * 100) / 100))
  }

  return (
    <View
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled }}
      accessibilityValue={{ min, max: safeMax, now: value }}
      accessibilityActions={[
        { name: 'increment', label: '增加' },
        { name: 'decrement', label: '减少' },
      ]}
      onAccessibilityAction={onAccessibilityAction}
      onLayout={(event) => {
        const next = event.nativeEvent.layout.width
        widthRef.current = next
        setTrackWidth(next)
      }}
      {...responder.panHandlers}
      style={{ height: 34, justifyContent: 'center', opacity: disabled ? 0.45 : 1 }}
    >
      <View
        style={{
          height: 9,
          borderRadius: 5,
          backgroundColor: c.border,
          overflow: 'hidden',
        }}
      >
        <View
          style={{
            width: (ratio * 100).toFixed(2) + '%',
            height: 9,
            backgroundColor: c.primary,
          }}
        />
      </View>
      {trackWidth > 0 && (
        <View
          pointerEvents="none"
          style={{
            position: 'absolute',
            left: Math.max(0, Math.min(trackWidth - 20, ratio * trackWidth - 10)),
            width: 20,
            height: 20,
            borderRadius: 10,
            backgroundColor: c.primary,
            borderWidth: 2,
            borderColor: c.card,
          }}
        />
      )}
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
