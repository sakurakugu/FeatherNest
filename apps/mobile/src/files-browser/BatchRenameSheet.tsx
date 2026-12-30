import React, { useState } from 'react'
import { Alert, Text, View } from 'react-native'
import { useTheme } from '@react-navigation/native'
import { Button, Field, styles as s } from '../ui'
import { Choices, Label, Sheet } from '../parts'
import {
  DEFAULT_BATCH_PREFIX,
  invalidResourceNameMessage,
  type BatchRenameConfig,
} from './logic'

function parseNumber(value: string, min: number, max: number): number | null {
  const text = value.trim()
  if (!/^\d+$/.test(text)) return null
  const parsed = Number(text)
  if (!Number.isSafeInteger(parsed) || parsed < min || parsed > max) return null
  return parsed
}

/** 批量重命名表单：前缀、起始序号、补零位数与是否保留扩展名。 */
export function BatchRenameSheet({
  count,
  busy,
  preview,
  close,
  onConfirm,
}: {
  count: number
  busy: boolean
  preview: (config: BatchRenameConfig) => string[]
  close: () => void
  onConfirm: (config: BatchRenameConfig) => void
}) {
  const { colors: c } = useTheme()
  const [prefix, setPrefix] = useState(DEFAULT_BATCH_PREFIX)
  const [startText, setStartText] = useState('1')
  const [digitsText, setDigitsText] = useState('2')
  const [keepExtension, setKeepExtension] = useState(true)

  const start = parseNumber(startText, 1, 999999999)
  const digits = parseNumber(digitsText, 1, 8)

  function configOrNull(): BatchRenameConfig | null {
    if (start === null) return null
    if (digits === null) return null
    if (prefix.includes('/') || prefix.includes('\\')) return null
    return { prefix, start, digits, keepExtension }
  }

  const config = configOrNull()
  let sample: string[] = []
  if (config) {
    try {
      sample = preview(config).slice(0, 3)
    } catch {
      sample = []
    }
  }

  function submit() {
    if (start === null) {
      Alert.alert('无法批量重命名', '起始序号需为大于 0 的整数')
      return
    }
    if (digits === null) {
      Alert.alert('无法批量重命名', '补零位数需为 1 到 8 的整数')
      return
    }
    if (prefix.includes('/') || prefix.includes('\\')) {
      Alert.alert('无法批量重命名', '名称前缀不能包含斜杠')
      return
    }
    if (!config) return
    const invalid = preview(config).find((name) => invalidResourceNameMessage(name))
    if (invalid !== undefined) {
      Alert.alert('无法批量重命名', '生成的名称不合法：' + (invalid || '空名称'))
      return
    }
    onConfirm(config)
  }

  return (
    <Sheet
      title={'批量重命名（' + count + ' 项）'}
      busy={busy}
      action={{
        label: busy ? '保存中…' : '确认',
        onPress: submit,
        disabled: busy || !config,
      }}
      close={close}
    >
      <Label>名称前缀</Label>
      <Field
        placeholder="例如：资源-"
        value={prefix}
        maxLength={200}
        onChangeText={setPrefix}
      />
      <View style={s.row}>
        <View style={{ flex: 1 }}>
          <Label>起始序号</Label>
          <Field
            keyboardType="number-pad"
            value={startText}
            maxLength={9}
            onChangeText={setStartText}
          />
        </View>
        <View style={{ flex: 1 }}>
          <Label>补零位数</Label>
          <Field
            keyboardType="number-pad"
            value={digitsText}
            maxLength={1}
            onChangeText={setDigitsText}
          />
        </View>
      </View>
      <Label>扩展名</Label>
      <Choices
        items={[
          ['yes', '保留原扩展名'],
          ['no', '不保留扩展名'],
        ]}
        value={keepExtension ? 'yes' : 'no'}
        onChange={(value) => setKeepExtension(value === 'yes')}
      />
      <Label>{'会按当前排序顺序执行，文件夹排在文件前面；共 ' + count + ' 项。'}</Label>
      {sample.length > 0 && (
        <View style={[s.card, { backgroundColor: c.card }]}>
          <Label bold>名称示例</Label>
          {sample.map((name, index) => (
            <Text key={index} style={{ color: c.text }} numberOfLines={1}>
              {name}
            </Text>
          ))}
        </View>
      )}
      <Label>重命名会逐项提交；若生成重名或非法名称，失败项会保留原名。</Label>
    </Sheet>
  )
}
