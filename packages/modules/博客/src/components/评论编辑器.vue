<script setup lang="ts">
import { Icon } from '@iconify/vue'
import { 获取API错误消息 } from '@feathernest/api'
import { onClickOutside } from '@vueuse/core'
import { ElButton, ElInput, ElMessage } from 'element-plus'
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { 发表评论 } from '../comments/api'
import type { CommentSubmitResult } from '../comments/types'

/**
 * 评论编辑器：一级评论与二级回复共用。
 * 负责身份字段（游客）的本地记忆、内容字数、表情面板、提交与结果提示。
 */
const props = withDefaults(
  defineProps<{
    /** 评论目标路径，必须以 / 开头 */
    path: string
    /** 目标标题（文章标题/页面名），用于后台展示 */
    targetTitle?: string
    /** 被回复评论 ID；为空表示发表一级评论 */
    parentId?: string | null
    /** 被回复者昵称，用于占位提示 */
    replyToNickname?: string
    /** 站长已登录：隐藏身份字段并以站长身份提交 */
    isAdmin?: boolean
    /** 站长昵称，仅用于展示 */
    adminNickname?: string
    /** 行内回复模式：更紧凑 */
    compact?: boolean
    /** 是否展示取消按钮（行内回复时使用） */
    showCancel?: boolean
  }>(),
  {
    targetTitle: '',
    parentId: null,
    replyToNickname: '',
    isAdmin: false,
    adminNickname: '站长',
    compact: false,
    showCancel: false,
  },
)

const emit = defineEmits<{
  submitted: [result: CommentSubmitResult]
  cancel: []
}>()

const 昵称存储键 = 'comment-author-name'
const 邮箱存储键 = 'comment-author-email'
const 网址存储键 = 'comment-author-website'
const 内容最大长度 = 2000
const 昵称最大长度 = 30

const 昵称 = ref('')
const 邮箱 = ref('')
const 网址 = ref('')
const 内容 = ref('')
const 提交中 = ref(false)
const 最近提示 = ref('')
const 表情面板打开 = ref(false)
const 当前表情分组 = ref(0)
const 内容输入框 = ref<HTMLTextAreaElement | null>(null)
const 表情容器 = ref<globalThis.HTMLElement | null>(null)

/** 内置表情分组，合计 60+ 个常用表情 */
const 表情分组 = [
  {
    名称: '笑脸',
    表情: [
      '😀',
      '😄',
      '😁',
      '😆',
      '😊',
      '🙂',
      '😉',
      '😍',
      '🥰',
      '😘',
      '😜',
      '🤪',
      '😎',
      '🤔',
      '🤗',
      '😴',
      '😭',
      '😡',
      '🥺',
      '😅',
    ],
  },
  {
    名称: '手势',
    表情: [
      '👍',
      '👎',
      '👏',
      '🙌',
      '🙏',
      '🤝',
      '✌️',
      '👌',
      '💪',
      '🤞',
      '👉',
      '👈',
      '👆',
      '👇',
      '🫶',
      '🤟',
    ],
  },
  {
    名称: '心形',
    表情: [
      '❤️',
      '🧡',
      '💛',
      '💚',
      '💙',
      '💜',
      '🖤',
      '🤍',
      '💖',
      '💗',
      '💓',
      '💞',
      '💕',
      '💘',
      '💝',
      '💔',
    ],
  },
  {
    名称: '其他',
    表情: [
      '🎉',
      '🎊',
      '✨',
      '🔥',
      '⭐',
      '🌙',
      '🌈',
      '☀️',
      '🍀',
      '🎁',
      '☕',
      '🍰',
      '🎵',
      '📚',
      '💻',
      '🚀',
    ],
  },
] as const

const 占位提示 = computed(() => {
  if (props.parentId) {
    return props.replyToNickname ? `回复 @${props.replyToNickname}` : '写下你的回复…'
  }
  return '友善发言，分享你的想法…'
})
const 字数 = computed(() => 内容.value.length)
const 字数超出 = computed(() => 字数.value > 内容最大长度)
const 可提交 = computed(() => 内容.value.trim().length > 0 && !提交中.value)

