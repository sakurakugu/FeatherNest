<script setup lang="ts">
import '@feathernest/ui/styles/manager.css'
import { PageSectionShell, UniversalAvatar } from '@feathernest/ui'
import {
  ChatDotRound,
  ChatLineSquare,
  Check,
  Close,
  Delete,
  Pointer,
  Refresh,
  RefreshLeft,
  Search,
} from '@element-plus/icons-vue'
import {
  ElButton,
  ElCheckbox,
  ElDialog,
  ElIcon,
  ElInput,
  ElMessage,
  ElOption,
  ElPagination,
  ElPopconfirm,
  ElPopover,
  ElSelect,
  ElTooltip,
} from 'element-plus'
import { computed, onMounted, ref, watch } from 'vue'
import { watchDebounced } from '@vueuse/core'
import { 获取API错误消息 } from '../../../../shared/api'
import {
  删除评论 as 请求删除评论,
  回复评论 as 请求回复评论,
  恢复评论 as 请求恢复评论,
  批量操作评论 as 请求批量操作评论,
  更新评论状态 as 请求更新评论状态,
  获取评论管理列表 as 请求获取评论管理列表,
} from '../../api'
import type {
  评论路径统计,
  评论批量操作,
  评论排序选项值,
  评论筛选状态,
  评论统计信息,
  评论管理信息,
  评论状态,
} from '../../types'

const 每页条数 = 20

// 列表数据
const 评论列表 = ref<评论管理信息[]>([])
const 统计 = ref<评论统计信息>({
  total: 0,
  pending: 0,
  approved: 0,
  rejected: 0,
  trash: 0,
  paths: [],
})
const 总数 = ref(0)
const 当前页 = ref(1)
const 加载中 = ref(false)
const 列表容器 = ref<HTMLElement | null>(null)

// 筛选与排序
const 状态筛选 = ref<评论筛选状态 | ''>('')
const 页面筛选 = ref<string | undefined>('')
const 搜索词 = ref('')
const 已应用搜索 = ref('')
const 排序值 = ref<评论排序选项值>('newest')

// 批量选择与单条操作状态
const 选中ID = ref<string[]>([])
const 操作中ID = ref<string | null>(null)

// 回复弹窗
const 回复弹窗打开 = ref(false)
const 回复目标 = ref<评论管理信息 | null>(null)
const 回复内容 = ref('')
const 回复提交中 = ref(false)

let 请求序号 = 0

const 回收站模式 = computed(() => 状态筛选.value === 'trash')
const 操作中 = computed(() => 操作中ID.value !== null)

const 状态选项: Array<{ label: string; value: 评论筛选状态 | '' }> = [
  { label: '全部评论', value: '' },
  { label: '待审核', value: 'pending' },
  { label: '已通过', value: 'approved' },
  { label: '已拒绝', value: 'rejected' },
  { label: '回收站', value: 'trash' },
]

const 排序选项: Array<{ label: string; value: 评论排序选项值 }> = [
  { label: '最新评论', value: 'newest' },
  { label: '最旧评论', value: 'oldest' },
  { label: '点赞最多', value: 'hot' },
]

// 统计卡片顺序与筛选联动
const 统计卡列表 = computed<Array<{ key: 评论筛选状态; label: string; count: number }>>(() => [
  { key: 'pending', label: '待审核', count: 统计.value.pending },
  { key: 'approved', label: '已通过', count: 统计.value.approved },
  { key: 'rejected', label: '已拒绝', count: 统计.value.rejected },
  { key: 'trash', label: '回收站', count: 统计.value.trash },
])

const 当前页全选 = computed(
  () => 评论列表.value.length > 0 && 评论列表.value.every((评论) => 选中ID.value.includes(评论.id)),
)
const 部分选中 = computed(() => 选中ID.value.length > 0 && !当前页全选.value)

const 空状态文案 = computed(() => {
  if (回收站模式.value) return '回收站暂无评论'
  if (已应用搜索.value || 页面筛选.value || 状态筛选.value) return '没有符合条件的评论'
  return '暂无评论'
})

/* ==========================================================================
   数据请求
   ========================================================================== */
function 构建排序参数() {
  if (排序值.value === 'oldest') return { sortBy: 'created_at' as const, sortOrder: 'asc' as const }
  if (排序值.value === 'hot') return { sortBy: 'like_count' as const, sortOrder: 'desc' as const }
  return { sortBy: 'created_at' as const, sortOrder: 'desc' as const }
}

