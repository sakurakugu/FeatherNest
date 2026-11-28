<script setup lang="ts">
import { ChatLineRound } from '@element-plus/icons-vue'
import { Icon } from '@iconify/vue'
import { 获取API错误消息 } from '@feathernest/api'
import { 使用认证存储 } from '@feathernest/domain/auth'
import type { CommentVisibilityMode } from '@feathernest/domain/system'
import { UniversalAvatar, 格式化完整时间, 格式化相对时间 } from '@feathernest/ui'
import { useMediaQuery } from '@vueuse/core'
import { ElButton, ElIcon, ElMessage, ElPagination, ElSkeleton } from 'element-plus'
import { computed, onMounted, ref, watch } from 'vue'
import { 取消点赞评论, 获取评论列表, 点赞评论 } from '../comments/api'
import type {
  CommentLikeResult,
  CommentSort,
  CommentSubmitResult,
  CommentView,
} from '../comments/types'
import CommentEditor from './评论编辑器.vue'

/**
 * 博客评论面板：玻璃卡片外观 + 两级回复 + 点赞 + 表情 + 分页 + 排序。
 * 数据来自自建评论服务（/api/v1/comments），不再依赖任何第三方评论脚本。
 */
const props = withDefaults(
  defineProps<{
    path: string
    title?: string
    emptyDescription?: string
    visibility?: CommentVisibilityMode
    fillHeight?: boolean
    showPanelHeader?: boolean
    /** 目标标题（文章标题/页面名），提交评论时带给后端用于后台展示 */
    targetTitle?: string
  }>(),
  {
    title: '评论区',
    emptyDescription: '',
    visibility: 'enabled',
    fillHeight: false,
    showPanelHeader: true,
    targetTitle: '',
  },
)

const 每页条数 = 10

const 认证 = 使用认证存储()
const 站长已登录 = computed(() => 认证.isAuthenticated)
const 站长昵称 = computed(() => 认证.user?.username || '站长')
const 是移动端 = useMediaQuery('(max-width: 576px)')
const 头像尺寸 = computed(() => (是移动端.value ? 36 : 40))
const 回复头像尺寸 = computed(() => (是移动端.value ? 28 : 32))

const 加载中 = ref(false)
const 首次加载完成 = ref(false)
const 加载序号 = ref(0)
const 错误信息 = ref('')
const 评论列表 = ref<CommentView[]>([])
const 当前页 = ref(1)
const 总条数 = ref(0)
const 总页数 = ref(0)
const 排序 = ref<CommentSort>('newest')
const 列表容器 = ref<globalThis.HTMLElement | null>(null)
const 点赞中 = ref<Set<string>>(new Set())
const 回复中的评论ID = ref<string | null>(null)

const 排序选项: { label: string; value: CommentSort }[] = [
  { label: '最新', value: 'newest' },
  { label: '最旧', value: 'oldest' },
  { label: '最热', value: 'hot' },
]

const isHidden = computed(() => props.visibility === 'hidden')
const isClosed = computed(() => props.visibility === 'closed')

/** 统一评论目标路径：保证以 / 开头，并去掉末尾斜杠 */
const 规范化路径 = computed(() => {
  const 原路径 = props.path.trim()
  if (!原路径) return '/'
  const 带斜杠 = 原路径.startsWith('/') ? 原路径 : `/${原路径}`
  if (带斜杠 === '/') return '/'
  return 带斜杠.replace(/\/+$/, '') || '/'
})

/* ------------------------------ 内容安全渲染 ------------------------------ */

