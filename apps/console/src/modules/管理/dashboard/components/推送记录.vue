<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { ElButton, ElDialog, ElInput, ElMessage, ElMessageBox, ElPagination, ElTag } from 'element-plus'
import { Search } from '@element-plus/icons-vue'
import { 获取API错误消息 } from '../../../../shared/api'
import { 获取推送记录, 获取推送详情, 重发推送 } from '../../api'
import type { PushRecord } from '../../types'

const rows = ref<PushRecord[]>([])
const page = ref(1)
const size = 20
const total = ref(0)
const search = ref('')
const keyword = ref('')
const loading = ref(false)
const failed = ref(false)
const detail = ref<PushRecord & { content: string }>()
const dialog = ref(false)
const sending = ref(false)
const opening = ref('')
const list = ref<HTMLElement>()
const date = new Intl.DateTimeFormat('zh-CN', { dateStyle: 'medium', timeStyle: 'medium' })
const formats = { text: '纯文本', markdown: 'Markdown', html: 'HTML' }
let request = 0

function status(row: PushRecord) {
  if (row.interrupted) return { type: 'warning', label: '结果未知' } as const
  if (!row.finished_at) return { type: 'info', label: '发送中' } as const
  const count = row.results.filter(result => result.success).length
  if (!count) return { type: 'danger', label: '失败' } as const
  if (row.send_mode === 'parallel' && count < row.channels.length) {
    return { type: 'warning', label: '部分成功' } as const
  }
  return { type: 'success', label: '成功' } as const
}

const outcomes = computed(() => detail.value?.channels.map(channel => ({
  ...channel,
  result: detail.value?.results.find(item => item.channel_id === channel.id),
})))

async function load(next = 1): Promise<void> {
  const current = ++request
  loading.value = true
  failed.value = false
  try {
    const data = await 获取推送记录(next, size, keyword.value)
    if (current !== request) return
    if (next > 1 && !data.items.length) return await load(1)
    rows.value = data.items
    total.value = data.total
    page.value = next
    list.value?.scrollTo(0, 0)
  } catch (error) {
    if (current !== request) return
    failed.value = true
    ElMessage.error(获取API错误消息(error, '获取推送记录失败'))
  } finally {
    if (current === request) loading.value = false
  }
}

function query() {
  keyword.value = search.value.trim()
  void load()
}

async function open(id: string) {
  opening.value = id
  try {
    detail.value = await 获取推送详情(id)
    dialog.value = true
  } catch (error) {
    ElMessage.error(获取API错误消息(error, '获取推送详情失败'))
  } finally {
    opening.value = ''
  }
}

async function resend() {
  const row = detail.value
  if (!row || sending.value) return
  sending.value = true
  try {
    const mode = row.send_mode === 'parallel' ? '并发发送至全部原渠道' : '按原顺序发送，首个成功后停止'
    await ElMessageBox.confirm(mode + '。已成功的渠道可能再次收到消息。', '确认重新推送？', {
      confirmButtonText: '重新推送', cancelButtonText: '取消',
    })
    const results = await 重发推送(row.id)
    const success = results.filter(item => item.success).length
    if (!success) ElMessage.error('重发失败，请查看最新记录中的失败原因')
    else if (row.send_mode === 'parallel' && success < results.length) ElMessage.warning('部分渠道重发失败')
    else ElMessage.success('重新推送成功')
    dialog.value = false
    await load()
  } catch (error) {
    if (error !== 'cancel' && error !== 'close') ElMessage.error(获取API错误消息(error, '重新推送失败'))
  } finally {
    sending.value = false
  }
}

onMounted(() => load())
</script>