async function 拉取评论(选项: { 重置滚动?: boolean } = {}) {
  const 序号 = ++请求序号
  加载中.value = true
  try {
    const 排序参数 = 构建排序参数()
    const 数据 = await 请求获取评论管理列表({
      page: 当前页.value,
      pageSize: 每页条数,
      status: 状态筛选.value && 状态筛选.value !== 'trash' ? 状态筛选.value : undefined,
      isDeleted: 回收站模式.value,
      path: 页面筛选.value || undefined,
      search: 已应用搜索.value || undefined,
      sortBy: 排序参数.sortBy,
      sortOrder: 排序参数.sortOrder,
    })
    if (序号 !== 请求序号) return

    评论列表.value = 数据.items
    统计.value = 数据.counts
    总数.value = 数据.total
    当前页.value = 数据.page
    if (选项.重置滚动 && 列表容器.value) 列表容器.value.scrollTop = 0

    // 当前页被删空时回退到最后一页，避免停在空白页
    if (数据.items.length === 0 && 数据.page > 1 && 数据.pages < 数据.page) {
      当前页.value = Math.max(1, 数据.pages)
      void 拉取评论()
    }
  } catch (错误) {
    记录加载错误(错误)
    ElMessage.error(获取API错误消息(错误, '加载评论列表失败'))
  } finally {
    if (序号 === 请求序号) 加载中.value = false
  }
}

function 记录加载错误(错误: unknown) {
  console.error('评论管理：加载评论列表失败', { 页面: 当前页.value, 状态: 状态筛选.value, 错误 })
}

// 筛选条件或排序变化时回到第一页
watch([状态筛选, 页面筛选, 已应用搜索, 排序值], () => {
  当前页.value = 1
  选中ID.value = []
  void 拉取评论({ 重置滚动: true })
})

watchDebounced(
  搜索词,
  (值) => {
    已应用搜索.value = 值.trim()
  },
  { debounce: 300 },
)

/* ==========================================================================
   统计卡片与筛选
   ========================================================================== */
function 统计是否激活(key: 评论筛选状态) {
  if (key === 'trash') return 回收站模式.value
  return !回收站模式.value && 状态筛选.value === key
}

function 切换统计分类(key: 评论筛选状态) {
  // 再次点击当前统计卡片时回到全部评论
  状态筛选.value = 统计是否激活(key) ? '' : key
}

function 路径选项文案(项: 评论路径统计) {
  const 标题 = 项.title?.trim()
  return 标题 ? `${项.path} · ${标题}（${项.count}）` : `${项.path}（${项.count}）`
}

function 切换页码(页码: number) {
  当前页.value = 页码
  选中ID.value = []
  void 拉取评论({ 重置滚动: true })
}

function 刷新列表() {
  void 拉取评论()
}

/* ==========================================================================
   批量选择
   ========================================================================== */
function 切换选中(id: string) {
  选中ID.value = 选中ID.value.includes(id)
    ? 选中ID.value.filter((项) => 项 !== id)
    : [...选中ID.value, id]
}

function 切换全选(选中: string | number | boolean) {
  选中ID.value = 选中 ? 评论列表.value.map((评论) => 评论.id) : []
}

function 清空选中() {
  选中ID.value = []
}

/* ==========================================================================
   单条操作：审核 / 删除 / 恢复 / 回复
   ========================================================================== */
async function 审核评论(评论: 评论管理信息, 状态: 评论状态) {
  if (操作中.value) return
  操作中ID.value = 评论.id
  try {
    await 请求更新评论状态(评论.id, 状态)
    ElMessage.success(状态 === 'approved' ? '评论已通过，前台可见' : '评论已拒绝，前台不可见')
    await 拉取评论()
  } catch (错误) {
    console.error('评论管理：更新评论状态失败', { id: 评论.id, 状态, 错误 })
    ElMessage.error(获取API错误消息(错误, '操作失败'))
  } finally {
    操作中ID.value = null
  }
}

async function 删除评论记录(评论: 评论管理信息, permanent: boolean) {
  if (操作中.value) return
  操作中ID.value = 评论.id
  try {
    await 请求删除评论(评论.id, permanent)
    ElMessage.success(permanent ? '评论已彻底删除' : '评论已移入回收站')
    await 拉取评论()
  } catch (错误) {
    console.error('评论管理：删除评论失败', { id: 评论.id, permanent, 错误 })
    ElMessage.error(获取API错误消息(错误, permanent ? '彻底删除失败' : '删除失败'))
  } finally {
    操作中ID.value = null
  }
}

