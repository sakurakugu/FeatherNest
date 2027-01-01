<script setup lang="ts">
import { RefreshButton, 补足刷新时长 } from '@feathernest/ui'
import '@feathernest/ui/styles/manager.css'
import { ElAlert, ElButton, ElMessage } from 'element-plus'
import { computed, onMounted, ref } from 'vue'
import { 获取API错误消息 } from '../../../../shared/api'
import { 保存站点内容, 获取站点内容 } from '../../api'
import type { 站点内容 } from '../../types'
import { 站点内容表单 } from '../site-content-form'
import SiteBasicForm from '../components/站点基础表单.vue'
import SiteBookmarkForm from '../components/书签导航表单.vue'
import SiteProfileForm from '../components/站点个人资料表单.vue'
import SiteProjectForm from '../components/项目展示表单.vue'

const tabs = [
  { id: 'basic', label: '站点与页脚' },
  { id: 'profile', label: '个人资料与横幅' },
  { id: 'bookmarks', label: '书签导航' },
  { id: 'projects', label: '项目展示' },
] as const
type TabId = (typeof tabs)[number]['id']

const activeTab = ref<TabId>('basic')
const loading = ref(true)
const loadError = ref('')
const saving = ref(false)
const savedSnapshot = ref('')

const form = 站点内容表单
const dirty = computed(() => JSON.stringify(form) !== savedSnapshot.value)

function 应用内容(data: 站点内容) {
  Object.assign(form, data)
  savedSnapshot.value = JSON.stringify(form)
}

async function 加载内容() {
  const 开始时刻 = performance.now()
  loading.value = true
  loadError.value = ''
  try {
    应用内容(await 获取站点内容())
  } catch (error) {
    loadError.value = 获取API错误消息(error, '站点内容加载失败')
  } finally {
    await 补足刷新时长(开始时刻)
    loading.value = false
  }
}

async function 保存内容() {
  saving.value = true
  try {
    const data = await 保存站点内容(form)
    应用内容(data)
    ElMessage.success('站点内容已保存')
  } catch (error) {
    ElMessage.error(获取API错误消息(error, '站点内容保存失败'))
  } finally {
    saving.value = false
  }
}

onMounted(() => {
  void 加载内容()
})
</script>

<template>
  <div class="manager-page site-content-manager">
    <header class="manager-head">
      <div>
        <h1>站点内容</h1>
        <p>站点展示与运营内容，保存后由博客、移动端、SSG 与 RSS 统一读取</p>
      </div>
      <div class="manager-head-actions">
        <span v-if="!loading && !loadError" class="manager-muted">{{
          dirty ? '有未保存的修改' : '已保存'
        }}</span>
        <RefreshButton :loading="loading" :disabled="saving" @click="加载内容" />
        <ElButton
          type="primary"
          :loading="saving"
          :disabled="loading || !!loadError || !dirty"
          @click="保存内容"
        >
          保存
        </ElButton>
      </div>
    </header>

    <ElAlert
      v-if="loadError"
      class="site-content-alert"
      :title="loadError"
      type="error"
      :closable="false"
      show-icon
    />

    <nav class="site-content-tabs" aria-label="站点内容分区">
      <button
        v-for="tab in tabs"
        :key="tab.id"
        type="button"
        :class="{ 'is-active': activeTab === tab.id }"
        :aria-current="activeTab === tab.id ? 'page' : undefined"
        @click="activeTab = tab.id"
      >
        {{ tab.label }}
      </button>
    </nav>

    <div v-loading="loading" class="site-content-body">
      <SiteBasicForm v-if="activeTab === 'basic'" />
      <SiteProfileForm v-else-if="activeTab === 'profile'" />
      <SiteBookmarkForm v-else-if="activeTab === 'bookmarks'" />
      <SiteProjectForm v-else-if="activeTab === 'projects'" />
    </div>
  </div>
</template>

<style>
.site-content-tabs {
  display: flex;
  gap: 24px;
  margin-top: 12px;
  border-bottom: 1px solid var(--manager-line);
}

.site-content-tabs button {
  padding: 12px 0;
  border: 0;
  border-bottom: 2px solid transparent;
  color: var(--manager-muted);
  background: transparent;
  cursor: pointer;
  font: inherit;
  font-size: 13px;
}

.site-content-tabs button.is-active {
  color: var(--el-color-primary);
  border-bottom-color: currentColor;
}

.site-content-body {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 16px;
  width: 100%;
  max-width: 1100px;
  min-height: 120px;
  margin: 0 auto;
  padding: 20px 0 24px;
  overflow-y: auto;
}

.site-section {
  padding: 16px 18px;
  border: 1px solid var(--manager-line);
  border-radius: 8px;
}

.site-section > header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding-bottom: 12px;
  margin-bottom: 14px;
  border-bottom: 1px solid var(--manager-line);
}

.site-section > header h2 {
  margin: 0;
  font-size: 13px;
  font-weight: 600;
}

.site-form-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0 16px;
}

.site-subrow {
  display: grid;
  align-items: center;
  gap: 8px;
  width: 100%;
  margin-bottom: 8px;
}

.site-hint {
  display: block;
  margin-top: 4px;
  color: var(--manager-muted);
  font-size: 12px;
  line-height: 1.6;
}

.site-bookmark-row {
  grid-template-columns: 1.3fr 1.4fr 1.3fr 1fr 84px auto auto;
}

.site-beian-row {
  grid-template-columns: 1.1fr 1.2fr 1.2fr 1fr auto;
}

.site-project-link-row {
  grid-template-columns: 1fr 1.2fr 1.6fr auto;
}

.site-bookmark-head {
  margin-bottom: 4px;
  color: var(--manager-muted);
  font-size: 12px;
}

.site-subform {
  display: flex;
  flex-direction: column;
  gap: 8px;
  width: 100%;
  margin-top: 4px;
}

.site-subform > strong {
  color: var(--manager-muted);
  font-size: 12px;
  font-weight: 500;
}

@media (max-width: 900px) {
  .site-form-grid {
    grid-template-columns: 1fr;
  }

  .site-bookmark-row,
  .site-beian-row,
  .site-project-link-row {
    grid-template-columns: 1fr;
  }
}
</style>