/** HTML 转义，确保任何用户输入都不会被当成标签执行 */
function 转义HTML(文本: string): string {
  return 文本
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

/** 仅允许 http/https 链接 */
function 是否安全网址(网址: string | null): 网址 is string {
  if (!网址) return false
  try {
    const 解析 = new URL(网址)
    return 解析.protocol === 'http:' || 解析.protocol === 'https:'
  } catch {
    return false
  }
}

const 链接匹配规则 = /(https?:\/\/[^\s<>"']+)/g
const 结尾标点规则 = /[.,!?;:，。！？；：、)）\]】]+$/

/**
 * 把纯文本评论渲染成安全 HTML：
 * 先整体转义，再把合法的 http(s) 链接转成带 noopener/noreferrer/nofollow 的 <a>，
 * 最后把换行转成 <br>。禁止直接渲染原始内容。
 */
function 渲染评论文本(内容: string): string {
  const 已转义 = 转义HTML(内容)
  const 已加链接 = 已转义.replace(链接匹配规则, (匹配) => {
    const 标点 = 匹配.match(结尾标点规则)?.[0] ?? ''
    const 地址 = 标点 ? 匹配.slice(0, 匹配.length - 标点.length) : 匹配
    if (!地址) return 匹配
    return `<a href="${地址}" target="_blank" rel="noopener noreferrer nofollow">${地址}</a>${标点}`
  })
  return 已加链接.replace(/\r\n|\r|\n/g, '<br>')
}

/* -------------------------------- 数据加载 -------------------------------- */

async function 加载评论() {
  if (props.visibility !== 'enabled') return
  const 序号 = ++加载序号.value
  加载中.value = true
  错误信息.value = ''
  try {
    const 结果 = await 获取评论列表(规范化路径.value, {
      page: 当前页.value,
      pageSize: 每页条数,
      sort: 排序.value,
      includePending: 站长已登录.value,
    })
    if (序号 !== 加载序号.value) return
    // 当前页超出范围（例如待审核评论被处理）时回退到最后一页重新加载
    if (结果.pages > 0 && 当前页.value > 结果.pages) {
      当前页.value = 结果.pages
      await 加载评论()
      return
    }
    评论列表.value = 结果.items
    总条数.value = 结果.total
    总页数.value = 结果.pages
  } catch (错误) {
    if (序号 !== 加载序号.value) return
    错误信息.value = 获取API错误消息(错误, '评论加载失败，请稍后重试')
    评论列表.value = []
    总条数.value = 0
    总页数.value = 0
  } finally {
    if (序号 === 加载序号.value) {
      加载中.value = false
      首次加载完成.value = true
    }
  }
}

function 切换页码(页码: number) {
  if (页码 === 当前页.value) return
  当前页.value = 页码
  void 加载评论().then(() => {
    // 翻页后回到列表顶部，避免停留在上一页的滚动位置
    列表容器.value?.scrollTo({ top: 0, behavior: 'smooth' })
  })
}

function 切换排序(值: CommentSort) {
  if (排序.value === 值) return
  排序.value = 值
  当前页.value = 1
  void 加载评论()
}

/* -------------------------------- 点赞逻辑 -------------------------------- */

function 正在点赞(id: string): boolean {
  return 点赞中.value.has(id)
}

/** 按 id 找到当前列表里的评论或回复（列表刷新后对象可能被替换） */
function 查找评论(id: string): CommentView | null {
  for (const 条目 of 评论列表.value) {
    if (条目.id === id) return 条目
    const 回复 = 条目.replies.find((item) => item.id === id)
    if (回复) return 回复
  }
  return null
}

/** 点赞结果按 id 回写到当前列表，避免列表刷新后引用过期导致状态丢失 */
function 应用点赞结果(id: string, 结果: CommentLikeResult) {
  const 更新单条 = (条目: CommentView) => {
    if (条目.id === id) {
      条目.liked = 结果.liked
      条目.like_count = 结果.like_count
      return true
    }
    return false
  }
  for (const 条目 of 评论列表.value) {
    if (更新单条(条目)) return
    for (const 回复 of 条目.replies) {
      if (更新单条(回复)) return
    }
  }
}

async function 切换点赞(评论: CommentView) {
  if (点赞中.value.has(评论.id)) return
  点赞中.value.add(评论.id)
  try {
    const 当前 = 查找评论(评论.id) ?? 评论
    const 结果 = 当前.liked ? await 取消点赞评论(评论.id) : await 点赞评论(评论.id)
    应用点赞结果(评论.id, 结果)
    if (!结果.changed) {
      ElMessage.info(结果.liked ? '已经点过赞了' : '当前还没有点赞')
    }
  } catch (错误) {
    ElMessage.error(获取API错误消息(错误, '点赞失败，请稍后重试'))
  } finally {
    点赞中.value.delete(评论.id)
  }
}

/* -------------------------------- 回复逻辑 -------------------------------- */

function 开始回复(评论: CommentView) {
  if (回复中的评论ID.value === 评论.id) {
    取消回复()
    return
  }
  回复中的评论ID.value = 评论.id
}

function 取消回复() {
  回复中的评论ID.value = null
}

function 处理回复提交(结果: CommentSubmitResult) {
  void 加载评论()
  // 回复直接通过时关闭行内编辑器；待审核时保留编辑器内的待审核提示
  if (结果.status === 'approved') 取消回复()
}

function 处理一级提交() {
  // 最新/最热排序下回到第一页，方便站长看到刚发表的评论
  if (排序.value !== 'oldest') 当前页.value = 1
  void 加载评论()
}

/* -------------------------------- 生命周期 -------------------------------- */

onMounted(() => {
  // 恢复站长登录态（会话 Cookie / 设备令牌），成功后 watch 会带 include_pending 重新加载
  void 认证.需要时恢复用户()
  if (props.visibility === 'enabled') void 加载评论()
})

watch(
  () => props.path,
  () => {
    当前页.value = 1
    评论列表.value = []
    总条数.value = 0
    总页数.value = 0
    首次加载完成.value = false
    取消回复()
    if (props.visibility === 'enabled') void 加载评论()
  },
)

watch(
  () => props.visibility,
  (值) => {
    if (值 === 'enabled' && !首次加载完成.value) void 加载评论()
  },
)

watch(站长已登录, () => {
  // 登录后重新拉取，站长可见待审核评论；退出登录后回到公开列表
  if (props.visibility !== 'enabled' || !首次加载完成.value) return
  void 加载评论()
})
</script>

<template>
  <section
    v-if="!isHidden"
    class="comment-card"
    :class="{ 'comment-card--fill-height': props.fillHeight }"
  >
    <div class="comment-card-decoration" aria-hidden="true">
      <div class="comment-card-decoration-ring comment-card-decoration-ring--outer" />
      <div class="comment-card-decoration-ring comment-card-decoration-ring--inner" />
      <div class="comment-card-decoration-dot" />
    </div>

    <header v-if="props.showPanelHeader" class="comment-card-header">
      <div class="comment-card-title-row">
        <div class="comment-card-title-bar" />
        <div class="comment-card-title-text">
          <div class="comment-card-title">{{ props.title }}</div>
          <p class="comment-card-subtitle">分享你的想法，与大家交流讨论</p>
        </div>
        <span v-if="首次加载完成 && !错误信息 && !isClosed" class="comment-card-total">
          {{ 总条数 }} 条评论
        </span>
      </div>
    </header>

    <div class="comment-card-body">
      <div v-if="isClosed" class="comment-state">
        <div class="comment-state-icon">
          <ElIcon><ChatLineRound /></ElIcon>
        </div>
        <div class="comment-state-title">评论区已关闭</div>
        <p class="comment-state-text">
          站点当前暂不开放评论功能，稍后再来看看，或者通过其他页面联系我。
        </p>
      </div>

      <template v-else>
        <CommentEditor
          class="comment-root-editor"
          :path="规范化路径"
          :target-title="props.targetTitle"
          :is-admin="站长已登录"
          :admin-nickname="站长昵称"
          @submitted="处理一级提交"
        />

        <div class="comment-toolbar">
          <div class="comment-sort" role="tablist" aria-label="评论排序">
            <button
              v-for="选项 in 排序选项"
              :key="选项.value"
              type="button"
              class="comment-sort-btn"
              :class="{ 'is-active': 排序 === 选项.value }"
              role="tab"
              :aria-selected="排序 === 选项.value"
              @click="切换排序(选项.value)"
            >
              {{ 选项.label }}
            </button>
          </div>
          <span v-if="首次加载完成 && !错误信息" class="comment-toolbar-hint">
            共 {{ 总条数 }} 条评论
          </span>
        </div>

        <div class="comment-content">
          <div
            ref="列表容器"
            class="comment-list"
            :class="{ 'comment-list--refreshing': 加载中 && 评论列表.length > 0 }"
          >
            <div v-if="加载中 && 评论列表.length === 0 && !错误信息" class="comment-skeleton">
              <ElSkeleton animated :rows="5" />
            </div>

            <div v-else-if="错误信息" class="comment-state comment-state--inline">
              <div class="comment-state-title">评论加载失败</div>
              <p class="comment-state-text">{{ 错误信息 }}</p>
              <ElButton type="primary" plain size="small" @click="加载评论()">重试</ElButton>
            </div>

            <div v-else-if="评论列表.length === 0" class="comment-empty">
              <div class="comment-empty-icon">
                <ElIcon><ChatLineRound /></ElIcon>
              </div>
              <p class="comment-empty-title">还没有评论，来抢沙发吧</p>
              <p v-if="props.emptyDescription" class="comment-empty-desc">
                {{ props.emptyDescription }}
              </p>
            </div>

            <template v-else>
              <article v-for="评论 in 评论列表" :key="评论.id" class="comment-item">
                <div class="comment-main">
                  <UniversalAvatar
                    class="comment-avatar"
                    :src="评论.avatar"
                    :text="评论.nickname"
                    :size="头像尺寸"
                    :alt="`${评论.nickname}的头像`"
                  />
                  <div class="comment-body">
                    <div class="comment-meta">
                      <a
                        v-if="是否安全网址(评论.website)"
                        class="comment-nickname"
                        :href="评论.website ?? undefined"
                        target="_blank"
                        rel="noopener noreferrer nofollow"
                        >{{ 评论.nickname }}</a
                      >
                      <span v-else class="comment-nickname">{{ 评论.nickname }}</span>
                      <span v-if="评论.is_admin" class="comment-badge comment-badge--admin"
                        >博主</span
                      >
                      <span
                        v-if="评论.status === 'pending'"
                        class="comment-badge comment-badge--pending"
                        >待审核</span
                      >
                      <time
                        class="comment-time"
                        :datetime="评论.created_at"
                        :title="格式化完整时间(评论.created_at)"
                      >
                        {{ 格式化相对时间(评论.created_at) }}
                      </time>
                    </div>

                    <div class="comment-text" v-html="渲染评论文本(评论.content)" />

                    <div class="comment-actions">
                      <button
                        type="button"
                        class="comment-action-btn"
                        :class="{ 'is-liked': 评论.liked }"
                        :disabled="正在点赞(评论.id)"
                        :aria-label="评论.liked ? '取消点赞' : '点赞'"
                        :aria-pressed="评论.liked"
                        @click="切换点赞(评论)"
                      >
                        <Icon
                          :icon="
                            评论.liked
                              ? 'material-symbols:favorite-rounded'
                              : 'material-symbols:favorite-outline-rounded'
                          "
                          class="comment-action-icon"
                        />
                        <span>{{ 评论.like_count > 0 ? 评论.like_count : '点赞' }}</span>
                      </button>
                      <button
                        type="button"
                        class="comment-action-btn"
                        :aria-label="`回复 ${评论.nickname}`"
                        @click="开始回复(评论)"
                      >
                        回复
                      </button>
                    </div>
                  </div>
                </div>

                <div
                  v-if="评论.replies.length > 0 || 回复中的评论ID === 评论.id"
                  class="comment-replies"
                >
                  <article
                    v-for="回复 in 评论.replies"
                    :key="回复.id"
                    class="comment-item comment-item--reply"
                  >
                    <div class="comment-main">
                      <UniversalAvatar
                        class="comment-avatar comment-avatar--reply"
                        :src="回复.avatar"
                        :text="回复.nickname"
                        :size="回复头像尺寸"
                        :alt="`${回复.nickname}的头像`"
                      />
                      <div class="comment-body">
                        <div class="comment-meta">
                          <a
                            v-if="是否安全网址(回复.website)"
                            class="comment-nickname"
                            :href="回复.website ?? undefined"
                            target="_blank"
                            rel="noopener noreferrer nofollow"
                            >{{ 回复.nickname }}</a
                          >
                          <span v-else class="comment-nickname">{{ 回复.nickname }}</span>
                          <span v-if="回复.is_admin" class="comment-badge comment-badge--admin"
                            >博主</span
                          >
                          <span
                            v-if="回复.status === 'pending'"
                            class="comment-badge comment-badge--pending"
                            >待审核</span
                          >
                          <time
                            class="comment-time"
                            :datetime="回复.created_at"
                            :title="格式化完整时间(回复.created_at)"
                          >
                            {{ 格式化相对时间(回复.created_at) }}
                          </time>
                        </div>

                        <div class="comment-text comment-text--reply">
                          <span v-if="回复.reply_to_nickname" class="comment-reply-to">
                            回复 @{{ 回复.reply_to_nickname }}：
                          </span>
                          <span v-html="渲染评论文本(回复.content)" />
                        </div>

                        <div class="comment-actions">
                          <button
                            type="button"
                            class="comment-action-btn"
                            :class="{ 'is-liked': 回复.liked }"
                            :disabled="正在点赞(回复.id)"
                            :aria-label="回复.liked ? '取消点赞' : '点赞'"
                            :aria-pressed="回复.liked"
                            @click="切换点赞(回复)"
                          >
                            <Icon
                              :icon="
                                回复.liked
                                  ? 'material-symbols:favorite-rounded'
                                  : 'material-symbols:favorite-outline-rounded'
                              "
                              class="comment-action-icon"
                            />
                            <span>{{ 回复.like_count > 0 ? 回复.like_count : '点赞' }}</span>
                          </button>
                          <button
                            type="button"
                            class="comment-action-btn"
                            :aria-label="`回复 ${回复.nickname}`"
                            @click="开始回复(回复)"
                          >
                            回复
                          </button>
                        </div>
                      </div>
                    </div>

                    <div v-if="回复中的评论ID === 回复.id" class="comment-reply-editor">
                      <CommentEditor
                        compact
                        show-cancel
                        :path="规范化路径"
                        :target-title="props.targetTitle"
                        :parent-id="回复.id"
                        :reply-to-nickname="回复.nickname"
                        :is-admin="站长已登录"
                        :admin-nickname="站长昵称"
                        @submitted="处理回复提交"
                        @cancel="取消回复"
                      />
                    </div>
                  </article>

                  <div
                    v-if="回复中的评论ID === 评论.id"
                    class="comment-reply-editor comment-reply-editor--root"
                  >
                    <CommentEditor
                      compact
                      show-cancel
                      :path="规范化路径"
                      :target-title="props.targetTitle"
                      :parent-id="评论.id"
                      :reply-to-nickname="评论.nickname"
                      :is-admin="站长已登录"
                      :admin-nickname="站长昵称"
                      @submitted="处理回复提交"
                      @cancel="取消回复"
                    />
                  </div>
                </div>
              </article>
            </template>
          </div>

          <div v-if="总页数 > 1 && !错误信息" class="comment-pagination">
            <ElPagination
              background
              layout="prev, pager, next"
              :total="总条数"
              :page-size="每页条数"
              :current-page="当前页"
              :pager-count="5"
              @current-change="切换页码"
            />
          </div>
        </div>
      </template>
    </div>
  </section>
</template>

<style scoped>
.comment-card {
  position: relative;
  overflow: hidden;
  padding: 1.5rem 1.5rem 1.25rem;
  border-radius: var(--radius-large);
  background: var(--card-bg-transparent);
  border: 1px solid rgba(255, 255, 255, 0.45);
  backdrop-filter: blur(18px);
  box-shadow: 0 12px 28px rgba(148, 163, 184, 0.14);
  background-color: rgba(255, 255, 255, var(--overlay-card-opacity)) !important;
  transition:
    transform var(--transition-base),
    box-shadow var(--transition-base),
    background-color var(--transition-base),
    border-color var(--transition-base);
}

.comment-card--fill-height {
  height: 100%;
  min-height: 0;
  display: flex;
  flex-direction: column;
}

.comment-card:hover {
  transform: translateY(-2px);
  box-shadow: 0 18px 36px rgba(148, 163, 184, 0.18);
}

.dark .comment-card {
  border-color: rgba(148, 163, 184, 0.16);
  box-shadow: 0 12px 28px rgba(2, 6, 23, 0.28);
  background-color: rgba(15, 23, 42, var(--overlay-card-opacity)) !important;
}

.dark .comment-card:hover {
  box-shadow: 0 18px 36px rgba(2, 6, 23, 0.35);
}

.comment-card-decoration {
  position: absolute;
  top: -1rem;
  right: -1rem;
  width: 7rem;
  height: 7rem;
  opacity: 0.1;
  pointer-events: none;
}

.comment-card-decoration-ring {
  position: absolute;
  inset: 0;
  border-radius: 999px;
  border: 2px solid color-mix(in srgb, var(--el-color-primary) 70%, transparent);
}

.comment-card-decoration-ring--inner {
  inset: 1.2rem;
}

.comment-card-decoration-dot {
  position: absolute;
  inset: 2.5rem;
  border-radius: 999px;
  background: color-mix(in srgb, var(--el-color-primary) 82%, white);
}

.comment-card-header {
  position: relative;
  z-index: 1;
  margin-bottom: 1rem;
}

.comment-card-title-row {
  display: flex;
  align-items: flex-start;
  gap: 0.875rem;
}

.comment-card-title-bar {
  width: 0.25rem;
  min-height: 1.75rem;
  border-radius: 999px;
  background: linear-gradient(180deg, var(--el-color-primary), transparent);
  flex: 0 0 auto;
}

.comment-card-title-text {
  min-width: 0;
}

.comment-card-title {
  font-weight: 700;
  font-size: 1.125rem;
  color: var(--text-primary);
}

.comment-card-subtitle {
  margin: 0.35rem 0 0;
  color: var(--text-secondary);
  font-size: 0.875rem;
  line-height: 1.6;
}

.comment-card-total {
  margin-left: auto;
  flex: 0 0 auto;
  padding: 0.15rem 0.6rem;
  border-radius: 999px;
  font-size: 0.78rem;
  color: var(--text-secondary);
  background: color-mix(in srgb, var(--el-color-primary) 10%, transparent);
}

.comment-card-body {
  position: relative;
  z-index: 1;
  display: flex;
  flex-direction: column;
  padding-inline: 0.125rem;
  min-height: 0;
}

.comment-card--fill-height .comment-card-body {
  flex: 1;
  min-height: 0;
}

.comment-root-editor {
  flex: 0 0 auto;
}

.comment-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  margin: 0.9rem 0 0.6rem;
  flex-wrap: wrap;
}

