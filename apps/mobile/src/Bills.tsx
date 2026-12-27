import React, { useState } from 'react'
import { Button, Field } from './ui'
import { Choices, Card, Page, Pager, Sheet, Label, useData, confirm } from './parts'
import { cents } from './features'
import type {
  BillAccountRecord,
  BillCategoryRecord,
  BillRecordListResponse,
  BillRecordRecord,
  BillMonthSummary,
  BillRecordPayload,
} from '../../../packages/modules/账单/src/types'
const names = { income: '收入', expense: '支出', transfer: '转账' }
export const money = (n: number) => '¥' + (n / 100).toFixed(2)
function fields(x?: BillRecordRecord) {
  return {
    type: x?.type ?? 'expense',
    amount: x ? (x.amount_cent / 100).toFixed(2) : '',
    merchant: x?.merchant ?? '',
    note: x?.note ?? '',
    account: x?.account.id ?? '',
    target: x?.target_account?.id ?? '',
    category: x?.category?.id ?? '',
    id: x?.id,
    date: x?.occurred_at ?? new Date().toISOString(),
  }
}
export function Bills() {
  const [page, setPage] = useState(1)
  const [month, select] = useState(new Date())
  const key = month.getFullYear() + '-' + String(month.getMonth() + 1).padStart(2, '0')
  const [d, set] = useState<ReturnType<typeof fields>>()
  const [adding, add] = useState(''),
    [name, setName] = useState('')
  const source = useData(
    async (api) => {
      const [records, accounts, categories, summary] = await Promise.all([
        api<BillRecordListResponse>('/bills/records?month=' + key + '&page=' + page),
        api<BillAccountRecord[]>('/bills/accounts'),
        api<BillCategoryRecord[]>('/bills/categories'),
        api<BillMonthSummary>('/bills/summary?month=' + key),
      ])
      return { records, accounts, categories, summary }
    },
    key + ':' + page,
  )
  const { data, api, act, busy, reload } = source
  function move(n: number) {
    select(new Date(month.getFullYear(), month.getMonth() + n, 1))
    setPage(1)
  }
  function close() {
    set(undefined)
    reload()
  }
  const accounts = data?.accounts.map((a) => [a.id, a.name]) ?? []
  return (
    <Page source={source}>
      <Choices
        items={[
          ['-1', '上个月'],
          ['0', key],
          ['1', '下个月'],
        ]}
        value="0"
        onChange={(v) => move(Number(v))}
      />
      {data && (
        <>
          <Card>
            <Label>本月结余</Label>
            <Label bold>{money(data.summary.net_cent)}</Label>
            <Label>
              收入 {money(data.summary.income_cent)}　支出 {money(data.summary.expense_cent)}
            </Label>
          </Card>
          <Button
            label="记一笔"
            onPress={() => set({ ...fields(), account: accounts[0]?.[0] ?? '' })}
          />
          <Choices
            items={[
              ['账户', '新建账户'],
              ['expense', '支出分类'],
              ['income', '收入分类'],
            ]}
            value=""
            onChange={(v) => {
              setName('')
              add(v)
            }}
          />
          {data.records.items.map((r) => (
            <Card key={r.id} open={() => set(fields(r))}>
              <Label bold>
                {names[r.type]}　{money(r.amount_cent)}
              </Label>
              <Label>
                {[r.account.name, r.target_account?.name, r.category?.name, r.merchant, r.note]
                  .filter(Boolean)
                  .join(' · ')}
              </Label>
              <Label>{new Date(r.occurred_at).toLocaleString()}</Label>
            </Card>
          ))}
          {!data.records.items.length && <Label>这个月暂无流水</Label>}
          <Pager page={page} set={setPage} total={data.records.pages} />
        </>
      )}
      {!!adding && (
        <Sheet
          title={
            '新建' + (adding === '账户' ? adding : adding === 'income' ? '收入分类' : '支出分类')
          }
          close={() => add('')}
          busy={busy}
        >
          <Field placeholder="名称" value={name} onChangeText={setName} />
          <Button
            disabled={busy || !name.trim()}
            label="创建"
            onPress={() =>
              void act(async () => {
                if (adding === '账户')
                  await api('/bills/accounts', 'POST', {
                    name: name.trim(),
                    type: 'other',
                    initial_balance_cent: 0,
                  })
                else
                  await api('/bills/categories', 'POST', {
                    name: name.trim(),
                    type: adding,
                    color: '#12664f',
                    icon: 'wallet',
                    sort_order: 0,
                  })
                add('')
                reload()
              })
            }
          />
        </Sheet>
      )}
      {d && (
        <Sheet title={d.id ? '修改流水' : '记一笔'} busy={busy} close={() => set(undefined)}>
          <Choices
            items={Object.entries(names)}
            value={d.type}
            onChange={(v) =>
              set({ ...d, type: v as BillRecordRecord['type'], category: '', target: '' })
            }
          />
          <Field
            keyboardType="decimal-pad"
            placeholder="金额（元）"
            value={d.amount}
            onChangeText={(amount) => set({ ...d, amount })}
          />
          <Label>账户</Label>
          <Choices
            items={accounts}
            value={d.account}
            onChange={(account) => set({ ...d, account })}
          />
          <Label>{d.type === 'transfer' ? '转入账户' : '分类'}</Label>
          <Choices
            items={
              d.type === 'transfer'
                ? accounts.filter(([id]) => id !== d.account)
                : (data?.categories.filter((c) => c.type === d.type).map((c) => [c.id, c.name]) ??
                  [])
            }
            value={d.type === 'transfer' ? d.target : d.category}
            onChange={(v) =>
              set(d.type === 'transfer' ? { ...d, target: v } : { ...d, category: v })
            }
          />
          <Field
            placeholder="商户"
            value={d.merchant}
            onChangeText={(merchant) => set({ ...d, merchant })}
          />
          <Field placeholder="备注" value={d.note} onChangeText={(note) => set({ ...d, note })} />
          <Label>{new Date(d.date).toLocaleString()}</Label>
          <Button
            label="保存"
            disabled={busy}
            onPress={() =>
              void act(async () => {
                if (
                  !d.account ||
                  (d.type === 'transfer' ? !d.target || d.target === d.account : !d.category)
                )
                  throw Error('请选择账户和分类，转账需选择不同账户')
                const body: BillRecordPayload = {
                  type: d.type,
                  account_id: d.account,
                  amount_cent: cents(d.amount),
                  target_account_id: d.target || null,
                  category_id: d.category || null,
                  merchant: d.merchant || null,
                  note: d.note || null,
                  occurred_at: d.date,
                }
                await api(
                  '/bills/records' + (d.id ? '/' + d.id : ''),
                  d.id ? 'PATCH' : 'POST',
                  body,
                )
                if (!d.id) {
                  select(new Date(d.date))
                  setPage(1)
                }
                close()
              })
            }
          />
          {d.id && (
            <Button
              plain
              label="删除流水"
              disabled={busy}
              onPress={() =>
                confirm(
                  '删除流水？',
                  '将重新计算账户余额，此操作不可撤销。',
                  () =>
                    void act(async () => {
                      await api('/bills/records/' + d.id, 'DELETE')
                      setPage(1)
                      close()
                    }),
                )
              }
            />
          )}
        </Sheet>
      )}
    </Page>
  )
}
