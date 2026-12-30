import React, { useEffect, useState } from 'react'
import { Alert, View } from 'react-native'
import { useTheme } from '@react-navigation/native'
import { Button, Field, styles as s } from './ui'
import { SearchFilterRow, SearchInput } from './searchFilter'
import { Card, Choices, Label, Page, Pager, Sheet, confirm, useData } from './parts'
import { cents } from './features'
import type {
  BillAccountPayload,
  BillAccountRecord,
  BillAccountType,
  BillCategoryPayload,
  BillCategoryRecord,
  BillCategoryType,
  BillMonthSummary,
  BillRecordListResponse,
  BillRecordPayload,
  BillRecordRecord,
  BillRecordType,
  BillTemplateGenerateResult,
  BillTemplatePayload,
  BillTemplateRecord,
} from '../../../packages/modules/账单/src/types'

export const money = (n: number) => '¥' + (n / 100).toFixed(2)

const recordNames: Record<BillRecordType, string> = {
  expense: '支出',
  income: '收入',
  transfer: '转账',
}
const accountNames: Record<BillAccountType, string> = {
  cash: '现金',
  debit_card: '借记卡',
  credit_card: '信用卡',
  wechat: '微信',
  alipay: '支付宝',
  other: '其他',
}
const recordTypes: string[][] = [
  ['expense', '支出'],
  ['income', '收入'],
  ['transfer', '转账'],
]
const accountTypes: string[][] = [
  ['cash', '现金'],
  ['debit_card', '借记卡'],
  ['credit_card', '信用卡'],
  ['wechat', '微信'],
  ['alipay', '支付宝'],
  ['other', '其他'],
]
const categoryTypes: string[][] = [
  ['expense', '支出'],
  ['income', '收入'],
]
type SortField = 'occurred_at' | 'type' | 'amount_cent' | 'account' | 'category' | 'merchant'
const sortFields: string[][] = [
  ['', '默认排序'],
  ['occurred_at', '时间'],
  ['type', '类型'],
  ['amount_cent', '金额'],
  ['account', '账户'],
  ['category', '分类'],
  ['merchant', '商户'],
]
const sortOrders: string[][] = [
  ['asc', '升序'],
  ['desc', '降序'],
]

type RecordDraft = {
  id: string
  type: BillRecordType
  account_id: string
  target_account_id: string
  category_id: string
  amount: string
  merchant: string
  note: string
  occurred_at: string
}
type AccountDraft = {
  id: string
  name: string
  type: BillAccountType
  initial: string
  note: string
}
type CategoryDraft = {
  id: string
  type: BillCategoryType
  name: string
  color: string
  icon: string
  sort_order: string
}
type TemplateDraft = {
  id: string
  title: string
  type: BillRecordType
  account_id: string
  target_account_id: string
  category_id: string
  amount: string
  merchant: string
  note: string
  day_of_month: string
  is_active: boolean
}

function pad(value: number) {
  return String(value).padStart(2, '0')
}
function currentMonth() {
  const now = new Date()
  return now.getFullYear() + '-' + pad(now.getMonth() + 1)
}
function monthOf(date: Date) {
  return date.getFullYear() + '-' + pad(date.getMonth() + 1)
}
function shiftMonthText(value: string, offset: number) {
  const match = /^(\d{4})-(\d{1,2})$/.exec(value.trim())
  if (!match) return currentMonth()
  const next = new Date(Number(match[1]), Number(match[2]) - 1 + offset, 1)
  return monthOf(next)
}
function dateTimeText(value: string | Date) {
  const d = typeof value === 'string' ? new Date(value) : value
  return (
    d.getFullYear() +
    '-' +
    pad(d.getMonth() + 1) +
    '-' +
    pad(d.getDate()) +
    ' ' +
    pad(d.getHours()) +
    ':' +
    pad(d.getMinutes())
  )
}
/** 解析本地时间的日期文本，格式为 YYYY-MM-DD 或 YYYY-MM-DD HH:mm。 */
function parseDateTime(text: string) {
  const match = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?$/.exec(
    text.trim(),
  )
  if (!match) throw Error('时间格式应为 2026-01-31 12:30')
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  const hour = Number(match[4] ?? 0)
  const minute = Number(match[5] ?? 0)
  const second = Number(match[6] ?? 0)
  const date = new Date(year, month - 1, day, hour, minute, second)
  if (
    date.getFullYear() !== year ||
    date.getMonth() !== month - 1 ||
    date.getDate() !== day ||
    date.getHours() !== hour ||
    date.getMinutes() !== minute ||
    date.getSeconds() !== second
  )
    throw Error('记账时间无效')
  return date
}
/** 账户期初余额允许为零或负数。 */
function parseSignedCents(text: string) {
  const value = text.trim()
  if (!/^-?\d+(\.\d{1,2})?$/.test(value)) throw Error('金额最多保留两位小数')
  const negative = value.startsWith('-')
  const body = negative ? value.slice(1) : value
  const [integer, fraction = ''] = body.split('.')
  const amount = Number(integer + fraction.padEnd(2, '0'))
  if (!Number.isSafeInteger(amount)) throw Error('金额超出范围')
  return negative ? -amount : amount
}
/** 仅展示用：把非法颜色回退为中性灰，避免 RN 收到无效颜色报错。 */
function safeColor(value: string) {
  const color = value.trim()
  if (
    /^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(color) ||
    /^rgba?\([\d.,%\s]+\)$/i.test(color) ||
    /^hsla?\([\d.,%\s]+\)$/i.test(color)
  )
    return color
  return '#94a3b8'
}
function signedMoney(value: number) {
  return value < 0 ? '-¥' + (-value / 100).toFixed(2) : '¥' + (value / 100).toFixed(2)
}