.comment-sort {
  display: inline-flex;
  align-items: center;
  gap: 0.2rem;
  padding: 0.2rem;
  border-radius: 0.6rem;
  background: color-mix(in srgb, var(--el-color-primary) 6%, transparent);
  border: 1px solid rgba(148, 163, 184, 0.18);
}

.comment-sort-btn {
  padding: 0.25rem 0.7rem;
  border: none;
  border-radius: 0.45rem;
  background: transparent;
  color: var(--text-secondary);
  font-size: 0.8rem;
  cursor: pointer;
  transition:
    color var(--transition-base),
    background-color var(--transition-base);
}

.comment-sort-btn:hover {
  color: var(--el-color-primary);
}

.comment-sort-btn.is-active {
  color: #fff;
  background: var(--el-color-primary);
}

.dark .comment-sort-btn.is-active {
  color: #0f172a;
  background: var(--el-color-primary-light-5, var(--el-color-primary));
}

.comment-toolbar-hint {
  font-size: 0.78rem;
  color: var(--text-secondary);
}

.comment-content {
  display: flex;
  flex-direction: column;
  min-height: 0;
}

.comment-card--fill-height .comment-content {
  flex: 1;
  min-height: 0;
}

.comment-list {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  min-height: 0;
}

/* fillHeight 模式：列表内部滚动，并恒定保留滚动条占位，切页/加载时不再抖动 */
.comment-card--fill-height .comment-list {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  overflow-x: hidden;
  scrollbar-gutter: stable;
  padding-right: 0.25rem;
  overscroll-behavior: contain;
}

