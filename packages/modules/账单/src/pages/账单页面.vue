<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import {
  ElButton,
  ElDatePicker,
  ElForm,
  ElFormItem,
  ElIcon,
  ElInput,
  ElInputNumber,
  ElMessage,
  ElOption,
  ElPagination,
  ElPopconfirm,
  ElProgress,
  ElSelect,
  ElSkeleton,
  ElSwitch,
} from 'element-plus'
import { ArrowLeft, ArrowRight, Delete, Plus } from '@element-plus/icons-vue'
import { 获取API错误消息 } from '@feathernest/api'
import {
  BaseDialog,
  PencilEditIcon,
  SegmentedSwitch,
  SortDirectionIcon,
  使用路由搜索同步,
} from '@feathernest/ui'
import '@feathernest/ui/styles/manager.css'
import {
  创建账单账户,
  创建账单分类,
  创建账单记录,
  创建账单模板,
  删除账单账户,
  删除账单分类,
  删除账单记录,
  删除账单模板,
  获取账单账户,
  获取账单分类,
  获取账单记录,
  获取账单汇总,
  获取账单模板,
  生成账单模板,
  更新账单账户,
  更新账单分类,
  更新账单记录,
  更新账单模板,
} from '../api'
import {
  解析账单分类图标,
  账单分类图标选项,
  是预设账单分类图标,
} from '../category-icons'
import type {
  BillAccountPayload,
  BillAccountRecord,
  BillAccountType,
  BillCategoryPayload,
  BillCategoryRecord,
  BillCategoryType,
  BillMonthSummary,
  BillRecordPayload,
  BillRecordRecord,
  BillRecordType,
  BillTemplatePayload,
  BillTemplateRecord,
} from '../types'

const props = withDefaults(
  defineProps<{
    showBack?: boolean
    backTo?: string
  }>(),
  {
    showBack: false,
    backTo: '/',
  },
)

interface BillRecordFormState {
  type: BillRecordType
  account_id: string
  target_account_id: string
  category_id: string
  amount_yuan: number | null
  merchant: string
  note: string
  occurred_at: Date | null
}

interface BillAccountFormState {
  name: string
  type: BillAccountType
  initial_balance_yuan: number | null
  note: string
}

interface BillCategoryFormState {
  type: BillCategoryType
  name: string
  color: string
  icon: string
  sort_order: number
}

interface BillTemplateFormState {
  title: string
  type: BillRecordType
  account_id: string
  target_account_id: string
  category_id: string
  amount_yuan: number | null
  merchant: string
  note: string
  day_of_month: number
  is_active: boolean
}

const pageLoading = ref(true)
const tableLoading = ref(false)
const recordSaving = ref(false)
const accountSaving = ref(false)
const categorySaving = ref(false)
const templateSaving = ref(false)
const templateGenerating = ref(false)

const month = ref(getCurrentMonthValue())
const accounts = ref<BillAccountRecord[]>([])
const categories = ref<BillCategoryRecord[]>([])
const templates = ref<BillTemplateRecord[]>([])
const records = ref<BillRecordRecord[]>([])
const summary = ref<BillMonthSummary>(createEmptySummary(month.value))
const recordGridColumns =
  'minmax(145px, 1fr) 84px 110px minmax(130px, 1fr) 110px minmax(170px, 1.3fr) 64px'
const pagination = ref({
  page: 1,
  pageSize: 20,
  total: 0,
  pages: 0,
})
const filters = ref({
  type: '' as BillRecordType | '',
  account_id: '',
  category_id: '',
  keyword: '',
})
type BillRecordSortField =
  'occurred_at' | 'type' | 'amount_cent' | 'account' | 'category' | 'merchant'
const 记录排序字段 = ref<BillRecordSortField | ''>('')
const 记录排序方向 = ref<'asc' | 'desc'>('desc')
const 路由搜索词 = computed({
  get: () => filters.value.keyword,
  set: (value: string) => {
    filters.value.keyword = value
  },
})
使用路由搜索同步(路由搜索词)

const showRecordDialog = ref(false)
const showAccountDialog = ref(false)
const showCategoryDialog = ref(false)
const showTemplateDialog = ref(false)
const editingRecordId = ref('')
const editingAccountId = ref('')
const editingCategoryId = ref('')
const editingTemplateId = ref('')
const recordAmountInputRef = ref<InstanceType<typeof ElInputNumber> | null>(null)
const accountNameInputRef = ref<InstanceType<typeof ElInput> | null>(null)
const categoryNameInputRef = ref<InstanceType<typeof ElInput> | null>(null)
const templateAmountInputRef = ref<InstanceType<typeof ElInputNumber> | null>(null)

const recordForm = ref<BillRecordFormState>(createEmptyRecordForm())
const accountForm = ref<BillAccountFormState>(createEmptyAccountForm())
const categoryForm = ref<BillCategoryFormState>(createEmptyCategoryForm())
const templateForm = ref<BillTemplateFormState>(createEmptyTemplateForm())

function focusRecordAmountInput() {
  void nextTick(() => {
    recordAmountInputRef.value?.focus()
  })
}

function focusAccountNameInput() {
  void nextTick(() => {
    accountNameInputRef.value?.focus()
    accountNameInputRef.value?.input?.focus()
  })
}

function focusCategoryNameInput() {
  void nextTick(() => {
    categoryNameInputRef.value?.focus()
    categoryNameInputRef.value?.input?.focus()
  })
}

function focusTemplateAmountInput() {
  void nextTick(() => {
    templateAmountInputRef.value?.focus()
  })
}

const accountTypeLabelMap: Record<BillAccountType, string> = {
  cash: '现金',
  debit_card: '借记卡',
  credit_card: '信用卡',
  wechat: '微信',
  alipay: '支付宝',
  other: '其他',
}

const recordTypeLabelMap: Record<BillRecordType, string> = {
  expense: '支出',
  income: '收入',
  transfer: '转账',
}

const accountTypeOptions: Array<{ label: string; value: BillAccountType }> = [
  { label: '现金', value: 'cash' },
  { label: '借记卡', value: 'debit_card' },
  { label: '信用卡', value: 'credit_card' },
  { label: '微信', value: 'wechat' },
  { label: '支付宝', value: 'alipay' },
  { label: '其他', value: 'other' },
]

const recordTypeOptions: Array<{ label: string; value: BillRecordType }> = [
  { label: '支出', value: 'expense' },
  { label: '收入', value: 'income' },
  { label: '转账', value: 'transfer' },
]

const categoryTypeOptions: Array<{ label: string; value: BillCategoryType }> = [
  { label: '支出', value: 'expense' },
  { label: '收入', value: 'income' },
]

const expenseCategories = computed(() => categories.value.filter((item) => item.type === 'expense'))
const incomeCategories = computed(() => categories.value.filter((item) => item.type === 'income'))

const availableRecordCategories = computed(() => {
  if (recordForm.value.type === 'income') {
    return incomeCategories.value
  }
  if (recordForm.value.type === 'expense') {
    return expenseCategories.value
  }
  return []
})

const availableTemplateCategories = computed(() => {
  if (templateForm.value.type === 'income') {
    return incomeCategories.value
  }
  if (templateForm.value.type === 'expense') {
    return expenseCategories.value
  }
  return []
})

const filteredCategoryOptions = computed(() => {
  if (filters.value.type === 'income') {
    return incomeCategories.value
  }
  if (filters.value.type === 'expense') {
    return expenseCategories.value
  }
  return categories.value
})

const incomeCategoryTotals = computed(() =>
  summary.value.category_totals.filter((item) => item.type === 'income'),
)
const expenseCategoryTotals = computed(() =>
  summary.value.category_totals.filter((item) => item.type === 'expense'),
)

const summaryCards = computed(() => [
  {
    key: 'income',
    title: '本月收入',
    value: formatCurrency(summary.value.income_cent),
    description: `${summary.value.month} 已入账收入`,
  },
  {
    key: 'expense',
    title: '本月支出',
    value: formatCurrency(summary.value.expense_cent),
    description: `${summary.value.month} 已记支出`,
  },
  {
    key: 'net',
    title: '本月结余',
    value: formatCurrency(summary.value.net_cent),
    description: '收入减去支出后的净额',
  },
  {
    key: 'records',
    title: '本月笔数',
    value: `${summary.value.record_count}`,
    description: '包含收入、支出和转账',
  },
])

