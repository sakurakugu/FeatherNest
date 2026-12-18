<script setup lang="ts">
import { 使用设置存储 } from '@feathernest/domain/system'
import '@feathernest/ui/styles/manager.css'
import { RefreshButton, 补足刷新时长 } from '@feathernest/ui'
import {
  ElAlert,
  ElButton,
  ElMessage,
  ElOption,
  ElRadioButton,
  ElRadioGroup,
  ElSelect,
  ElSwitch,
  ElTag,
} from 'element-plus'
import { computed, onMounted, ref } from 'vue'
import { 获取API错误消息 } from '../../../../shared/api'
import { 触发SSG重建, 获取SSG状态, 更新管理设置, 获取管理设置 } from '../../api'
import type { SSGStatus, SSGUpdateMode } from '../../types'

const settingsStore = 使用设置存储()
const loading = ref(true)
const loadError = ref(false)
const saving = ref(false)
const rebuildingSsg = ref(false)
const commentsEnabled = ref(true)
const commentsHidden = ref(false)
const commentsRequireApproval = ref(true)
const toolsEnabled = ref(true)
const aiChatEnabled = ref(false)
const feedShowUnpublished = ref(false)
const ssgUpdateMode = ref<SSGUpdateMode>('on_publish')
const ssgScheduleIntervalMinutes = ref(60)
const ssgStatus = ref<SSGStatus | null>(null)

const SSG定时间隔选项 = [
  { label: '每 15 分钟', value: 15 },
  { label: '每 30 分钟', value: 30 },
  { label: '每 1 小时', value: 60 },
  { label: '每 6 小时', value: 360 },
  { label: '每 12 小时', value: 720 },
  { label: '每 24 小时', value: 1440 },
]

const ssg状态标签 = computed<{ type: 'success' | 'warning' | 'info' | 'danger'; text: string }>(() => {
  const 状态 = ssgStatus.value
  if (!状态) return { type: 'info', text: '加载中' }
  if (!状态.configured) return { type: 'info', text: '未启用内网服务' }
  if (!状态.reachable) return { type: 'danger', text: '服务不可达' }
  if (状态.status === 'running') return { type: 'warning', text: '生成中' }
  if (状态.last_error) return { type: 'danger', text: '上次失败' }
  return { type: 'success', text: '就绪' }
})

const ssg摘要文案 = computed(() => {
  const 状态 = ssgStatus.value
  if (!状态) return '正在获取运行状态…'
  if (!状态.configured) return '当前未配置 SSG_SERVICE_URL（本地开发可忽略，生产部署后自动连接）'
  if (!状态.reachable) return `无法连接 SSG 服务：${状态.last_error || '请检查容器状态'}`
  if (状态.status === 'running') return `正在执行更新（${状态.last_reason || '增量生成'}）`
  if (状态.last_error) return `上次执行失败：${状态.last_error}`
  if (状态.last_result) {
    const 结果 = 状态.last_result
    const 时间 = 状态.last_finished_at ? new Date(状态.last_finished_at).toLocaleString() : ''
    if (!结果.changed) {
      return `上次检查（${时间}）无公开内容变更，已跳过渲染`
    }
    return `上次更新（${时间}）：渲染 ${结果.rendered_routes.length} 页，移除 ${结果.removed_routes.length} 页，耗时 ${(结果.duration_ms / 1000).toFixed(1)}s`
  }
  return '尚未执行运行期增量更新'
})

function 应用设置(data: Awaited<ReturnType<typeof 获取管理设置>>) {
  commentsEnabled.value = data.comments_enabled !== false
  commentsHidden.value = data.comments_hidden === true
  commentsRequireApproval.value = data.comments_require_approval !== false
  toolsEnabled.value = data.tools_enabled !== false
  aiChatEnabled.value = data.ai_chat_enabled !== false
  feedShowUnpublished.value = data.feed_show_unpublished === true
  ssgUpdateMode.value = data.ssg_update_mode === 'scheduled' ? 'scheduled' : 'on_publish'
  ssgScheduleIntervalMinutes.value = data.ssg_schedule_interval_minutes || 60
}

async function fetchSsgStatus() {
  try {
    ssgStatus.value = await 获取SSG状态()
  } catch (error) {
    console.error('系统设置：获取 SSG 状态失败', error)
  }
}

async function fetchSettings() {
  const 开始时刻 = performance.now()
  loading.value = true
  try {
    const [data] = await Promise.all([获取管理设置(), fetchSsgStatus()])
    应用设置(data)
    loadError.value = false
  } catch (error) {
    loadError.value = true
    console.error('系统设置：加载全站配置失败', error)
  } finally {
    await 补足刷新时长(开始时刻)
    loading.value = false
  }
}

