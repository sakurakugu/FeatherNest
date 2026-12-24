<script setup lang="ts">
import '@feathernest/ui/styles/manager.css'
import {
  BaseDialog,
  RefreshButton,
  SortDirectionIcon,
  UniversalAvatar,
  使用长按选择,
} from '@feathernest/ui'
import {
  ChatLineSquare,
  Check,
  Close,
  Delete,
  Filter,
  MoreFilled,
  RefreshLeft,
  Search,
} from '@element-plus/icons-vue'
import {
  ElButton,
  ElCheckbox,
  ElIcon,
  ElInput,
  ElMessage,
  ElPopconfirm,
  ElPopover,
  ElSkeleton,
  ElTooltip,
} from 'element-plus'
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { useInfiniteScroll, useStorage, watchDebounced } from '@vueuse/core'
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
  评论排序方向,
  评论排序字段,
  评论筛选状态,
  评论统计信息,
  评论管理信息,
  评论状态,
} from '../../types'

const 每页条数 = 20

/** 待审核数量变化时通知侧栏刷新角标 */
const emit = defineEmits<{ 'comment-pending-count-change': [count: number] }>()

/** 页签值：空字符串表示「全部」，'trash' 表示回收站 */
type 页签值 = 评论状态 | ''

// 列表与加载状态
const 初始加载中 = ref(true)
const 刷新中 = ref(false)
const 加载更多中 = ref(false)
const 加载失败 = ref(false)
const 失败请求为追加 = ref(false)
const 列表容器 = ref<HTMLElement | null>(null)
const 评论列表 = ref<评论管理信息[]>([])
const 分页 = ref({ page: 0, pageSize: 每页条数, total: 0, pageCount: 0 })
const 统计 = ref<评论统计信息>({
  total: 0,
  pending: 0,
  approved: 0,
  rejected: 0,
  trash: 0,
  paths: [],
})

const route = useRoute()
// 筛选与排序
const 状态筛选 = ref<评论筛选状态 | ''>('')
const 路径筛选 = ref('')
const 搜索词 = ref('')
const 已应用搜索 = ref('')

// 支持从顶栏全站搜索结果带入关键词
watch(
  () => route.query.search,
  (值) => {
    const 关键词 = typeof 值 === 'string' ? 值 : ''
    if (搜索词.value === 关键词 && 已应用搜索.value === 关键词.trim()) return
    搜索词.value = 关键词
    已应用搜索.value = 关键词.trim()
  },
  { immediate: true },
)
const 排序字段 = ref<评论排序字段 | ''>('')
const 排序方向 = ref<评论排序方向>('desc')

// 多选模式：默认不显示复选框，长按任意一条评论进入
const 多选模式 = ref(false)

// 视图与列显隐
const 视图 = useStorage<'table' | 'cards'>('feathernest.comment-manager.view', 'table')
const 评论列 = [
  { value: 'author', label: '评论者', width: 'minmax(180px, 1.1fr)', minWidth: 180 },
  { value: 'content', label: '内容', width: 'minmax(260px, 2fr)', minWidth: 260 },
  { value: 'target', label: '目标页面', width: 'minmax(140px, 1fr)', minWidth: 140 },
  { value: 'date', label: '时间', width: '132px', minWidth: 132 },
  { value: 'likes', label: '点赞', width: '62px', minWidth: 62 },
  { value: 'status', label: '状态', width: '88px', minWidth: 88 },
] as const
type 评论列值 = (typeof 评论列)[number]['value']
const 可见列 = useStorage<评论列值[]>('feathernest.comment-manager.columns', [
  'author',
  'content',
  'target',
  'date',
  'likes',
  'status',
])
const 显示列 = computed(() => 评论列.filter((列) => 可见列.value.includes(列.value)))
// 多选时才插入复选框列，默认不占位
const 网格列 = computed(() =>
  [...(多选模式.value ? ['34px'] : []), ...显示列.value.map((列) => 列.width), '104px'].join(' '),
)
const 表格最小宽度 = computed(
  () =>
    `${(多选模式.value ? 34 : 0) + 显示列.value.reduce((总宽, 列) => 总宽 + 列.minWidth + 16, 0) + 104}px`,
)

// 批量选择与单条操作状态
const 选中ID = ref<string[]>([])
const 操作中ID = ref<string | null>(null)

// 回复弹窗
const 回复弹窗打开 = ref(false)
const 回复目标 = ref<评论管理信息 | null>(null)
const 回复内容 = ref('')
const 回复提交中 = ref(false)

