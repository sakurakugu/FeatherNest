import { useTheme } from '@react-navigation/native'
import React, { useEffect, useRef, useState } from 'react'
import { PanResponder, Platform, Text, ToastAndroid, View } from 'react-native'
import { confirm } from '../parts'
import {
  APP_TAB_DEFINITION_MAP,
  APP_TAB_DEFINITIONS,
  MAX_VISIBLE_TAB_COUNT,
  MIN_VISIBLE_TAB_COUNT,
  useTabConfig,
  type AppTabId,
} from '../tabConfig'
import { Button } from '../ui'
import { SettingsCard, SettingsPage, SettingsTitle } from './ui'

type Rect = { x: number; y: number; width: number; height: number }
type DragState = { id: AppTabId; pageY: number; rect: Rect }

// 与设置主页行高一致时的兜底高度，用于布局尚未测量完成前。
const FALLBACK_ROW_HEIGHT = 46

/** 拖动把手的点阵图标。 */
function DragDots() {
  const { colors: c } = useTheme()
  return (
    <View style={{ gap: 3 }}>
      {[0, 1, 2].map((row) => (
        <View key={row} style={{ flexDirection: 'row', gap: 3 }}>
          {[0, 1].map((column) => (
            <View
              key={column}
              style={{ width: 4, height: 4, borderRadius: 2, backgroundColor: c.primary }}
            />
          ))}
        </View>
      ))}
    </View>
  )
}

/** 右侧拖动把手：按住上下拖动，可排序或切换显示/隐藏。 */
function DragHandle({
  active,
  onDragStart,
  onDragMove,
  onDragEnd,
}: {
  active: boolean
  onDragStart: (pageY: number) => void
  onDragMove: (pageY: number) => void
  onDragEnd: () => void
}) {
  const callbacks = useRef({ onDragStart, onDragMove, onDragEnd })
  callbacks.current = { onDragStart, onDragMove, onDragEnd }
  const responder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onShouldBlockNativeResponder: () => true,
      onPanResponderGrant: (evt) => {
        callbacks.current.onDragStart(evt.nativeEvent.pageY)
      },
      onPanResponderMove: (evt) => {
        callbacks.current.onDragMove(evt.nativeEvent.pageY)
      },
      onPanResponderRelease: () => callbacks.current.onDragEnd(),
      onPanResponderTerminate: () => callbacks.current.onDragEnd(),
    }),
  ).current
  return (
    <View
      accessibilityLabel="按住上下拖动调整顺序或切换显示"
      {...responder.panHandlers}
      hitSlop={{ top: 12, bottom: 12, left: 8, right: 8 }}
      style={{
        width: 30,
        height: 20,
        marginRight: -8,
        alignItems: 'center',
        justifyContent: 'center',
        opacity: active ? 1 : 0.55,
      }}
    >
      <DragDots />
    </View>
  )
}