async function 恢复评论记录(评论: 评论管理信息) {
  if (操作中.value) return
  操作中ID.value = 评论.id
  try {
    await 请求恢复评论(评论.id)
    ElMessage.success('评论已恢复')
    await 拉取评论()
  } catch (错误) {
    console.error('评论管理：恢复评论失败', { id: 评论.id, 错误 })
    ElMessage.error(获取API错误消息(错误, '恢复失败'))
  } finally {
    操作中ID.value = null
  }
}

async function 执行批量操作(action: 评论批量操作) {
  if (!选中ID.value.length || 操作中.value) return
  操作中ID.value = 'batch'
  try {
    const 结果 = await 请求批量操作评论([...选中ID.value], action)
    const 操作文案 = action === 'approve' ? '通过' : action === 'reject' ? '拒绝' : '删除'
    ElMessage.success(`已批量${操作文案} ${结果.updated} 条评论`)
    选中ID.value = []
    await 拉取评论()
  } catch (错误) {
    console.error('评论管理：批量操作失败', { action, 数量: 选中ID.value.length, 错误 })
    ElMessage.error(获取API错误消息(错误, '批量操作失败'))
  } finally {
    操作中ID.value = null
  }
}

function 打开回复(评论: 评论管理信息) {
  回复目标.value = 评论
  回复内容.value = ''
  回复弹窗打开.value = true
}

function 关闭回复() {
  if (回复提交中.value) return
  回复弹窗打开.value = false
  回复目标.value = null
  回复内容.value = ''
}

async function 提交回复() {
  const 内容 = 回复内容.value.trim()
  if (!内容) {
    ElMessage.warning('请输入回复内容')
    return
  }
  if (!回复目标.value || 回复提交中.value) return
  回复提交中.value = true
  try {
    await 请求回复评论(回复目标.value.id, 内容)
    ElMessage.success('回复已发送')
    回复弹窗打开.value = false
    回复目标.value = null
    回复内容.value = ''
    await 拉取评论()
  } catch (错误) {
    console.error('评论管理：回复评论失败', { id: 回复目标.value?.id, 错误 })
    ElMessage.error(获取API错误消息(错误, '回复失败'))
  } finally {
    回复提交中.value = false
  }
}

/* ==========================================================================
   展示辅助
   ========================================================================== */
function 状态文案(状态: 评论状态) {
  if (状态 === 'approved') return '已通过'
  if (状态 === 'rejected') return '已拒绝'
  return '待审核'
}

function 状态点类(状态: 评论状态) {
  if (状态 === 'approved') return 'manager-dot--success'
  if (状态 === 'rejected') return 'manager-dot--danger'
  return 'manager-dot--warning'
}

function 补零(值: number) {
  return String(值).padStart(2, '0')
}

function 完整时间(时间: string | null) {
  if (!时间) return '—'
  const 日期 = new Date(时间)
  if (Number.isNaN(日期.getTime())) return '—'
  return `${日期.getFullYear()}-${补零(日期.getMonth() + 1)}-${补零(日期.getDate())} ${补零(日期.getHours())}:${补零(日期.getMinutes())}`
}

function 相对时间(时间: string | null) {
  if (!时间) return '—'
  const 时间戳 = new Date(时间).getTime()
  if (Number.isNaN(时间戳)) return '—'
  const 差值 = Date.now() - 时间戳
  const 分钟数 = Math.floor(差值 / 60000)
  if (分钟数 < 1) return '刚刚'
  if (分钟数 < 60) return `${分钟数} 分钟前`
  const 今天零点 = new Date().setHours(0, 0, 0, 0)
  const 目标零点 = new Date(时间戳).setHours(0, 0, 0, 0)
  const 天数 = Math.round((今天零点 - 目标零点) / 86400000)
  if (天数 <= 0) return `${Math.floor(差值 / 3600000)} 小时前`
  if (天数 === 1) return '昨天'
  if (天数 < 7) return `${天数} 天前`
  const 日期 = new Date(时间戳)
  if (日期.getFullYear() === new Date().getFullYear()) {
    return `${补零(日期.getMonth() + 1)}-${补零(日期.getDate())}`
  }
  return `${日期.getFullYear()}-${补零(日期.getMonth() + 1)}-${补零(日期.getDate())}`
}