watch(
  () => recordForm.value.type,
  (value) => {
    recordForm.value.amount_yuan = normalizeAmountByType(value, recordForm.value.amount_yuan)
    if (value === 'transfer') {
      recordForm.value.category_id = ''
      if (!recordForm.value.target_account_id && accounts.value.length > 1) {
        const nextAccount = accounts.value.find((item) => item.id !== recordForm.value.account_id)
        recordForm.value.target_account_id = nextAccount?.id ?? ''
      }
      return
    }

    recordForm.value.target_account_id = ''
    if (!availableRecordCategories.value.some((item) => item.id === recordForm.value.category_id)) {
      recordForm.value.category_id = availableRecordCategories.value[0]?.id ?? ''
    }
  },
)

watch(
  () => recordForm.value.amount_yuan,
  (value) => {
    syncFormTypeByAmount('record', value)
  },
)

watch(
  () => templateForm.value.type,
  (value) => {
    templateForm.value.amount_yuan = normalizeAmountByType(value, templateForm.value.amount_yuan)
    if (value === 'transfer') {
      templateForm.value.category_id = ''
      if (!templateForm.value.target_account_id && accounts.value.length > 1) {
        const nextAccount = accounts.value.find((item) => item.id !== templateForm.value.account_id)
        templateForm.value.target_account_id = nextAccount?.id ?? ''
      }
      return
    }

    templateForm.value.target_account_id = ''
    if (
      !availableTemplateCategories.value.some((item) => item.id === templateForm.value.category_id)
    ) {
      templateForm.value.category_id = availableTemplateCategories.value[0]?.id ?? ''
    }
  },
)

watch(
  () => templateForm.value.amount_yuan,
  (value) => {
    syncFormTypeByAmount('template', value)
  },
)

watch(
  () => filters.value.keyword,
  () => {
    void loadRecords(1)
  },
)

function createEmptySummary(monthValue: string): BillMonthSummary {
  return {
    month: monthValue,
    income_cent: 0,
    expense_cent: 0,
    net_cent: 0,
    record_count: 0,
    daily_totals: [],
    category_totals: [],
  }
}

function getCurrentMonthValue(): string {
  const now = new Date()
  const year = now.getFullYear()
  const currentMonth = String(now.getMonth() + 1).padStart(2, '0')
  return `${year}-${currentMonth}`
}

function createEmptyRecordForm(): BillRecordFormState {
  return {
    type: 'expense',
    account_id: '',
    target_account_id: '',
    category_id: '',
    amount_yuan: null,
    merchant: '',
    note: '',
    occurred_at: new Date(),
  }
}

function createEmptyAccountForm(): BillAccountFormState {
  return {
    name: '',
    type: 'cash',
    initial_balance_yuan: 0,
    note: '',
  }
}

function createEmptyCategoryForm(): BillCategoryFormState {
  return {
    type: 'expense',
    name: '',
    color: '#94a3b8',
    icon: 'folder',
    sort_order: 0,
  }
}

function createEmptyTemplateForm(): BillTemplateFormState {
  return {
    title: '',
    type: 'expense',
    account_id: '',
    target_account_id: '',
    category_id: '',
    amount_yuan: null,
    merchant: '',
    note: '',
    day_of_month: new Date().getDate(),
    is_active: true,
  }
}

function centToYuan(value: number): number {
  return Number((value / 100).toFixed(2))
}

function amountCentToFormYuan(type: BillRecordType, value: number): number {
  return normalizeAmountByType(type, centToYuan(value)) ?? 0
}

function yuanToCent(value: number | null): number {
  return Math.round((value ?? 0) * 100)
}

function normalizeAmountByType(type: BillRecordType, value: number | null): number | null {
  if (value === null) {
    return null
  }
  const normalized = Number(Math.abs(value).toFixed(2))
  if (type === 'expense') {
    return -normalized
  }
  return normalized
}

function getPreviewColor(value: string): string {
  const normalized = value.trim()
  if (!normalized) {
    return '#94a3b8'
  }
  if (typeof document === 'undefined') {
    return normalized
  }
  const preview = document.createElement('span')
  preview.style.color = ''
  preview.style.color = normalized
  return preview.style.color ? normalized : '#94a3b8'
}

/** 月度分类汇总只带分类 ID，按 ID 在当前分类列表里取图标标识。 */
function 按分类ID解析图标(categoryId: string) {
  return 解析账单分类图标(categories.value.find((item) => item.id === categoryId)?.icon)
}

function syncFormTypeByAmount(formKind: 'record' | 'template', value: number | null) {
  if (value === null || value === 0) {
    return
  }

  const targetForm = formKind === 'record' ? recordForm.value : templateForm.value
  if (targetForm.type === 'transfer') {
    if (value < 0) {
      targetForm.amount_yuan = Math.abs(value)
    }
    return
  }

  if (value < 0 && targetForm.type !== 'expense') {
    targetForm.type = 'expense'
    return
  }
  if (value > 0 && targetForm.type !== 'income') {
    targetForm.type = 'income'
  }
}

function trimToNull(value: string): string | null {
  const normalized = value.trim()
  return normalized || null
}

function formatCurrency(cents: number): string {
  const sign = cents < 0 ? '-' : ''
  return `${sign}¥${(Math.abs(cents) / 100).toFixed(2)}`
}

function formatDateTime(value: string): string {
  return new Date(value).toLocaleString('zh-CN')
}

function formatAccountType(value: BillAccountType): string {
  return accountTypeLabelMap[value]
}

function formatRecordType(value: BillRecordType): string {
  return recordTypeLabelMap[value]
}

function formatTemplateSchedule(template: BillTemplateRecord): string {
  return `每月 ${template.day_of_month} 号 · ${template.is_active ? '启用中' : '已停用'}`
}

function formatTemplateAccountLine(template: BillTemplateRecord): string {
  if (template.type === 'transfer') {
    return `${template.account.name} → ${template.target_account?.name ?? '未设置转入账户'}`
  }
  return `${template.account.name} · ${template.category?.name ?? '未设置分类'}`
}

function shiftMonth(offset: number) {
  const [yearValue, monthValue] = month.value.split('-').map(Number)
  if (!yearValue || !monthValue) {
    return
  }
  const next = new Date(yearValue, monthValue - 1 + offset, 1)
  const nextYear = next.getFullYear()
  const nextMonth = String(next.getMonth() + 1).padStart(2, '0')
  month.value = `${nextYear}-${nextMonth}`
  void reloadSummaryAndRecords(1)
}

function getCategoryRatio(itemAmount: number, totalAmount: number): number {
  if (!totalAmount) {
    return 0
  }
  return Number(((itemAmount / totalAmount) * 100).toFixed(2))
}

function buildRecordQuery(page = 1) {
  return {
    page,
    page_size: pagination.value.pageSize,
    month: month.value,
    type: filters.value.type || undefined,
    account_id: filters.value.account_id || undefined,
    category_id: filters.value.category_id || undefined,
    keyword: filters.value.keyword.trim() || undefined,
    sort_by: 记录排序字段.value || undefined,
    sort_order: 记录排序字段.value ? 记录排序方向.value : undefined,
  }
}

function 记录排序图标(field: BillRecordSortField) {
  return 记录排序字段.value === field ? 记录排序方向.value : ''
}

function 切换记录排序(field: BillRecordSortField) {
  if (记录排序字段.value !== field) {
    记录排序字段.value = field
    记录排序方向.value = 'asc'
  } else if (记录排序方向.value === 'asc') {
    记录排序方向.value = 'desc'
  } else {
    记录排序字段.value = ''
    记录排序方向.value = 'desc'
  }
  void loadRecords(1)
}

function 记录排序已启用() {
  return Boolean(记录排序字段.value)
}

