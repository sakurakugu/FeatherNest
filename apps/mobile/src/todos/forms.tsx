import React, { useState } from 'react'
import { Alert, NativeModules, Pressable, Share, Text, View } from 'react-native'
import { useTheme } from '@react-navigation/native'
import { Choices, Label, Sheet } from '../parts'
import { ReminderEditor } from './ReminderEditor'
import { Button, Field, styles as s } from '../ui'
import {
  parseTags,
  recurrenceOptions,
  type ImportantFormState,
  type TodoFormState,
} from './helpers'

const importancePresets: string[][] = [
  ['0', '0 不重要'],
  ['33', '33 一般'],
  ['66', '66 重要'],
  ['100', '100 非常重要'],
]
const urgencyPresets: string[][] = [
  ['0', '0 不紧急'],
  ['33', '33 一般'],
  ['66', '66 紧急'],
  ['100', '100 非常紧急'],
]

export function TodoFormSheet({
  initial,
  busy,
  existingTags,
  close,
  submit,
}: {
  initial: TodoFormState
  busy: boolean
  existingTags: string[]
  close: () => void
  submit: (form: TodoFormState) => void
}) {
  const { colors: c } = useTheme()
  const [form, setForm] = useState<TodoFormState>(initial)
  const editing = !!initial.id
  const set = (patch: Partial<TodoFormState>) => setForm((prev) => ({ ...prev, ...patch }))
  const parsedTags = parseTags(form.tags)
  const suggestions = existingTags.filter((tag) => !parsedTags.includes(tag))
  function addTag(tag: string) {
    const next = parseTags(form.tags)
    if (!next.includes(tag)) next.push(tag)
    set({ tags: next.join(',') })
  }
  return (
    <Sheet
      title={editing ? '编辑待办' : '新建待办'}
      busy={busy}
      action={{
        label: busy ? '保存中…' : '保存',
        onPress: () => submit(form),
        disabled: busy,
      }}
      close={close}
    >
      <Label>标题</Label>
      <Field
        maxLength={300}
        placeholder="待办标题"
        value={form.title}
        onChangeText={(title) => set({ title })}
      />
      <Label>描述</Label>
      <Field
        multiline
        placeholder="可选描述"
        value={form.description}
        onChangeText={(description) => set({ description })}
        style={{ minHeight: 96, textAlignVertical: 'top' }}
      />
      <Label>重要性（0-100）</Label>
      <Field
        keyboardType="numeric"
        placeholder="33"
        value={form.importance}
        onChangeText={(importance) => set({ importance })}
      />
      <Choices
        items={importancePresets}
        value={form.importance}
        onChange={(importance) => set({ importance })}
      />
      <Label>紧急性（0-100）</Label>
      <Field
        keyboardType="numeric"
        placeholder="33"
        value={form.urgency}
        onChangeText={(urgency) => set({ urgency })}
      />
      <Choices
        items={urgencyPresets}
        value={form.urgency}
        onChange={(urgency) => set({ urgency })}
      />
      <Label>开始时间（日期 YYYY-MM-DD，时间 HH:mm 可留空）</Label>
      <View style={s.row}>
        <Field
          style={{ flex: 2 }}
          placeholder="开始日期"
          value={form.startDate}
          onChangeText={(startDate) => set({ startDate })}
        />
        <Field
          style={{ flex: 1 }}
          placeholder="HH:mm"
          value={form.startTime}
          onChangeText={(startTime) => set({ startTime })}
        />
      </View>
      <Label>结束时间（截止日期与时间）</Label>
      <View style={s.row}>
        <Field
          style={{ flex: 2 }}
          placeholder="截止日期"
          value={form.endDate}
          onChangeText={(endDate) => set({ endDate })}
        />
        <Field
          style={{ flex: 1 }}
          placeholder="HH:mm"
          value={form.endTime}
          onChangeText={(endTime) => set({ endTime })}
        />
      </View>
      <ReminderEditor form={form} set={set} />
      <Label>标签（用逗号分隔）</Label>
      <Field
        placeholder="标签，用逗号分隔"
        value={form.tags}
        onChangeText={(tags) => set({ tags })}
      />
      {!!suggestions.length && (
        <View style={[s.row, { flexWrap: 'wrap' }]}>
          {suggestions.map((tag) => (
            <Pressable
              key={tag}
              accessibilityRole="button"
              onPress={() => addTag(tag)}
              style={{
                paddingHorizontal: 10,
                paddingVertical: 6,
                borderRadius: 14,
                borderWidth: 1,
                borderColor: c.border,
              }}
            >
              <Text style={{ color: c.primary, fontSize: 13 }}>{tag}</Text>
            </Pressable>
          ))}
        </View>
      )}
      <Label>置顶</Label>
      <Choices
        items={[
          ['0', '未置顶'],
          ['1', '置顶'],
        ]}
        value={form.isPinned ? '1' : '0'}
        onChange={(value) => set({ isPinned: value === '1' })}
      />
      <Label>循环</Label>
      <Choices
        items={recurrenceOptions.map((item): string[] => [item.value, item.label])}
        value={form.recurrenceType}
        onChange={(value) => set({ recurrenceType: value as TodoFormState['recurrenceType'] })}
      />
      {form.recurrenceType === 'custom' && (
        <>
          <Label>自定义间隔天数（1-365）</Label>
          <Field
            keyboardType="numeric"
            value={form.recurrenceInterval}
            onChangeText={(recurrenceInterval) => set({ recurrenceInterval })}
          />
        </>
      )}
      {form.recurrenceType !== 'none' && (
        <>
          <Label>循环次数（-1 为无限，0 为不循环）</Label>
          <Field
            keyboardType="numbers-and-punctuation"
            value={form.recurrenceCount}
            onChangeText={(recurrenceCount) => set({ recurrenceCount })}
          />
          <Label>每天完成次数（1-999）</Label>
          <Field
            keyboardType="numeric"
            value={form.timesPerInterval}
            onChangeText={(timesPerInterval) => set({ timesPerInterval })}
          />
        </>
      )}
      {editing && (
        <>
          <Label>状态</Label>
          <Choices
            items={[
              ['todo', '待办'],
              ['done', '已完成'],
            ]}
            value={form.status}
            onChange={(value) => set({ status: value as TodoFormState['status'] })}
          />
        </>
      )}
    </Sheet>
  )
}