/** 从 localStorage 读取上次填写的游客身份 */
function 读取作者信息() {
  if (typeof window === 'undefined') return
  try {
    昵称.value = window.localStorage.getItem(昵称存储键) ?? ''
    邮箱.value = window.localStorage.getItem(邮箱存储键) ?? ''
    网址.value = window.localStorage.getItem(网址存储键) ?? ''
  } catch {
    // 隐私模式下 localStorage 可能不可用，忽略即可
  }
}

/** 保存游客身份，方便下次直接评论 */
function 保存作者信息() {
  if (props.isAdmin || typeof window === 'undefined') return
  try {
    const 写入 = (键: string, 值: string) => {
      const 去空白 = 值.trim()
      if (去空白) {
        window.localStorage.setItem(键, 去空白)
      } else {
        window.localStorage.removeItem(键)
      }
    }
    写入(昵称存储键, 昵称.value)
    写入(邮箱存储键, 邮箱.value)
    写入(网址存储键, 网址.value)
  } catch {
    // 忽略存储失败
  }
}

/** 校验并返回可提交的身份字段 */
function 校验身份(): { nickname: string; email: string | null; website: string | null } | null {
  if (props.isAdmin) {
    return { nickname: props.adminNickname.trim() || '站长', email: null, website: null }
  }

  const 昵称值 = 昵称.value.trim()
  if (!昵称值) {
    ElMessage.warning('请填写昵称')
    return null
  }
  if (昵称值.length > 昵称最大长度) {
    ElMessage.warning(`昵称不能超过 ${昵称最大长度} 个字符`)
    return null
  }
  if (/https?:\/\//i.test(昵称值) || /www\./i.test(昵称值)) {
    ElMessage.warning('昵称里不能包含网址')
    return null
  }

  const 邮箱值 = 邮箱.value.trim()
  if (邮箱值 && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(邮箱值)) {
    ElMessage.warning('请填写正确的邮箱地址')
    return null
  }

  const 网址值 = 网址.value.trim()
  if (网址值) {
    if (!/^https?:\/\//i.test(网址值)) {
      ElMessage.warning('个人网址需要以 http:// 或 https:// 开头')
      return null
    }
    try {
      new URL(网址值)
    } catch {
      ElMessage.warning('个人网址格式不正确')
      return null
    }
  }

  return {
    nickname: 昵称值,
    email: 邮箱值 || null,
    website: 网址值 || null,
  }
}

/** 清空内容与提示，保留游客身份 */
function 重置内容() {
  内容.value = ''
  最近提示.value = ''
  表情面板打开.value = false
}

async function 提交() {
  if (提交中.value) return

  const 内容值 = 内容.value.trim()
  if (!内容值) {
    ElMessage.warning('评论内容不能为空')
    return
  }
  if (内容值.length > 内容最大长度) {
    ElMessage.warning(`评论内容不能超过 ${内容最大长度} 个字符`)
    return
  }

  const 身份 = 校验身份()
  if (!身份) return

  if (!props.isAdmin) 保存作者信息()

  提交中.value = true
  最近提示.value = ''
  try {
    const 结果 = await 发表评论({
      path: props.path,
      title: props.targetTitle.trim() || null,
      nickname: 身份.nickname,
      email: 身份.email,
      website: 身份.website,
      content: 内容值,
      parent_id: props.parentId,
    })
    重置内容()
    最近提示.value = 结果.message
    if (结果.status === 'pending') {
      ElMessage.info(结果.message)
    } else {
      ElMessage.success(结果.message || '评论已发表')
    }
    emit('submitted', 结果)
  } catch (错误) {
    ElMessage.error(获取API错误消息(错误, '评论提交失败，请稍后重试'))
  } finally {
    提交中.value = false
  }
}