function 重置记录排序() {
  if (!记录排序字段.value) {
    return
  }
  记录排序字段.value = ''
  记录排序方向.value = 'desc'
  void loadRecords(1)
}

function resetRecordFormDefaults() {
  recordForm.value = createEmptyRecordForm()
  recordForm.value.account_id = accounts.value[0]?.id ?? ''
  recordForm.value.category_id = expenseCategories.value[0]?.id ?? ''
}

function resetTemplateFormDefaults() {
  templateForm.value = createEmptyTemplateForm()
  templateForm.value.account_id = accounts.value[0]?.id ?? ''
  templateForm.value.category_id = expenseCategories.value[0]?.id ?? ''
}

function handleMonthChange() {
  void reloadSummaryAndRecords(1)
}

function handleFilterChange() {
  if (!filteredCategoryOptions.value.some((item) => item.id === filters.value.category_id)) {
    filters.value.category_id = ''
  }
  void loadRecords(1)
}

async function loadCollections() {
  const [accountData, categoryData, templateData] = await Promise.all([
    获取账单账户(),
    获取账单分类(),
    获取账单模板(),
  ])
  accounts.value = accountData
  categories.value = categoryData
  templates.value = templateData
}

async function loadSummary() {
  summary.value = await 获取账单汇总(month.value)
}

async function loadRecords(page = 1) {
  tableLoading.value = true
  try {
    const data = await 获取账单记录(buildRecordQuery(page))
    records.value = data.items
    pagination.value = {
      page: data.page,
      pageSize: data.page_size,
      total: data.total,
      pages: data.pages,
    }
  } finally {
    tableLoading.value = false
  }
}

async function reloadSummaryAndRecords(page = pagination.value.page) {
  await Promise.all([loadSummary(), loadRecords(page)])
}

async function reloadAll(page = pagination.value.page) {
  await Promise.all([loadCollections(), loadSummary(), loadRecords(page)])
}

function openCreateRecordDialog() {
  editingRecordId.value = ''
  resetRecordFormDefaults()
  showRecordDialog.value = true
}

function openEditRecordDialog(record: BillRecordRecord) {
  editingRecordId.value = record.id
  recordForm.value = {
    type: record.type,
    account_id: record.account.id,
    target_account_id: record.target_account?.id ?? '',
    category_id: record.category?.id ?? '',
    amount_yuan: amountCentToFormYuan(record.type, record.amount_cent),
    merchant: record.merchant ?? '',
    note: record.note ?? '',
    occurred_at: new Date(record.occurred_at),
  }
  showRecordDialog.value = true
}

function openCreateAccountDialog() {
  editingAccountId.value = ''
  accountForm.value = createEmptyAccountForm()
  showAccountDialog.value = true
}

function openEditAccountDialog(account: BillAccountRecord) {
  editingAccountId.value = account.id
  accountForm.value = {
    name: account.name,
    type: account.type,
    initial_balance_yuan: centToYuan(account.initial_balance_cent),
    note: account.note ?? '',
  }
  showAccountDialog.value = true
}

function openCreateCategoryDialog() {
  editingCategoryId.value = ''
  categoryForm.value = createEmptyCategoryForm()
  showCategoryDialog.value = true
}

function openEditCategoryDialog(category: BillCategoryRecord) {
  editingCategoryId.value = category.id
  categoryForm.value = {
    type: category.type,
    name: category.name,
    color: category.color,
    icon: category.icon,
    sort_order: category.sort_order,
  }
  showCategoryDialog.value = true
}

function openCreateTemplateDialog() {
  editingTemplateId.value = ''
  resetTemplateFormDefaults()
  showTemplateDialog.value = true
}

function openEditTemplateDialog(template: BillTemplateRecord) {
  editingTemplateId.value = template.id
  templateForm.value = {
    title: template.title,
    type: template.type,
    account_id: template.account.id,
    target_account_id: template.target_account?.id ?? '',
    category_id: template.category?.id ?? '',
    amount_yuan: amountCentToFormYuan(template.type, template.amount_cent),
    merchant: template.merchant ?? '',
    note: template.note ?? '',
    day_of_month: template.day_of_month,
    is_active: template.is_active,
  }
  showTemplateDialog.value = true
}

async function saveRecord(keepDialogOpen = false) {
  if (!recordForm.value.account_id) {
    ElMessage.error('请选择账户')
    return
  }
  if (!recordForm.value.amount_yuan || Math.abs(recordForm.value.amount_yuan) <= 0) {
    ElMessage.error('请输入正确的金额')
    return
  }
  if (!recordForm.value.occurred_at) {
    ElMessage.error('请选择记账时间')
    return
  }
  if (recordForm.value.type === 'transfer') {
    if (!recordForm.value.target_account_id) {
      ElMessage.error('请选择转入账户')
      return
    }
  } else if (!recordForm.value.category_id) {
    ElMessage.error('请选择分类')
    return
  }

  const payload: BillRecordPayload = {
    type: recordForm.value.type,
    account_id: recordForm.value.account_id,
    target_account_id:
      recordForm.value.type === 'transfer' ? recordForm.value.target_account_id || null : null,
    category_id: recordForm.value.type === 'transfer' ? null : recordForm.value.category_id || null,
    amount_cent: yuanToCent(Math.abs(recordForm.value.amount_yuan)),
    merchant: trimToNull(recordForm.value.merchant),
    note: trimToNull(recordForm.value.note),
    occurred_at: recordForm.value.occurred_at.toISOString(),
  }

  recordSaving.value = true
  try {
    if (editingRecordId.value) {
      await 更新账单记录(editingRecordId.value, payload)
      ElMessage.success('账单已更新')
      showRecordDialog.value = false
      await reloadAll(1)
    } else {
      await 创建账单记录(payload)
      ElMessage.success('账单已创建')
      await reloadAll(1)
      if (keepDialogOpen) {
        resetRecordFormDefaults()
        focusRecordAmountInput()
      } else {
        showRecordDialog.value = false
      }
    }
  } catch (error) {
    ElMessage.error(获取API错误消息(error, '保存账单失败'))
  } finally {
    recordSaving.value = false
  }
}

async function saveAccount() {
  if (!accountForm.value.name.trim()) {
    ElMessage.error('请输入账户名称')
    return
  }

  const payload: BillAccountPayload = {
    name: accountForm.value.name.trim(),
    type: accountForm.value.type,
    initial_balance_cent: yuanToCent(accountForm.value.initial_balance_yuan),
    note: trimToNull(accountForm.value.note),
  }

  accountSaving.value = true
  try {
    if (editingAccountId.value) {
      await 更新账单账户(editingAccountId.value, payload)
      ElMessage.success('账户已更新')
    } else {
      await 创建账单账户(payload)
      ElMessage.success('账户已创建')
    }
    showAccountDialog.value = false
    await reloadAll()
  } catch (error) {
    ElMessage.error(获取API错误消息(error, '保存账户失败'))
  } finally {
    accountSaving.value = false
  }
}

async function saveCategory() {
  if (!categoryForm.value.name.trim()) {
    ElMessage.error('请输入分类名称')
    return
  }

  const payload: BillCategoryPayload = {
    type: categoryForm.value.type,
    name: categoryForm.value.name.trim(),
    color: categoryForm.value.color.trim() || '#94a3b8',
    icon: categoryForm.value.icon.trim() || 'folder',
    sort_order: categoryForm.value.sort_order,
  }

  categorySaving.value = true
  try {
    if (editingCategoryId.value) {
      await 更新账单分类(editingCategoryId.value, payload)
      ElMessage.success('分类已更新')
    } else {
      await 创建账单分类(payload)
      ElMessage.success('分类已创建')
    }
    showCategoryDialog.value = false
    await reloadAll()
  } catch (error) {
    ElMessage.error(获取API错误消息(error, '保存分类失败'))
  } finally {
    categorySaving.value = false
  }
}