// 排序选项
const 排序项 = [
  { value: 'created_at', label: '评论时间' },
  { value: 'like_count', label: '点赞数' },
  { value: 'nickname', label: '评论者' },
  { value: 'target_title', label: '目标页面' },
] as const

// 状态页签
const 状态页签: Array<{ value: 页签值; label: string }> = [
  { value: '', label: '全部' },
  { value: 'pending', label: '待审核' },
  { value: 'approved', label: '已通过' },
  { value: 'rejected', label: '已拒绝' },
]

let 请求序号 = 0

const 回收站模式 = computed(() => 状态筛选.value === 'trash')
const 操作中 = computed(() => 操作中ID.value !== null)
const 还有更多 = computed(() => 分页.value.page < 分页.value.pageCount)
const 显示骨架屏 = computed(() => 初始加载中.value && 评论列表.value.length === 0)
const 筛选条件数 = computed(() => (路径筛选.value ? 1 : 0))
const 当前列表全选 = computed(
  () => 评论列表.value.length > 0 && 评论列表.value.every((评论) => 选中ID.value.includes(评论.id)),
)
const 部分选中 = computed(() => 选中ID.value.length > 0 && !当前列表全选.value)
const 页头统计 = computed(() =>
  回收站模式.value
    ? `共 ${统计.value.trash} 条已删除评论`
    : `共 ${统计.value.total} 条评论 · ${统计.value.pending} 条待审核`,
)
const 空状态文案 = computed(() => {
  if (回收站模式.value) return '回收站暂无评论'
  if (已应用搜索.value || 路径筛选.value || 状态筛选.value) return '暂无符合条件的评论'
  return '暂无评论'
})

/* ==========================================================================
   数据请求
   ========================================================================== */
async function 拉取评论(追加 = false) {
  if (追加 && (加载更多中.value || 刷新中.value || 初始加载中.value || !还有更多.value)) return
  const 序号 = 追加 ? 请求序号 : ++请求序号
  const 请求页 = 追加 ? 分页.value.page + 1 : 1
  if (追加) {
    加载更多中.value = true
  } else {
    刷新中.value = !初始加载中.value
    加载更多中.value = false
  }
  加载失败.value = false
  try {
    const 数据 = await 请求获取评论管理列表({
      page: 请求页,
      pageSize: 每页条数,
      status:
        状态筛选.value && 状态筛选.value !== 'trash' ? (状态筛选.value as 评论状态) : undefined,
      isDeleted: 回收站模式.value,
      path: 路径筛选.value || undefined,
      search: 已应用搜索.value || undefined,
      sortBy: 排序字段.value || 'created_at',
      sortOrder: 排序方向.value,
    })
    if (序号 !== 请求序号) return

    评论列表.value = 追加 ? [...评论列表.value, ...数据.items] : 数据.items
    分页.value = {
      page: 数据.page,
      pageSize: 数据.page_size,
      total: 数据.total,
      pageCount: 数据.pages,
    }
    统计.value = 数据.counts
    emit('comment-pending-count-change', 数据.counts.pending)
    if (!追加) {
      选中ID.value = []
      多选模式.value = false
      if (列表容器.value) 列表容器.value.scrollTop = 0
    }
  } catch (错误) {
    if (序号 !== 请求序号) return
    加载失败.value = true
    失败请求为追加.value = 追加
    console.error('评论管理：加载评论列表失败', {
      页: 请求页,
      追加,
      状态: 状态筛选.value,
      错误,
    })
    ElMessage.error(获取API错误消息(错误, '加载评论列表失败'))
  } finally {
    if (序号 === 请求序号) {
      刷新中.value = false
      初始加载中.value = false
      加载更多中.value = false
    }
  }
}

function 页签计数(值: 页签值) {
  if (值 === '') return 统计.value.total
  return 统计.value[值]
}

function 切换状态(值: 页签值) {
  if (状态筛选.value === 值) return
  状态筛选.value = 值
}

function 切换回收站() {
  状态筛选.value = 回收站模式.value ? '' : 'trash'
}

function 切换路径(值: string) {
  路径筛选.value = 路径筛选.value === 值 ? '' : 值
}

function 切换排序(字段: 评论排序字段) {
  if (排序字段.value !== 字段) {
    排序字段.value = 字段
    排序方向.value = 'asc'
  } else if (排序方向.value === 'asc') {
    排序方向.value = 'desc'
  } else {
    排序字段.value = ''
    排序方向.value = 'desc'
  }
}