/** 在光标位置插入表情，光标随插入内容后移 */
function 插入表情(表情: string) {
  const 输入框 = 内容输入框.value
  if (!输入框) {
    内容.value += 表情
    return
  }
  const 起点 = 输入框.selectionStart ?? 内容.value.length
  const 终点 = 输入框.selectionEnd ?? 起点
  if (内容.value.length + 表情.length > 内容最大长度) {
    ElMessage.warning(`评论内容不能超过 ${内容最大长度} 个字符`)
    return
  }
  内容.value = 内容.value.slice(0, 起点) + 表情 + 内容.value.slice(终点)
  void nextTick(() => {
    输入框.focus()
    const 新光标 = 起点 + 表情.length
    输入框.setSelectionRange(新光标, 新光标)
  })
}

function 取消() {
  emit('cancel')
}

watch([昵称, 邮箱, 网址], () => {
  保存作者信息()
})

watch(内容, (新值, 旧值) => {
  // 用户重新输入时清掉上一次的提交提示；提交后清空内容（新值为空）时保留提示
  if (最近提示.value && 新值 && 新值 !== 旧值) 最近提示.value = ''
})

onClickOutside(表情容器, () => {
  表情面板打开.value = false
})

onMounted(() => {
  读取作者信息()
  if (props.parentId) {
    void nextTick(() => {
      内容输入框.value?.focus()
    })
  }
})
</script>

<template>
  <form
    class="comment-editor"
    :class="{ 'comment-editor--compact': compact }"
    @submit.prevent="提交"
  >
    <div v-if="!props.isAdmin" class="comment-editor-identity">
      <ElInput
        v-model="昵称"
        class="comment-editor-field"
        :maxlength="昵称最大长度"
        placeholder="昵称（必填）"
        autocomplete="nickname"
      />
      <ElInput
        v-model="邮箱"
        class="comment-editor-field"
        maxlength="255"
        placeholder="邮箱（可选，不公开）"
        autocomplete="email"
      />
      <ElInput
        v-model="网址"
        class="comment-editor-field"
        maxlength="500"
        placeholder="网址（可选）"
        autocomplete="url"
      />
    </div>
    <div v-else class="comment-editor-admin">
      <Icon icon="material-symbols:verified-user-rounded" aria-hidden="true" />
      <span>以站长身份评论</span>
      <span class="comment-editor-admin-name">{{ props.adminNickname }}</span>
    </div>

    <div class="comment-editor-content">
      <textarea
        ref="内容输入框"
        v-model="内容"
        class="comment-editor-textarea"
        :maxlength="内容最大长度"
        :rows="compact ? 3 : 4"
        :placeholder="占位提示"
        :aria-label="占位提示"
      />
      <div class="comment-editor-footer">
        <div class="comment-editor-tools">
          <div ref="表情容器" class="comment-emoji">
            <button
              type="button"
              class="comment-emoji-toggle"
              :class="{ 'is-active': 表情面板打开 }"
              aria-label="插入表情"
              :aria-expanded="表情面板打开"
              @click="表情面板打开 = !表情面板打开"
            >
              <span class="comment-emoji-toggle-icon" aria-hidden="true">😊</span>
              <span>表情</span>
            </button>
            <div v-if="表情面板打开" class="comment-emoji-panel">
              <div class="comment-emoji-tabs" role="tablist">
                <button
                  v-for="(分组, 索引) in 表情分组"
                  :key="分组.名称"
                  type="button"
                  class="comment-emoji-tab"
                  :class="{ 'is-active': 当前表情分组 === 索引 }"
                  role="tab"
                  :aria-selected="当前表情分组 === 索引"
                  @click="当前表情分组 = 索引"
                >
                  {{ 分组.名称 }}
                </button>
              </div>
              <div class="comment-emoji-grid">
                <button
                  v-for="表情 in 表情分组[当前表情分组]?.表情 ?? []"
                  :key="表情"
                  type="button"
                  class="comment-emoji-item"
                  :aria-label="`插入表情 ${表情}`"
                  @click="插入表情(表情)"
                >
                  {{ 表情 }}
                </button>
              </div>
            </div>
          </div>
          <span class="comment-editor-count" :class="{ 'is-warning': 字数超出 }">
            {{ 字数 }} / {{ 内容最大长度 }}
          </span>
        </div>
        <div class="comment-editor-actions">
          <ElButton v-if="showCancel" text size="small" @click="取消">取消</ElButton>
          <ElButton
            type="primary"
            size="small"
            native-type="submit"
            :loading="提交中"
            :disabled="!可提交"
          >
            {{ parentId ? '发表回复' : '发表评论' }}
          </ElButton>
        </div>
      </div>
    </div>

    <p v-if="最近提示" class="comment-editor-notice">{{ 最近提示 }}</p>
  </form>
