import React, { useEffect, useState } from 'react'
import { Alert, NativeModules, Switch, Text, View } from 'react-native'
import { useTheme } from '@react-navigation/native'
import type {
  赞赏公开数据,
  赞赏方式,
  赞赏记录,
  赞赏设置,
} from '../../../packages/modules/博客/src/sponsor/types'
import { Button, Field, styles as s } from './ui'
import { Card, Choices, Label, Page, Sheet, confirm, useData, useService } from './parts'
import { RemoteImage } from './content-admin/RemoteImage'
import { formatDateTime, formatRelativeTime, isValidDateOnly, openExternalUrl } from './content-admin/common'
import {
  EMPTY_SPONSOR_SETTINGS,
  copyMethod,
  findSystemFolder,
  methodMark,
  type FileFolderNode,
  type SponsorSettingsForm,
  type SponsorTab,
} from './content-admin/sponsors'

type MethodDraft = 赞赏方式 & { index: number | null }
type RecordDraft = {
  id: string
  name: string
  amount: string
  sponsoredAt: string
  sortOrder: string
}
type FolderExplorer = { tree: FileFolderNode[] }

/** 赞赏管理：赞赏方式、打赏记录与页面设置三个页签的完整后台操作。 */
export function SponsorsManage() {
  const { colors: c } = useTheme()
  const { api, act, busy } = useService()
  const [tab, setTab] = useState<SponsorTab>('methods')
  const [form, setForm] = useState<SponsorSettingsForm>(EMPTY_SPONSOR_SETTINGS)
  const [saved, setSaved] = useState<SponsorSettingsForm>(EMPTY_SPONSOR_SETTINGS)
  const [snapshot, setSnapshot] = useState('')
  const [methods, setMethods] = useState<赞赏方式[]>([])
  const [sponsors, setSponsors] = useState<赞赏记录[]>([])
  const [methodDraft, setMethodDraft] = useState<MethodDraft | null>(null)
  const [recordDraft, setRecordDraft] = useState<RecordDraft | null>(null)

  const list = useData((request) => request<赞赏公开数据>('/sponsor'), 'sponsor-manage')
  const { data, loading, error, reload } = list

  // 云端保存成功后会重新读取公开数据；本地表单、方式和记录随之同步。
  useEffect(() => {
    if (!data) return
    const next: SponsorSettingsForm = {
      title: data.title,
      description: data.description,
      usage: data.usage,
      show_sponsors_list: data.show_sponsors_list,
      show_button_in_post: data.show_button_in_post,
    }
    setForm(next)
    setSaved(next)
    setSnapshot(JSON.stringify(next))
    setMethods((data.methods ?? []).map(copyMethod))
    setSponsors(data.sponsors ?? [])
  }, [data])

  const enabledCount = methods.filter((method) => method.enabled).length
  const hasUnsaved = snapshot !== '' && JSON.stringify(form) !== snapshot

  function setSetting<K extends keyof SponsorSettingsForm>(
    key: K,
    value: SponsorSettingsForm[K],
  ) {
    setForm((current) => ({ ...current, [key]: value }))
  }

  function saveSettings() {
    if (busy || loading || !hasUnsaved) return
    void act(async () => {
      await api<赞赏设置>('/sponsor/settings', 'PUT', {
        ...form,
        methods: methods.map(copyMethod),
      })
      reload()
    })
  }

  // 保存赞赏方式时使用最近一次成功保存的设置作为底座，避免把设置页尚未保存的修改带上。
  function putMethods(next: 赞赏方式[], after?: () => void) {
    if (busy) return
    void act(async () => {
      const result = await api<赞赏设置>('/sponsor/settings', 'PUT', {
        ...saved,
        methods: next.map(copyMethod),
      })
      const updated =
        result && Array.isArray(result.methods) ? result.methods.map(copyMethod) : next.map(copyMethod)
      setMethods(updated)
      if (after) after()
    })
  }

  function toggleMethod(index: number, enabled: boolean) {
    const next = methods.map(copyMethod)
    if (!next[index]) return
    next[index].enabled = enabled
    putMethods(next)
  }

  function moveMethod(index: number, offset: -1 | 1) {
    const target = index + offset
    if (target < 0 || target >= methods.length) return
    const next = methods.map(copyMethod)
    const moved = next[index]
    if (!moved) return
    next.splice(index, 1)
    next.splice(target, 0, moved)
    putMethods(next)
  }

  function removeMethod(index: number) {
    const method = methods[index]
    if (!method) return
    confirm(
      '确定删除这个赞赏方式？',
      (method.name || '未命名方式') + '\n删除后博客赞赏页不再显示这个方式。',
      () => {
        putMethods(
          methods.filter((_, i) => i !== index).map(copyMethod),
        )
      },
    )
  }

  function openNewMethod() {
    setMethodDraft({
      index: null,
      name: '',
      icon: '',
      qr_code: '',
      link: '',
      description: '',
      enabled: true,
    })
  }

  function openEditMethod(index: number) {
    const method = methods[index]
    if (!method) return
    setMethodDraft({ index, ...copyMethod(method) })
  }

  function submitMethod() {
    if (!methodDraft || busy) return
    const name = methodDraft.name.trim()
    if (!name) {
      Alert.alert('请填写赞赏方式名称')
      return
    }
    const cleaned: 赞赏方式 = {
      name,
      icon: methodDraft.icon.trim(),
      qr_code: methodDraft.qr_code.trim(),
      link: methodDraft.link.trim(),
      description: methodDraft.description.trim(),
      enabled: methodDraft.enabled,
    }
    const next = methods.map(copyMethod)
    if (methodDraft.index === null) next.push(cleaned)
    else next[methodDraft.index] = cleaned
    putMethods(next, () => setMethodDraft(null))
  }

  function uploadQrCode() {
    if (busy) return
    if (!NativeModules.NestPhone) {
      Alert.alert('无法上传二维码', '当前环境不支持选择图片，请直接填写二维码地址')
      return
    }
    void act(async () => {
      const file = await NativeModules.NestPhone.pick('image')
      if (!file) return
      const explorer = await api<FolderExplorer>('/files/explorer?folders_only=true')
      const folder = findSystemFolder(explorer.tree || [], 'other_images')
      if (!folder) throw Error('未找到「其他图片」分类文件夹')
      const body = new FormData()
      body.append('file', file)
      body.append('folder_id', folder.id)
      const uploaded = await api<{ url?: string }>('/files', 'POST', body)
      if (!uploaded?.url) throw Error('上传结果缺少图片地址')
      const url = uploaded.url
      setMethodDraft((current) => (current ? { ...current, qr_code: url } : current))
      Alert.alert('二维码已上传', '图片已上传到「其他图片」并填入地址。')
    })
  }

  function openNewRecord() {
    setRecordDraft({ id: '', name: '', amount: '', sponsoredAt: '', sortOrder: '0' })
  }

  function openEditRecord(record: 赞赏记录) {
    setRecordDraft({
      id: record.id,
      name: record.name,
      amount: record.amount ?? '',
      sponsoredAt: record.sponsored_at ?? '',
      sortOrder: String(record.sort_order),
    })
  }

  function submitRecord() {
    if (!recordDraft || busy) return
    const name = recordDraft.name.trim()
    if (!name) {
      Alert.alert('请填写打赏人名称')
      return
    }
    const date = recordDraft.sponsoredAt.trim()
    if (date && !isValidDateOnly(date)) {
      Alert.alert('打赏日期格式有误', '请按 YYYY-MM-DD 填写真实日期，例如 2026-12-28')
      return
    }
    const sortText = recordDraft.sortOrder.trim()
    if (sortText !== '' && !/^-?\d+$/.test(sortText)) {
      Alert.alert('排序值应为整数', '可以留空，默认按 0 处理')
      return
    }
    const sortOrder = sortText === '' ? 0 : Number(sortText)
    if (!Number.isSafeInteger(sortOrder)) {
      Alert.alert('排序值超出范围')
      return
    }
    const payload = {
      name,
      amount: recordDraft.amount.trim() || null,
      sponsored_at: date || null,
      sort_order: sortOrder,
    }
    const editingId = recordDraft.id
    void act(async () => {
      if (editingId) {
        await api<赞赏记录>('/sponsor/records/' + editingId, 'PATCH', payload)
      } else {
        await api<赞赏记录>('/sponsor/records', 'POST', payload)
      }
      setRecordDraft(null)
      reload()
    })
  }

  function removeRecord(record: 赞赏记录) {
    confirm('删除打赏记录？', record.name + '\n删除后无法恢复。', () => {
      void act(async () => {
        await api('/sponsor/records/' + record.id, 'DELETE')
        reload()
      })
    })
  }

  function renderMethod(method: 赞赏方式, index: number) {
    const fallbackMark = (
      <Text style={{ color: c.text, fontSize: 28, fontWeight: '700' }}>
        {methodMark(method.name)}
      </Text>
    )
    return (
      <Card key={index}>
        <View style={[s.row, { alignItems: 'flex-start' }]}>
          <View
            style={{
              width: 88,
              height: 88,
              borderRadius: 14,
              overflow: 'hidden',
              backgroundColor: c.background,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            {method.qr_code ? (
              <RemoteImage
                uri={method.qr_code}
                style={{ width: 88, height: 88 }}
                fallback={fallbackMark}
              />
            ) : (
              fallbackMark
            )}
          </View>
          <View style={{ flex: 1 }}>
            <Text style={{ color: c.text, fontSize: 17, fontWeight: '600' }}>
              {method.name || '未命名方式'}
            </Text>
            <Label>{method.description || '未填写说明'}</Label>
            {method.icon ? <Label>Iconify：{method.icon}</Label> : null}
            {method.link ? (
              <Text
                accessibilityRole="link"
                onPress={() => openExternalUrl(method.link)}
                style={{ color: c.primary, fontSize: 14 }}
              >
                {method.link}
              </Text>
            ) : null}
            <Label>{method.enabled ? '启用中' : '已停用'}</Label>
          </View>
        </View>
        <View style={[s.row, { justifyContent: 'space-between' }]}>
          <Label>启用这个方式</Label>
          <Switch
            value={method.enabled}
            disabled={busy || loading}
            onValueChange={(enabled) => toggleMethod(index, enabled)}
            trackColor={{ false: c.border, true: c.primary }}
            thumbColor={c.card}
          />
        </View>
        <View style={[s.row, { flexWrap: 'wrap' }]}>
          <Button
            plain
            label="上移"
            disabled={busy || index === 0}
            onPress={() => moveMethod(index, -1)}
          />
          <Button
            plain
            label="下移"
            disabled={busy || index === methods.length - 1}
            onPress={() => moveMethod(index, 1)}
          />
          <Button plain label="编辑" disabled={busy} onPress={() => openEditMethod(index)} />
          <Button plain label="删除" disabled={busy} onPress={() => removeMethod(index)} />
        </View>
      </Card>
    )
  }

  function renderRecord(record: 赞赏记录) {
    return (
      <Card key={record.id}>
        <View style={[s.row, { alignItems: 'flex-start' }]}>
          <View
            style={{
              width: 36,
              height: 36,
              borderRadius: 18,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: c.border,
            }}
          >
            <Text style={{ color: c.text, fontWeight: '700' }}>{methodMark(record.name)}</Text>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={{ color: c.text, fontSize: 17, fontWeight: '600' }}>{record.name}</Text>
            <Label>{formatRelativeTime(record.created_at)}添加</Label>
          </View>
          <Text style={{ color: c.text, fontSize: 16, fontWeight: '600' }}>
            {record.amount || '—'}
          </Text>
        </View>
        <Label>打赏日期：{record.sponsored_at || '—'}</Label>
        <Label>排序值：{record.sort_order}（越小越靠前）</Label>
        <Label>添加于 {formatDateTime(record.created_at)}</Label>
        <View style={[s.row, { flexWrap: 'wrap' }]}>
          <Button plain label="编辑" disabled={busy} onPress={() => openEditRecord(record)} />
          <Button plain label="删除" disabled={busy} onPress={() => removeRecord(record)} />
        </View>
      </Card>
    )
  }

  return (
    <Page source={list}>
      <Text style={[s.heading, { color: c.text }]}>赞赏管理</Text>
      <Label>
        共 {methods.length} 种赞赏方式（已启用 {enabledCount} 种）、{sponsors.length} 条打赏记录
      </Label>
      <View style={[s.row, { flexWrap: 'wrap' }]}>
        <Button plain label="刷新" disabled={busy || loading} onPress={reload} />
        {tab === 'methods' ? (
          <Button label="新增赞赏方式" disabled={busy || loading} onPress={openNewMethod} />
        ) : null}
        {tab === 'records' ? (
          <Button label="添加打赏记录" disabled={busy || loading} onPress={openNewRecord} />
        ) : null}
        {tab === 'settings' ? (
          <Button
            label={busy ? '保存中…' : '保存设置'}
            disabled={busy || loading || !hasUnsaved}
            onPress={saveSettings}
          />
        ) : null}
      </View>
      {tab === 'settings' ? <Label>{hasUnsaved ? '有未保存的修改' : '已保存'}</Label> : null}
      <Choices
        items={[
          ['methods', '赞赏方式 ' + methods.length],
          ['records', '打赏记录 ' + sponsors.length],
          ['settings', '页面设置' + (hasUnsaved ? ' · 未保存' : '')],
        ]}
        value={tab}
        onChange={(value) => setTab(value as SponsorTab)}
      />
      {loading && !data ? <Label>正在读取赞赏数据…</Label> : null}
      {!loading && error && !data ? <Label>赞赏数据暂时无法显示，请下拉重试。</Label> : null}
      {tab === 'methods' ? (
        methods.length === 0 ? (
          <Label>还没有赞赏方式，点击「新增赞赏方式」添加支付宝、微信等收款入口。</Label>
        ) : (
          methods.map(renderMethod)
        )
      ) : null}
      {tab === 'records' ? (
        sponsors.length === 0 ? (
          <Label>还没有打赏记录，点击「添加打赏记录」录入第一位赞助者。</Label>
        ) : (
          sponsors.map(renderRecord)
        )
      ) : null}
      {tab === 'settings' ? (
        <Card>
          <Label bold>页面文案</Label>
          <Label>留空时博客使用默认文案，保存后立即生效。</Label>
          <Label bold>标题</Label>
          <Field
            value={form.title}
            onChangeText={(value) => setSetting('title', value)}
            placeholder="默认：赞助支持"
            maxLength={200}
            editable={!busy}
          />
          <Label bold>描述</Label>
          <Field
            value={form.description}
            onChangeText={(value) => setSetting('description', value)}
            placeholder="显示在标题下方的一句说明"
            maxLength={5000}
            multiline
            editable={!busy}
            style={{ minHeight: 90, textAlignVertical: 'top' }}
          />
          <Label bold>用途说明</Label>
          <Field
            value={form.usage}
            onChangeText={(value) => setSetting('usage', value)}
            placeholder="例如：您的赞助将用于服务器维护、内容创作和功能开发"
            maxLength={5000}
            multiline
            editable={!busy}
            style={{ minHeight: 90, textAlignVertical: 'top' }}
          />
          <View style={[s.row, { justifyContent: 'space-between' }]}>
            <View style={{ flex: 1 }}>
              <Label bold>显示赞助者列表</Label>
              <Label>在博客赞赏页展示打赏记录名单</Label>
            </View>
            <Switch
              value={form.show_sponsors_list}
              disabled={busy || loading}
              onValueChange={(value) => setSetting('show_sponsors_list', value)}
              trackColor={{ false: c.border, true: c.primary }}
              thumbColor={c.card}
            />
          </View>
          <View style={[s.row, { justifyContent: 'space-between' }]}>
            <View style={{ flex: 1 }}>
              <Label bold>文章页显示赞赏按钮</Label>
              <Label>在文章末尾展示赞助入口按钮</Label>
            </View>
            <Switch
              value={form.show_button_in_post}
              disabled={busy || loading}
              onValueChange={(value) => setSetting('show_button_in_post', value)}
              trackColor={{ false: c.border, true: c.primary }}
              thumbColor={c.card}
            />
          </View>
          <Button
            label={busy ? '保存中…' : '保存设置'}
            disabled={busy || loading || !hasUnsaved}
            onPress={saveSettings}
          />
        </Card>
      ) : null}
      {methodDraft ? (
        <Sheet
          title={methodDraft.index === null ? '新增赞赏方式' : '编辑赞赏方式'}
          busy={busy}
          close={() => {
            if (!busy) setMethodDraft(null)
          }}
        >
          <Label>保存后立即同步到博客赞赏页</Label>
          <Label bold>名称（必填）</Label>
          <Field
            value={methodDraft.name}
            onChangeText={(name) => setMethodDraft({ ...methodDraft, name })}
            placeholder="例如：支付宝"
            maxLength={100}
            editable={!busy}
          />
          <Label bold>图标（Iconify 名称）</Label>
          <Field
            value={methodDraft.icon}
            onChangeText={(icon) => setMethodDraft({ ...methodDraft, icon })}
            placeholder="例如：fa6-brands:alipay"
            maxLength={200}
            autoCapitalize="none"
            editable={!busy}
          />
          <Label bold>说明</Label>
          <Field
            value={methodDraft.description}
            onChangeText={(description) => setMethodDraft({ ...methodDraft, description })}
            placeholder="例如：使用支付宝扫码赞助"
            maxLength={500}
            editable={!busy}
          />
          <Label bold>二维码地址</Label>
          <Field
            value={methodDraft.qr_code}
            onChangeText={(qr_code) => setMethodDraft({ ...methodDraft, qr_code })}
            placeholder="可上传二维码图片，或直接填写图片地址"
            maxLength={1000}
            autoCapitalize="none"
            editable={!busy}
          />
          <View style={[s.row, { flexWrap: 'wrap' }]}>
            <Button plain label="上传二维码" disabled={busy} onPress={uploadQrCode} />
            {methodDraft.qr_code ? (
              <Button
                plain
                label="清除二维码"
                disabled={busy}
                onPress={() => setMethodDraft({ ...methodDraft, qr_code: '' })}
              />
            ) : null}
          </View>
          {methodDraft.qr_code ? (
            <View
              style={{
                width: 150,
                height: 150,
                borderRadius: 14,
                overflow: 'hidden',
                backgroundColor: c.background,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <RemoteImage
                uri={methodDraft.qr_code}
                style={{ width: 150, height: 150 }}
                fallback={<Label>二维码加载失败</Label>}
              />
            </View>
          ) : null}
          <Label bold>外部链接</Label>
          <Field
            value={methodDraft.link}
            onChangeText={(link) => setMethodDraft({ ...methodDraft, link })}
            placeholder="无需二维码时填写，例如爱发电主页"
            maxLength={1000}
            autoCapitalize="none"
            keyboardType="url"
            editable={!busy}
          />
          <View style={[s.row, { justifyContent: 'space-between' }]}>
            <Label bold>启用这个方式</Label>
            <Switch
              value={methodDraft.enabled}
              disabled={busy}
              onValueChange={(enabled) => setMethodDraft({ ...methodDraft, enabled })}
              trackColor={{ false: c.border, true: c.primary }}
              thumbColor={c.card}
            />
          </View>
          <Button
            label={busy ? '保存中…' : methodDraft.index === null ? '添加方式' : '保存修改'}
            disabled={busy || !methodDraft.name.trim()}
            onPress={submitMethod}
          />
        </Sheet>
      ) : null}
      {recordDraft ? (
        <Sheet
          title={recordDraft.id ? '编辑打赏记录' : '添加打赏记录'}
          busy={busy}
          close={() => {
            if (!busy) setRecordDraft(null)
          }}
        >
          <Label>保存后立即更新到博客赞赏页</Label>
          <Label bold>打赏人名称（必填）</Label>
          <Field
            value={recordDraft.name}
            onChangeText={(name) => setRecordDraft({ ...recordDraft, name })}
            placeholder="例如：热心读者"
            maxLength={100}
            editable={!busy}
          />
          <Label bold>金额</Label>
          <Field
            value={recordDraft.amount}
            onChangeText={(amount) => setRecordDraft({ ...recordDraft, amount })}
            placeholder="例如：¥50（可留空）"
            maxLength={50}
            editable={!busy}
          />
          <Label bold>打赏日期</Label>
          <Field
            value={recordDraft.sponsoredAt}
            onChangeText={(sponsoredAt) => setRecordDraft({ ...recordDraft, sponsoredAt })}
            placeholder="YYYY-MM-DD（可留空）"
            maxLength={10}
            autoCapitalize="none"
            editable={!busy}
          />
          <Label>例如 2026-12-28；手机端用文本输入代替网页端日期选择器。</Label>
          <Label bold>排序值（越小越靠前）</Label>
          <Field
            value={recordDraft.sortOrder}
            onChangeText={(sortOrder) => setRecordDraft({ ...recordDraft, sortOrder })}
            placeholder="0"
            maxLength={10}
            keyboardType="numeric"
            editable={!busy}
          />
          <Button
            label={busy ? '保存中…' : recordDraft.id ? '保存修改' : '添加记录'}
            disabled={busy || !recordDraft.name.trim()}
            onPress={submitRecord}
          />
        </Sheet>
      ) : null}
    </Page>
  )
}