onMounted(() => {
  void 拉取评论()
})
</script>

<template>
  <div class="page-container">
    <PageSectionShell
      class="comments-shell"
      title="评论管理"
      :icon="ChatDotRound"
      title-tag="h2"
      fill-body
    >
      <div class="manager-page comments-manager">
        <!-- 统计卡片：点击切换筛选 -->
        <section class="comment-stats" aria-label="评论统计">
          <button
            v-for="卡片 in 统计卡列表"
            :key="卡片.key"
            type="button"
            class="comment-stat"
            :class="{ 'is-active': 统计是否激活(卡片.key) }"
            :aria-pressed="统计是否激活(卡片.key)"
            @click="切换统计分类(卡片.key)"
          >
            <span class="comment-stat__label">
              <i class="comment-stat__dot" :class="`comment-stat__dot--${卡片.key}`" />
              {{ 卡片.label }}
            </span>
            <span class="comment-stat__count">{{ 卡片.count }}</span>
          </button>
        </section>

        <!-- 工具栏 -->
        <div class="manager-toolbar comment-toolbar">
          <div class="comment-toolbar__filters">
            <ElSelect
              v-model="状态筛选"
              class="comment-select comment-select--status"
              placeholder="全部评论"
              aria-label="状态筛选"
            >
              <ElOption
                v-for="选项 in 状态选项"
                :key="选项.value"
                :label="选项.label"
                :value="选项.value"
              />
            </ElSelect>
            <ElSelect
              v-model="页面筛选"
              class="comment-select comment-select--path"
              placeholder="全部页面"
              clearable
              filterable
              aria-label="目标页面筛选"
            >
              <ElOption label="全部页面" value="" />
              <ElOption
                v-for="项 in 统计.paths"
                :key="项.path"
                :label="路径选项文案(项)"
                :value="项.path"
              />
            </ElSelect>
            <ElInput
              v-model="搜索词"
              class="comment-search"
              placeholder="搜索昵称、内容或邮箱"
              clearable
              maxlength="200"
              :prefix-icon="Search"
              aria-label="搜索评论"
            />
            <ElSelect v-model="排序值" class="comment-select comment-select--sort" aria-label="评论排序">
              <ElOption
                v-for="选项 in 排序选项"
                :key="选项.value"
                :label="选项.label"
                :value="选项.value"
              />
            </ElSelect>
            <ElButton class="comment-refresh" :loading="加载中" :icon="Refresh" @click="刷新列表">
              刷新
            </ElButton>
          </div>
        </div>

        <!-- 批量操作条 -->
        <div v-if="选中ID.length && !回收站模式" class="comment-batch">
          <span class="comment-batch__count">
            已选 <strong>{{ 选中ID.length }}</strong> 条
          </span>
          <div class="comment-batch__actions">
            <ElButton size="small" :disabled="操作中" @click="执行批量操作('approve')">
              批量通过
            </ElButton>
            <ElButton size="small" :disabled="操作中" @click="执行批量操作('reject')">
              批量拒绝
            </ElButton>
            <ElPopconfirm
              title="确定删除选中的评论？删除后可在回收站恢复。"
              @confirm="执行批量操作('delete')"
            >
              <template #reference>
                <ElButton size="small" type="danger" plain :disabled="操作中">批量删除</ElButton>
              </template>
            </ElPopconfirm>
            <ElButton size="small" text :disabled="操作中" @click="清空选中">取消选择</ElButton>
          </div>
        </div>

        <!-- 评论列表 -->
        <div
          ref="列表容器"
          v-loading="加载中"
          class="manager-list-body comment-list-body"
          :aria-busy="加载中"
        >
          <div v-if="!评论列表.length && !加载中" class="manager-empty">
            {{ 空状态文案 }}
          </div>

          <div v-else class="manager-table comment-table" role="table" aria-label="评论列表">
            <div class="manager-row manager-row-head comment-row" role="row">
              <div class="comment-check" role="columnheader">
                <ElCheckbox
                  v-if="!回收站模式"
                  :model-value="当前页全选"
                  :indeterminate="部分选中"
                  aria-label="全选当前页评论"
                  @change="切换全选"
                />
              </div>
              <div role="columnheader">评论者</div>
              <div role="columnheader">内容</div>
              <div role="columnheader">目标页面</div>
              <div role="columnheader">时间</div>
              <div class="comment-likes-head" role="columnheader">点赞</div>
              <div role="columnheader">状态</div>
              <div class="manager-column-actions manager-fixed-actions" role="columnheader">
                操作
              </div>
            </div>

            <div v-for="评论 in 评论列表" :key="评论.id" class="manager-row comment-row" role="row">
              <div class="comment-check" role="cell">
                <ElCheckbox
                  v-if="!回收站模式"
                  :model-value="选中ID.includes(评论.id)"
                  :aria-label="`选择 ${评论.nickname} 的评论`"
                  @change="切换选中(评论.id)"
                />
              </div>

              <div class="manager-cell comment-author" role="cell">
                <UniversalAvatar :src="评论.avatar" :text="评论.nickname" :size="32" />
                <div class="comment-author__main">
                  <div class="comment-author__name">
                    <span class="comment-name" :title="评论.nickname">{{ 评论.nickname }}</span>
                    <span v-if="评论.is_admin" class="comment-badge comment-badge--admin">站长</span>
                    <span v-if="评论.status === 'pending'" class="comment-badge comment-badge--pending">
                      待审核
                    </span>
                  </div>
                  <span v-if="评论.email" class="comment-author__email" :title="评论.email">
                    {{ 评论.email }}
                  </span>
                </div>
              </div>

              <div class="manager-cell comment-content" role="cell">
                <span v-if="评论.parent_id" class="comment-reply-to">
                  回复 @{{ 评论.reply_to_nickname || '已删除的评论' }}
                </span>
                <ElPopover
                  placement="bottom-start"
                  :width="360"
                  trigger="click"
                  popper-class="manager-popover comment-popover"
                >
                  <template #reference>
                    <button type="button" class="comment-content__text" :title="评论.content">
                      {{ 评论.content }}
                    </button>
                  </template>
                  <div class="comment-popover__body">
                    <p class="comment-popover__content">{{ 评论.content }}</p>
                    <div class="comment-popover__meta">
                      <span>时间：{{ 完整时间(评论.created_at) }}</span>
                      <span v-if="评论.email">邮箱：{{ 评论.email }}</span>
                      <span>目标：{{ 评论.target_title || 评论.target_path }}</span>
                      <span v-if="评论.ip_address">IP：{{ 评论.ip_address }}</span>
                      <span v-if="评论.user_agent" class="comment-popover__ua">
                        浏览器：{{ 评论.user_agent }}
                      </span>
                    </div>
                  </div>
                </ElPopover>
              </div>

              <div class="manager-cell comment-target" role="cell">
                <span class="comment-target__title" :title="评论.target_title || undefined">
                  {{ 评论.target_title || '未命名页面' }}
                </span>
                <span class="comment-target__path" :title="评论.target_path">
                  {{ 评论.target_path }}
                </span>
              </div>

              <div class="manager-cell" role="cell">
                <ElTooltip
                  :content="完整时间(评论.created_at)"
                  placement="top"
                  popper-class="manager-date-tooltip"
                >
                  <span class="manager-date">{{ 相对时间(评论.created_at) }}</span>
                </ElTooltip>
              </div>

              <div class="manager-cell comment-likes" role="cell">
                <ElIcon><Pointer /></ElIcon>
                <span>{{ 评论.like_count }}</span>
              </div>

              <div class="manager-cell" role="cell">
                <span class="manager-status">
                  <i :class="状态点类(评论.status)" />
                  {{ 状态文案(评论.status) }}
                </span>
              </div>

              <div class="manager-fixed-actions" role="cell">
                <div class="manager-ops comment-ops">
                  <template v-if="回收站模式">
                    <button
                      type="button"
                      title="恢复评论"
                      aria-label="恢复评论"
                      :disabled="操作中"
                      @click="恢复评论记录(评论)"
                    >
                      <ElIcon><RefreshLeft /></ElIcon>
                    </button>
                    <ElPopconfirm
                      title="彻底删除后无法恢复，确定继续？"
                      width="220"
                      @confirm="删除评论记录(评论, true)"
                    >
                      <template #reference>
                        <button
                          type="button"
                          class="manager-delete"
                          title="彻底删除"
                          aria-label="彻底删除"
                          :disabled="操作中"
                        >
                          <ElIcon><Delete /></ElIcon>
                        </button>
                      </template>
                    </ElPopconfirm>
                  </template>
                  <template v-else>
                    <button
                      type="button"
                      title="通过"
                      aria-label="通过"
                      :disabled="评论.status === 'approved' || 操作中"
                      @click="审核评论(评论, 'approved')"
                    >
                      <ElIcon><Check /></ElIcon>
                    </button>
                    <button
                      type="button"
                      title="拒绝"
                      aria-label="拒绝"
                      :disabled="评论.status === 'rejected' || 操作中"
                      @click="审核评论(评论, 'rejected')"
                    >
                      <ElIcon><Close /></ElIcon>
                    </button>
                    <button
                      type="button"
                      title="回复评论"
                      aria-label="回复评论"
                      :disabled="操作中"
                      @click="打开回复(评论)"
                    >
                      <ElIcon><ChatLineSquare /></ElIcon>
                    </button>
                    <ElPopconfirm
                      title="删除后进入回收站，可随时恢复。"
                      width="220"
                      @confirm="删除评论记录(评论, false)"
                    >
                      <template #reference>
                        <button
                          type="button"
                          class="manager-delete"
                          title="删除"
                          aria-label="删除"
                          :disabled="操作中"
                        >
                          <ElIcon><Delete /></ElIcon>
                        </button>
                      </template>
                    </ElPopconfirm>
                  </template>
                </div>
              </div>
            </div>
          </div>
        </div>

        <!-- 分页 -->
        <div class="comment-pagination">
          <ElPagination
            layout="prev, pager, next, total"
            :total="总数"
            :page-size="每页条数"
            :current-page="当前页"
            :pager-count="7"
            background
            @current-change="切换页码"
          />
        </div>
      </div>
    </PageSectionShell>

    <!-- 回复弹窗 -->
    <ElDialog
      v-model="回复弹窗打开"
      class="manager-dialog comment-reply-dialog"
      width="560px"
      align-center
      append-to-body
      :lock-scroll="false"
      :close-on-click-modal="!回复提交中"
      :close-on-press-escape="!回复提交中"
      :show-close="!回复提交中"
      @closed="关闭回复"
    >
      <template #header>
        <div class="manager-dialog-header">
          <i />
          <strong>回复评论</strong>
          <span>以站长身份回复，回复后直接显示在前台</span>
        </div>
      </template>
      <div class="manager-dialog-form comment-reply-dialog__body">
        <div v-if="回复目标" class="comment-quote">
          <div class="comment-quote__head">
            <UniversalAvatar :src="回复目标.avatar" :text="回复目标.nickname" :size="28" />
            <span class="comment-quote__name">{{ 回复目标.nickname }}</span>
            <span v-if="回复目标.is_admin" class="comment-badge comment-badge--admin">站长</span>
            <span class="comment-quote__time">{{ 相对时间(回复目标.created_at) }}</span>
          </div>
          <p class="comment-quote__content">{{ 回复目标.content }}</p>
          <span class="comment-quote__target">
            {{ 回复目标.target_title || 回复目标.target_path }}
          </span>
        </div>
        <ElInput
          v-model="回复内容"
          type="textarea"
          :rows="6"
          maxlength="2000"
          show-word-limit
          resize="vertical"
          placeholder="写下你要回复的内容…"
          @keydown.ctrl.enter="提交回复"
          @keydown.meta.enter="提交回复"
        />
      </div>
      <template #footer>
        <div class="manager-dialog-footer">
          <span>回复会直接显示在评论区</span>
          <ElButton text :disabled="回复提交中" @click="回复弹窗打开 = false">取消</ElButton>
          <ElButton
            type="primary"
            :loading="回复提交中"
            :disabled="!回复内容.trim()"
            @click="提交回复"
          >
            发送回复
          </ElButton>
        </div>
      </template>
    </ElDialog>
  </div>