async function saveTemplate() {
  if (!templateForm.value.title.trim()) {
    ElMessage.error('请输入模板标题')
    return
  }
  if (!templateForm.value.account_id) {
    ElMessage.error('请选择账户')
    return
  }
  if (!templateForm.value.amount_yuan || Math.abs(templateForm.value.amount_yuan) <= 0) {
    ElMessage.error('请输入正确的金额')
    return
  }
  if (templateForm.value.type === 'transfer') {
    if (!templateForm.value.target_account_id) {
      ElMessage.error('请选择转入账户')
      return
    }
  } else if (!templateForm.value.category_id) {
    ElMessage.error('请选择分类')
    return
  }

  const payload: BillTemplatePayload = {
    title: templateForm.value.title.trim(),
    type: templateForm.value.type,
    account_id: templateForm.value.account_id,
    target_account_id:
      templateForm.value.type === 'transfer' ? templateForm.value.target_account_id || null : null,
    category_id:
      templateForm.value.type === 'transfer' ? null : templateForm.value.category_id || null,
    amount_cent: yuanToCent(Math.abs(templateForm.value.amount_yuan)),
    merchant: trimToNull(templateForm.value.merchant),
    note: trimToNull(templateForm.value.note),
    day_of_month: templateForm.value.day_of_month,
    is_active: templateForm.value.is_active,
  }

  templateSaving.value = true
  try {
    if (editingTemplateId.value) {
      await 更新账单模板(editingTemplateId.value, payload)
      ElMessage.success('固定账单模板已更新')
    } else {
      await 创建账单模板(payload)
      ElMessage.success('固定账单模板已创建')
    }
    showTemplateDialog.value = false
    await reloadAll()
  } catch (error) {
    ElMessage.error(获取API错误消息(error, '保存固定账单模板失败'))
  } finally {
    templateSaving.value = false
  }
}

async function handleDeleteRecord(id: string) {
  try {
    await 删除账单记录(id)
    ElMessage.success('账单已删除')
    const nextPage =
      records.value.length === 1 && pagination.value.page > 1
        ? pagination.value.page - 1
        : pagination.value.page
    await reloadAll(nextPage)
  } catch (error) {
    ElMessage.error(获取API错误消息(error, '删除账单失败'))
  }
}

async function handleDeleteAccount(id: string) {
  try {
    await 删除账单账户(id)
    ElMessage.success('账户已删除')
    await reloadAll()
  } catch (error) {
    ElMessage.error(获取API错误消息(error, '删除账户失败'))
  }
}

async function handleDeleteCategory(id: string) {
  try {
    await 删除账单分类(id)
    ElMessage.success('分类已删除')
    await reloadAll()
  } catch (error) {
    ElMessage.error(获取API错误消息(error, '删除分类失败'))
  }
}

async function handleDeleteTemplate(id: string) {
  try {
    await 删除账单模板(id)
    ElMessage.success('固定账单模板已删除')
    await reloadAll()
  } catch (error) {
    ElMessage.error(获取API错误消息(error, '删除固定账单模板失败'))
  }
}

async function handleGenerateTemplates() {
  templateGenerating.value = true
  try {
    const result = await 生成账单模板(month.value)
    ElMessage.success(
      `已补齐 ${result.month} 固定账单：新增 ${result.created_count} 条，跳过 ${result.skipped_count} 条`,
    )
    await reloadAll()
  } catch (error) {
    ElMessage.error(获取API错误消息(error, '补齐固定账单失败'))
  } finally {
    templateGenerating.value = false
  }
}

onMounted(async () => {
  try {
    await reloadAll(1)
    resetRecordFormDefaults()
  } finally {
    pageLoading.value = false
  }
})
</script>