<template>
  <form class="history-tools" @submit.prevent="query">
    <span>近 7 天 · {{ total }} 条</span>
    <ElInput v-model="search" :prefix-icon="Search" clearable maxlength="200" placeholder="搜索标题、正文或令牌名称" @clear="query" />
    <ElButton native-type="submit" :loading="loading">{{ search.trim() === keyword ? '刷新' : '搜索' }}</ElButton>
  </form>
  <div ref="list" class="manager-list-body" :aria-busy="loading">
    <div v-if="failed" class="manager-empty">加载失败，请刷新重试</div>
    <div v-else-if="!rows.length" class="manager-empty">
      {{ loading ? '加载中…' : keyword ? '没有匹配的推送记录' : '近 7 天暂无推送记录' }}
    </div>
    <div v-else class="manager-table history-table">
      <div class="manager-row manager-row-head">
        <span>标题</span><span>来源</span><span>渠道</span><span>发送时间</span><span>结果</span><span>操作</span>
      </div>
      <div v-for="row in rows" :key="row.id" class="manager-row">
        <strong :title="row.title">{{ row.title }}</strong>
        <span>{{ row.source }}<small v-if="row.token_name">{{ row.token_name }}</small></span>
        <span>{{ row.channels.map(channel => channel.name || channel.id).join('、') }}</span>
        <time :datetime="row.created_at">{{ date.format(new Date(row.created_at)) }}</time>
        <ElTag size="small" :type="status(row).type">{{ status(row).label }}</ElTag>
        <ElButton link type="primary" :loading="opening === row.id" :disabled="!!opening" @click="open(row.id)">详情</ElButton>
      </div>
    </div>
  </div>
  <ElPagination
    v-if="total > size && !failed" layout="prev, pager, next" :pager-count="5" :page-size="size"
    :total="total" :current-page="page" @current-change="load" />
  <ElDialog v-model="dialog" class="manager-dialog" title="推送详情" width="min(640px, 94vw)" append-to-body>
    <div v-if="detail" class="history-detail">
      <h3>{{ detail.title }}</h3>
      <p>{{ date.format(new Date(detail.created_at)) }} · {{ detail.source }} · {{ formats[detail.content_type] }}</p>
      <p v-if="detail.token_id">令牌 {{ detail.token_name }}（{{ detail.token_id }}）</p>
      <p v-if="detail.resend_of">原记录 {{ detail.resend_of }}</p>
      <pre>{{ detail.content }}</pre>
      <strong>{{ detail.send_mode === 'parallel' ? '并发发送' : '顺序发送' }}</strong>
      <div v-for="item in outcomes" :key="item.id" class="outcome">
        <span>{{ item.name || item.id }}</span>
        <span v-if="detail.interrupted">结果未知</span>
        <span v-else-if="!item.result">{{ detail.finished_at ? '未尝试' : '等待结果' }}</span>
        <span v-else-if="item.result.success" class="success">成功</span>
        <span v-else class="failure">{{ item.result.error || '发送失败' }}</span>
      </div>
    </div>
    <template #footer>
      <ElButton @click="dialog = false">关闭</ElButton>
      <ElButton type="primary" :loading="sending" :disabled="!detail?.finished_at && !detail?.interrupted" @click="resend">重新推送</ElButton>
    </template>
  </ElDialog>
</template>

<style scoped>
.history-tools {
  display: flex;
  gap: 10px;
  align-items: center;
  margin: 16px 0 10px;
  color: var(--manager-muted);
  white-space: nowrap;
}
.history-tools .el-input { max-width: 300px; margin-left: auto; }
.history-table {
  --manager-grid-columns: minmax(0, 2fr) minmax(0, 1fr) minmax(0, 1.3fr) 168px 76px 46px;
}
.history-table .manager-row > * { min-width: 0; }
.history-table :is(strong, span, small, time) {
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}
.history-table small { display: block; color: var(--manager-muted); }
.history-table time { color: var(--manager-ink-2); font-size: 12px; }
.history-table .el-tag { justify-self: start; }
.el-pagination { justify-content: center; padding: 12px 0; }
.history-detail { max-height: 60vh; overflow: auto; overflow-wrap: anywhere; }
.history-detail h3 { margin: 0; color: var(--manager-ink); }
.history-detail p { margin: 6px 0; color: var(--manager-muted); font-size: 12px; }
.history-detail pre {
  margin: 16px 0;
  padding: 14px;
  border-radius: 8px;
  background: var(--manager-hover);
  font: inherit;
  line-height: 1.7;
  white-space: pre-wrap;
}
.outcome { display: flex; justify-content: space-between; gap: 16px; padding: 8px 0; }
.outcome + .outcome { border-top: 1px solid var(--manager-line); }
.success { color: var(--manager-success); }
.failure { color: var(--manager-danger); }
@media (max-width: 760px) {
  .history-tools { flex-wrap: wrap; }
  .history-tools .el-input { flex: 1; min-width: 150px; }
  .history-table { --manager-grid-columns: minmax(0, 1fr) auto; }
  .history-table .manager-row-head { display: none; }
  .history-table .manager-row { gap: 4px 10px; padding: 12px 0; }
  .history-table .manager-row > :is(strong, span, time) { grid-column: 1; }
  .history-table .manager-row > .el-tag { grid-column: 2; grid-row: 1; }
  .history-table .el-button { grid-column: 2; grid-row: 2 / 5; }
}
</style>
