import React, { useState } from 'react'
import { Switch, Text, View } from 'react-native'
import { useTheme } from '@react-navigation/native'
import {
  APP_TAB_DEFINITIONS,
  APP_TAB_DEFINITION_MAP,
  MAX_VISIBLE_TAB_COUNT,
  MIN_VISIBLE_TAB_COUNT,
  useTabConfig,
  type AppTabId,
} from '../tabConfig'
import { confirm, Label, Page } from '../parts'
import { Button, styles as s } from '../ui'
import { SettingsAction, SettingsHeader } from './SettingsHeader'

export function TabBarSettings({ onBack }: { onBack: () => void }) {
  const { colors: c } = useTheme()
  const { ordered, visible, setTabVisible, moveTab, resetTabConfig } = useTabConfig()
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
    <Page>
      <SettingsHeader title="底部导航" onBack={onBack} />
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
          <View key={id} style={[s.card, { backgroundColor: c.card }]}>
            <View style={[s.row, { justifyContent: 'space-between' }]}>
              <View style={{ flex: 1 }}>
                <Text style={{ color: c.text, fontSize: 17, fontWeight: '600' }}>
                  {label + (required ? '（必选）' : '')}
                </Text>
                <Label>{shown ? '显示在底部导航' : '已隐藏'}</Label>
              </View>
              <Switch
                accessibilityLabel={label + '标签显示开关'}
                value={shown}
                disabled={required}
                onValueChange={(next) => toggle(id, next)}
                trackColor={{ false: c.border, true: c.primary }}
                thumbColor={shown ? c.background : c.card}
              />
            </View>
            <View style={s.row}>
              <SettingsAction label="上移" disabled={index === 0} onPress={() => moveTab(id, -1)} />
              <SettingsAction
                label="下移"
                disabled={index === ids.length - 1}
                onPress={() => moveTab(id, 1)}
              />
              <Label>{'第 ' + (index + 1) + ' 位'}</Label>
            </View>
          </View>
        )
      })}
      <Button
        plain
        label="恢复默认导航"
        onPress={() =>
          confirm('恢复默认导航？', '将恢复默认的标签顺序与显示设置。', resetTabConfig)
        }
      />
    </Page>
  )
}