<template>
  <div class="manager-page bills-page">
    <header class="manager-head">
      <div>
        <h1>账单管理</h1>
        <p>
          {{ month }} · {{ accounts.length }} 个账户 · {{ categories.length }} 个分类 · 本月
          {{ summary.record_count }} 笔
        </p>
      </div>
      <div class="manager-head-actions">
        <ElButton @click="openCreateAccountDialog">新建账户</ElButton>
        <ElButton @click="openCreateCategoryDialog">新建分类</ElButton>
        <ElButton @click="openCreateTemplateDialog">新建固定账单</ElButton>
        <ElButton type="primary" @click="openCreateRecordDialog">
          <ElIcon><Plus /></ElIcon>
          <span>记一笔</span>
        </ElButton>
      </div>
    </header>

    <div class="manager-toolbar bill-toolbar">
      <div class="month-nav">
        <button type="button" class="month-nav__button" aria-label="上个月" @click="shiftMonth(-1)">
          <ElIcon><ArrowLeft /></ElIcon>
        </button>
        <ElDatePicker
          v-model="month"
          type="month"
          value-format="YYYY-MM"
          placeholder="选择月份"
          class="month-picker"
          @change="handleMonthChange"
        />
        <button type="button" class="month-nav__button" aria-label="下个月" @click="shiftMonth(1)">
          <ElIcon><ArrowRight /></ElIcon>
        </button>
      </div>
      <div class="manager-filters">
        <ElButton :loading="templateGenerating" @click="handleGenerateTemplates">
          补齐固定账单
        </ElButton>
      </div>
    </div>

    <div class="manager-list-body bills-body">
      <ElSkeleton :loading="pageLoading" animated>
        <div class="bills-content">
          <div class="summary-grid">
            <article
              v-for="card in summaryCards"
              :key="card.key"
              class="bill-metric"
              :class="`is-${card.key}`"
            >
              <span class="bill-metric__title"><i />{{ card.title }}</span>
              <strong>{{ card.value }}</strong>
              <small>{{ card.description }}</small>
            </article>
          </div>

          <div class="content-grid">
            <section class="manager-panel records-panel">
              <header class="panel-head">
                <span>账单流水</span>
                <div class="panel-head-actions">
                  <span class="manager-muted"
                    >{{ summary.month }} · {{ pagination.total }} 条记录</span
                  >
                  <ElButton v-if="记录排序已启用()" text size="small" @click="重置记录排序">
                    默认排序
                  </ElButton>
                </div>
              </header>

              <div class="record-filters">
                <ElSelect
                  v-model="filters.type"
                  clearable
                  placeholder="全部类型"
                  class="manager-select filter-item"
                  @change="handleFilterChange"
                >
                  <ElOption label="支出" value="expense" />
                  <ElOption label="收入" value="income" />
                  <ElOption label="转账" value="transfer" />
                </ElSelect>
                <ElSelect
                  v-model="filters.account_id"
                  clearable
                  placeholder="全部账户"
                  class="manager-select filter-item"
                  @change="handleFilterChange"
                >
                  <ElOption
                    v-for="account in accounts"
                    :key="account.id"
                    :label="account.name"
                    :value="account.id"
                  />
                </ElSelect>
                <ElSelect
                  v-model="filters.category_id"
                  clearable
                  placeholder="全部分类"
                  class="manager-select filter-item"
                  @change="handleFilterChange"
                >
                  <ElOption
                    v-for="category in filteredCategoryOptions"
                    :key="category.id"
                    :label="category.name"
                    :value="category.id"
                  >
                    <span class="bill-category-option">
                      <ElIcon :style="{ color: category.color }">
                        <component :is="解析账单分类图标(category.icon)" />
                      </ElIcon>
                      <span>{{ category.name }}</span>
                    </span>
                  </ElOption>
                </ElSelect>
                <ElInput
                  v-model="filters.keyword"
                  class="filter-keyword"
                  placeholder="搜索商户或备注"
                  clearable
                  @keyup.enter="handleFilterChange"
                  @clear="handleFilterChange"
                />
              </div>

              <div class="records-scroll">
                <div v-if="!records.length" class="manager-empty">当前条件下没有账单</div>
                <div v-else class="manager-table records-table">
                  <div
                    class="manager-row manager-row-head"
                    :style="{ '--manager-grid-columns': recordGridColumns }"
                  >
                    <button
                      type="button"
                      class="manager-sort-heading"
                      :class="{ 'is-active': 记录排序字段 === 'occurred_at' }"
                      @click="切换记录排序('occurred_at')"
                    >
                      <span>时间</span>
                      <ElIcon
                        ><SortDirectionIcon :direction="记录排序图标('occurred_at')"
                      /></ElIcon>
                    </button>
                    <button
                      type="button"
                      class="manager-sort-heading"
                      :class="{ 'is-active': 记录排序字段 === 'type' }"
                      @click="切换记录排序('type')"
                    >
                      <span>类型</span>
                      <ElIcon><SortDirectionIcon :direction="记录排序图标('type')" /></ElIcon>
                    </button>
                    <button
                      type="button"
                      class="manager-sort-heading"
                      :class="{ 'is-active': 记录排序字段 === 'amount_cent' }"
                      @click="切换记录排序('amount_cent')"
                    >
                      <span>金额</span>
                      <ElIcon
                        ><SortDirectionIcon :direction="记录排序图标('amount_cent')"
                      /></ElIcon>
                    </button>
                    <button
                      type="button"
                      class="manager-sort-heading"
                      :class="{ 'is-active': 记录排序字段 === 'account' }"
                      @click="切换记录排序('account')"
                    >
                      <span>账户</span>
                      <ElIcon><SortDirectionIcon :direction="记录排序图标('account')" /></ElIcon>
                    </button>
                    <button
                      type="button"
                      class="manager-sort-heading"
                      :class="{ 'is-active': 记录排序字段 === 'category' }"
                      @click="切换记录排序('category')"
                    >
                      <span>分类</span>
                      <ElIcon><SortDirectionIcon :direction="记录排序图标('category')" /></ElIcon>
                    </button>
                    <button
                      type="button"
                      class="manager-sort-heading"
                      :class="{ 'is-active': 记录排序字段 === 'merchant' }"
                      @click="切换记录排序('merchant')"
                    >
                      <span>商户 / 备注</span>
                      <ElIcon><SortDirectionIcon :direction="记录排序图标('merchant')" /></ElIcon>
                    </button>
                    <div class="manager-fixed-actions"><span>操作</span></div>
                  </div>

                  <div
                    v-for="record in records"
                    :key="record.id"
                    class="manager-row"
                    :style="{ '--manager-grid-columns': recordGridColumns }"
                  >
                    <span class="manager-date">{{ formatDateTime(record.occurred_at) }}</span>
                    <div class="record-type-cell">
                      <span class="record-tag" :class="`is-${record.type}`">
                        {{ formatRecordType(record.type) }}
                      </span>
                      <span v-if="record.template_id" class="manager-muted">固定</span>
                    </div>
                    <span class="amount-text" :class="`is-${record.type}`">
                      {{ formatCurrency(record.amount_cent) }}
                    </span>
                    <div class="meta-stack">
                      <span>{{ record.account.name }}</span>
                      <span v-if="record.target_account" class="manager-muted">
                        转入 {{ record.target_account.name }}
                      </span>
                    </div>
                    <span class="manager-muted bill-category-cell">
                      <ElIcon v-if="record.category" :style="{ color: record.category.color }">
                        <component :is="解析账单分类图标(record.category.icon)" />
                      </ElIcon>
                      <span>{{ record.category?.name || '转账' }}</span>
                    </span>
                    <div class="meta-stack">
                      <span class="manager-truncate">{{ record.merchant || '未填写商户' }}</span>
                      <span v-if="record.template_title" class="manager-muted">
                        固定模板：{{ record.template_title }}
                      </span>
                      <span v-if="record.note" class="manager-muted manager-truncate">
                        {{ record.note }}
                      </span>
                    </div>
                    <div class="manager-fixed-actions">
                      <div class="manager-ops">
                        <button
                          type="button"
                          title="编辑账单"
                          @click="openEditRecordDialog(record)"
                        >
                          <ElIcon><PencilEditIcon /></ElIcon>
                        </button>
                        <ElPopconfirm
                          title="确定删除这条账单？"
                          @confirm="handleDeleteRecord(record.id)"
                        >
                          <template #reference>
                            <button type="button" class="manager-delete" title="删除账单">
                              <ElIcon><Delete /></ElIcon>
                            </button>
                          </template>
                        </ElPopconfirm>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              <div v-if="pagination.pages > 1" class="pagination-row">
                <ElPagination
                  :current-page="pagination.page"
                  :page-count="pagination.pages"
                  layout="total, prev, pager, next"
                  @update:current-page="loadRecords"
                />
              </div>
            </section>

            <div class="bills-side">
              <section class="manager-panel side-panel">
                <header class="panel-head">
                  <span>账户余额</span>
                  <span class="manager-muted">{{ accounts.length }} 个账户</span>
                </header>
                <div v-if="accounts.length" class="side-list">
                  <div v-for="account in accounts" :key="account.id" class="side-row">
                    <div class="side-row__main">
                      <div class="side-row__title">
                        <strong>{{ account.name }}</strong>
                        <span class="soft-tag">{{ formatAccountType(account.type) }}</span>
                      </div>
                      <span class="side-row__value">{{
                        formatCurrency(account.current_balance_cent)
                      }}</span>
                      <span v-if="account.note" class="manager-muted">{{ account.note }}</span>
                    </div>
                    <div class="side-ops">
                      <button
                        type="button"
                        title="编辑账户"
                        @click="openEditAccountDialog(account)"
                      >
                        <ElIcon><PencilEditIcon /></ElIcon>
                      </button>
                      <ElPopconfirm
                        title="确定删除这个账户？"
                        @confirm="handleDeleteAccount(account.id)"
                      >
                        <template #reference>
                          <button type="button" class="manager-delete" title="删除账户">
                            <ElIcon><Delete /></ElIcon>
                          </button>
                        </template>
                      </ElPopconfirm>
                    </div>
                  </div>
                </div>
                <div v-else class="manager-empty side-empty">暂无账户</div>
              </section>

              <section class="manager-panel side-panel">
                <header class="panel-head">
                  <span>分类排行</span>
                  <span class="manager-muted">{{ summary.month }}</span>
                </header>
                <div v-if="summary.category_totals.length" class="category-section">
                  <div v-if="expenseCategoryTotals.length" class="category-block">
                    <div class="category-block__title">支出分类</div>
                    <div
                      v-for="item in expenseCategoryTotals"
                      :key="item.category_id"
                      class="category-total-item"
                    >
                      <div class="category-total-item__head">
                        <div class="category-total-item__name">
                          <ElIcon class="bill-category-icon" :style="{ color: item.color }">
                            <component :is="按分类ID解析图标(item.category_id)" />
                          </ElIcon>
                          <span>{{ item.name }}</span>
                        </div>
                        <span>{{ formatCurrency(item.amount_cent) }}</span>
                      </div>
                      <ElProgress
                        :percentage="getCategoryRatio(item.amount_cent, summary.expense_cent)"
                        :show-text="false"
                        :stroke-width="5"
                      />
                    </div>
                  </div>

                  <div v-if="incomeCategoryTotals.length" class="category-block">
                    <div class="category-block__title">收入分类</div>
                    <div
                      v-for="item in incomeCategoryTotals"
                      :key="item.category_id"
                      class="category-total-item"
                    >
                      <div class="category-total-item__head">
                        <div class="category-total-item__name">
                          <ElIcon class="bill-category-icon" :style="{ color: item.color }">
                            <component :is="按分类ID解析图标(item.category_id)" />
                          </ElIcon>
                          <span>{{ item.name }}</span>
                        </div>
                        <span>{{ formatCurrency(item.amount_cent) }}</span>
                      </div>
                      <ElProgress
                        :percentage="getCategoryRatio(item.amount_cent, summary.income_cent)"
                        :show-text="false"
                        :stroke-width="5"
                      />
                    </div>
                  </div>
                </div>
                <div v-else class="manager-empty side-empty">本月还没有分类汇总</div>
              </section>

              <section class="manager-panel side-panel">
                <header class="panel-head">
                  <span>固定账单</span>
                  <span class="manager-muted">{{ templates.length }} 个模板</span>
                </header>
                <div v-if="templates.length" class="side-list">
                  <div v-for="template in templates" :key="template.id" class="side-row">
                    <div class="side-row__main">
                      <div class="side-row__title">
                        <strong>{{ template.title }}</strong>
                        <span class="soft-tag" :class="`is-${template.type}`">
                          {{ formatRecordType(template.type) }}
                        </span>
                        <span v-if="!template.is_active" class="soft-tag is-muted">已停用</span>
                      </div>
                      <span class="side-row__value">{{
                        formatCurrency(template.amount_cent)
                      }}</span>
                      <span class="manager-muted">{{ formatTemplateSchedule(template) }}</span>
                      <span class="manager-muted">{{ formatTemplateAccountLine(template) }}</span>
                      <span v-if="template.merchant" class="manager-muted">
                        商户：{{ template.merchant }}
                      </span>
                    </div>
                    <div class="side-ops">
                      <button
                        type="button"
                        title="编辑固定账单"
                        @click="openEditTemplateDialog(template)"
                      >
                        <ElIcon><PencilEditIcon /></ElIcon>
                      </button>
                      <ElPopconfirm
                        title="确定删除这个固定账单模板？"
                        @confirm="handleDeleteTemplate(template.id)"
                      >
                        <template #reference>
                          <button type="button" class="manager-delete" title="删除固定账单">
                            <ElIcon><Delete /></ElIcon>
                          </button>
                        </template>
                      </ElPopconfirm>
                    </div>
                  </div>
                </div>
                <div v-else class="manager-empty side-empty">暂无固定账单模板</div>
              </section>

              <section class="manager-panel side-panel">
                <header class="panel-head">
                  <span>分类管理</span>
                  <span class="manager-muted">{{ categories.length }} 个分类</span>
                </header>
                <div v-if="categories.length" class="side-list">
                  <div v-for="category in categories" :key="category.id" class="side-row">
                    <div class="side-row__main">
                      <div class="side-row__title">
                        <ElIcon class="bill-category-icon" :style="{ color: category.color }">
                          <component :is="解析账单分类图标(category.icon)" />
                        </ElIcon>
                        <strong>{{ category.name }}</strong>
                        <span
                          class="soft-tag"
                          :class="category.type === 'expense' ? 'is-expense' : 'is-income'"
                        >
                          {{ category.type === 'expense' ? '支出' : '收入' }}
                        </span>
                      </div>
                      <span class="manager-muted">排序 {{ category.sort_order }}</span>
                    </div>
                    <div class="side-ops">
                      <button
                        type="button"
                        title="编辑分类"
                        @click="openEditCategoryDialog(category)"
                      >
                        <ElIcon><PencilEditIcon /></ElIcon>
                      </button>
                      <ElPopconfirm
                        title="确定删除这个分类？"
                        @confirm="handleDeleteCategory(category.id)"
                      >
                        <template #reference>
                          <button type="button" class="manager-delete" title="删除分类">
                            <ElIcon><Delete /></ElIcon>
                          </button>
                        </template>
                      </ElPopconfirm>
                    </div>
                  </div>
                </div>
                <div v-else class="manager-empty side-empty">暂无分类</div>
              </section>
            </div>
          </div>
        </div>
      </ElSkeleton>
    </div>

    <BaseDialog
      v-model="showRecordDialog"
      width="560px"
      class="manager-dialog"
      @opened="focusRecordAmountInput"
    >
      <template #header>
        <div class="manager-dialog-header">
          <i />
          <strong>{{ editingRecordId ? '编辑账单' : '新增账单' }}</strong>
          <span>记录一笔收入、支出或账户转账</span>
        </div>
      </template>

      <ElForm class="manager-dialog-form" label-position="top" @submit.prevent="saveRecord">
        <ElFormItem label="类型">
          <SegmentedSwitch
            v-model="recordForm.type"
            aria-label="账单类型"
            :options="recordTypeOptions"
            full-width
          />
        </ElFormItem>
        <ElFormItem label="金额">
          <ElInputNumber
            ref="recordAmountInputRef"
            v-model="recordForm.amount_yuan"
            :step="0.01"
            :precision="2"
            class="full-width"
          />
        </ElFormItem>
        <ElFormItem label="账户">
          <ElSelect v-model="recordForm.account_id" class="full-width">
            <ElOption
              v-for="account in accounts"
              :key="account.id"
              :label="account.name"
              :value="account.id"
            />
          </ElSelect>
        </ElFormItem>
        <ElFormItem v-if="recordForm.type === 'transfer'" label="转入账户">
          <ElSelect v-model="recordForm.target_account_id" class="full-width">
            <ElOption
              v-for="account in accounts"
              :key="account.id"
              :label="account.name"
              :value="account.id"
              :disabled="account.id === recordForm.account_id"
            />
          </ElSelect>
        </ElFormItem>
        <ElFormItem v-else label="分类">
          <ElSelect v-model="recordForm.category_id" class="full-width">
            <ElOption
              v-for="category in availableRecordCategories"
              :key="category.id"
              :label="category.name"
              :value="category.id"
            >
              <span class="bill-category-option">
                <ElIcon :style="{ color: category.color }">
                  <component :is="解析账单分类图标(category.icon)" />
                </ElIcon>
                <span>{{ category.name }}</span>
              </span>
            </ElOption>
          </ElSelect>
        </ElFormItem>
        <ElFormItem label="商户">
          <ElInput
            v-model="recordForm.merchant"
            placeholder="可选，如超市、咖啡店"
            maxlength="120"
          />
        </ElFormItem>
        <ElFormItem label="备注">
          <ElInput v-model="recordForm.note" type="textarea" :rows="3" placeholder="可选备注" />
        </ElFormItem>
        <ElFormItem label="记账时间">
          <ElDatePicker
            v-model="recordForm.occurred_at"
            type="datetime"
            class="full-width"
            placeholder="选择时间"
          />
        </ElFormItem>
      </ElForm>

      <template #footer>
        <div class="manager-dialog-footer">
          <span>金额按类型自动处理正负号</span>
          <ElButton @click="showRecordDialog = false">取消</ElButton>
          <ElButton v-if="!editingRecordId" :disabled="recordSaving" @click="saveRecord(true)">
            再创
          </ElButton>
          <ElButton type="primary" :loading="recordSaving" @click="saveRecord()">
            {{ editingRecordId ? '保存' : '创建' }}
          </ElButton>
        </div>
      </template>
    </BaseDialog>

    <BaseDialog
      v-model="showAccountDialog"
      width="460px"
      class="manager-dialog"
      @opened="focusAccountNameInput"
    >
      <template #header>
        <div class="manager-dialog-header">
          <i />
          <strong>{{ editingAccountId ? '编辑账户' : '新增账户' }}</strong>
          <span>账户余额会随账单自动变化</span>
        </div>
      </template>

      <ElForm class="manager-dialog-form" label-position="top" @submit.prevent="saveAccount">
        <ElFormItem label="账户名称">
          <ElInput ref="accountNameInputRef" v-model="accountForm.name" maxlength="60" />
        </ElFormItem>
        <ElFormItem label="账户类型">
          <ElSelect v-model="accountForm.type" class="full-width">
            <ElOption
              v-for="option in accountTypeOptions"
              :key="option.value"
              :label="option.label"
              :value="option.value"
            />
          </ElSelect>
        </ElFormItem>
        <ElFormItem label="期初余额">
          <ElInputNumber
            v-model="accountForm.initial_balance_yuan"
            :step="0.01"
            :precision="2"
            class="full-width"
          />
        </ElFormItem>
        <ElFormItem label="备注">
          <ElInput v-model="accountForm.note" type="textarea" :rows="3" maxlength="300" />
        </ElFormItem>
      </ElForm>

      <template #footer>
        <div class="manager-dialog-footer">
          <span>删除账户前请先处理关联账单</span>
          <ElButton @click="showAccountDialog = false">取消</ElButton>
          <ElButton type="primary" :loading="accountSaving" @click="saveAccount">
            {{ editingAccountId ? '保存' : '创建' }}
          </ElButton>
        </div>
      </template>
    </BaseDialog>

    <BaseDialog
      v-model="showCategoryDialog"
      width="460px"
      class="manager-dialog"
      @opened="focusCategoryNameInput"
    >
      <template #header>
        <div class="manager-dialog-header">
          <i />
          <strong>{{ editingCategoryId ? '编辑分类' : '新增分类' }}</strong>
          <span>分类用于月度汇总与排行</span>
        </div>
      </template>

      <ElForm class="manager-dialog-form" label-position="top" @submit.prevent="saveCategory">
        <ElFormItem label="分类类型">
          <SegmentedSwitch
            v-model="categoryForm.type"
            aria-label="分类类型"
            :options="categoryTypeOptions"
            full-width
          />
        </ElFormItem>
        <ElFormItem label="分类名称">
          <ElInput ref="categoryNameInputRef" v-model="categoryForm.name" maxlength="40" />
        </ElFormItem>
        <ElFormItem label="颜色">
          <ElInput
            v-model="categoryForm.color"
            maxlength="32"
            placeholder="#94a3b8 / rgb(148, 163, 184) / hsl(215, 20%, 65%)"
          >
            <template #append>
              <span class="category-preview-inline">
                <span
                  class="category-color-dot category-color-dot--preview"
                  :style="{ backgroundColor: getPreviewColor(categoryForm.color) }"
                />
                <span>{{ getPreviewColor(categoryForm.color) }}</span>
              </span>
            </template>
          </ElInput>
        </ElFormItem>
        <ElFormItem label="图标">
          <div class="bill-icon-picker" role="radiogroup" aria-label="分类图标">
            <ElTooltip
              v-for="option in 账单分类图标选项"
              :key="option.value"
              :content="option.label"
              placement="top"
            >
              <button
                type="button"
                class="bill-icon-picker__item"
                :class="{ 'is-active': categoryForm.icon === option.value }"
                role="radio"
                :aria-checked="categoryForm.icon === option.value"
                :aria-label="option.label"
                @click="categoryForm.icon = option.value"
              >
                <ElIcon><component :is="option.icon" /></ElIcon>
              </button>
            </ElTooltip>
          </div>
          <span v-if="!是预设账单分类图标(categoryForm.icon)" class="manager-muted">
            当前自定义标识会按默认文件夹图标显示
          </span>
        </ElFormItem>
        <ElFormItem label="排序">
          <ElInputNumber
            v-model="categoryForm.sort_order"
            :min="-999"
            :max="999"
            class="full-width"
          />
        </ElFormItem>
      </ElForm>

      <template #footer>
        <div class="manager-dialog-footer">
          <span>排序值越小越靠前</span>
          <ElButton @click="showCategoryDialog = false">取消</ElButton>
          <ElButton type="primary" :loading="categorySaving" @click="saveCategory">
            {{ editingCategoryId ? '保存' : '创建' }}
          </ElButton>
        </div>
      </template>
    </BaseDialog>

    <BaseDialog
      v-model="showTemplateDialog"
      width="560px"
      class="manager-dialog"
      @opened="focusTemplateAmountInput"
    >
      <template #header>
        <div class="manager-dialog-header">
          <i />
          <strong>{{ editingTemplateId ? '编辑固定账单' : '新增固定账单' }}</strong>
          <span>按月自动生成固定收支记录</span>
        </div>
      </template>

      <ElForm class="manager-dialog-form" label-position="top" @submit.prevent="saveTemplate">
        <ElFormItem label="模板标题">
          <ElInput
            v-model="templateForm.title"
            maxlength="80"
            placeholder="例如：房租、工资、信用卡还款"
          />
        </ElFormItem>
        <ElFormItem label="类型">
          <SegmentedSwitch
            v-model="templateForm.type"
            aria-label="固定账单类型"
            :options="recordTypeOptions"
            full-width
          />
        </ElFormItem>
        <ElFormItem label="金额">
          <ElInputNumber
            ref="templateAmountInputRef"
            v-model="templateForm.amount_yuan"
            :step="0.01"
            :precision="2"
            class="full-width"
          />
        </ElFormItem>
        <ElFormItem label="账户">
          <ElSelect v-model="templateForm.account_id" class="full-width">
            <ElOption
              v-for="account in accounts"
              :key="account.id"
              :label="account.name"
              :value="account.id"
            />
          </ElSelect>
        </ElFormItem>
        <ElFormItem v-if="templateForm.type === 'transfer'" label="转入账户">
          <ElSelect v-model="templateForm.target_account_id" class="full-width">
            <ElOption
              v-for="account in accounts"
              :key="account.id"
              :label="account.name"
              :value="account.id"
              :disabled="account.id === templateForm.account_id"
            />
          </ElSelect>
        </ElFormItem>
        <ElFormItem v-else label="分类">
          <ElSelect v-model="templateForm.category_id" class="full-width">
            <ElOption
              v-for="category in availableTemplateCategories"
              :key="category.id"
              :label="category.name"
              :value="category.id"
            >
              <span class="bill-category-option">
                <ElIcon :style="{ color: category.color }">
                  <component :is="解析账单分类图标(category.icon)" />
                </ElIcon>
                <span>{{ category.name }}</span>
              </span>
            </ElOption>
          </ElSelect>
        </ElFormItem>
        <ElFormItem label="每月出账日">
          <ElInputNumber
            v-model="templateForm.day_of_month"
            :min="1"
            :max="31"
            class="full-width"
          />
        </ElFormItem>
        <ElFormItem label="商户">
          <ElInput
            v-model="templateForm.merchant"
            maxlength="120"
            placeholder="可选，如房东、公司、平台名"
          />
        </ElFormItem>
        <ElFormItem label="备注">
          <ElInput v-model="templateForm.note" type="textarea" :rows="3" placeholder="可选备注" />
        </ElFormItem>
        <ElFormItem label="启用状态">
          <ElSwitch v-model="templateForm.is_active" active-text="启用" inactive-text="停用" />
        </ElFormItem>
      </ElForm>

      <template #footer>
        <div class="manager-dialog-footer">
          <span>可在账页手动补齐当月固定账单</span>
          <ElButton @click="showTemplateDialog = false">取消</ElButton>
          <ElButton type="primary" :loading="templateSaving" @click="saveTemplate">
            {{ editingTemplateId ? '保存' : '创建' }}
          </ElButton>
        </div>
      </template>
    </BaseDialog>
  </div>
