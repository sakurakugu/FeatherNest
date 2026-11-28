<script setup lang="ts">
import { 使用设置存储 } from '@feathernest/domain/system'
import '@feathernest/ui/styles/manager.css'
import { RefreshButton, 补足刷新时长 } from '@feathernest/ui'
import { ElAlert, ElMessage, ElSwitch } from 'element-plus'
import { onMounted, ref } from 'vue'
import { 获取API错误消息 } from '../../../../shared/api'
import { 更新管理设置, 获取管理设置 } from '../../api'

const settingsStore = 使用设置存储()
const loading = ref(true)
const loadError = ref(false)
const saving = ref(false)
const commentsEnabled = ref(true)
const commentsHidden = ref(false)
const commentsRequireApproval = ref(true)
const toolsEnabled = ref(true)
const aiChatEnabled = ref(false)

function 应用设置(data: Awaited<ReturnType<typeof 获取管理设置>>) {
  commentsEnabled.value = data.comments_enabled !== false
  commentsHidden.value = data.comments_hidden === true
  commentsRequireApproval.value = data.comments_require_approval !== false
  toolsEnabled.value = data.tools_enabled !== false
  aiChatEnabled.value = data.ai_chat_enabled !== false
}

async function fetchSettings() {
  const 开始时刻 = performance.now()
  loading.value = true
  try {
    应用设置(await 获取管理设置())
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

onMounted(fetchSettings)
</script>

<template>
  <div class="manager-page settings-manager">
    <header class="manager-head">
      <div>
        <h1>系统设置</h1>
        <p>全站前台开关，修改后立即保存，无需单独提交</p>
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

/* 单栏：三张面板各管一组开关；限宽 980 并水平居中 */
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

/* 行内文案在左、开关贴右；组内多行之间只留一条细线 */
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

@media (max-width: 640px) {
  .settings-row {
    align-items: flex-start;
    flex-direction: column;
    gap: 8px;
  }
}
</style>