.comment-list--refreshing {
  opacity: 0.6;
  pointer-events: none;
  transition: opacity var(--transition-base);
}

.comment-skeleton {
  padding: 0.75rem 0.25rem;
}

.comment-item {
  display: flex;
  flex-direction: column;
  gap: 0.6rem;
  padding: 0.75rem 0.85rem;
  border-radius: 0.85rem;
  border: 1px solid rgba(148, 163, 184, 0.16);
  background: color-mix(in srgb, var(--card-bg, rgba(255, 255, 255, 0.82)) 82%, transparent);
  transition:
    border-color var(--transition-base),
    background-color var(--transition-base);
}

.comment-item:hover {
  border-color: color-mix(in srgb, var(--el-color-primary) 24%, transparent);
}

.dark .comment-item {
  border-color: rgba(148, 163, 184, 0.18);
  background: color-mix(in srgb, var(--card-bg, rgba(15, 23, 42, 0.78)) 84%, transparent);
}

.comment-item--reply {
  padding: 0.6rem 0.7rem;
  background: transparent;
  border-color: transparent;
}

.comment-item--reply:hover {
  background: color-mix(in srgb, var(--el-color-primary) 4%, transparent);
}

.comment-main {
  display: flex;
  align-items: flex-start;
  gap: 0.7rem;
  min-width: 0;
}

