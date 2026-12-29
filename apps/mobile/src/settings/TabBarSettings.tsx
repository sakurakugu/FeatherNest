import React, { useRef, useState } from 'react'
import { PanResponder, Text, View } from 'react-native'
import { useTheme } from '@react-navigation/native'
import {
  APP_TAB_DEFINITIONS,
  APP_TAB_DEFINITION_MAP,
  MAX_VISIBLE_TAB_COUNT,
  MIN_VISIBLE_TAB_COUNT,
  useTabConfig,
  type AppTabId,
} from '../tabConfig'
import { confirm, Label } from '../parts'
import { Button, styles as s } from '../ui'
import { ToggleSwitch } from '../ToggleSwitch'
import { SettingsCard, SettingsPage } from './ui'

/** 左侧拖动把手：按住上下移动调整标签顺序。 */
function DragHandle({
  active,
  onMove,
  onDragStart,
  onDragEnd,
}: {
  active: boolean
  onMove: (direction: -1 | 1) => void
  onDragStart: () => void
  onDragEnd: () => void
}) {
  const { colors: c } = useTheme()
  const lastStep = useRef(0)
  const onMoveRef = useRef(onMove)
  onMoveRef.current = onMove
  const startY = useRef(0)
  const responder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderGrant: (evt) => {
        startY.current = evt.nativeEvent.pageY
        lastStep.current = 0
        onDragStart()
      },
      onPanResponderMove: (evt) => {
        const step = Math.trunc((evt.nativeEvent.pageY - startY.current) / 36)
        while (lastStep.current < step) {
          lastStep.current += 1
          onMoveRef.current(1)
        }
        while (lastStep.current > step) {
          lastStep.current -= 1
          onMoveRef.current(-1)
        }
      },
      onPanResponderRelease: () => onDragEnd(),
      onPanResponderTerminate: () => onDragEnd(),
    }),
  ).current
  return (
    <View
      accessibilityLabel="按住上下拖动调整顺序"
      {...responder.panHandlers}
      style={{
        width: 30,
        height: 34,
        marginRight: 6,
        marginLeft: -8,
        alignItems: 'center',
        justifyContent: 'center',
        opacity: active ? 1 : 0.55,
      }}
    >
      <View style={{ gap: 3 }}>
        <View style={{ flexDirection: 'row', gap: 3 }}>
          {[0, 1].map((i) => (
            <View key={i} style={{ width: 4, height: 4, borderRadius: 2, backgroundColor: c.primary }} />
          ))}
        </View>
        <View style={{ flexDirection: 'row', gap: 3 }}>
          {[0, 1].map((i) => (
            <View key={i} style={{ width: 4, height: 4, borderRadius: 2, backgroundColor: c.primary }} />
          ))}
        </View>
        <View style={{ flexDirection: 'row', gap: 3 }}>
          {[0, 1].map((i) => (
            <View key={i} style={{ width: 4, height: 4, borderRadius: 2, backgroundColor: c.primary }} />
          ))}
        </View>
      </View>
    </View>
  )
}

export function TabBarSettings() {
  const { colors: c } = useTheme()
  const { ordered, visible, setTabVisible, moveTab, resetTabConfig } = useTabConfig()
  const [dragging, setDragging] = useState<AppTabId | null>(null)
  const [hint, setHint] = useState('')
  const visibleSet = new Set(visible)

  // tabConfig 会保证七个标签都在有序列表中，这里再兜底补齐。
  const ids: AppTabId[] = ordered.slice()
  for (const item of APP_TAB_DEFINITIONS) {
    if (!ids.includes(item.id)) ids.push(item.id)
  }

  function toggle(id: AppTabId, next: boolean) {
    const definition = APP_TAB_DEFINITION_MAP.get(id)
    if (!next && definition?.required) {
      setHint('“我的”是必选标签，不能隐藏。')
      return
    }
    if (setTabVisible(id, next)) {
      setHint('')
      return
    }
    if (next) setHint('最多显示 ' + MAX_VISIBLE_TAB_COUNT + ' 个标签，请先隐藏其他标签。')
    else setHint('至少需要保留 ' + MIN_VISIBLE_TAB_COUNT + ' 个标签，暂时不能隐藏这个标签。')
  }

  return (
    <SettingsPage>
      <Label>
        {'已显示 ' + visible.length + ' / ' + MAX_VISIBLE_TAB_COUNT + ' 个标签。底部导航需要显示 ' +
          MIN_VISIBLE_TAB_COUNT + '～' + MAX_VISIBLE_TAB_COUNT +
          ' 个标签，“我的”为必选。'}
      </Label>
      {!!hint && (
        <Text
          accessibilityRole="alert"
          accessibilityLiveRegion="polite"
          style={{ color: c.notification }}
        >
          {hint}
        </Text>
      )}
      {ids.map((id, index) => {
        const definition = APP_TAB_DEFINITION_MAP.get(id)
        const label = definition?.label ?? id
        const shown = visibleSet.has(id)
        const required = definition?.required === true
        return (
          <SettingsCard key={id}>
            <View
              style={[
                s.row,
                {
                  justifyContent: 'space-between',
                  paddingLeft: 16,
                  paddingRight: 16,
                  backgroundColor: dragging === id ? c.background : 'transparent',
                },
              ]}
            >
              <DragHandle
                active={dragging === id}
                onDragStart={() => setDragging(id)}
                onDragEnd={() => setDragging(null)}
                onMove={(direction) => {
                  const now = ids.indexOf(id)
                  const target = now + direction
                  if (target < 0 || target >= ids.length) return
                  moveTab(id, direction)
                }}
              />
              <View style={{ flex: 1 }}>
                <Text style={{ color: c.text, fontSize: 16, fontWeight: '600' }}>
                  {label + (required ? '（必选）' : '')}
                </Text>
                <Label>{shown ? '显示在底部导航' : '已隐藏'}</Label>
              </View>
              <ToggleSwitch
                label={label + '标签显示开关'}
                value={shown}
                disabled={required}
                onValueChange={(next) => toggle(id, next)}
              />
            </View>
          </SettingsCard>
        )
      })}
      <Button
        plain
        label="恢复默认导航"
        onPress={() =>
          confirm('恢复默认导航？', '将恢复默认的标签顺序与显示设置。', resetTabConfig)
        }
      />
    </SettingsPage>
  )
}