</template>

<style scoped>
@import '@feathernest/ui/styles/media.css';

.bills-page {
  min-width: 0;
}

.bills-page .manager-head-actions {
  flex-wrap: wrap;
  justify-content: flex-end;
}

.bill-toolbar {
  align-items: center;
}

.month-nav {
  display: inline-flex;
  align-items: center;
  gap: 3px;
}

.month-nav__button {
  display: grid;
  place-items: center;
  width: 26px;
  height: 28px;
  padding: 0;
  border: 1px solid var(--manager-line);
  border-radius: 5px;
  background: var(--manager-bg);
  color: var(--manager-muted);
  cursor: pointer;
}

.month-nav__button:hover {
  border-color: var(--el-border-color-dark, #d4d7de);
  color: var(--manager-ink);
}

.month-picker {
  width: 142px;
}

.month-picker :deep(.el-input__wrapper) {
  min-height: 28px;
  border-radius: 5px;
  font-size: 12px;
}

.bills-body {
  flex: 1;
  min-height: 0;
  overflow: auto;
  padding-bottom: 24px;
  scrollbar-gutter: stable;
}

.bills-content {
  display: grid;
  gap: 14px;
  padding-top: 14px;
}

.summary-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 12px;
}

.bill-metric {
  min-width: 0;
  padding: 13px 15px 14px;
  border: 1px solid var(--manager-line);
  border-radius: 7px;
}