.comment-avatar {
  flex: 0 0 auto;
  box-shadow: 0 2px 6px rgba(15, 23, 42, 0.08);
}

.comment-body {
  flex: 1;
  min-width: 0;
}

.comment-meta {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  flex-wrap: wrap;
  line-height: 1.4;
}

.comment-nickname {
  font-size: 0.88rem;
  font-weight: 600;
  color: var(--text-primary);
  text-decoration: none;
}

a.comment-nickname:hover {
  color: var(--el-color-primary);
  text-decoration: underline;
}

.comment-badge {
  display: inline-flex;
  align-items: center;
  padding: 0 0.4rem;
  border-radius: 999px;
  font-size: 0.68rem;
  line-height: 1.45;
  font-weight: 600;
}

.comment-badge--admin {
  color: var(--el-color-primary);
  background: color-mix(in srgb, var(--el-color-primary) 14%, transparent);
  border: 1px solid color-mix(in srgb, var(--el-color-primary) 26%, transparent);
}

.comment-badge--pending {
  color: var(--el-color-warning);
  background: color-mix(in srgb, var(--el-color-warning) 14%, transparent);
  border: 1px solid color-mix(in srgb, var(--el-color-warning) 28%, transparent);
}

.comment-time {
  margin-left: auto;
  font-size: 0.72rem;
  color: var(--text-tertiary, var(--text-secondary));
  white-space: nowrap;
}

