import React, { useEffect, useState } from 'react'
import { Pressable, Text, View } from 'react-native'
import { useTheme } from '@react-navigation/native'
import Ionicons from '@expo/vector-icons/Ionicons'
import {
  APPEARANCE_MODES,
  DEFAULT_HUE,
  normalizeHue,
  useAppearance,
  type AppearanceMode,
} from '../appearance'
import { Card, Choices, Label, Page } from '../parts'
import { Button, Field, styles as s } from '../ui'
import { SettingsAction, SettingsHeader } from './SettingsHeader'

const HUE_PRESETS: [number, string][] = [
  [0, '红'],
  [30, '橙'],
  [60, '黄'],
  [90, '黄绿'],
  [120, '绿'],
  [150, '青绿'],
  [180, '青'],
  [210, '蓝'],
  [240, '靛蓝'],
  [270, '紫'],
  [300, '洋红'],
  [330, '玫红'],
]

/** 浅色系色块上用深色对勾，其余用白色对勾。 */
function presetInk(hue: number) {
  return hue >= 45 && hue <= 190 ? '#1a1a1a' : '#ffffff'
}

export function ThemeSettings({ onBack }: { onBack: () => void }) {
  const { colors: c } = useTheme()
  const { mode, hue, dark, setMode, setHue } = useAppearance()
  const [hueText, setHueText] = useState(String(hue))
  const [hueError, setHueError] = useState('')

  useEffect(() => {
    setHueText(String(hue))
  }, [hue])

  function chooseHue(value: number) {
    const next = normalizeHue(value)
    setHueError('')
    setHueText(String(next))
    setHue(next)
  }

  function applyHueText() {
    const value = Number(hueText)
    if (!/^\d{1,3}$/.test(hueText) || value < 0 || value > 359) {
      setHueError('请输入 0～359 之间的整数')
      return
    }
    chooseHue(value)
  }

  return (
    <Page>
      <SettingsHeader title="主题设置" onBack={onBack} />

      <Card>
        <Label bold>明暗模式</Label>
        <Choices
          items={APPEARANCE_MODES.map((item): [string, string] => [item, item])}
          value={mode}
          onChange={(value) => setMode(value as AppearanceMode)}
        />
        <Label>
          {mode === '跟随系统'
            ? '跟随系统，会随设备的浅色或深色外观自动切换。'
            : '手动指定的外观，不随系统切换。'}
          {' 当前显示为' + (dark ? '深色' : '浅色') + '。'}
        </Label>
      </Card>

      <Card>
        <Label bold>主题色相</Label>
        <Label>点选色块、使用加减按钮或输入 0～359 的数值来调整主题色。</Label>
        <View style={[s.row, { flexWrap: 'wrap' }]}>
          {HUE_PRESETS.map(([value, name]) => {
            const selected = hue === value
            return (
              <Pressable
                key={value}
                accessibilityRole="button"
                accessibilityLabel={'色相 ' + value + '，' + name}
                accessibilityState={{ selected }}
                onPress={() => chooseHue(value)}
                style={{
                  width: 42,
                  height: 42,
                  borderRadius: 21,
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: 'hsl(' + value + ', 62%, 56%)',
                  borderWidth: selected ? 3 : 1,
                  borderColor: selected ? c.text : c.border,
                }}
              >
                {selected && <Ionicons name="checkmark" size={20} color={presetInk(value)} />}
              </Pressable>
            )
          })}
        </View>
        <View style={s.row}>
          <SettingsAction label="减 5" onPress={() => chooseHue(hue - 5)} />
          <SettingsAction label="加 5" onPress={() => chooseHue(hue + 5)} />
          <Label>当前色相 {hue}°</Label>
        </View>
        <Field
          value={hueText}
          onChangeText={(value) => {
            setHueText(value.replace(/[^0-9]/g, '').slice(0, 3))
            setHueError('')
          }}
          placeholder="输入 0～359"
          keyboardType="number-pad"
          maxLength={3}
          accessibilityLabel="主题色相数值"
          onSubmitEditing={applyHueText}
        />
        {!!hueError && (
          <Text accessibilityRole="alert" style={{ color: c.notification }}>
            {hueError}
          </Text>
        )}
        <Button label="应用色相" onPress={applyHueText} disabled={!hueText} />
        <Button plain label="恢复默认色相" onPress={() => chooseHue(DEFAULT_HUE)} />
      </Card>

      <Card>
        <Label bold>效果预览</Label>
        <View style={{ backgroundColor: c.primary, borderRadius: 16, padding: 16 }}>
          <Text style={{ color: c.background, fontSize: 16, fontWeight: '600' }}>
            主题色会应用到按钮、链接与强调文字
          </Text>
        </View>
      </Card>
    </Page>
  )
}