</template>

<style scoped>
/* ==========================================================================
   页面骨架：保留 PageSectionShell 页头，主体铺满剩余高度
   ========================================================================== */
.page-container {
  display: flex;
  flex-direction: column;
  height: 100%;
  box-sizing: border-box;
  overflow: hidden;
  padding: 24px;
}

.comments-shell {
  flex: 1;
  min-height: 0;
}

.comments-manager {
  --comment-avatar-size: 32px;
  flex: 1;
  min-height: 0;
  height: auto;
  padding: 0;
  overflow: hidden;
  background: transparent;
}

.comments-shell :deep(.page-section-shell__body) {
  min-height: 0;
}

/* ==========================================================================
   统计卡片
   ========================================================================== */
.comment-stats {
  display: grid;
  flex: none;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 10px;
}

.comment-stat {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  min-width: 0;
  padding: 11px 14px;
  border: 1px solid var(--manager-line);
  border-radius: 7px;
  background: var(--manager-bg);
  color: var(--manager-ink-2);
  font: inherit;
  cursor: pointer;
  transition:
    border-color 0.14s,
    background 0.14s;
}

.comment-stat:hover {
  border-color: var(--el-border-color-dark, #d4d7de);
}

.comment-stat.is-active {
  border-color: var(--el-color-primary);
  background: var(--el-color-primary-light-9);
}

.comment-stat__label {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  min-width: 0;
  color: var(--manager-muted);
  font-size: 12px;
  white-space: nowrap;
}

.comment-stat__dot {
  flex: none;
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--manager-muted);
}