.comment-text {
  margin-top: 0.35rem;
  font-size: 0.9rem;
  line-height: 1.75;
  color: var(--text-primary);
  white-space: normal;
  word-break: break-word;
  overflow-wrap: anywhere;
}

.comment-text--reply {
  font-size: 0.86rem;
}

.comment-text :deep(a) {
  color: var(--el-color-primary);
  text-decoration: underline;
  text-underline-offset: 2px;
  word-break: break-all;
}

.comment-text :deep(a:hover) {
  color: var(--el-color-primary-light-3);
}

.comment-reply-to {
  color: var(--text-secondary);
  font-size: 0.82rem;
}

.comment-actions {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  margin-top: 0.4rem;
}

.comment-action-btn {
  display: inline-flex;
  align-items: center;
  gap: 0.2rem;
  padding: 0.1rem 0.45rem;
  border: 1px solid transparent;
  border-radius: 0.45rem;
  background: transparent;
  color: var(--text-secondary);
  font-size: 0.76rem;
  cursor: pointer;
  transition:
    color var(--transition-base),
    background-color var(--transition-base),
    border-color var(--transition-base);
}

.comment-action-btn:hover:not(:disabled) {
  color: var(--el-color-primary);
  background: color-mix(in srgb, var(--el-color-primary) 8%, transparent);
}