.bill-metric__title {
  display: flex;
  align-items: center;
  gap: 6px;
  color: var(--manager-muted);
  font-size: 11px;
}

.bill-metric__title i {
  width: 5px;
  height: 5px;
  border-radius: 50%;
  background: var(--manager-muted);
}

.bill-metric strong {
  display: block;
  margin-top: 9px;
  overflow: hidden;
  color: var(--manager-ink);
  font-size: 22px;
  font-weight: 600;
  line-height: 1.2;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.bill-metric small {
  display: block;
  margin-top: 5px;
  color: var(--manager-placeholder);
  font-size: 10.5px;
  line-height: 1.5;
}

.bill-metric.is-income .bill-metric__title i {
  background: var(--manager-success);
}

.bill-metric.is-expense .bill-metric__title i {
  background: var(--manager-danger);
}

.bill-metric.is-net .bill-metric__title i {
  background: var(--el-color-primary);
}

.content-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.65fr) minmax(300px, 0.9fr);
  align-items: start;
  gap: 14px;
}

.manager-panel {
  min-width: 0;
  border: 1px solid var(--manager-line);
  border-radius: 7px;
}

.records-panel,
.side-panel {
  padding: 14px 16px;
}

.panel-head {
  display: flex;
  align-items: center;
  gap: 10px;
  padding-bottom: 10px;
  border-bottom: 1px solid var(--manager-line);
}