async function saveSettings(payload: {
  comments_enabled?: boolean
  comments_hidden?: boolean
  comments_require_approval?: boolean
  tools_enabled?: boolean
  ai_chat_enabled?: boolean
  feed_show_unpublished?: boolean
  ssg_update_mode?: SSGUpdateMode
  ssg_schedule_interval_minutes?: number
}) {
  saving.value = true
  try {
    const data = await 更新管理设置(payload)
    应用设置(data)
    // 管理页保存后同步公开设置存储，避免当前应用继续使用旧值。
    await settingsStore.fetchPublicSettings()
    ElMessage.success('设置已保存')
  } catch (error) {
    console.error('系统设置：保存全站配置失败', error)
    ElMessage.error(获取API错误消息(error, '保存失败'))
  } finally {
    saving.value = false
  }
}

function saveCommentsEnabled(value: string | number | boolean) {
  return saveSettings({ comments_enabled: Boolean(value) })
}

function saveCommentsHidden(value: string | number | boolean) {
  return saveSettings({ comments_hidden: Boolean(value) })
}

function saveCommentsRequireApproval(value: string | number | boolean) {
  return saveSettings({ comments_require_approval: Boolean(value) })
}

function saveToolsEnabled(value: string | number | boolean) {
  return saveSettings({ tools_enabled: Boolean(value) })
}

function saveAiChatEnabled(value: string | number | boolean) {
  return saveSettings({ ai_chat_enabled: Boolean(value) })
}

function saveFeedShowUnpublished(value: string | number | boolean) {
  return saveSettings({ feed_show_unpublished: Boolean(value) })
}

function saveSsgUpdateMode(value: string | number | boolean | undefined) {
  const mode: SSGUpdateMode = value === 'scheduled' ? 'scheduled' : 'on_publish'
  return saveSettings({ ssg_update_mode: mode })
}

function saveSsgScheduleInterval(value: number) {
  return saveSettings({ ssg_schedule_interval_minutes: value })
}

async function handleRebuildSsg() {
  rebuildingSsg.value = true
  try {
    await 触发SSG重建('incremental')
    ElMessage.success('已提交增量更新任务')
    await fetchSsgStatus()
  } catch (error) {
    console.error('系统设置：触发 SSG 增量更新失败', error)
    ElMessage.error(获取API错误消息(error, '触发失败'))
  } finally {
    rebuildingSsg.value = false
  }
}

onMounted(fetchSettings)
</script>

<template>
  <div class="manager-page settings-manager">
    <header class="manager-head">
      <div>
        <h1>系统设置</h1>
        <p>全站前台开关与运行策略，修改后立即保存，无需单独提交</p>
      </div>
      <div class="manager-head-actions">
        <RefreshButton :loading="loading" @click="fetchSettings" />
      </div>
    </header>

    <ElAlert
      v-if="loadError"
      class="settings-alert"
      title="全站配置加载失败，请点右上角「刷新」重试"
      type="error"
      :closable="false"
      show-icon
    />

    <div v-else v-loading="loading" class="settings-column">
      <section class="settings-panel">
        <header><span>评论区</span></header>

        <div class="settings-row">
          <div class="settings-copy">
            <strong>关闭评论区</strong>
            <span>关闭后前台仍保留评论卡片，但会显示“评论区已关闭”</span>
          </div>
          <ElSwitch
            :model-value="commentsEnabled"
            :loading="saving"
            @update:model-value="saveCommentsEnabled"
          />
        </div>

        <div class="settings-row">
          <div class="settings-copy">
            <strong>隐藏评论区</strong>
            <span>隐藏后前台不渲染评论区卡片，优先级高于“关闭评论区”</span>
          </div>
          <ElSwitch
            :model-value="commentsHidden"
            :loading="saving"
            @update:model-value="saveCommentsHidden"
          />
        </div>

        <div class="settings-row">
          <div class="settings-copy">
            <strong>游客评论需审核</strong>
            <span>开启后，游客新评论需在「评论管理」里审核通过才显示；站长评论始终直接显示</span>
          </div>
          <ElSwitch
            :model-value="commentsRequireApproval"
            :loading="saving"
            @update:model-value="saveCommentsRequireApproval"
          />
        </div>
      </section>

      <section class="settings-panel">
        <header><span>工具页面</span></header>

        <div class="settings-row">
          <div class="settings-copy">
            <strong>显示工具页面</strong>
            <span>关闭后前台导航和工具路由均不可见，已打开的 /admin/tools 链接会跳回博客首页</span>
          </div>
          <ElSwitch
            :model-value="toolsEnabled"
            :loading="saving"
            @update:model-value="saveToolsEnabled"
          />
        </div>
      </section>

      <section class="settings-panel">
        <header><span>文章流</span></header>

        <div class="settings-row">
          <div class="settings-copy">
            <strong>登录时显示未发布文章</strong>
            <span>开启后，已登录访问者在博客首页「全部」与「文章」流中也能看到未发布或已撤下的文章，并标记为「未发布」；游客始终看不到这些文章</span>
          </div>
          <ElSwitch
            :model-value="feedShowUnpublished"
            :loading="saving"
            @update:model-value="saveFeedShowUnpublished"
          />
        </div>
      </section>

      <section class="settings-panel">
        <header><span>AI 对话</span></header>

        <div class="settings-row">
          <div class="settings-copy">
            <strong>显示 AI 对话挂件</strong>
            <span>仅控制前台是否渲染挂件，不影响后台「AI 管理」中的启用状态与调用配置</span>
          </div>
          <ElSwitch
            :model-value="aiChatEnabled"
            :loading="saving"
            @update:model-value="saveAiChatEnabled"
          />
        </div>
      </section>

      <section class="settings-panel">
        <header>
          <span>静态页面生成（SSG）</span>
          <ElTag
            class="ssg-status-tag"
            :type="ssg状态标签.type"
            size="small"
            effect="light"
          >
            {{ ssg状态标签.text }}
          </ElTag>
        </header>

        <div class="settings-row">
          <div class="settings-copy">
            <strong>增量更新方式</strong>
            <span>二选一：文章发布/更新/撤下后立即防抖更新，或按固定周期自动比对差异并增量生成</span>
          </div>
          <ElRadioGroup
            :model-value="ssgUpdateMode"
            :disabled="saving"
            size="small"
            @update:model-value="saveSsgUpdateMode"
          >
            <ElRadioButton value="on_publish">发布后更新</ElRadioButton>
            <ElRadioButton value="scheduled">定时更新</ElRadioButton>
          </ElRadioGroup>
        </div>

        <div v-if="ssgUpdateMode === 'scheduled'" class="settings-row">
          <div class="settings-copy">
            <strong>定时检查间隔</strong>
            <span>按设定周期对比公开文章与动态指纹，无变更时不启动浏览器</span>
          </div>
          <ElSelect
            :model-value="ssgScheduleIntervalMinutes"
            :disabled="saving"
            size="small"
            class="ssg-interval-select"
            @update:model-value="saveSsgScheduleInterval"
          >
            <ElOption
              v-for="item in SSG定时间隔选项"
              :key="item.value"
              :label="item.label"
              :value="item.value"
            />
          </ElSelect>
        </div>

        <div class="settings-row">
          <div class="settings-copy">
            <strong>运行状态</strong>
            <span>{{ ssg摘要文案 }}</span>
          </div>
          <ElButton
            size="small"
            :loading="rebuildingSsg"
            :disabled="!ssgStatus?.configured || !ssgStatus?.reachable"
            @click="handleRebuildSsg"
          >
            立即增量更新
          </ElButton>
        </div>
      </section>
    </div>
  </div>