export function ImportantDayFormSheet({
  initial,
  busy,
  close,
  submit,
}: {
  initial: ImportantFormState
  busy: boolean
  close: () => void
  submit: (form: ImportantFormState) => void
}) {
  const [form, setForm] = useState<ImportantFormState>(initial)
  const editing = !!initial.id
  const set = (patch: Partial<ImportantFormState>) => setForm((prev) => ({ ...prev, ...patch }))
  return (
    <Sheet
      title={editing ? '编辑重要日' : '新建重要日'}
      busy={busy}
      action={{
        label: busy ? '保存中…' : editing ? '保存' : '创建',
        onPress: () => submit(form),
        disabled: busy,
      }}
      close={close}
    >
      <Label>标题</Label>
      <Field
        placeholder="例如：结婚纪念日、家人生日"
        value={form.title}
        onChangeText={(title) => set({ title })}
      />
      <Label>类型</Label>
      <Choices
        items={[
          ['start', '正计时（纪念过去）'],
          ['end', '倒计时（期待未来）'],
        ]}
        value={form.dateType}
        onChange={(value) => set({ dateType: value === 'end' ? 'end' : 'start' })}
      />
      <Label>{form.dateType === 'start' ? '开始日期' : '目标日期'}（YYYY-MM-DD）</Label>
      <Field
        placeholder={form.dateType === 'start' ? '选择开始日期' : '选择目标日期'}
        value={form.date}
        onChangeText={(date) => set({ date })}
      />
      <Label>循环</Label>
      <Choices
        items={recurrenceOptions.map((item): string[] => [item.value, item.label])}
        value={form.recurrenceType}
        onChange={(value) => set({ recurrenceType: value as ImportantFormState['recurrenceType'] })}
      />
      {form.recurrenceType === 'custom' && (
        <>
          <Label>自定义间隔天数（1-365）</Label>
          <Field
            keyboardType="numeric"
            value={form.recurrenceInterval}
            onChangeText={(recurrenceInterval) => set({ recurrenceInterval })}
          />
        </>
      )}
      <Label>备注</Label>
      <Field
        multiline
        placeholder="可选，添加一些备注信息"
        value={form.description}
        onChangeText={(description) => set({ description })}
        style={{ minHeight: 96, textAlignVertical: 'top' }}
      />
    </Sheet>
  )
}

function readViaXhr(uri: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    xhr.open('GET', uri)
    xhr.responseType = 'blob'
    xhr.onload = () => {
      const blob = xhr.response
      if (!blob) {
        reject(new Error('无法读取文件内容'))
        return
      }
      const reader = new FileReader()
      reader.onload = () => resolve(String(reader.result ?? ''))
      reader.onerror = () => reject(new Error('无法读取文件内容'))
      reader.readAsText(blob)
    }
    xhr.onerror = () => reject(new Error('无法读取所选文件'))
    xhr.send()
  })
}