function 排序图标方向(字段: 评论排序字段): 'asc' | 'desc' | '' {
  if (排序字段.value !== 字段) return ''
  return 排序方向.value
}

function 清除筛选() {
  if (!路径筛选.value) return
  路径筛选.value = ''
}

function 切换列(列: 评论列值) {
  可见列.value = 可见列.value.includes(列)
    ? 可见列.value.filter((项) => 项 !== 列)
    : [...可见列.value, 列]
}

function 路径选项文案(项: 评论路径统计) {
  return 项.title?.trim() || 项.path
}

function 刷新列表() {
  void 拉取评论()
}

watch([状态筛选, 路径筛选, 已应用搜索, 排序字段, 排序方向], () => {
  void 拉取评论()
})

watchDebounced(
  搜索词,
  (值) => {
    已应用搜索.value = 值.trim()
  },
  { debounce: 300 },
)

useInfiniteScroll(列表容器, () => 拉取评论(true), {
  distance: 160,
  canLoadMore: () =>
    还有更多.value && !初始加载中.value && !刷新中.value && !加载更多中.value && !加载失败.value,
})

/* ==========================================================================
   批量选择：默认不显示复选框，长按任意一条评论进入多选
   ========================================================================== */
const { startLongPress, cancelLongPress, consumeLongPress } = 使用长按选择<评论管理信息>({
  getId: (评论) => 评论.id,
  onLongPress: (评论) => 进入多选(评论),
})

let 按下起点: { x: number; y: number } | null = null

function 进入多选(评论: 评论管理信息) {
  if (回收站模式.value) return
  多选模式.value = true
  if (!选中ID.value.includes(评论.id)) {
    选中ID.value = [...选中ID.value, 评论.id]
  }
}

function 退出多选() {
  多选模式.value = false
  选中ID.value = []
}

/** 按下时记录起点并启动长按计时；移动超过阈值视为滚动，取消长按 */
function 处理行按下(评论: 评论管理信息, event: PointerEvent) {
  if (回收站模式.value) return
  按下起点 = { x: event.clientX, y: event.clientY }
  startLongPress(评论, event)
}

function 处理行移动(评论: 评论管理信息, event: PointerEvent) {
  if (!按下起点) return
  if (Math.abs(event.clientX - 按下起点.x) > 8 || Math.abs(event.clientY - 按下起点.y) > 8) {
    cancelLongPress(评论)
  }
}

function 处理行抬起(评论: 评论管理信息) {
  cancelLongPress(评论)
  按下起点 = null
}

/** 长按刚触发的那次点击不再当成普通点击，避免进入多选后又取消选中 */
function 处理行点击(评论: 评论管理信息) {
  if (consumeLongPress(评论)) return
  if (!多选模式.value || 回收站模式.value) return
  切换选中(评论.id)
}

function 切换选中(id: string) {
  if (!选中ID.value.includes(id)) {
    选中ID.value = [...选中ID.value, id]
    return
  }
  const 剩余 = 选中ID.value.filter((项) => 项 !== id)
  选中ID.value = 剩余
  // 取消最后一条等价于退出多选，避免复选框列留着却看不到操作条
  if (!剩余.length) 多选模式.value = false
}