export function Bills() {
  const { colors: c } = useTheme()
  const [month, setMonth] = useState(currentMonth())
  const [page, setPage] = useState(1)
  const [tab, setTab] = useState('records')
  const [filterType, setFilterType] = useState<BillRecordType | ''>('')
  const [filterAccount, setFilterAccount] = useState('')
  const [filterCategory, setFilterCategory] = useState('')
  const [keywordInput, setKeywordInput] = useState('')
  const [keyword, setKeyword] = useState('')
  const [sortBy, setSortBy] = useState<SortField | ''>('')
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc')
  const [monthInput, setMonthInput] = useState<string>()
  const [recordDraft, setRecordDraft] = useState<RecordDraft>()
  const [accountDraft, setAccountDraft] = useState<AccountDraft>()
  const [categoryDraft, setCategoryDraft] = useState<CategoryDraft>()
  const [templateDraft, setTemplateDraft] = useState<TemplateDraft>()

  const recordParams = ['month=' + encodeURIComponent(month), 'page=' + page, 'page_size=20']
  if (filterType) recordParams.push('type=' + filterType)
  if (filterAccount) recordParams.push('account_id=' + encodeURIComponent(filterAccount))
  if (filterCategory) recordParams.push('category_id=' + encodeURIComponent(filterCategory))
  if (keyword) recordParams.push('keyword=' + encodeURIComponent(keyword))
  if (sortBy) {
    recordParams.push('sort_by=' + sortBy)
    recordParams.push('sort_order=' + sortOrder)
  }
  const recordsPath = '/bills/records?' + recordParams.join('&')
  const listKey = JSON.stringify([
    month,
    page,
    filterType,
    filterAccount,
    filterCategory,
    keyword,
    sortBy,
    sortOrder,
  ])

  const source = useData(async (api) => {
    const [records, accounts, categories, templates, summary] = await Promise.all([
      api<BillRecordListResponse>(recordsPath),
      api<BillAccountRecord[]>('/bills/accounts'),
      api<BillCategoryRecord[]>('/bills/categories'),
      api<BillTemplateRecord[]>('/bills/templates'),
      api<BillMonthSummary>('/bills/summary?month=' + encodeURIComponent(month)),
    ])
    return { records, accounts, categories, templates, summary }
  }, listKey)
  const { data, api, act, busy, reload } = source

  // 其他设备删除流水后，当前页可能超出总页数，自动回到最后一页。
  useEffect(() => {
    if (!data) return
    const last = Math.max(1, data.records.pages)
    if (page > last) setPage(last)
  }, [data, page])

  const accounts = data?.accounts ?? []
  const categories = data?.categories ?? []
  const templates = data?.templates ?? []
  const summary = data?.summary
  const filterCategories =
    filterType === '' ? categories : categories.filter((item) => item.type === filterType)

  function shiftMonth(offset: number) {
    setMonth(shiftMonthText(month, offset))
    setPage(1)
  }
  /** 如果月份或页码变化，更新后 useData 会自动重新加载；否则手动刷新。 */
  function refreshView(nextMonth = month, nextPage = page) {
    if (nextMonth !== month || nextPage !== page) {
      setMonth(nextMonth)
      setPage(nextPage)
    } else reload()
  }

  function changeFilterType(value: string) {
    setFilterType(value as BillRecordType | '')
    setPage(1)
    if (
      filterCategory &&
      !categories.some((item) => item.id === filterCategory && (value === '' || item.type === value))
    )
      setFilterCategory('')
  }
  function applyKeyword() {
    setKeyword(keywordInput.trim())
    setPage(1)
  }
  function changeSortField(value: string) {
    setSortBy(value as SortField | '')
    if (value !== '' && value !== sortBy) setSortOrder('asc')
    setPage(1)
  }

  function newRecordDraft(): RecordDraft {
    return {
      id: '',
      type: 'expense',
      account_id: accounts[0]?.id ?? '',
      target_account_id: '',
      category_id: categories.find((item) => item.type === 'expense')?.id ?? '',
      amount: '',
      merchant: '',
      note: '',
      occurred_at: dateTimeText(new Date()),
    }
  }
  function openRecord(record?: BillRecordRecord) {
    if (!record) {
      setRecordDraft(newRecordDraft())
      return
    }
    setRecordDraft({
      id: record.id,
      type: record.type,
      account_id: record.account.id,
      target_account_id: record.target_account?.id ?? '',
      category_id: record.category?.id ?? '',
      amount: (record.amount_cent / 100).toFixed(2),
      merchant: record.merchant ?? '',
      note: record.note ?? '',
      occurred_at: dateTimeText(record.occurred_at),
    })
  }
  function changeRecordType(value: string) {
    if (!recordDraft) return
    const type = value as BillRecordType
    if (type === recordDraft.type) return
    if (type === 'transfer')
      setRecordDraft({
        ...recordDraft,
        type,
        category_id: '',
        target_account_id: accounts.find((item) => item.id !== recordDraft.account_id)?.id ?? '',
      })
    else
      setRecordDraft({
        ...recordDraft,
        type,
        target_account_id: '',
        category_id: categories.find((item) => item.type === type)?.id ?? '',
      })
  }
  function changeRecordAccount(value: string) {
    if (!recordDraft) return
    const target =
      recordDraft.target_account_id === value
        ? (accounts.find((item) => item.id !== value)?.id ?? '')
        : recordDraft.target_account_id
    setRecordDraft({ ...recordDraft, account_id: value, target_account_id: target })
  }
  function saveRecord() {
    if (!recordDraft) return
    void act(async () => {
      const draft = recordDraft
      if (!draft.account_id) throw Error('请选择账户')
      const amountCent = cents(draft.amount)
      const occurred = parseDateTime(draft.occurred_at)
      if (draft.type === 'transfer') {
        if (!draft.target_account_id) throw Error('请选择转入账户')
        if (draft.target_account_id === draft.account_id) throw Error('转入账户不能与转出账户相同')
      } else if (!draft.category_id) throw Error('请选择分类')
      const body: BillRecordPayload = {
        type: draft.type,
        account_id: draft.account_id,
        target_account_id: draft.type === 'transfer' ? draft.target_account_id : null,
        category_id: draft.type === 'transfer' ? null : draft.category_id,
        amount_cent: amountCent,
        merchant: draft.merchant.trim() || null,
        note: draft.note.trim() || null,
        occurred_at: occurred.toISOString(),
      }
      await api('/bills/records' + (draft.id ? '/' + draft.id : ''), draft.id ? 'PATCH' : 'POST', body)
      setRecordDraft(undefined)
      // 保存后跳到这笔流水所属的月份并回到第一页，避免新记录看不见。
      refreshView(monthOf(occurred), 1)
    })
  }
  function removeRecord(record: BillRecordRecord) {
    confirm('删除流水？', '将重新计算账户余额，此操作不可撤销。', () => {
      void act(async () => {
        await api('/bills/records/' + record.id, 'DELETE')
        setRecordDraft(undefined)
        const nextPage = data?.records.items.length === 1 && page > 1 ? page - 1 : page
        refreshView(month, nextPage)
      })
    })
  }

  function saveAccount() {
    if (!accountDraft) return
    void act(async () => {
      const draft = accountDraft
      if (!draft.name.trim()) throw Error('请输入账户名称')
      const initial = draft.initial.trim() ? parseSignedCents(draft.initial) : 0
      const body: BillAccountPayload = {
        name: draft.name.trim(),
        type: draft.type,
        initial_balance_cent: initial,
        note: draft.note.trim() || null,
      }
      await api(
        '/bills/accounts' + (draft.id ? '/' + draft.id : ''),
        draft.id ? 'PATCH' : 'POST',
        body,
      )
      setAccountDraft(undefined)
      refreshView()
    })
  }
  function removeAccount(account: BillAccountRecord) {
    confirm('删除账户？', '请先确认该账户没有关联流水，删除后不可撤销。', () => {
      void act(async () => {
        await api('/bills/accounts/' + account.id, 'DELETE')
        refreshView()
      })
    })
  }

  function saveCategory() {
    if (!categoryDraft) return
    void act(async () => {
      const draft = categoryDraft
      if (!draft.name.trim()) throw Error('请输入分类名称')
      const sort = Number(draft.sort_order.trim())
      if (!Number.isInteger(sort) || sort < -999 || sort > 999)
        throw Error('排序值应为 -999 到 999 的整数')
      const body: BillCategoryPayload = {
        type: draft.type,
        name: draft.name.trim(),
        color: draft.color.trim() || '#94a3b8',
        icon: draft.icon.trim() || 'folder',
        sort_order: sort,
      }
      await api(
        '/bills/categories' + (draft.id ? '/' + draft.id : ''),
        draft.id ? 'PATCH' : 'POST',
        body,
      )
      setCategoryDraft(undefined)
      refreshView()
    })
  }
  function removeCategory(category: BillCategoryRecord) {
    confirm('删除分类？', '请先确认该分类没有关联流水，删除后不可撤销。', () => {
      void act(async () => {
        await api('/bills/categories/' + category.id, 'DELETE')
        refreshView()
      })
    })
  }

  function newTemplateDraft(): TemplateDraft {
    return {
      id: '',
      title: '',
      type: 'expense',
      account_id: accounts[0]?.id ?? '',
      target_account_id: '',
      category_id: categories.find((item) => item.type === 'expense')?.id ?? '',
      amount: '',
      merchant: '',
      note: '',
      day_of_month: String(new Date().getDate()),
      is_active: true,
    }
  }
  function openTemplate(template?: BillTemplateRecord) {
    if (!template) {
      setTemplateDraft(newTemplateDraft())
      return
    }
    setTemplateDraft({
      id: template.id,
      title: template.title,
      type: template.type,
      account_id: template.account.id,
      target_account_id: template.target_account?.id ?? '',
      category_id: template.category?.id ?? '',
      amount: (template.amount_cent / 100).toFixed(2),
      merchant: template.merchant ?? '',
      note: template.note ?? '',
      day_of_month: String(template.day_of_month),
      is_active: template.is_active,
    })
  }
  function changeTemplateType(value: string) {
    if (!templateDraft) return
    const type = value as BillRecordType
    if (type === templateDraft.type) return
    if (type === 'transfer')
      setTemplateDraft({
        ...templateDraft,
        type,
        category_id: '',
        target_account_id: accounts.find((item) => item.id !== templateDraft.account_id)?.id ?? '',
      })
    else
      setTemplateDraft({
        ...templateDraft,
        type,
        target_account_id: '',
        category_id: categories.find((item) => item.type === type)?.id ?? '',
      })
  }
  function changeTemplateAccount(value: string) {
    if (!templateDraft) return
    const target =
      templateDraft.target_account_id === value
        ? (accounts.find((item) => item.id !== value)?.id ?? '')
        : templateDraft.target_account_id
    setTemplateDraft({ ...templateDraft, account_id: value, target_account_id: target })
  }
  function saveTemplate() {
    if (!templateDraft) return
    void act(async () => {
      const draft = templateDraft
      if (!draft.title.trim()) throw Error('请输入模板标题')
      if (!draft.account_id) throw Error('请选择账户')
      const amountCent = cents(draft.amount)
      if (draft.type === 'transfer') {
        if (!draft.target_account_id) throw Error('请选择转入账户')
        if (draft.target_account_id === draft.account_id) throw Error('转入账户不能与转出账户相同')
      } else if (!draft.category_id) throw Error('请选择分类')
      const day = Number(draft.day_of_month.trim())
      if (!Number.isInteger(day) || day < 1 || day > 31) throw Error('每月出账日应为 1 到 31 的整数')
      const body: BillTemplatePayload = {
        title: draft.title.trim(),
        type: draft.type,
        account_id: draft.account_id,
        target_account_id: draft.type === 'transfer' ? draft.target_account_id : null,
        category_id: draft.type === 'transfer' ? null : draft.category_id,
        amount_cent: amountCent,
        merchant: draft.merchant.trim() || null,
        note: draft.note.trim() || null,
        day_of_month: day,
        is_active: draft.is_active,
      }
      await api(
        '/bills/templates' + (draft.id ? '/' + draft.id : ''),
        draft.id ? 'PATCH' : 'POST',
        body,
      )
      setTemplateDraft(undefined)
      refreshView()
    })
  }
  function toggleTemplate(template: BillTemplateRecord) {
    void act(async () => {
      await api('/bills/templates/' + template.id, 'PATCH', { is_active: !template.is_active })
      refreshView()
    })
  }
  function removeTemplate(template: BillTemplateRecord) {
    confirm('删除固定账单模板？', template.title, () => {
      void act(async () => {
        await api('/bills/templates/' + template.id, 'DELETE')
        refreshView()
      })
    })
  }
  function generateTemplates() {
    void act(async () => {
      const result = await api<BillTemplateGenerateResult>(
        '/bills/templates/generate?month=' + encodeURIComponent(month),
        'POST',
      )
      Alert.alert(
        '固定账单已补齐',
        result.month + '：新增 ' + result.created_count + ' 条，跳过 ' + result.skipped_count + ' 条',
      )
      refreshView()
    })
  }

  function applyMonthInput() {
    const value = (monthInput ?? '').trim()
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(value)) {
      Alert.alert('月份格式不正确', '请按 YYYY-MM 填写，例如 2026-01')
      return
    }
    refreshView(value, 1)
    setMonthInput(undefined)
  }

  function ranking(
    title: string,
    items: NonNullable<typeof summary>['category_totals'],
    total: number,
  ) {
    if (!items.length) return null
    return (
      <View style={{ gap: 10 }}>
        <Label bold>{title}</Label>
        {items.map((item) => {
          const percent =
            total > 0 ? Math.min(100, Math.round((item.amount_cent / total) * 1000) / 10) : 0
          return (
            <Card key={item.category_id}>
              <View style={[s.row, { justifyContent: 'space-between' }]}>
                <View style={[s.row, { flexShrink: 1 }]}>
                  <View
                    style={{
                      width: 10,
                      height: 10,
                      borderRadius: 5,
                      backgroundColor: safeColor(item.color),
                    }}
                  />
                  <Label bold>{item.name}</Label>
                </View>
                <Label>{signedMoney(item.amount_cent)}</Label>
              </View>
              <Label>
                {item.record_count} 笔 · {percent}%
              </Label>
              <View
                style={{
                  height: 6,
                  borderRadius: 3,
                  backgroundColor: c.border,
                  overflow: 'hidden',
                  flexDirection: 'row',
                }}
              >
                <View style={{ flex: percent, backgroundColor: safeColor(item.color) }} />
                <View style={{ flex: Math.max(0, 100 - percent) }} />
              </View>
            </Card>
          )
        })}
      </View>
    )
  }

  const filterCount =
    (filterType ? 1 : 0) +
    (filterAccount ? 1 : 0) +
    (filterCategory ? 1 : 0) +
    (sortBy ? 1 : 0)

  return (
    <Page source={source}>
      {tab === 'records' ? (
        <SearchFilterRow
          filter={{
            count: filterCount,
            children: (
              <>
                <Label bold>类型</Label>
                <Choices
                  items={[['', '全部'], ...recordTypes]}
                  value={filterType}
                  onChange={changeFilterType}
                />
                <Label bold>账户</Label>
                <Choices
                  items={[['', '全部账户'], ...accounts.map((item) => [item.id, item.name])]}
                  value={filterAccount}
                  onChange={(value) => {
                    setFilterAccount(value)
                    setPage(1)
                  }}
                />
                <Label bold>分类</Label>
                <Choices
                  items={[
                    ['', '全部分类'],
                    ...filterCategories.map((item) => [item.id, item.name]),
                  ]}
                  value={filterCategory}
                  onChange={(value) => {
                    setFilterCategory(value)
                    setPage(1)
                  }}
                />
                <Label bold>排序</Label>
                <Choices items={sortFields} value={sortBy} onChange={changeSortField} />
                {!!sortBy && (
                  <Choices
                    items={sortOrders}
                    value={sortOrder}
                    onChange={(value) => {
                      setSortOrder(value as 'asc' | 'desc')
                      setPage(1)
                    }}
                  />
                )}
              </>
            ),
          }}
        >
          <SearchInput
              placeholder="搜索商户或备注，回车确认"
              value={keywordInput}
              onChangeText={(value) => {
                setKeywordInput(value)
                if (!value && keyword) {
                  setKeyword('')
                  setPage(1)
                }
              }}
            
            onSubmit={applyKeyword}
          />
        </SearchFilterRow>
      ) : null}
      <View style={[s.row, { justifyContent: 'space-between' }]}>
        <View style={{ flex: 1 }}>
          <Button plain label="上个月" onPress={() => shiftMonth(-1)} />
        </View>
        <Label bold>{month}</Label>
        <View style={{ flex: 1 }}>
          <Button plain label="下个月" onPress={() => shiftMonth(1)} />
        </View>
      </View>
      <View style={s.row}>
        <View style={{ flex: 1 }}>
          <Button plain label="选择月份" onPress={() => setMonthInput(month)} />
        </View>
        {month !== currentMonth() && (
          <View style={{ flex: 1 }}>
            <Button
              plain
              label="回到本月"
              onPress={() => {
                setMonth(currentMonth())
                setPage(1)
              }}
            />
          </View>
        )}
      </View>

      {data && summary && (
        <>
          <Card>
            <Label>{month} 结余</Label>
            <Label bold>{signedMoney(summary.net_cent)}</Label>
            <Label>
              收入 {signedMoney(summary.income_cent)} · 支出 {signedMoney(summary.expense_cent)} ·{' '}
              {summary.record_count} 笔
            </Label>
            <Label>
              {accounts.length} 个账户 · {categories.length} 个分类 · {templates.length} 个模板
            </Label>
          </Card>

          <Choices
            items={[
              ['records', '流水'],
              ['summary', '汇总'],
              ['accounts', '账户'],
              ['categories', '分类'],
              ['templates', '固定账单'],
            ]}
            value={tab}
            onChange={setTab}
          />

          {tab === 'records' && (
            <>
              <Button label="记一笔" disabled={busy} onPress={() => openRecord()} />
              <Label>
                {summary.month} · 共 {data.records.total} 条记录 · 点按流水可编辑或删除
              </Label>
              {data.records.items.length === 0 && <Label>当前条件下没有账单</Label>}
              {data.records.items.map((record) => (
                <Card key={record.id} open={() => openRecord(record)}>
                  <View style={[s.row, { justifyContent: 'space-between' }]}>
                    <Label bold>
                      {recordNames[record.type]} ·{' '}
                      {record.type === 'expense'
                        ? '-'
                        : record.type === 'income'
                          ? '+'
                          : ''}
                      {money(record.amount_cent)}
                    </Label>
                    <Label>{dateTimeText(record.occurred_at)}</Label>
                  </View>
                  <Label>
                    {record.account.name}
                    {record.target_account ? ' → ' + record.target_account.name : ''}
                    {' · '}
                    {record.category?.name ?? '转账'}
                  </Label>
                  {(!!record.merchant || !!record.note || !!record.template_title) && (
                    <Label>
                      {[
                        record.merchant,
                        record.note,
                        record.template_title ? '固定模板：' + record.template_title : '',
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </Label>
                  )}
                </Card>
              ))}
              <Pager page={page} total={data.records.pages} set={setPage} />
            </>
          )}

          {tab === 'summary' && (
            <>
              <Card>
                <Label bold>月度汇总 · {summary.month}</Label>
                <Label>本月收入：{signedMoney(summary.income_cent)}</Label>
                <Label>本月支出：{signedMoney(summary.expense_cent)}</Label>
                <Label>本月结余：{signedMoney(summary.net_cent)}</Label>
                <Label>本月笔数：{summary.record_count}</Label>
              </Card>
              <Label bold>分类排行</Label>
              {summary.category_totals.length === 0 && <Label>本月还没有分类汇总</Label>}
              {ranking(
                '支出分类',
                summary.category_totals.filter((item) => item.type === 'expense'),
                summary.expense_cent,
              )}
              {ranking(
                '收入分类',
                summary.category_totals.filter((item) => item.type === 'income'),
                summary.income_cent,
              )}
              {summary.daily_totals.length > 0 && (
                <Card>
                  <Label bold>每日汇总</Label>
                  {summary.daily_totals.map((item) => (
                    <Label key={item.date}>
                      {item.date.slice(5)} · 收入 {signedMoney(item.income_cent)} · 支出{' '}
                      {signedMoney(item.expense_cent)}
                    </Label>
                  ))}
                </Card>
              )}
            </>
          )}

          {tab === 'accounts' && (
            <>
              <Button
                label="新建账户"
                disabled={busy}
                onPress={() =>
                  setAccountDraft({ id: '', name: '', type: 'cash', initial: '0', note: '' })
                }
              />
              {accounts.length === 0 && <Label>暂无账户</Label>}
              {accounts.map((account) => (
                <Card key={account.id}>
                  <View style={[s.row, { justifyContent: 'space-between' }]}>
                    <Label bold>{account.name}</Label>
                    <Label bold>{signedMoney(account.current_balance_cent)}</Label>
                  </View>
                  <Label>
                    {accountNames[account.type]} · 初始余额 {signedMoney(account.initial_balance_cent)}
                  </Label>
                  {!!account.note && <Label>{account.note}</Label>}
                  <View style={s.row}>
                    <View style={{ flex: 1 }}>
                      <Button
                        plain
                        label="编辑"
                        disabled={busy}
                        onPress={() =>
                          setAccountDraft({
                            id: account.id,
                            name: account.name,
                            type: account.type,
                            initial: (account.initial_balance_cent / 100).toFixed(2),
                            note: account.note ?? '',
                          })
                        }
                      />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Button
                        plain
                        label="删除"
                        disabled={busy}
                        onPress={() => removeAccount(account)}
                      />
                    </View>
                  </View>
                </Card>
              ))}
            </>
          )}

          {tab === 'categories' && (
            <>
              <Button
                label="新建分类"
                disabled={busy}
                onPress={() =>
                  setCategoryDraft({
                    id: '',
                    type: 'expense',
                    name: '',
                    color: '#94a3b8',
                    icon: 'folder',
                    sort_order: '0',
                  })
                }
              />
              {categories.length === 0 && <Label>暂无分类</Label>}
              {categories.map((category) => (
                <Card key={category.id}>
                  <View style={[s.row, { justifyContent: 'space-between' }]}>
                    <View style={[s.row, { flexShrink: 1 }]}>
                      <View
                        style={{
                          width: 12,
                          height: 12,
                          borderRadius: 6,
                          backgroundColor: safeColor(category.color),
                        }}
                      />
                      <Label bold>{category.name}</Label>
                    </View>
                    <Label>{category.type === 'expense' ? '支出' : '收入'}</Label>
                  </View>
                  <Label>
                    排序 {category.sort_order} · 图标 {category.icon} · 颜色 {category.color}
                  </Label>
                  <View style={s.row}>
                    <View style={{ flex: 1 }}>
                      <Button
                        plain
                        label="编辑"
                        disabled={busy}
                        onPress={() =>
                          setCategoryDraft({
                            id: category.id,
                            type: category.type,
                            name: category.name,
                            color: category.color,
                            icon: category.icon,
                            sort_order: String(category.sort_order),
                          })
                        }
                      />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Button
                        plain
                        label="删除"
                        disabled={busy}
                        onPress={() => removeCategory(category)}
                      />
                    </View>
                  </View>
                </Card>
              ))}
            </>
          )}

          {tab === 'templates' && (
            <>
              <Button label="补齐当月固定账单" disabled={busy} onPress={generateTemplates} />
              <Button
                label="新建固定账单"
                disabled={busy}
                plain
                onPress={() => openTemplate()}
              />
              {templates.length === 0 && <Label>暂无固定账单模板</Label>}
              {templates.map((template) => (
                <Card key={template.id}>
                  <View style={[s.row, { justifyContent: 'space-between' }]}>
                    <Label bold>{template.title}</Label>
                    <Label bold>{signedMoney(template.amount_cent)}</Label>
                  </View>
                  <Label>
                    {recordNames[template.type]} · 每月 {template.day_of_month} 号 ·{' '}
                    {template.is_active ? '启用中' : '已停用'}
                  </Label>
                  <Label>
                    {template.type === 'transfer'
                      ? template.account.name +
                        ' → ' +
                        (template.target_account?.name ?? '未设置转入账户')
                      : template.account.name + ' · ' + (template.category?.name ?? '未设置分类')}
                  </Label>
                  {!!template.merchant && <Label>商户：{template.merchant}</Label>}
                  {!!template.note && <Label>备注：{template.note}</Label>}
                  <View style={s.row}>
                    <View style={{ flex: 1 }}>
                      <Button
                        plain
                        label="编辑"
                        disabled={busy}
                        onPress={() => openTemplate(template)}
                      />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Button
                        plain
                        label={template.is_active ? '停用' : '启用'}
                        disabled={busy}
                        onPress={() => toggleTemplate(template)}
                      />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Button
                        plain
                        label="删除"
                        disabled={busy}
                        onPress={() => removeTemplate(template)}
                      />
                    </View>
                  </View>
                </Card>
              ))}
            </>
          )}
        </>
      )}

      {monthInput !== undefined && (
        <Sheet
          title="选择月份"
          busy={busy}
          action={{ label: '查看', onPress: applyMonthInput, disabled: busy }}
          close={() => setMonthInput(undefined)}
        >
          <Label>按 YYYY-MM 填写要查看的月份</Label>
          <Field
            placeholder="例如 2026-01"
            value={monthInput}
            onChangeText={setMonthInput}
            keyboardType="numbers-and-punctuation"
          />
          <View style={s.row}>
            <View style={{ flex: 1 }}>
              <Button
                plain
                label="上个月"
                onPress={() => setMonthInput(shiftMonthText(monthInput || month, -1))}
              />
            </View>
            <View style={{ flex: 1 }}>
              <Button
                plain
                label="下个月"
                onPress={() => setMonthInput(shiftMonthText(monthInput || month, 1))}
              />
            </View>
          </View>
        </Sheet>
      )}

      {recordDraft && (
        <Sheet
          title={recordDraft.id ? '编辑流水' : '记一笔'}
          busy={busy}
          action={{
            label: busy ? '保存中…' : '保存',
            onPress: saveRecord,
            disabled: busy,
          }}
          close={() => setRecordDraft(undefined)}
        >
          <Label bold>类型</Label>
          <Choices items={recordTypes} value={recordDraft.type} onChange={changeRecordType} />
          <Label>金额（元）</Label>
          <Field
            keyboardType="decimal-pad"
            placeholder="例如 12.50"
            value={recordDraft.amount}
            onChangeText={(amount) => setRecordDraft({ ...recordDraft, amount })}
          />
          <Label>账户</Label>
          {accounts.length > 0 ? (
            <Choices
              items={accounts.map((item) => [item.id, item.name])}
              value={recordDraft.account_id}
              onChange={changeRecordAccount}
            />
          ) : (
            <Label>请先到“账户”页创建账户</Label>
          )}
          {recordDraft.type === 'transfer' ? (
            <>
              <Label>转入账户</Label>
              {accounts.some((item) => item.id !== recordDraft.account_id) ? (
                <Choices
                  items={accounts
                    .filter((item) => item.id !== recordDraft.account_id)
                    .map((item) => [item.id, item.name])}
                  value={recordDraft.target_account_id}
                  onChange={(target_account_id) =>
                    setRecordDraft({ ...recordDraft, target_account_id })
                  }
                />
              ) : (
                <Label>请先创建另一个账户</Label>
              )}
            </>
          ) : (
            <>
              <Label>分类</Label>
              {categories.some((item) => item.type === recordDraft.type) ? (
                <Choices
                  items={categories
                    .filter((item) => item.type === recordDraft.type)
                    .map((item) => [item.id, item.name])}
                  value={recordDraft.category_id}
                  onChange={(category_id) => setRecordDraft({ ...recordDraft, category_id })}
                />
              ) : (
                <Label>请先到“分类”页创建{recordNames[recordDraft.type]}分类</Label>
              )}
            </>
          )}
          <Label>商户</Label>
          <Field
            placeholder="可选，如超市、咖啡店"
            maxLength={120}
            value={recordDraft.merchant}
            onChangeText={(merchant) => setRecordDraft({ ...recordDraft, merchant })}
          />
          <Label>备注</Label>
          <Field
            placeholder="可选备注"
            multiline
            value={recordDraft.note}
            onChangeText={(note) => setRecordDraft({ ...recordDraft, note })}
          />
          <Label>记账时间（本地时间）</Label>
          <Field
            placeholder="2026-01-31 12:30"
            value={recordDraft.occurred_at}
            onChangeText={(occurred_at) => setRecordDraft({ ...recordDraft, occurred_at })}
          />
          <Button
            plain
            label="设为现在"
            onPress={() =>
              setRecordDraft({ ...recordDraft, occurred_at: dateTimeText(new Date()) })
            }
          />
          {!!recordDraft.id && (
            <Button
              plain
              label="删除流水"
              disabled={busy}
              onPress={() => {
                const current = data?.records.items.find((item) => item.id === recordDraft.id)
                if (current) removeRecord(current)
                else {
                  confirm('删除流水？', '将重新计算账户余额，此操作不可撤销。', () => {
                    void act(async () => {
                      await api('/bills/records/' + recordDraft.id, 'DELETE')
                      setRecordDraft(undefined)
                      refreshView()
                    })
                  })
                }
              }}
            />
          )}
        </Sheet>
      )}

      {accountDraft && (
        <Sheet
          title={accountDraft.id ? '编辑账户' : '新建账户'}
          busy={busy}
          action={{
            label: busy ? '保存中…' : '保存',
            onPress: saveAccount,
            disabled: busy,
          }}
          close={() => setAccountDraft(undefined)}
        >
          <Label>账户名称</Label>
          <Field
            placeholder="例如：工商银行储蓄卡"
            maxLength={60}
            value={accountDraft.name}
            onChangeText={(name) => setAccountDraft({ ...accountDraft, name })}
          />
          <Label>账户类型</Label>
          <Choices
            items={accountTypes}
            value={accountDraft.type}
            onChange={(value) =>
              setAccountDraft({ ...accountDraft, type: value as BillAccountType })
            }
          />
          <Label>期初余额（元，可为负数）</Label>
          <Field
            placeholder="0"
            value={accountDraft.initial}
            onChangeText={(initial) => setAccountDraft({ ...accountDraft, initial })}
          />
          <Label>备注</Label>
          <Field
            placeholder="可选备注"
            multiline
            maxLength={300}
            value={accountDraft.note}
            onChangeText={(note) => setAccountDraft({ ...accountDraft, note })}
          />
        </Sheet>
      )}

      {categoryDraft && (
        <Sheet
          title={categoryDraft.id ? '编辑分类' : '新建分类'}
          busy={busy}
          action={{
            label: busy ? '保存中…' : '保存',
            onPress: saveCategory,
            disabled: busy,
          }}
          close={() => setCategoryDraft(undefined)}
        >
          <Label>分类类型</Label>
          <Choices
            items={categoryTypes}
            value={categoryDraft.type}
            onChange={(value) =>
              setCategoryDraft({ ...categoryDraft, type: value as BillCategoryType })
            }
          />
          <Label>分类名称</Label>
          <Field
            placeholder="例如：餐饮"
            maxLength={40}
            value={categoryDraft.name}
            onChangeText={(name) => setCategoryDraft({ ...categoryDraft, name })}
          />
          <Label>颜色（十六进制或 rgb/hsl）</Label>
          <Field
            placeholder="#94a3b8"
            maxLength={20}
            value={categoryDraft.color}
            onChangeText={(color) => setCategoryDraft({ ...categoryDraft, color })}
          />
          <View style={s.row}>
            <View
              style={{
                width: 28,
                height: 28,
                borderRadius: 14,
                borderWidth: 1,
                borderColor: c.border,
                backgroundColor: safeColor(categoryDraft.color),
              }}
            />
            <Label>颜色预览</Label>
          </View>
          <Label>图标标识</Label>
          <Field
            placeholder="folder"
            maxLength={40}
            value={categoryDraft.icon}
            onChangeText={(icon) => setCategoryDraft({ ...categoryDraft, icon })}
          />
          <Label>排序（越小越靠前，-999 到 999）</Label>
          <Field
            placeholder="0"
            value={categoryDraft.sort_order}
            onChangeText={(sort_order) => setCategoryDraft({ ...categoryDraft, sort_order })}
          />
        </Sheet>
      )}

      {templateDraft && (
        <Sheet
          title={templateDraft.id ? '编辑固定账单' : '新建固定账单'}
          busy={busy}
          action={{
            label: busy ? '保存中…' : '保存',
            onPress: saveTemplate,
            disabled: busy,
          }}
          close={() => setTemplateDraft(undefined)}
        >
          <Label>模板标题</Label>
          <Field
            placeholder="例如：房租、工资、信用卡还款"
            maxLength={80}
            value={templateDraft.title}
            onChangeText={(title) => setTemplateDraft({ ...templateDraft, title })}
          />
          <Label bold>类型</Label>
          <Choices
            items={recordTypes}
            value={templateDraft.type}
            onChange={changeTemplateType}
          />
          <Label>金额（元）</Label>
          <Field
            keyboardType="decimal-pad"
            placeholder="例如 1800.00"
            value={templateDraft.amount}
            onChangeText={(amount) => setTemplateDraft({ ...templateDraft, amount })}
          />
          <Label>账户</Label>
          {accounts.length > 0 ? (
            <Choices
              items={accounts.map((item) => [item.id, item.name])}
              value={templateDraft.account_id}
              onChange={changeTemplateAccount}
            />
          ) : (
            <Label>请先到“账户”页创建账户</Label>
          )}
          {templateDraft.type === 'transfer' ? (
            <>
              <Label>转入账户</Label>
              {accounts.some((item) => item.id !== templateDraft.account_id) ? (
                <Choices
                  items={accounts
                    .filter((item) => item.id !== templateDraft.account_id)
                    .map((item) => [item.id, item.name])}
                  value={templateDraft.target_account_id}
                  onChange={(target_account_id) =>
                    setTemplateDraft({ ...templateDraft, target_account_id })
                  }
                />
              ) : (
                <Label>请先创建另一个账户</Label>
              )}
            </>
          ) : (
            <>
              <Label>分类</Label>
              {categories.some((item) => item.type === templateDraft.type) ? (
                <Choices
                  items={categories
                    .filter((item) => item.type === templateDraft.type)
                    .map((item) => [item.id, item.name])}
                  value={templateDraft.category_id}
                  onChange={(category_id) =>
                    setTemplateDraft({ ...templateDraft, category_id })
                  }
                />
              ) : (
                <Label>请先到“分类”页创建{recordNames[templateDraft.type]}分类</Label>
              )}
            </>
          )}
          <Label>每月出账日（1 到 31）</Label>
          <Field
            keyboardType="number-pad"
            placeholder="1"
            value={templateDraft.day_of_month}
            onChangeText={(day_of_month) =>
              setTemplateDraft({ ...templateDraft, day_of_month })
            }
          />
          <Label>商户</Label>
          <Field
            placeholder="可选，如房东、公司、平台名"
            maxLength={120}
            value={templateDraft.merchant}
            onChangeText={(merchant) => setTemplateDraft({ ...templateDraft, merchant })}
          />
          <Label>备注</Label>
          <Field
            placeholder="可选备注"
            multiline
            value={templateDraft.note}
            onChangeText={(note) => setTemplateDraft({ ...templateDraft, note })}
          />
          <Label>启用状态</Label>
          <Choices
            items={[
              ['1', '启用'],
              ['0', '停用'],
            ]}
            value={templateDraft.is_active ? '1' : '0'}
            onChange={(value) =>
              setTemplateDraft({ ...templateDraft, is_active: value === '1' })
            }
          />
        </Sheet>
      )}
    </Page>
  )
}