async function readPickedFile(uri: string): Promise<string> {
  try {
    return await readViaXhr(uri)
  } catch {
    const response = await fetch(uri)
    if (!response.ok) throw new Error('无法读取所选文件')
    return await response.text()
  }
}

export function TransferSheet({
  close,
  busy,
  total,
  includeDeleted,
  onChangeInclude,
  onExport,
  onImport,
}: {
  close: () => void
  busy: boolean
  total: number
  includeDeleted: boolean
  onChangeInclude: (value: boolean) => void
  onExport: () => Promise<string>
  onImport: (text: string) => Promise<string>
}) {
  const { colors: c } = useTheme()
  const [text, setText] = useState('')
  const [output, setOutput] = useState('')
  const [message, setMessage] = useState('')
  const [working, setWorking] = useState(false)

  async function doExport() {
    if (working) return
    setWorking(true)
    setMessage('')
    try {
      const json = await onExport()
      setOutput(json)
      setMessage('已生成 JSON，可点击“分享 JSON”发送或保存。')
      void Share.share({ title: '栖羽待办导出', message: json }).catch(() => {})
    } catch (e) {
      Alert.alert('导出失败', e instanceof Error ? e.message : '请稍后重试')
    } finally {
      setWorking(false)
    }
  }

  async function doImport(source: string) {
    const value = source.trim()
    if (!value) {
      Alert.alert('请粘贴待办 JSON 或从文件选择')
      return
    }
    if (working) return
    setWorking(true)
    setMessage('')
    try {
      const result = await onImport(value)
      setMessage(result)
    } catch (e) {
      Alert.alert('导入失败', e instanceof Error ? e.message : '导入失败')
    } finally {
      setWorking(false)
    }
  }

  async function pickFile() {
    if (working) return
    const phone = NativeModules.NestPhone
    if (!phone) {
      Alert.alert('无法选择文件', '当前环境不支持文件选择，请粘贴 JSON 文本')
      return
    }
    try {
      const file = await phone.pick('file')
      if (!file) return
      setWorking(true)
      try {
        const content = await readPickedFile(String(file.uri))
        setText(content)
        const result = await onImport(content)
        setMessage(result)
      } catch (e) {
        Alert.alert('导入失败', e instanceof Error ? e.message : '请检查文件内容')
      } finally {
        setWorking(false)
      }
    } catch (e) {
      Alert.alert('读取文件失败', e instanceof Error ? e.message : '请检查所选文件')
    }
  }

  return (
    <Sheet title="待办导入 / 导出" busy={busy || working} close={close}>
      <Label>
        导入会追加到当前账号的待办列表，不会清空现有数据；业务内容完全一致时会自动合并去重。导出默认不含回收站。
      </Label>
      <Label>
        {'当前可导出 ' + total + ' 条待办' + (includeDeleted ? '（含回收站）' : '')}
      </Label>
      <Pressable onPress={() => onChangeInclude(!includeDeleted)} style={s.row}>
        <Text style={{ fontSize: 20, color: c.text }}>{includeDeleted ? '☑' : '☐'}</Text>
        <Text style={{ color: c.text }}>包含回收站</Text>
      </Pressable>
      <Button
        label={working ? '正在导出…' : '一键导出 JSON'}
        disabled={busy || working}
        onPress={() => void doExport()}
      />
      {!!output && (
        <>
          <Button
            plain
            label="分享 JSON"
            disabled={busy || working}
            onPress={() => void Share.share({ title: '栖羽待办导出', message: output })}
          />
          <Label>导出内容（长按可选择复制）：</Label>
          <Text selectable style={[s.small, { color: c.text }]}>
            {output}
          </Text>
        </>
      )}
      <Label bold>一键导入</Label>
      <Label>从文件选择导出的 JSON，或在下方粘贴 JSON 文本：</Label>
      <Field
        multiline
        placeholder="在这里粘贴导出的待办 JSON…"
        value={text}
        onChangeText={setText}
        style={{ minHeight: 110, textAlignVertical: 'top' }}
      />
      <Button
        label="从文件选择并导入"
        disabled={busy || working}
        onPress={() => void pickFile()}
      />
      <Button
        plain
        label="按粘贴文本导入"
        disabled={busy || working}
        onPress={() => void doImport(text)}
      />
      {!!message && <Label>{message}</Label>}
    </Sheet>
  )
}