</template>

<style scoped>
.settings-manager {
  overflow-y: auto;
}

.settings-alert {
  margin-top: 18px;
}

/* 单栏：面板各管一组开关；限宽 980 并水平居中 */
.settings-column {
  display: flex;
  flex-direction: column;
  gap: 14px;
  width: 100%;
  max-width: 980px;
  margin: 18px auto 24px;
}

.settings-panel {
  padding: 15px 17px 16px;
  border: 1px solid var(--manager-line);
  border-radius: 7px;
}

.settings-panel > header {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-bottom: 6px;
  padding-bottom: 11px;
  /* 与数据统计页的面板标题线保持同一深浅 */
  border-bottom: 1px solid var(--manager-line);
}

.settings-panel > header > span {
  color: var(--manager-ink);
  font-size: 12.5px;
  font-weight: 500;
}

/* 行内文案在左、控件贴右；组内多行之间只留一条细线 */
.settings-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 7px 0;
}

.settings-row + .settings-row {
  border-top: 1px solid var(--manager-line-soft);
}

.settings-copy {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.settings-copy strong {
  color: var(--manager-ink);
  font-size: 12px;
  font-weight: 500;
}

.settings-copy span {
  color: var(--manager-placeholder);
  font-size: 11px;
  line-height: 1.5;
}

.ssg-interval-select {
  width: 132px;
  flex-shrink: 0;
}

/*
 * 状态卡片：浅色模式使用带底色的浅色卡片（与深色模式的绿色底色卡片对应），
 * 文字取深一档的颜色保证对比度；深色模式由全局 .dark .el-tag--* 接管。
 */
.ssg-status-tag {
  font-weight: 500;
}

html:not(.dark) .ssg-status-tag.el-tag--success {
  color: var(--el-color-success-dark-2);
  border-color: var(--el-color-success-light-8);
}

html:not(.dark) .ssg-status-tag.el-tag--warning {
  color: var(--el-color-warning-dark-2);
  border-color: var(--el-color-warning-light-8);
}

html:not(.dark) .ssg-status-tag.el-tag--danger {
  color: var(--el-color-danger-dark-2);
  border-color: var(--el-color-danger-light-8);
}

html:not(.dark) .ssg-status-tag.el-tag--info {
  color: var(--el-text-color-regular);
  border-color: var(--el-border-color-light);
}

@media (max-width: 640px) {
  .settings-row {
    align-items: flex-start;
    flex-direction: column;
    gap: 8px;
  }
}
</style>
