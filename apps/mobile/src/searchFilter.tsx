import React, { useEffect, useLayoutEffect, useRef, useState } from 'react'
import {
  ActivityIndicator,
  Animated,
  Dimensions,
  Easing,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  Text,
  View,
} from 'react-native'
import { useNavigation, useTheme } from '@react-navigation/native'
import type { NativeStackHeaderProps } from '@react-navigation/native-stack'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import Ionicons from '@expo/vector-icons/Ionicons'
import MaterialIcons from '@expo/vector-icons/MaterialIcons'
import { Field, styles as s } from './ui'
import {
  useHasTitleBar,
  useHeaderActions,
  type HeaderAction,
} from './headerActions'

export type SearchFilterConfig = {
  /** 已选筛选条件数量，仅用于按钮角标。 */
  count?: number
  /** 筛选菜单内容，不再撑高页面。 */
  children: React.ReactNode
  /** 无筛选条件时隐藏按钮。 */
  hidden?: boolean
}

type Anchor = { x: number; y: number; width: number; height: number }

/** 搜索框与搜索按钮合并为一个控件：输入框右侧内嵌搜索图标按钮。 */
export function SearchInput({
  value,
  onChangeText,
  onSubmit,
  placeholder,
  disabled = false,
  loading = false,
  maxLength,
  autoCapitalize,
  autoCorrect,
  accessibilityLabel,
  showButton = true,
  bare = false,
}: {
  value: string
  onChangeText: (value: string) => void
  onSubmit: () => void
  placeholder?: string
  disabled?: boolean
  loading?: boolean
  maxLength?: number
  autoCapitalize?: 'none' | 'sentences' | 'words' | 'characters'
  autoCorrect?: boolean
  accessibilityLabel?: string
  /** 标题栏模式下由外侧搜索图标触发提交，可隐藏框内按钮。 */
  showButton?: boolean
  /** 由外层提供固定边框和背景，输入框自身不再绘制边框。 */
  bare?: boolean
}) {
  const { colors: c } = useTheme()
  return (
    <View style={{ flex: 1, minHeight: bare ? 44 : 46 }}>
      <Field
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        editable={!disabled}
        maxLength={maxLength}
        autoCapitalize={autoCapitalize}
        autoCorrect={autoCorrect}
        returnKeyType="search"
        onSubmitEditing={onSubmit}
        accessibilityLabel={accessibilityLabel}
        style={
          bare
            ? { height: 44, borderWidth: 0, backgroundColor: 'transparent', paddingHorizontal: 10 }
            : { paddingRight: showButton ? 46 : 14 }
        }
      />
      {showButton ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="搜索"
          disabled={disabled || loading}
          onPress={onSubmit}
          hitSlop={6}
          style={{
            position: 'absolute',
            right: 2,
            top: 0,
            bottom: 0,
            width: 42,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          {loading ? (
            <ActivityIndicator size="small" color={c.primary} />
          ) : (
            <Ionicons
              name="search-outline"
              size={20}
              color={disabled ? c.border : c.primary}
            />
          )}
        </Pressable>
      ) : null}
    </View>
  )
}

const AnimatedPressable = Animated.createAnimatedComponent(Pressable)
const SEARCH_BUTTON_WIDTH = 44
const OUTLINE_END = 0.16
const SLIDE_END = 0.82

/** 标题栏搜索框的右端固定在放大镜处，点击框内左端的箭头收起。 */
function HeaderSearchBar({
  title,
  canGoBack,
  topInset,
  children,
  onBack,
  onSubmit,
  showFilter,
  filterCount,
  filterOpen,
  onFilter,
  filterRef,
}: {
  title: string
  canGoBack: boolean
  topInset: number
  children: React.ReactNode
  onBack: () => void
  onSubmit: () => void
  showFilter: boolean
  filterCount: number
  filterOpen: boolean
  onFilter: () => void
  filterRef: React.Ref<React.ComponentRef<typeof Pressable>>
}) {
  const { colors: c } = useTheme()
  const [width, setWidth] = useState(0)
  const [expanded, setExpanded] = useState(false)
  const progress = useRef(new Animated.Value(0)).current
  const count = filterCount
  const active = filterOpen || count > 0
  const ready = width > 0
  const ios = Platform.OS === 'ios'

  // 同一条时间线依次显示边框、向左展开、淡入内容，收起时按原路倒放。
  const outline = progress.interpolate({
    inputRange: [0, OUTLINE_END],
    outputRange: [0, 1],
    extrapolate: 'clamp',
  })
  const frameWidth = progress.interpolate({
    inputRange: [OUTLINE_END, SLIDE_END],
    outputRange: [SEARCH_BUTTON_WIDTH, width],
    easing: Easing.inOut(Easing.quad),
    extrapolate: 'clamp',
  })
  // 将右侧 16 的留白平分，让筛选按钮居中于搜索框和屏幕右缘之间。
  const filterOffset = progress.interpolate({
    inputRange: [OUTLINE_END, SLIDE_END],
    outputRange: [0, 8],
    easing: Easing.inOut(Easing.quad),
    extrapolate: 'clamp',
  })
  const content = progress.interpolate({
    inputRange: [SLIDE_END, 1],
    outputRange: [0, 1],
    extrapolate: 'clamp',
  })

  useEffect(() => {
    if (!ready) return
    const advance = (toValue: number, duration: number) =>
      Animated.timing(progress, { toValue, duration, easing: Easing.linear, useNativeDriver: false })
    const animation = Animated.sequence([
      advance(OUTLINE_END, 80),
      advance(SLIDE_END, 280),
      advance(1, 90),
    ])
    animation.start(({ finished }) => {
      if (finished) setExpanded(true)
    })
    return () => animation.stop()
  }, [ready, progress])

  function close() {
    if (!expanded) return
    setExpanded(false)
    Animated.timing(progress, {
      toValue: 0,
      duration: 440,
      easing: Easing.linear,
      useNativeDriver: false,
    }).start(({ finished }) => {
      if (finished) onBack()
    })
  }

  return (
    <View
      style={{
        paddingTop: topInset,
        backgroundColor: c.card,
        elevation: 4,
        shadowColor: '#000',
        shadowOpacity: 0.16,
        shadowRadius: 3,
        shadowOffset: { width: 0, height: 1 },
        zIndex: 10,
      }}
    >
      <View
        style={{
          height: 56,
          flexDirection: 'row',
          alignItems: 'center',
          paddingLeft: 12,
          paddingRight: 16,
        }}
      >
        <View
          onLayout={({ nativeEvent }) => setWidth(nativeEvent.layout.width)}
          style={{ flex: 1, height: 46, flexDirection: 'row', alignItems: 'center' }}
          pointerEvents={expanded ? 'auto' : 'none'}
          accessibilityElementsHidden={!expanded}
          importantForAccessibility={expanded ? 'auto' : 'no-hide-descendants'}
        >
          {/* 原生标题栏切换为搜索栏后，标题留在底层，由移动的左边框逐步遮住。 */}
          <View
            pointerEvents="none"
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
            style={{
              position: 'absolute',
              left: 4,
              right: ios ? (showFilter ? -40 : 0) : SEARCH_BUTTON_WIDTH + 8,
              height: 44,
              overflow: 'hidden',
              flexDirection: 'row',
              alignItems: 'center',
            }}
          >
            {canGoBack ? (
              ios ? (
                <View style={{ position: 'absolute', flexDirection: 'row', alignItems: 'center' }}>
                  <Ionicons name="chevron-back" size={24} color={c.primary} />
                  <Text style={{ color: c.primary, fontSize: 17 }}>返回</Text>
                </View>
              ) : (
                <MaterialIcons name="arrow-back" size={24} color={c.text} />
              )
            ) : null}
            <Text
              numberOfLines={1}
              style={{
                flex: 1,
                color: c.text,
                ...(ios
                  ? { marginHorizontal: 84, textAlign: 'center', fontSize: 17, fontWeight: '600' }
                  : { marginLeft: canGoBack ? 32 : 0, fontSize: 20, fontWeight: '500' }),
              }}
            >
              {title}
            </Text>
          </View>
          <Animated.View
            pointerEvents="none"
            style={{
              position: 'absolute',
              right: 0,
              width: frameWidth,
              backgroundColor: c.card,
              height: 46,
              borderWidth: 1,
              borderColor: c.border,
              borderRadius: 10,
              opacity: outline,
            }}
          />
          <Animated.View
            style={{
              flex: 1,
              flexDirection: 'row',
              alignItems: 'center',
              marginLeft: 1,
              opacity: content,
            }}
          >
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="收起搜索"
              onPress={close}
              style={({ pressed }) => ({
                width: 40,
                height: 44,
                borderTopLeftRadius: 9,
                borderBottomLeftRadius: 9,
                borderRightWidth: 1,
                borderRightColor: c.border,
                backgroundColor: pressed ? c.border : c.background,
                alignItems: 'center',
                justifyContent: 'center',
              })}
            >
              <Ionicons name="chevron-forward" size={21} color={c.primary} />
            </Pressable>
            {children}
          </Animated.View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="搜索"
            onPress={onSubmit}
            style={{
              height: 44,
              width: SEARCH_BUTTON_WIDTH,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Ionicons name="search-outline" size={22} color={c.text} />
            <Animated.View
              style={{ position: 'absolute', backgroundColor: c.card, opacity: content }}
            >
              <Ionicons name="search-outline" size={22} color={c.primary} />
            </Animated.View>
          </Pressable>
        </View>
        {showFilter ? (
          <AnimatedPressable
            ref={filterRef}
            accessibilityRole="button"
            accessibilityLabel={'筛选' + (count ? '（已选 ' + count + ' 项）' : '')}
            accessibilityState={{ expanded: filterOpen }}
            onPress={onFilter}
            hitSlop={8}
            style={{
              transform: [{ translateX: filterOffset }],
              width: 40,
              height: 40,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Ionicons
              name="funnel-outline"
              size={22}
              color={active ? c.primary : c.text}
            />
            {count > 0 ? (
              <View
                style={{
                  position: 'absolute',
                  top: 2,
                  right: 2,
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
                  {count > 99 ? '99+' : count}
                </Text>
              </View>
            ) : null}
          </AnimatedPressable>
        ) : null}
      </View>
    </View>
  )
}

/**
 * 页面顶部搜索与筛选入口。
 * - 有返回标题栏的页面：搜索和筛选按钮放到标题栏右侧，点搜索展开搜索框。
 * - 没有标题栏的页面：搜索框直接放在页面顶部，筛选按钮在搜索框右侧。
 * 筛选内容统一通过浮层菜单展示，不改变页面高度。
 */
export function SearchFilterRow({
  children,
  filter,
  extraActions = [],
}: {
  children: React.ReactNode
  filter?: SearchFilterConfig
  /** 标题栏模式下追加的其他按钮，如新建。 */
  extraActions?: HeaderAction[]
}) {
  const { colors: c } = useTheme()
  const navigation = useNavigation()
  const insets = useSafeAreaInsets()
  const hasTitleBar = useHasTitleBar()
  const [searchOpen, setSearchOpen] = useState(false)
  const [filterOpen, setFilterOpen] = useState(false)
  const [anchor, setAnchor] = useState<Anchor | null>(null)
  const triggerRef = useRef<React.ComponentRef<typeof Pressable> | null>(null)
  const count = filter?.count ?? 0
  const showFilter = !!filter && !filter.hidden

  // 提前加载与安卓原生标题栏一致的箭头，避免首次展开时图标短暂缺失。
  useEffect(() => {
    if (!hasTitleBar || Platform.OS !== 'android') return
    void MaterialIcons.loadFont().catch((error: unknown) => {
      console.warn('[栖羽] 搜索栏返回图标加载失败', error)
    })
  }, [hasTitleBar])

  const actions: HeaderAction[] = []
  if (hasTitleBar) {
    if (!searchOpen) {
      actions.push({
        key: 'search',
        icon: 'search-outline',
        label: '搜索',
        active: false,
        onPress: () => {
          setFilterOpen(false)
          setSearchOpen(true)
        },
      })
    }
    if (showFilter) {
      actions.push({
        key: 'filter',
        icon: 'funnel-outline',
        label: '筛选' + (count ? '（已选 ' + count + ' 项）' : ''),
        active: filterOpen || count > 0,
        badge: count,
        anchorRef: triggerRef,
        onPress: toggleFilter,
      })
    }
    if (!searchOpen) actions.push(...extraActions)
  }
  useHeaderActions(actions, hasTitleBar)

  useLayoutEffect(() => {
    if (!hasTitleBar) return
    if (searchOpen) {
      const searchChild = React.isValidElement(children)
        ? React.cloneElement(children as React.ReactElement<any>, {
            bare: true,
            showButton: false,
          })
        : children
      const searchSubmit = React.isValidElement(children)
        ? (children.props as { onSubmit?: () => void }).onSubmit
        : undefined
      navigation.setOptions({
        header: ({ options, route, back }: NativeStackHeaderProps) => (
          <HeaderSearchBar
            title={options.title ?? route.name}
            canGoBack={!!back}
            topInset={insets.top}
            onBack={() => setSearchOpen(false)}
            onSubmit={() => searchSubmit?.()}
            showFilter={showFilter}
            filterCount={count}
            filterOpen={filterOpen}
            onFilter={toggleFilter}
            filterRef={triggerRef}
          >
            {searchChild}
          </HeaderSearchBar>
        ),
      })
    } else {
      navigation.setOptions({ header: undefined })
    }
  })

  useLayoutEffect(() => {
    if (!hasTitleBar) return
    return () => {
      navigation.setOptions({
        headerRight: undefined,
        header: undefined,
      })
    }
  }, [hasTitleBar, navigation])

  function toggleFilter() {
    if (filterOpen) {
      setFilterOpen(false)
      return
    }
    const node = triggerRef.current
    if (!node) {
      setFilterOpen(true)
      return
    }
    node.measureInWindow((x, y, width, height) => {
      setAnchor({ x, y, width, height })
      setFilterOpen(true)
    })
  }

  const menu = showFilter ? (
    <Modal
      transparent
      visible={filterOpen}
      animationType="fade"
      statusBarTranslucent
      onRequestClose={() => setFilterOpen(false)}
    >
      <View style={{ flex: 1 }}>
        <Pressable
          accessibilityLabel="关闭筛选"
          onPress={() => setFilterOpen(false)}
          style={{
            position: 'absolute',
            left: 0,
            top: 0,
            right: 0,
            bottom: 0,
            backgroundColor: 'transparent',
          }}
        />
        {anchor
          ? (() => {
              const window = Dimensions.get('window')
              const width = Math.min(Math.max(anchor.width, 300), window.width - 16)
              const left = Math.max(8, Math.min(window.width - width - 8, anchor.x))
              const top = anchor.y + anchor.height + 4
              const maxHeight = Math.max(180, window.height - top - 16)
              return (
                <View
                  style={{
                    position: 'absolute',
                    left,
                    top,
                    width,
                    maxWidth: '94%',
                    maxHeight,
                    borderWidth: 1,
                    borderColor: c.border,
                    borderRadius: 12,
                    overflow: 'hidden',
                    backgroundColor: c.card,
                    elevation: 10,
                    shadowColor: '#000',
                    shadowOpacity: 0.22,
                    shadowRadius: 8,
                    shadowOffset: { width: 0, height: 3 },
                  }}
                >
                  <ScrollView
                    keyboardShouldPersistTaps="handled"
                    contentContainerStyle={{ padding: 14, gap: 12 }}
                  >
                    {filter!.children}
                  </ScrollView>
                </View>
              )
            })()
          : null}
      </View>
    </Modal>
  ) : null

  if (hasTitleBar) {
    return <>{menu}</>
  }

  return (
    <>
      <View style={[s.row, { alignItems: 'center' }]}>
        <View style={{ flex: 1, minWidth: 0 }}>{children}</View>
        {showFilter ? (
          <Pressable
            ref={triggerRef}
            accessibilityRole="button"
            accessibilityLabel={'筛选' + (count ? '（已选 ' + count + ' 项）' : '')}
            accessibilityState={{ expanded: filterOpen }}
            onPress={toggleFilter}
            hitSlop={8}
            style={{
              width: 46,
              height: 46,
              alignItems: 'center',
              justifyContent: 'center',
              borderRadius: 10,
              borderWidth: 1,
              borderColor: filterOpen || count ? c.primary : c.border,
              backgroundColor: c.card,
            }}
          >
            <Ionicons
              name="funnel-outline"
              size={20}
              color={filterOpen || count ? c.primary : c.text}
            />
            {count > 0 ? (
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
                  {count > 99 ? '99+' : count}
                </Text>
              </View>
            ) : null}
          </Pressable>
        ) : null}
      </View>
      {menu}
    </>
  )
}