.panel-head > span:first-child {
  color: var(--manager-ink);
  font-size: 12.5px;
  font-weight: 500;
}

.panel-head-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-left: auto;
  min-width: 0;
}

.panel-head-actions > .manager-muted {
  color: var(--manager-placeholder);
  font-size: 10.5px;
}

.panel-head > span:last-child {
  margin-left: auto;
  color: var(--manager-placeholder);
  font-size: 10.5px;
}

.panel-head-actions :deep(.el-button) {
  height: auto;
  padding: 0;
  border-radius: 0;
  font-size: 10.5px;
}

.record-filters {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 7px;
  padding: 11px 0 9px;
}

.manager-select {
  width: 124px;
}

.manager-select :deep(.el-select__wrapper) {
  min-height: 29px;
  border-radius: 5px;
  font-size: 11.5px;
}

.filter-keyword {
  flex: 1;
  min-width: 170px;
}

.filter-keyword :deep(.el-input__wrapper) {
  min-height: 29px;
  border-radius: 5px;
  font-size: 11.5px;
}

.records-scroll {
  max-height: 480px;
  overflow: auto;
  scrollbar-gutter: stable;
}

.records-table {
  min-width: 920px;
}

.record-type-cell {
  display: inline-flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 4px;
}

.record-tag {
  display: inline-flex;
  align-items: center;
  justify-self: start;
  min-height: 20px;
  padding: 0 6px;
  border: 1px solid var(--manager-line);
  border-radius: 4px;
  color: var(--manager-ink-2);
  font-size: 10.5px;
  white-space: nowrap;
}

.record-tag.is-expense,
.soft-tag.is-expense {
  border-color: color-mix(in srgb, var(--el-color-danger) 28%, transparent);
  color: var(--el-color-danger);
}

.record-tag.is-income,
.soft-tag.is-income {
  border-color: color-mix(in srgb, var(--manager-success) 30%, transparent);
  color: var(--manager-success);
}

.record-tag.is-transfer,
.soft-tag.is-transfer {
  border-color: color-mix(in srgb, var(--manager-warning) 30%, transparent);
  color: var(--manager-warning);
}

.amount-text {
  font-size: 12px;
  font-weight: 600;
  white-space: nowrap;
}

.amount-text.is-expense {
  color: var(--el-color-danger);
}

.amount-text.is-income {
  color: var(--manager-success);
}

.amount-text.is-transfer {
  color: var(--manager-warning);
}

.meta-stack {
  display: grid;
  gap: 2px;
  min-width: 0;
}

.meta-stack > span:first-child {
  color: var(--manager-ink-2);
  font-size: 11.5px;
}

.pagination-row {
  display: flex;
  justify-content: flex-end;
  padding-top: 12px;
}

.bills-side {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.side-list {
  max-height: 238px;
  overflow: auto;
  scrollbar-gutter: stable;
}

.side-row {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  padding: 10px 0;
  border-bottom: 1px solid var(--manager-line-soft);
}

.side-row:last-child {
  border-bottom: 0;
}

.side-row__main {
  display: grid;
  gap: 3px;
  flex: 1;
  min-width: 0;
}

.side-row__title {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 5px;
  min-width: 0;
}

.side-row__title strong {
  overflow: hidden;
  color: var(--manager-ink);
  font-size: 11.5px;
  font-weight: 500;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.side-row__value {
  color: var(--manager-ink);
  font-size: 14px;
  font-weight: 600;
}

.soft-tag {
  display: inline-flex;
  align-items: center;
  min-height: 19px;
  padding: 0 5px;
  border: 1px solid var(--manager-line);
  border-radius: 4px;
  color: var(--manager-muted);
  font-size: 10px;
  white-space: nowrap;
}

.soft-tag.is-muted {
  color: var(--manager-placeholder);
}

.side-ops {
  display: flex;
  align-items: center;
  flex: none;
  gap: 1px;
}

.side-ops button,
.manager-ops button {
  display: grid;
  place-items: center;
  width: 24px;
  height: 24px;
  padding: 0;
  border: 0;
  border-radius: 4px;
  background: transparent;
  color: var(--manager-muted);
  font-size: 14px;
  cursor: pointer;
}

.side-ops button:hover,
.manager-ops button:hover {
  background: var(--manager-hover);
  color: var(--el-color-primary);
}

.side-ops button.manager-delete:hover {
  background: var(--el-color-danger-light-9);
  color: var(--el-color-danger);
}

.side-empty {
  padding: 34px 0 30px;
}

.category-section {
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding-top: 11px;
}

.category-block {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.category-block__title {
  color: var(--manager-placeholder);
  font-size: 10.5px;
  letter-spacing: 0.05em;
}

.category-total-item {
  display: flex;
  flex-direction: column;
  gap: 5px;
}

.category-total-item__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  color: var(--manager-ink-2);
  font-size: 11px;
}

.category-total-item__name,
.category-title {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}

.category-color-dot {
  width: 7px;
  height: 7px;
  flex: none;
  border-radius: 999px;
}

.category-color-dot--preview {
  width: 10px;
  height: 10px;
  border: 1px solid var(--el-border-color);
}

.category-preview-inline {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  color: var(--el-text-color-regular);
  font-size: 11px;
}

/* 分类图标：记录列、筛选项与分类排行共用，颜色跟随分类色。 */
.bill-category-icon {
  flex: none;
  font-size: 14px;
}

.bill-category-cell,
.bill-category-option {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}

.bill-category-cell .el-icon,
.bill-category-option .el-icon {
  flex: none;
}

/* 分类弹窗里的图标选择器。 */
.bill-icon-picker {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(40px, 1fr));
  gap: 8px;
  width: 100%;
}

.bill-icon-picker__item {
  display: grid;
  place-items: center;
  width: 100%;
  aspect-ratio: 1;
  padding: 0;
  border: 1px solid var(--el-border-color);
  border-radius: 10px;
  background: transparent;
  color: var(--manager-muted);
  font-size: 18px;
  cursor: pointer;
  transition:
    color 0.15s ease,
    border-color 0.15s ease,
    background-color 0.15s ease;
}

.bill-icon-picker__item:hover {
  border-color: var(--el-color-primary-light-5);
  background: var(--el-color-primary-light-9);
  color: var(--el-color-primary);
}

.bill-icon-picker__item.is-active {
  border-color: var(--el-color-primary);
  background: var(--el-color-primary-light-9);
  color: var(--el-color-primary);
}

.full-width {
  width: 100%;
}

@media (max-width: 1180px) {
  .content-grid {
    grid-template-columns: 1fr;
  }

  .bills-side {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 860px) {
  .summary-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 680px) {
  .bills-page .manager-head {
    flex-wrap: wrap;
    gap: 10px;
  }

  .bills-page .manager-head-actions {
    width: 100%;
    flex-wrap: wrap;
    justify-content: flex-start;
    gap: 6px;
  }

  .bill-toolbar {
    align-items: stretch;
    flex-direction: column;
  }

  .month-nav {
    width: 100%;
  }

  .month-picker {
    flex: 1;
    width: auto;
  }

  .bills-side {
    grid-template-columns: 1fr;
  }

  .record-filters {
    align-items: stretch;
  }

  .manager-select,
  .filter-keyword {
    width: 100%;
  }

  .records-panel,
  .side-panel {
    padding: 12px;
  }
}
</style>