.comment-stat__dot--pending {
  background: var(--manager-warning);
}

.comment-stat__dot--approved {
  background: var(--manager-success);
}

.comment-stat__dot--rejected {
  background: var(--manager-danger);
}

.comment-stat__dot--trash {
  background: var(--manager-placeholder);
}

.comment-stat__count {
  flex: none;
  color: var(--manager-ink);
  font-family: ui-monospace, 'SF Mono', Consolas, monospace;
  font-size: 18px;
  font-weight: 600;
  line-height: 1;
  font-variant-numeric: tabular-nums;
}

/* ==========================================================================
   工具栏
   ========================================================================== */
.comment-toolbar {
  margin-top: 14px;
}

.comment-toolbar__filters {
  display: flex;
  flex: 1;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  min-width: 0;
}

.comment-toolbar :deep(.el-select__wrapper),
.comment-toolbar :deep(.el-input__wrapper) {
  min-height: 30px;
  border-radius: 5px;
  font-size: 12px;
}

.comment-toolbar :deep(.el-button) {
  height: 30px;
  border-radius: 5px;
  font-size: 12px;
}

.comment-select--status {
  width: 118px;
}

.comment-select--path {
  width: 230px;
}

.comment-select--sort {
  width: 118px;
}

.comment-search {
  flex: 1 1 210px;
  width: auto;
  min-width: 170px;
  max-width: 320px;
}