</template>

<style scoped>
.comment-editor {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  padding: 0.9rem 1rem 0.75rem;
  border-radius: 0.9rem;
  border: 1px solid rgba(148, 163, 184, 0.22);
  background: color-mix(in srgb, var(--card-bg, rgba(255, 255, 255, 0.82)) 88%, transparent);
  transition:
    border-color var(--transition-base),
    background-color var(--transition-base);
}

.comment-editor:focus-within {
  border-color: color-mix(in srgb, var(--el-color-primary) 55%, transparent);
  box-shadow: 0 0 0 2px color-mix(in srgb, var(--el-color-primary) 14%, transparent);
}

.dark .comment-editor {
  border-color: rgba(148, 163, 184, 0.24);
  background: color-mix(in srgb, var(--card-bg, rgba(15, 23, 42, 0.78)) 90%, transparent);
}

.comment-editor--compact {
  padding: 0.7rem 0.85rem 0.6rem;
  gap: 0.6rem;
}

.comment-editor-identity {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 0.6rem;
}

.comment-editor-field :deep(.el-input__wrapper) {
  background: color-mix(in srgb, var(--card-bg, rgba(255, 255, 255, 0.82)) 78%, transparent);
  box-shadow: 0 0 0 1px rgba(148, 163, 184, 0.25) inset;
}

.comment-editor-field :deep(.el-input__inner) {
  height: 30px;
  font-size: 0.85rem;
}

.comment-editor-admin {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  align-self: flex-start;
  padding: 0.3rem 0.7rem;
  border-radius: 999px;
  font-size: 0.8rem;
  color: var(--el-color-primary);
  background: color-mix(in srgb, var(--el-color-primary) 12%, transparent);
}

.comment-editor-admin :deep(svg) {
  width: 1rem;
  height: 1rem;
}

.comment-editor-admin-name {
  font-weight: 600;
}

.comment-editor-content {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}

.comment-editor-textarea {
  width: 100%;
  box-sizing: border-box;
  min-height: 5.5rem;
  padding: 0.65rem 0.75rem;
  border: none;
  border-radius: 0.7rem;
  outline: none;
  resize: none;
  background: color-mix(in srgb, var(--card-bg, rgba(255, 255, 255, 0.82)) 78%, transparent);
  box-shadow: 0 0 0 1px rgba(148, 163, 184, 0.22) inset;
  color: var(--text-primary);
  font: inherit;
  font-size: 0.9rem;
  line-height: 1.7;
  transition:
    box-shadow var(--transition-base),
    background-color var(--transition-base);
}

.comment-editor--compact .comment-editor-textarea {
  min-height: 4.2rem;
  font-size: 0.875rem;
}

.comment-editor-textarea::placeholder {
  color: var(--text-tertiary, var(--text-secondary));
  opacity: 0.85;
}

.comment-editor-textarea:focus {
  box-shadow: 0 0 0 1px color-mix(in srgb, var(--el-color-primary) 60%, transparent);
}

.dark .comment-editor-textarea {
  background: color-mix(in srgb, var(--card-bg, rgba(15, 23, 42, 0.78)) 82%, transparent);
  box-shadow: 0 0 0 1px rgba(148, 163, 184, 0.22) inset;
}

.comment-editor-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  flex-wrap: wrap;
}