.comment-action-btn:disabled {
  opacity: 0.6;
  cursor: default;
}

.comment-action-btn.is-liked {
  color: var(--el-color-danger);
}

.comment-action-icon {
  font-size: 1rem;
  line-height: 1;
}

.comment-replies {
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
  margin-left: 2.6rem;
  padding-left: 0.7rem;
  border-left: 2px solid color-mix(in srgb, var(--el-color-primary) 16%, transparent);
}

.comment-reply-editor {
  margin-top: 0.15rem;
}

.comment-state {
  display: flex;
  min-height: 12rem;
  align-items: center;
  justify-content: center;
  flex-direction: column;
  text-align: center;
  gap: 0.75rem;
  padding: 1.5rem 1rem;
  border-radius: 1rem;
  border: 1px solid rgba(148, 163, 184, 0.18);
  background: color-mix(in srgb, var(--card-bg, rgba(255, 255, 255, 0.82)) 84%, transparent);
}

.dark .comment-state {
  border-color: rgba(148, 163, 184, 0.2);
  background: color-mix(in srgb, var(--card-bg, rgba(15, 23, 42, 0.78)) 88%, transparent);
}

.comment-state--inline {
  min-height: 9rem;
  gap: 0.5rem;
}

.comment-state-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 3.5rem;
  height: 3.5rem;
  border-radius: 999px;
  background: color-mix(in srgb, var(--el-color-primary) 14%, white);
  color: var(--el-color-primary);
  box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--el-color-primary) 18%, transparent);
}