.comment-refresh {
  flex: none;
}

/* ==========================================================================
   批量操作条
   ========================================================================== */
.comment-batch {
  display: flex;
  flex: none;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
  margin-top: 12px;
  padding: 8px 12px;
  border: 1px solid var(--el-color-primary-light-7);
  border-radius: 6px;
  background: var(--el-color-primary-light-9);
}

.comment-batch__count {
  color: var(--manager-ink-2);
  font-size: 12px;
}

.comment-batch__count strong {
  color: var(--el-color-primary);
  font-family: ui-monospace, 'SF Mono', Consolas, monospace;
}

.comment-batch__actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.comment-batch :deep(.el-button) {
  border-radius: 5px;
  font-size: 12px;
}

/* ==========================================================================
   列表
   ========================================================================== */
.comment-list-body {
  margin-top: 6px;
  /* 始终预留滚动条轨道，切换筛选时内容宽度不抖动 */
  scrollbar-gutter: stable;
}

.comment-table {
  --manager-grid-columns: 34px minmax(180px, 1.1fr) minmax(260px, 2fr) minmax(140px, 1fr) 132px 62px 88px
    118px;
  min-width: 1120px;
}

.comment-row {
  gap: 16px;
}

.comment-check {
  display: flex;
  align-items: center;
  justify-content: center;
  min-width: 0;
}

.comment-check :deep(.el-checkbox) {
  height: auto;
}

.comment-author {
  display: flex;
  align-items: center;
  gap: 9px;
  min-width: 0;
}