.comment-editor-tools {
  display: flex;
  align-items: center;
  gap: 0.6rem;
  min-width: 0;
}

.comment-emoji {
  position: relative;
}

.comment-emoji-toggle {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
  padding: 0.2rem 0.5rem;
  border: 1px solid transparent;
  border-radius: 0.5rem;
  background: transparent;
  color: var(--text-secondary);
  font-size: 0.8rem;
  cursor: pointer;
  transition:
    color var(--transition-base),
    background-color var(--transition-base),
    border-color var(--transition-base);
}

.comment-emoji-toggle:hover,
.comment-emoji-toggle.is-active {
  color: var(--el-color-primary);
  border-color: color-mix(in srgb, var(--el-color-primary) 30%, transparent);
  background: color-mix(in srgb, var(--el-color-primary) 10%, transparent);
}

.comment-emoji-toggle-icon {
  font-size: 1rem;
  line-height: 1;
}

.comment-emoji-panel {
  position: absolute;
  z-index: 30;
  top: calc(100% + 0.4rem);
  left: 0;
  width: min(20rem, calc(100vw - 4.5rem));
  padding: 0.55rem;
  border-radius: 0.75rem;
  border: 1px solid rgba(148, 163, 184, 0.28);
  background: var(--card-bg, rgba(255, 255, 255, 0.95));
  box-shadow: 0 12px 30px rgba(15, 23, 42, 0.16);
  backdrop-filter: blur(14px);
}

.dark .comment-emoji-panel {
  background: rgba(15, 23, 42, 0.96);
  border-color: rgba(148, 163, 184, 0.24);
  box-shadow: 0 12px 30px rgba(2, 6, 23, 0.5);
}

.comment-emoji-tabs {
  display: flex;
  gap: 0.25rem;
  padding-bottom: 0.4rem;
  border-bottom: 1px solid rgba(148, 163, 184, 0.2);
}

.comment-emoji-tab {
  padding: 0.15rem 0.45rem;
  border: none;
  border-radius: 0.4rem;
  background: transparent;
  color: var(--text-secondary);
  font-size: 0.75rem;
  cursor: pointer;
}

.comment-emoji-tab.is-active {
  color: var(--el-color-primary);
  background: color-mix(in srgb, var(--el-color-primary) 12%, transparent);
}

.comment-emoji-grid {
  display: grid;
  grid-template-columns: repeat(8, 1fr);
  gap: 0.15rem;
  max-height: 9rem;
  margin-top: 0.4rem;
  overflow-y: auto;
  scrollbar-gutter: stable;
}

.comment-emoji-item {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  aspect-ratio: 1;
  border: none;
  border-radius: 0.45rem;
  background: transparent;
  font-size: 1.15rem;
  line-height: 1;
  cursor: pointer;
  transition:
    background-color 140ms ease,
    transform 140ms ease;
}

.comment-emoji-item:hover {
  background: color-mix(in srgb, var(--el-color-primary) 12%, transparent);
  transform: translateY(-1px);
}

.comment-editor-count {
  font-size: 0.75rem;
  color: var(--text-tertiary, var(--text-secondary));
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.comment-editor-count.is-warning {
  color: var(--el-color-danger);
}

.comment-editor-actions {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  margin-left: auto;
}

.comment-editor-actions :deep(.el-button) {
  border-radius: 0.5rem;
}

.comment-editor-notice {
  margin: 0;
  padding: 0.35rem 0.6rem;
  border-radius: 0.5rem;
  font-size: 0.8rem;
  color: var(--el-color-primary);
  background: color-mix(in srgb, var(--el-color-primary) 10%, transparent);
}

@media (max-width: 576px) {
  .comment-editor {
    padding: 0.7rem 0.75rem 0.6rem;
  }

  .comment-editor-identity {
    grid-template-columns: 1fr;
  }

  .comment-editor-textarea {
    min-height: 4.5rem;
    font-size: 0.875rem;
  }

  .comment-editor-actions :deep(.el-button) {
    font-size: 0.8rem;
  }
}
</style>