.comment-state-icon :deep(svg) {
  width: 1.4rem;
  height: 1.4rem;
}

.comment-state-title {
  font-size: 1.05rem;
  font-weight: 700;
  color: var(--text-primary);
}

.comment-state-text {
  margin: 0;
  max-width: 34rem;
  color: var(--text-secondary);
  line-height: 1.8;
}

.comment-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 0.5rem;
  min-height: 8rem;
  padding: 1.25rem 1rem;
  text-align: center;
}

.comment-empty-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 2.75rem;
  height: 2.75rem;
  border-radius: 999px;
  color: var(--el-color-primary);
  background: color-mix(in srgb, var(--el-color-primary) 10%, transparent);
}

.comment-empty-icon :deep(svg) {
  width: 1.2rem;
  height: 1.2rem;
}

.comment-empty-title {
  margin: 0;
  font-size: 0.95rem;
  font-weight: 600;
  color: var(--text-primary);
}

.comment-empty-desc {
  margin: 0;
  max-width: 30rem;
  font-size: 0.82rem;
  line-height: 1.7;
  color: var(--text-secondary);
}

.comment-pagination {
  display: flex;
  justify-content: center;
  flex: 0 0 auto;
  padding: 0.75rem 0 0.15rem;
}

.comment-pagination :deep(.el-pagination) {
  --el-pagination-button-bg-color: transparent;
}

@media (max-width: 576px) {
  .comment-card {
    padding: 1.1rem 0.9rem 1rem;
  }

  .comment-card-title {
    font-size: 1rem;
  }

  .comment-card-subtitle {
    font-size: 0.82rem;
  }

  .comment-card-total {
    display: none;
  }

  .comment-item {
    padding: 0.65rem 0.65rem;
  }

  .comment-replies {
    margin-left: 1.4rem;
    padding-left: 0.55rem;
  }

  .comment-text {
    font-size: 0.86rem;
  }

  .comment-action-btn {
    font-size: 0.74rem;
    padding-inline: 0.35rem;
  }

  .comment-state {
    min-height: 10rem;
    padding-inline: 0.75rem;
  }
}
</style>