export function TabBarSettings() {
  const { colors: c, dark } = useTheme()
  const { ordered, visible, moveTabToSection, resetTabConfig } = useTabConfig()
  const [drag, setDrag] = useState<DragState | null>(null)
  const [containerOrigin, setContainerOrigin] = useState({ x: 0, y: 0 })
  const containerRef = useRef<React.ComponentRef<typeof View> | null>(null)
  const rowRefs = useRef<Record<string, React.ComponentRef<typeof View> | null>>({})
  const layoutRef = useRef<Record<string, Rect>>({})
  const dragRef = useRef<{ id: AppTabId; pageY: number } | null>(null)
  const layoutReadyRef = useRef(false)
  const stateRef = useRef({ ordered, visible })
  stateRef.current = { ordered, visible }

  function clearHint() {
    // 提示统一使用 Android 系统原生 Toast，无需页面内状态。
  }

  function showHint(message: string) {
    if (Platform.OS === 'android') {
      ToastAndroid.show(message, ToastAndroid.SHORT)
    }
  }

  // 拖动过程中排序变化后等待新布局完成再测量，避免继续使用旧坐标导致来回抖动。
  useEffect(() => {
    if (!dragRef.current) return
    layoutReadyRef.current = false
    const frame = requestAnimationFrame(() => {
      measureAllRows(() => {
        layoutReadyRef.current = true
      })
    })
    return () => cancelAnimationFrame(frame)
  }, [ordered, visible])

  const visibleSet = new Set(visible)

  // tabConfig 会保证七个标签都在有序列表中，这里再兜底补齐。
  const ids: AppTabId[] = ordered.slice()
  for (const item of APP_TAB_DEFINITIONS) {
    if (!ids.includes(item.id)) ids.push(item.id)
  }
  const visibleIds = ids.filter((id) => visibleSet.has(id))
  const hiddenIds = ids.filter((id) => !visibleSet.has(id))

  function rememberRow(
    id: AppTabId,
    node: React.ComponentRef<typeof View> | null,
    onDone?: () => void,
  ) {
    if (!node) {
      onDone?.()
      return
    }
    node.measureInWindow((x, y, width, height) => {
      layoutRef.current[id] = { x, y, width, height }
      onDone?.()
    })
  }

  function measureAllRows(onDone?: () => void) {
    let pending = 0
    const finishOne = () => {
      pending -= 1
      if (pending === 0) onDone?.()
    }
    for (const item of APP_TAB_DEFINITIONS) {
      const node = rowRefs.current[item.id]
      if (!node) continue
      pending += 1
      rememberRow(item.id, node, finishOne)
    }
    if (pending === 0) onDone?.()
  }

  function measureContainer() {
    containerRef.current?.measureInWindow((x, y) => {
      setContainerOrigin((previous) =>
        previous.x === x && previous.y === y ? previous : { x, y },
      )
    })
  }

  function handleDragStart(id: AppTabId, pageY: number) {
    clearHint()
    dragRef.current = { id, pageY }
    const previousRect = layoutRef.current[id]
    layoutRef.current = {}
    layoutReadyRef.current = false
    measureContainer()
    measureAllRows(() => {
      layoutReadyRef.current = true
    })
    const rect = previousRect ?? {
      x: 18,
      y: pageY - FALLBACK_ROW_HEIGHT / 2,
      width: 300,
      height: FALLBACK_ROW_HEIGHT,
    }
    setDrag({ id, pageY, rect })
    const node = rowRefs.current[id]
    if (node) {
      node.measureInWindow((x, y, width, height) => {
        const next = { x, y, width, height }
        layoutRef.current[id] = next
        setDrag((previous) =>
          previous && previous.id === id ? { ...previous, rect: next } : previous,
        )
      })
    }
  }

  function handleDragMove(pageY: number) {
    const active = dragRef.current
    if (!active) return
    active.pageY = pageY
    setDrag((previous) => (previous ? { ...previous, pageY } : previous))
    if (!layoutReadyRef.current) return

    const live = stateRef.current
    const liveVisibleSet = new Set(live.visible)
    const liveIds: AppTabId[] = live.ordered.slice()
    for (const item of APP_TAB_DEFINITIONS) {
      if (!liveIds.includes(item.id)) liveIds.push(item.id)
    }
    const others = liveIds.filter((id) => id !== active.id)
    const rects = others
      .map((id) => ({ id, rect: layoutRef.current[id] }))
      .filter((item): item is { id: AppTabId; rect: Rect } => Boolean(item.rect))
    if (rects.length < others.length) return
    const visibleRects = rects.filter((item) => liveVisibleSet.has(item.id))
    const hiddenRects = rects.filter((item) => !liveVisibleSet.has(item.id))

    let section: 'visible' | 'hidden'
    if (visibleRects.length === 0) {
      section = 'hidden'
    } else if (hiddenRects.length === 0) {
      section = 'visible'
    } else {
      const lastVisibleBottom = Math.max(
        ...visibleRects.map((item) => item.rect.y + item.rect.height),
      )
      const firstHiddenTop = Math.min(...hiddenRects.map((item) => item.rect.y))
      section = pageY < (lastVisibleBottom + firstHiddenTop) / 2 ? 'visible' : 'hidden'
    }

    const id = active.id
    const wasVisible = liveVisibleSet.has(id)
    const definition = APP_TAB_DEFINITION_MAP.get(id)
    if (section === 'visible' && !wasVisible && live.visible.length >= MAX_VISIBLE_TAB_COUNT) {
      showHint('最多显示 ' + MAX_VISIBLE_TAB_COUNT + ' 个标签')
      return
    }
    if (section === 'hidden' && wasVisible) {
      if (definition?.required) {
        showHint('“我的”是必选标签，不能隐藏。')
        return
      }
      if (live.visible.length <= MIN_VISIBLE_TAB_COUNT) {
        showHint('至少需要保留 ' + MIN_VISIBLE_TAB_COUNT + ' 个标签。')
        return
      }
    }

    const pool = section === 'visible' ? visibleRects : hiddenRects
    const sorted = pool.slice().sort((a, b) => a.rect.y - b.rect.y)
    const index = sorted.filter(
      (item) => item.rect.y + item.rect.height / 2 < pageY,
    ).length
    if (moveTabToSection(id, section, index)) {
      clearHint()
    }
  }

  function handleDragEnd() {
    dragRef.current = null
    layoutReadyRef.current = false
    setDrag(null)
  }

  function renderRow(id: AppTabId, index: number, total: number) {
    const definition = APP_TAB_DEFINITION_MAP.get(id)
    const label = definition?.label ?? id
    const required = definition?.required === true
    return (
      <View
        key={id}
        ref={(node) => {
          rowRefs.current[id] = node
        }}
        onLayout={() => rememberRow(id, rowRefs.current[id])}
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: 10,
          paddingHorizontal: 16,
          paddingVertical: 13,
          borderBottomWidth: index === total - 1 ? 0 : 1,
          borderBottomColor: dark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.07)',
          opacity: drag?.id === id ? 0 : 1,
        }}
      >
        <Text style={{ flex: 1, color: c.text, fontSize: 16, fontWeight: '600' }}>
          {label + (required ? '（必选）' : '')}
        </Text>
        <DragHandle
          active={drag?.id === id}
          onDragStart={(pageY) => handleDragStart(id, pageY)}
          onDragMove={handleDragMove}
          onDragEnd={handleDragEnd}
        />
      </View>
    )
  }

  const draggingDefinition = drag ? APP_TAB_DEFINITION_MAP.get(drag.id) : undefined
  const draggingLabel =
    (draggingDefinition?.label ?? drag?.id ?? '') +
    (draggingDefinition?.required ? '（必选）' : '')

  return (
    <View ref={containerRef} style={{ flex: 1 }}>
      <SettingsPage scrollEnabled={!drag}>
        <View style={{ gap: 10 }}>
          <SettingsTitle>{'已显示（' + visibleIds.length + '）'}</SettingsTitle>
          <SettingsCard padded={false}>
            {visibleIds.map((id, index) => renderRow(id, index, visibleIds.length))}
          </SettingsCard>
        </View>

        <View style={{ gap: 10 }}>
          <SettingsTitle>{'未显示（' + hiddenIds.length + '）'}</SettingsTitle>
          <SettingsCard padded={false}>
            {hiddenIds.map((id, index) => renderRow(id, index, hiddenIds.length))}
          </SettingsCard>
        </View>

        <Button
          plain
          label="恢复默认导航"
          onPress={() =>
            confirm('恢复默认导航？', '将恢复默认的标签顺序与显示设置。', resetTabConfig)
          }
        />
      </SettingsPage>

      {drag && (
        <View
          pointerEvents="none"
          style={{
            position: 'absolute',
            left: drag.rect.x - containerOrigin.x,
            top: drag.pageY - drag.rect.height / 2 - containerOrigin.y,
            width: drag.rect.width,
            height: drag.rect.height,
            flexDirection: 'row',
            alignItems: 'center',
            gap: 10,
            paddingHorizontal: 16,
            borderRadius: 12,
            borderWidth: 1,
            borderColor: dark ? c.border : 'rgba(0,0,0,0.08)',
            backgroundColor: c.card,
            shadowColor: '#000',
            shadowOpacity: 0.25,
            shadowRadius: 8,
            shadowOffset: { width: 0, height: 3 },
            elevation: 10,
            zIndex: 10,
          }}
        >
          <Text style={{ flex: 1, color: c.text, fontSize: 16, fontWeight: '600' }}>
            {draggingLabel}
          </Text>
          <View style={{ width: 30, height: 20, marginRight: -8, alignItems: 'center', justifyContent: 'center' }}>
            <DragDots />
          </View>
        </View>
      )}
    </View>
  )
}