function 切换全选(选中: string | number | boolean) {
  选中ID.value = 选中 ? 评论列表.value.map((评论) => 评论.id) : []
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
  <div
    class="manager-page comments-manager"
    :class="{ 'is-card-view': 视图 === 'cards', 'is-picking': 多选模式 }"
  >
    <header class="manager-head">
      <div>
        <h1>{{ 回收站模式 ? '回收站' : '评论管理' }}</h1>
        <p>{{ 页头统计 }}</p>
      </div>
      <div class="manager-head-actions">
        <RefreshButton :loading="刷新中" @click="刷新列表" />
      </div>
    </header>

    <div class="manager-toolbar">
      <div class="manager-mode-nav" role="group" aria-label="评论视图切换">
        <button
          type="button"
          class="manager-mode-nav__item"
          :class="{ 'is-active': 视图 === 'table' }"
          title="列表"
          @click="视图 = 'table'"
        >
          <ElIcon>
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="1.6"
              stroke-linecap="round"
              aria-hidden="true"
            >
              <path d="M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01" />
            </svg>
          </ElIcon>
          <span>列表</span>
        </button>
        <button
          type="button"
          class="manager-mode-nav__item"
          :class="{ 'is-active': 视图 === 'cards' }"
          title="卡片"
          @click="视图 = 'cards'"
        >
          <ElIcon>
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="1.6"
              stroke-linecap="round"
              aria-hidden="true"
            >
              <rect x="3" y="4" width="8" height="7" rx="1" />
              <rect x="13" y="4" width="8" height="7" rx="1" />
              <rect x="3" y="13" width="8" height="7" rx="1" />
              <rect x="13" y="13" width="8" height="7" rx="1" />
            </svg>
          </ElIcon>
          <span>卡片</span>
        </button>
      </div>

      <div class="manager-filters">
        <ElPopover
          popper-class="manager-popover"
          placement="bottom-end"
          :width="330"
          trigger="click"
        >
          <template #reference>
            <button
              type="button"
              class="manager-filter-button"
              :class="{ 'is-active': 筛选条件数 > 0 }"
              aria-label="筛选评论"
            >
              <ElIcon><Filter /></ElIcon>
              <span>筛选</span>
              <small v-if="筛选条件数">{{ 筛选条件数 }}</small>
            </button>
          </template>
          <div class="manager-filter-panel">
            <div class="manager-filter-group">
              <label>目标页面</label>
              <div class="manager-filter-chips comment-path-chips">
                <button
                  v-for="项 in 统计.paths"
                  :key="项.path"
                  type="button"
                  class="manager-filter-chip"
                  :class="{ 'is-active': 路径筛选 === 项.path }"
                  :title="项.path"
                  :aria-pressed="路径筛选 === 项.path"
                  @click="切换路径(项.path)"
                >
                  {{ 路径选项文案(项) }}
                  <small class="comment-path-chip__count">{{ 项.count }}</small>
                </button>
                <span v-if="!统计.paths.length" class="comment-filter-empty">暂无可筛选页面</span>
              </div>
            </div>
            <div class="manager-filter-group">
              <label>排序</label>
              <div class="manager-sort-options">
                <button
                  v-for="选项 in 排序项"
                  :key="选项.value"
                  type="button"
                  class="manager-filter-chip manager-sort-option"
                  :class="{ 'is-active': 排序字段 === 选项.value }"
                  :aria-label="`${选项.label}，${排序字段 === 选项.value ? (排序方向 === 'asc' ? '升序' : '降序') : '未排序'}`"
                  :aria-pressed="排序字段 === 选项.value"
                  @click="切换排序(选项.value)"
                >
                  <span>{{ 选项.label }}</span>
                  <ElIcon><SortDirectionIcon :direction="排序图标方向(选项.value)" /></ElIcon>
                </button>
              </div>
            </div>
            <div class="manager-filter-footer">
              <span>{{ 筛选条件数 ? `已选 ${筛选条件数} 个条件` : '未设置筛选条件' }}</span>
              <ElButton text :disabled="!筛选条件数" @click="清除筛选">清除筛选</ElButton>
            </div>
          </div>
        </ElPopover>

        <label class="manager-search">
          <ElIcon><Search /></ElIcon>
          <input
            v-model="搜索词"
            type="search"
            placeholder="搜索昵称、内容或邮箱"
            aria-label="搜索评论"
            maxlength="200"
          />
        </label>
      </div>
    </div>

    <div class="manager-tabs-row">
      <nav class="manager-tabs" aria-label="评论状态">
        <button
          v-for="选项 in 状态页签"
          :key="选项.value || 'all'"
          type="button"
          class="manager-tab"
          :class="{ 'is-active': !回收站模式 && 状态筛选 === 选项.value }"
          :aria-pressed="!回收站模式 && 状态筛选 === 选项.value"
          @click="切换状态(选项.value)"
        >
          {{ 选项.label }} <small>{{ 页签计数(选项.value) }}</small>
        </button>
      </nav>
      <button
        type="button"
        class="manager-tab"
        :class="{ 'is-active': 回收站模式 }"
        :aria-pressed="回收站模式"
        @click="切换回收站"
      >
        回收站 <small>{{ 统计.trash }}</small>
      </button>
    </div>

    <ElSkeleton :loading="显示骨架屏" animated>
      <div
        ref="列表容器"
        v-loading="刷新中"
        class="manager-list-body comment-list-body"
        :aria-busy="刷新中 || 加载更多中"
      >
        <div v-if="!评论列表.length && !加载失败" class="manager-empty" role="status">
          {{ 空状态文案 }}
        </div>

        <template v-else-if="评论列表.length">
          <!-- 列表视图 -->
          <div
            class="manager-table"
            :class="{ 'is-picking': 多选模式 }"
            role="table"
            aria-label="评论列表"
            :style="{ minWidth: 表格最小宽度, '--manager-grid-columns': 网格列 }"
          >
            <div class="manager-row manager-row-head" role="row">
              <div v-if="多选模式" class="comment-check" role="columnheader">
                <ElCheckbox
                  :model-value="当前列表全选"
                  :indeterminate="部分选中"
                  aria-label="全选已加载的评论"
                  @change="切换全选"
                />
              </div>
              <div v-if="可见列.includes('author')" role="columnheader">
                <button
                  type="button"
                  class="manager-sort-heading"
                  :class="{ 'is-active': 排序字段 === 'nickname' }"
                  @click="切换排序('nickname')"
                >
                  评论者<ElIcon><SortDirectionIcon :direction="排序图标方向('nickname')" /></ElIcon>
                </button>
              </div>
              <div v-if="可见列.includes('content')" role="columnheader">内容</div>
              <div v-if="可见列.includes('target')" role="columnheader">
                <button
                  type="button"
                  class="manager-sort-heading"
                  :class="{ 'is-active': 排序字段 === 'target_title' }"
                  @click="切换排序('target_title')"
                >
                  目标页面<ElIcon
                    ><SortDirectionIcon :direction="排序图标方向('target_title')"
                  /></ElIcon>
                </button>
              </div>
              <div v-if="可见列.includes('date')" role="columnheader">
                <button
                  type="button"
                  class="manager-sort-heading"
                  :class="{ 'is-active': 排序字段 === 'created_at' }"
                  @click="切换排序('created_at')"
                >
                  时间<ElIcon><SortDirectionIcon :direction="排序图标方向('created_at')" /></ElIcon>
                </button>
              </div>
              <div v-if="可见列.includes('likes')" class="comment-likes-head" role="columnheader">
                <button
                  type="button"
                  class="manager-sort-heading"
                  :class="{ 'is-active': 排序字段 === 'like_count' }"
                  @click="切换排序('like_count')"
                >
                  点赞<ElIcon><SortDirectionIcon :direction="排序图标方向('like_count')" /></ElIcon>
                </button>
              </div>
              <div v-if="可见列.includes('status')" role="columnheader">状态</div>
              <div class="manager-column-actions manager-fixed-actions" role="columnheader">
                <span>操作</span>
                <ElPopover
                  popper-class="manager-popover"
                  placement="bottom-end"
                  :width="180"
                  trigger="click"
                >
                  <template #reference>
                    <button type="button" title="设置显示列" aria-label="设置显示列">
                      <ElIcon class="manager-column-more"><MoreFilled /></ElIcon>
                    </button>
                  </template>
                  <div class="manager-column-settings">
                    <label v-for="列 in 评论列" :key="列.value">
                      <input
                        type="checkbox"
                        :checked="可见列.includes(列.value)"
                        @change="切换列(列.value)"
                      />
                      {{ 列.label }}
                    </label>
                  </div>
                </ElPopover>
              </div>
            </div>

            <div
              v-for="评论 in 评论列表"
              :key="评论.id"
              class="manager-row"
              :class="{ 'is-selected': 选中ID.includes(评论.id) }"
              role="row"
              @pointerdown="处理行按下(评论, $event)"
              @pointermove="处理行移动(评论, $event)"
              @pointerup="处理行抬起(评论)"
              @pointercancel="处理行抬起(评论)"
              @pointerleave="处理行抬起(评论)"
              @click="处理行点击(评论)"
            >
              <div v-if="多选模式" class="comment-check" role="cell" @click.stop>
                <ElCheckbox
                  :model-value="选中ID.includes(评论.id)"
                  :aria-label="`选择 ${评论.nickname} 的评论`"
                  @change="切换选中(评论.id)"
                />
              </div>

              <div v-if="可见列.includes('author')" class="manager-cell comment-author" role="cell">
                <UniversalAvatar :src="评论.avatar" :text="评论.nickname" :size="32" />
                <div class="comment-author__main">
                  <div class="comment-author__name">
                    <span class="comment-name" :title="评论.nickname">{{ 评论.nickname }}</span>
                    <span v-if="评论.is_admin" class="comment-badge comment-badge--admin"
                      >站长</span
                    >
                    <span
                      v-if="评论.status === 'pending'"
                      class="comment-badge comment-badge--pending"
                    >
                      待审核
                    </span>
                  </div>
                  <span v-if="评论.email" class="comment-author__email" :title="评论.email">
                    {{ 评论.email }}
                  </span>
                </div>
              </div>

              <div
                v-if="可见列.includes('content')"
                class="manager-cell comment-content"
                role="cell"
              >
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
                    <button
                      type="button"
                      class="comment-content__text"
                      :title="评论.content"
                      @click.stop
                    >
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

              <div v-if="可见列.includes('target')" class="manager-cell comment-target" role="cell">
                <a
                  class="comment-target__title"
                  :href="评论.target_path"
                  target="_blank"
                  rel="noopener noreferrer"
                  :title="`${评论.target_title || 评论.target_path}（新窗口打开）`"
                  @click.stop
                >
                  {{ 评论.target_title || '未命名页面' }}
                </a>
                <span class="comment-target__path" :title="评论.target_path">
                  {{ 评论.target_path }}
                </span>
              </div>

              <div v-if="可见列.includes('date')" class="manager-cell" role="cell">
                <ElTooltip
                  :content="完整时间(评论.created_at)"
                  placement="top"
                  popper-class="manager-date-tooltip"
                >
                  <span class="manager-date">{{ 相对时间(评论.created_at) }}</span>
                </ElTooltip>
              </div>

              <div v-if="可见列.includes('likes')" class="manager-cell comment-likes" role="cell">
                <svg class="comment-like-icon" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    d="M16.5 3c-1.74 0-3.41.81-4.5 2.09C10.91 3.81 9.24 3 7.5 3 4.42 3 2 5.42 2 8.5c0 3.78 3.4 6.86 8.55 11.54L12 21.35l1.45-1.32C18.6 15.36 22 12.28 22 8.5 22 5.42 19.58 3 16.5 3zm-4.4 15.55l-.1.1-.1-.1C7.14 14.24 4 11.39 4 8.5 4 6.5 5.5 5 7.5 5c1.54 0 3.04.99 3.57 2.36h1.87C13.46 5.99 14.96 5 16.5 5c2 0 3.5 1.5 3.5 3.5 0 2.89-3.14 5.74-7.9 10.05z"
                  />
                </svg>
                <span>{{ 评论.like_count }}</span>
              </div>

              <div v-if="可见列.includes('status')" class="manager-cell" role="cell">
                <span class="manager-status">
                  <i :class="状态点类(评论.status)" />
                  {{ 状态文案(评论.status) }}
                </span>
              </div>

              <div class="manager-fixed-actions" role="cell" @click.stop>
                <div class="manager-ops">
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

          <!-- 卡片视图 -->
          <div class="manager-cards comment-cards" :class="{ 'is-picking': 多选模式 }">
            <article
              v-for="评论 in 评论列表"
              :key="评论.id"
              class="manager-card comment-card"
              :class="{ 'is-selected': 选中ID.includes(评论.id) }"
              @pointerdown="处理行按下(评论, $event)"
              @pointermove="处理行移动(评论, $event)"
              @pointerup="处理行抬起(评论)"
              @pointercancel="处理行抬起(评论)"
              @pointerleave="处理行抬起(评论)"
              @click="处理行点击(评论)"
            >
              <div class="comment-card__head">
                <ElCheckbox
                  v-if="多选模式"
                  :model-value="选中ID.includes(评论.id)"
                  :aria-label="`选择 ${评论.nickname} 的评论`"
                  @click.stop
                  @change="切换选中(评论.id)"
                />
                <UniversalAvatar :src="评论.avatar" :text="评论.nickname" :size="26" />
                <span class="comment-card__name" :title="评论.nickname">{{ 评论.nickname }}</span>
                <span v-if="评论.is_admin" class="comment-badge comment-badge--admin">站长</span>
                <span class="manager-status comment-card__status">
                  <i :class="状态点类(评论.status)" />{{ 状态文案(评论.status) }}
                </span>
              </div>

              <span v-if="评论.parent_id" class="comment-reply-to">
                回复 @{{ 评论.reply_to_nickname || '已删除的评论' }}
              </span>

              <div class="comment-card__content">{{ 评论.content }}</div>

              <div class="comment-card__target">
                <a
                  class="comment-target__title"
                  :href="评论.target_path"
                  target="_blank"
                  rel="noopener noreferrer"
                  :title="`${评论.target_title || 评论.target_path}（新窗口打开）`"
                  @click.stop
                >
                  {{ 评论.target_title || '未命名页面' }}
                </a>
                <span class="comment-target__path" :title="评论.target_path">
                  {{ 评论.target_path }}
                </span>
              </div>

              <footer>
                <ElTooltip
                  :content="完整时间(评论.created_at)"
                  placement="top"
                  popper-class="manager-date-tooltip"
                >
                  <span class="manager-date">{{ 相对时间(评论.created_at) }}</span>
                </ElTooltip>
                <span class="comment-card__likes">
                  <svg class="comment-like-icon" viewBox="0 0 24 24" aria-hidden="true">
                    <path
                      d="M16.5 3c-1.74 0-3.41.81-4.5 2.09C10.91 3.81 9.24 3 7.5 3 4.42 3 2 5.42 2 8.5c0 3.78 3.4 6.86 8.55 11.54L12 21.35l1.45-1.32C18.6 15.36 22 12.28 22 8.5 22 5.42 19.58 3 16.5 3zm-4.4 15.55l-.1.1-.1-.1C7.14 14.24 4 11.39 4 8.5 4 6.5 5.5 5 7.5 5c1.54 0 3.04.99 3.57 2.36h1.87C13.46 5.99 14.96 5 16.5 5c2 0 3.5 1.5 3.5 3.5 0 2.89-3.14 5.74-7.9 10.05z"
                    />
                  </svg>
                  {{ 评论.like_count }}
                </span>
                <div class="manager-ops" @click.stop>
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
              </footer>
            </article>
          </div>
        </template>

        <div
          v-if="加载失败 || 加载更多中 || 还有更多 || 评论列表.length"
          class="manager-list-status"
          :class="{ 'manager-list-status--end': !加载失败 && !加载更多中 && !还有更多 }"
          role="status"
        >
          <template v-if="加载失败">
            <span>加载失败</span>
            <button type="button" @click="拉取评论(失败请求为追加)">重试</button>
          </template>
          <span v-else-if="加载更多中">正在加载更多评论…</span>
          <button v-else-if="还有更多" type="button" @click="拉取评论(true)">加载更多</button>
          <span v-else-if="评论列表.length">已显示全部评论</span>
        </div>
      </div>
    </ElSkeleton>

    <!-- 回复弹窗 -->
    <BaseDialog
      v-model="回复弹窗打开"
      class="manager-dialog comment-reply-dialog"
      modal-class="manager-dialog-overlay"
      width="560px"
      style="max-width: 94vw"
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
    </BaseDialog>

    <!-- 多选操作条：进入多选后浮在页面底部，与文件页一致 -->
    <div
      v-if="多选模式 && !回收站模式"
      class="comment-selection-bar"
      role="region"
      aria-label="批量操作"
    >
      <span class="comment-selection-bar__count">
        已选 <strong>{{ 选中ID.length }}</strong> 项
      </span>
      <div class="comment-selection-bar__actions">
        <ElButton @click="切换全选(!当前列表全选)">
          {{ 当前列表全选 ? '取消全选' : '全选' }}
        </ElButton>
        <ElButton
          type="primary"
          plain
          :disabled="!选中ID.length || 操作中"
          @click="执行批量操作('approve')"
        >
          批量通过
        </ElButton>
        <ElButton :disabled="!选中ID.length || 操作中" @click="执行批量操作('reject')">
          批量拒绝
        </ElButton>
        <ElPopconfirm
          title="确定删除选中的评论？删除后可在回收站恢复。"
          @confirm="执行批量操作('delete')"
        >
          <template #reference>
            <ElButton type="danger" plain :disabled="!选中ID.length || 操作中"> 批量删除 </ElButton>
          </template>
        </ElPopconfirm>
        <ElButton text @click="退出多选">退出选择</ElButton>
      </div>
    </div>
  </div>
</template>

<style scoped>
/* ==========================================================================
   页面骨架：与其他管理页一致，主体由 manager.css 提供
   ========================================================================== */
.comments-manager :deep(.el-skeleton) {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-height: 0;
}

/* 始终预留滚动条轨道，切换筛选时内容宽度不抖动 */
.comment-list-body {
  scrollbar-gutter: stable;
}

/* ==========================================================================
   列表
   ========================================================================== */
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
  display: block;
  overflow: hidden;
  color: var(--manager-ink-2);
  font-size: 12px;
  text-decoration: none;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.comment-target__title:hover {
  color: var(--el-color-primary);
  text-decoration: underline;
  text-underline-offset: 2px;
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

/* 与前台评论区一致的实心/轮廓心形，管理页只展示数量，用轮廓心形 */
.comment-like-icon {
  flex: none;
  width: 13px;
  height: 13px;
  fill: currentColor;
}

.comment-likes-head {
  text-align: left;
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

/* ==========================================================================
   筛选面板里的目标页面
   ========================================================================== */
.comments-manager .comment-path-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  max-height: 168px;
  overflow-y: auto;
  scrollbar-gutter: stable;
}

.comments-manager .comment-path-chips .manager-filter-chip {
  max-width: 100%;
}

.comment-path-chip__count {
  flex: none;
  color: var(--manager-placeholder);
  font-family: ui-monospace, 'SF Mono', Consolas, monospace;
  font-size: 10px;
}

.comment-path-chips .manager-filter-chip.is-active .comment-path-chip__count {
  color: rgb(255 255 255 / 75%);
}

.comment-filter-empty {
  color: var(--manager-placeholder);
  font-size: 11.5px;
}

/* ==========================================================================
   多选：行选中态与底部操作条
   ========================================================================== */
.comments-manager .manager-row,
.comments-manager .comment-card {
  -webkit-touch-callout: none;
  user-select: none;
}

.comments-manager .manager-row.is-selected {
  --manager-row-bg: var(--manager-active);
  background: var(--manager-active);
}

/* 多选模式：内容与目标页面区域不再拦截点击，整行都能切换选中 */
.comments-manager .manager-table.is-picking .comment-content,
.comments-manager .manager-table.is-picking .comment-target,
.comments-manager .comment-cards.is-picking .comment-card__content,
.comments-manager .comment-cards.is-picking .comment-card__target {
  pointer-events: none;
}

/* 底部浮条出现时给列表留出空间，最后一条能滚到浮条上方 */
.comments-manager.is-picking .comment-list-body {
  padding-bottom: 72px;
}

.comments-manager .comment-card.is-selected {
  border-color: var(--el-color-primary);
  background: var(--el-color-primary-light-9);
}

.comment-selection-bar {
  position: fixed;
  left: 50%;
  bottom: 24px;
  z-index: 1200;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  width: min(920px, calc(100vw - 48px));
  padding: 10px 12px;
  border: 1px solid var(--manager-line);
  border-radius: 7px;
  background: var(--manager-bg);
  box-shadow: 0 14px 36px rgb(23 23 23 / 12%);
  transform: translateX(-50%);
}

.comment-selection-bar__count {
  flex-shrink: 0;
  color: var(--manager-ink);
  font-size: 12px;
  font-weight: 500;
}

.comment-selection-bar__count strong {
  font-family: ui-monospace, 'SF Mono', Consolas, monospace;
}

.comment-selection-bar__actions {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  flex-wrap: wrap;
  gap: 6px;
}

.comment-selection-bar__actions :deep(.el-button) {
  margin-left: 0;
  border-radius: 5px;
  font-size: 11.5px;
}

/* ==========================================================================
   卡片视图
   ========================================================================== */
.comments-manager .manager-cards {
  display: none;
}

.comments-manager.is-card-view .manager-table {
  display: none;
}

.comments-manager.is-card-view .manager-cards {
  display: grid;
}

.comment-card {
  display: flex;
  flex-direction: column;
  gap: 7px;
}

.comment-card__head {
  display: flex;
  align-items: center;
  gap: 7px;
  min-width: 0;
}

.comment-card__name {
  overflow: hidden;
  color: var(--manager-ink);
  font-size: 12.5px;
  font-weight: 500;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.comment-card__status {
  flex: none;
  margin-left: auto;
}

.comment-card__content {
  display: -webkit-box;
  overflow: hidden;
  color: var(--manager-ink-2);
  font-size: 12px;
  line-height: 1.6;
  white-space: pre-wrap;
  word-break: break-word;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 3;
}

.comment-card__target {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.comment-card__likes {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  color: var(--manager-muted);
  font-variant-numeric: tabular-nums;
}

.comment-card__likes .comment-like-icon {
  width: 12px;
  height: 12px;
}

/* ==========================================================================
   回复弹窗
   ========================================================================== */
.comment-reply-dialog__body {
  display: flex;
  flex-direction: column;
  gap: 14px;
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
  .comment-selection-bar {
    bottom: 12px;
    width: calc(100vw - 20px);
    padding: 10px;
    flex-direction: column;
    align-items: stretch;
  }

  .comment-selection-bar__actions {
    justify-content: stretch;
  }

  .comment-selection-bar__actions :deep(.el-button) {
    flex: 1 1 calc(50% - 3px);
    min-width: 0;
  }

  .manager-dialog-footer > span {
    font-size: 10px;
  }
}
</style>