.comment-author__main {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.comment-author__name {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}

.comment-name {
  overflow: hidden;
  color: var(--manager-ink);
  font-size: 12.5px;
  font-weight: 500;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.comment-badge {
  flex: none;
  padding: 0 5px;
  border-radius: 3px;
  font-size: 10px;
  line-height: 16px;
  white-space: nowrap;
}

.comment-badge--admin {
  background: var(--el-color-primary-light-9);
  color: var(--el-color-primary);
}

.comment-badge--pending {
  background: var(--el-color-warning-light-9);
  color: var(--el-color-warning-dark-2);
}

.comment-author__email {
  overflow: hidden;
  color: var(--manager-muted);
  font-size: 11px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.comment-content {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
}

.comment-reply-to {
  overflow: hidden;
  color: var(--manager-muted);
  font-size: 11px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.comment-content__text {
  display: -webkit-box;
  width: 100%;
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--manager-ink-2);
  font: inherit;
  font-size: 12px;
  line-height: 1.55;
  text-align: left;
  word-break: break-word;
  cursor: pointer;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  overflow: hidden;
}

.comment-content__text:hover {
  color: var(--manager-ink);
}

.comment-target {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.comment-target__title {
  overflow: hidden;
  color: var(--manager-ink-2);
  font-size: 12px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.comment-target__path {
  overflow: hidden;
  color: var(--manager-muted);
  font-family: ui-monospace, 'SF Mono', Consolas, monospace;
  font-size: 10.5px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.comment-likes {
  display: flex;
  align-items: center;
  gap: 4px;
  color: var(--manager-muted);
  font-size: 12px;
  font-variant-numeric: tabular-nums;
}

.comment-likes .el-icon {
  font-size: 13px;
}

.comment-likes-head {
  text-align: left;
}

.comment-ops {
  gap: 1px;
}

.comment-ops .el-icon {
  font-size: 14px;
}

/* 内容全文弹层 */
.comment-popover .comment-popover__body {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.comment-popover .comment-popover__content {
  max-height: 40vh;
  margin: 0;
  overflow-y: auto;
  color: var(--manager-ink);
  font-size: 12.5px;
  line-height: 1.7;
  white-space: pre-wrap;
  word-break: break-word;
  scrollbar-gutter: stable;
}

.comment-popover .comment-popover__meta {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding-top: 9px;
  border-top: 1px solid var(--manager-line-soft);
  color: var(--manager-muted);
  font-size: 11px;
  word-break: break-all;
}

.comment-popover .comment-popover__ua {
  line-height: 1.5;
}

/* 分页 */
.comment-pagination {
  display: flex;
  flex: none;
  align-items: center;
  justify-content: flex-end;
  padding: 10px 0 4px;
}

.comment-pagination :deep(.el-pagination) {
  font-size: 12px;
}

/* ==========================================================================
   回复弹窗
   ========================================================================== */
.comment-reply-dialog__body {
  display: flex;
  flex-direction: column;
  gap: 14px;
  max-height: calc(90dvh - 160px);
}

.comment-quote {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 10px 12px;
  border: 1px solid var(--manager-line);
  border-left: 3px solid var(--el-color-primary);
  border-radius: 6px;
  background: var(--manager-hover);
}

.comment-quote__head {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.comment-quote__name {
  overflow: hidden;
  color: var(--manager-ink);
  font-size: 12px;
  font-weight: 500;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.comment-quote__time {
  margin-left: auto;
  flex: none;
  color: var(--manager-placeholder);
  font-size: 11px;
}

.comment-quote__content {
  display: -webkit-box;
  margin: 0;
  overflow: hidden;
  color: var(--manager-ink-2);
  font-size: 12px;
  line-height: 1.6;
  white-space: pre-wrap;
  word-break: break-word;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 3;
}

.comment-quote__target {
  overflow: hidden;
  color: var(--manager-muted);
  font-size: 11px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* ==========================================================================
   窄屏适配
   ========================================================================== */
@media (max-width: 768px) {
  .page-container {
    padding: 16px;
  }

  .comment-stats {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .comment-toolbar {
    flex-wrap: wrap;
  }

  .comment-toolbar__filters {
    flex: 1 1 100%;
  }

  .comment-select--path {
    flex: 1 1 100%;
    width: auto;
  }

  .comment-search {
    flex: 1 1 100%;
    max-width: none;
  }

  .comment-select--status,
  .comment-select--sort {
    flex: 1 1 0;
    width: auto;
  }

  .comment-row {
    gap: 12px;
  }

  .comment-pagination {
    justify-content: center;
    padding: 10px 0;
  }

  .comment-pagination :deep(.el-pagination__total) {
    display: none;
  }
}
</style>
