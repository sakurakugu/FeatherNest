<script setup lang="ts">
import { Plus } from '@element-plus/icons-vue'
import { Icon } from '@iconify/vue'
import { DEFAULT_SITE_AUTHOR, 使用设置存储 } from '@feathernest/domain/system'
import { UniversalAvatar, 默认头像地址 } from '@feathernest/ui'
import { ElButton, ElCard, ElInput, ElMessage, ElPopconfirm, ElSkeleton, ElSpace } from 'element-plus'
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import {
  上传动态图片,
  删除动态图片,
  获取动态图片,
  重新排序动态图片,
} from '../api'
import { 使用动态存储 } from '../store'
import type { MomentImageRecord, MomentVisibility } from '../types'
import MomentImageComposer from './动态图片编辑器.vue'

const props = withDefaults(defineProps<{
  title?: string
  compact?: boolean
  overlayMode?: boolean
}>(), {
  title: '编写动态',
  compact: false,
  overlayMode: false,
})

const emit = defineEmits<{
  published: []
  saved: []
}>()

const 设置 = 使用设置存储()
const momentStore = 使用动态存储()
const route = useRoute()
const router = useRouter()

const draftForm = ref({
  content: '',
  location: '',
  pinned: false,
  visibility: 'login_required' as MomentVisibility,
})
const 可见性选项: Array<{ value: MomentVisibility; label: string; icon: string }> = [
  { value: 'login_required', label: '登录可见', icon: 'material-symbols:lock-outline' },
  { value: 'public', label: '非登录可见', icon: 'material-symbols:public' },
]
const loadingDraft = ref(false)
const momentImages = ref<MomentImageRecord[]>([])
const momentImagesLoading = ref(false)
const momentImagesUploading = ref(false)
const momentImagesExpanded = ref(false)
const 动态图片上限 = 20

// 头像兜底文字取站点作者名，不展示登录用户名，与公开动态卡片保持一致。
const avatarText = computed(() => (设置.settings.site_author?.trim() || DEFAULT_SITE_AUTHOR).slice(0, 1).toUpperCase() || '你')
const isOverLimit = computed(() => draftForm.value.content.length > 1000)
const currentMomentDraftId = computed(() => momentStore.draft?.id || '')
const 文章编辑页路径 = computed(() => (route.path.startsWith('/admin') ? '/admin/articles/edit' : '/articles/edit'))

let saveTimeout: number | null = null

function 获取API错误消息(error: unknown, fallback: string) {
  if (typeof error === 'object' && error !== null && 'response' in error) {
    const response = Reflect.get(error, 'response')
    if (typeof response === 'object' && response !== null && 'data' in response) {
      const data = Reflect.get(response, 'data')
      if (typeof data === 'object' && data !== null && 'detail' in data) {
        const detail = Reflect.get(data, 'detail')
        if (typeof detail === 'string' && detail.trim()) {
          return detail
        }
      }
    }
  }
  if (error instanceof Error && error.message.trim()) {
    return error.message
  }
  return fallback
}

async function loadDraft() {
  loadingDraft.value = true
  try {
    const draft = await momentStore.获取草稿()
    draftForm.value.content = draft?.content || ''
    draftForm.value.location = draft?.location || ''
    draftForm.value.pinned = draft?.pinned ?? false
    draftForm.value.visibility = draft?.visibility || 'login_required'
    if (draft?.id) {
      await loadMomentImages(draft.id)
      momentImagesExpanded.value = momentImages.value.length > 0
    } else {
      momentImages.value = []
      momentImagesExpanded.value = false
    }
    console.info('[MomentComposer] 草稿已加载', { hasDraft: Boolean(draft?.id) })
  } catch (error) {
    console.error('[MomentComposer] 加载草稿失败', error)
    ElMessage.error(获取API错误消息(error, '加载草稿失败'))
  } finally {
    loadingDraft.value = false
  }
}

async function loadMomentImages(momentId: string) {
  if (!momentId) {
    momentImages.value = []
    momentImagesLoading.value = false
    return
  }

  momentImagesLoading.value = true
  try {
    momentImages.value = await 获取动态图片(momentId)
  } catch (error) {
    momentImages.value = []
    console.error('[MomentComposer] 加载动态图片失败', error)
    ElMessage.error(获取API错误消息(error, '加载动态图片失败'))
  } finally {
    momentImagesLoading.value = false
  }
}

async function ensureMomentDraftForImageUpload(): Promise<string> {
  if (currentMomentDraftId.value) {
    return currentMomentDraftId.value
  }

  const draft = await momentStore.保存草稿({
    content: draftForm.value.content,
    location: draftForm.value.location || null,
    pinned: draftForm.value.pinned,
    visibility: draftForm.value.visibility,
  })
  console.info('[MomentComposer] 已创建图片上传草稿', { draftId: draft.id })
  return draft.id
}

async function 保存草稿到服务器(allowEmpty = false) {
  const content = draftForm.value.content.trim()
  if (!allowEmpty && !content) {
    return
  }

  await momentStore.保存草稿({
    content: draftForm.value.content,
    location: draftForm.value.location || null,
    pinned: draftForm.value.pinned,
    visibility: draftForm.value.visibility,
  })
  emit('saved')
}

function autoSave() {
  if (saveTimeout) window.clearTimeout(saveTimeout)
  saveTimeout = window.setTimeout(async () => {
    if (draftForm.value.content.trim()) {
      try {
        await 保存草稿到服务器()
      } catch (error) {
        console.error('[MomentComposer] 自动保存草稿失败', error)
      }
    }
  }, 3000)
}

async function handleSaveDraft() {
  if (!draftForm.value.content.trim()) {
    ElMessage.warning('内容不能为空')
    return
  }
  try {
    await 保存草稿到服务器()
    console.info('[MomentComposer] 草稿已手动保存')
    ElMessage.success('草稿已保存')
  } catch (error) {
    console.error('[MomentComposer] 保存草稿失败', error)
    ElMessage.error(获取API错误消息(error, '保存草稿失败'))
  }
}

async function handlePublish() {
  if (!draftForm.value.content.trim()) {
    ElMessage.warning('内容不能为空')
    return
  }
  if (isOverLimit.value) {
    ElMessage.warning('内容超过1000字限制')
    return
  }

  try {
    const published = await momentStore.发布({
      content: draftForm.value.content,
      location: draftForm.value.location || null,
      pinned: draftForm.value.pinned,
      visibility: draftForm.value.visibility,
    })
    console.info('[MomentComposer] 动态已发布', { momentId: published.id })
    ElMessage.success('发布成功')
    draftForm.value = { content: '', location: '', pinned: false, visibility: 'login_required' }
    momentImages.value = []
    momentImagesExpanded.value = false
    emit('published')
  } catch (error) {
    console.error('[MomentComposer] 发布动态失败', error)
    ElMessage.error(获取API错误消息(error, '发布动态失败'))
  }
}

async function handleClearDraft() {
  try {
    if (currentMomentDraftId.value && momentImages.value.length > 0) {
      await Promise.allSettled(
        momentImages.value.map((image) => 删除动态图片(currentMomentDraftId.value, image.id)),
      )
    }
    draftForm.value = { content: '', location: '', pinned: false, visibility: 'login_required' }
    await momentStore.保存草稿({ content: '', location: null, pinned: false, visibility: 'login_required' })
    momentImages.value = []
    momentImagesExpanded.value = false
    console.info('[MomentComposer] 草稿已清空')
    ElMessage.success('草稿已清空')
  } catch (error) {
    console.error('[MomentComposer] 清空草稿失败', error)
    ElMessage.error(获取API错误消息(error, '清空草稿失败'))
  }
}

async function handleCreateArticle() {
  try {
    await router.push(文章编辑页路径.value)
  } catch (error) {
    console.error('[MomentComposer] 跳转新增文章页面失败', error)
    ElMessage.error('打开新增文章页面失败')
  }
}

async function handleMomentImageUpload(files: globalThis.File[]) {
  const imageFiles = files.filter((file) => file.type.startsWith('image/'))
  if (imageFiles.length === 0) {
    ElMessage.warning('只能上传图片文件')
    return
  }

  const remainingCount = 动态图片上限 - momentImages.value.length
  if (remainingCount <= 0) {
    ElMessage.warning(`单条动态最多只能上传 ${动态图片上限} 张图片`)
    return
  }

  const filesToUpload = imageFiles.slice(0, remainingCount)
  if (filesToUpload.length < imageFiles.length) {
    ElMessage.warning(`最多还能上传 ${remainingCount} 张图片`)
  }

  momentImagesExpanded.value = true
  momentImagesUploading.value = true
  try {
    const momentId = await ensureMomentDraftForImageUpload()
    for (const file of filesToUpload) {
      await 上传动态图片(momentId, file)
    }
    await loadMomentImages(momentId)
    console.info('[MomentComposer] 动态图片上传完成', { count: filesToUpload.length })
    ElMessage.success(`已上传 ${filesToUpload.length} 张图片`)
  } catch (error) {
    console.error('[MomentComposer] 上传动态图片失败', error)
    ElMessage.error(获取API错误消息(error, '图片上传失败'))
  } finally {
    momentImagesUploading.value = false
  }
}

async function handleMomentImageDelete(imageId: string) {
  if (!currentMomentDraftId.value) {
    return
  }

  try {
    await 删除动态图片(currentMomentDraftId.value, imageId)
    momentImages.value = momentImages.value.filter((image) => image.id !== imageId)
    console.info('[MomentComposer] 动态图片已删除', { imageId })
    ElMessage.success('图片已删除')
  } catch (error) {
    console.error('[MomentComposer] 删除动态图片失败', error)
    ElMessage.error(获取API错误消息(error, '删除图片失败'))
  }
}

async function handleMomentImageReorder(imageIds: string[]) {
  if (!currentMomentDraftId.value) {
    return
  }

  try {
    momentImages.value = await 重新排序动态图片(currentMomentDraftId.value, imageIds)
    console.info('[MomentComposer] 动态图片已重新排序', { count: imageIds.length })
  } catch (error) {
    console.error('[MomentComposer] 动态图片排序失败', error)
    ElMessage.error(获取API错误消息(error, '图片排序失败'))
  }
}

onMounted(() => {
  void loadDraft()
})

onBeforeUnmount(() => {
  if (saveTimeout) {
    window.clearTimeout(saveTimeout)
    saveTimeout = null
  }
})

defineExpose({
  保存草稿: 保存草稿到服务器,
})
</script>

<template>
  <ElCard
    class="moment-compose-card"
    :class="{
      'moment-compose-card--compact': compact,
      'moment-compose-card--overlay': overlayMode,
    }"
    shadow="never"
  >
    <ElSkeleton :loading="loadingDraft" animated>
      <div class="moment-compose-header">
        <div class="moment-compose-title">
          <span class="moment-compose-title__bar" aria-hidden="true" />
          <span>{{ title }}</span>
        </div>
        <ElSpace>
          <ElButton text :icon="Plus" @click="handleCreateArticle">
            新增文章
          </ElButton>
        </ElSpace>
      </div>

      <div class="moment-compose-main">
        <div class="moment-compose-avatar">
          <UniversalAvatar
            :src="默认头像地址"
            :text="avatarText"
            :size="40"
            alt="当前用户头像"
            class="moment-compose-avatar__image"
          />
        </div>
        <div class="moment-compose-form">
          <div class="moment-compose-fields">
            <div class="moment-compose-editor" :class="{ 'moment-compose-editor--over-limit': isOverLimit }">
              <div class="moment-compose-content-field">
              <ElInput
                v-model="draftForm.content"
                class="moment-compose-content-input"
                type="textarea"
                :autosize="{ minRows: compact ? 5 : 4 }"
                resize="none"
                placeholder="分享一下你现在在想什么？"
                maxlength="1000"
                @input="autoSave"
              />
              </div>
              <div class="moment-compose-editor__divider" aria-hidden="true" />
              <div class="moment-compose-content-meta">
                <span
                  class="moment-compose-content-count"
                  :class="{ 'moment-compose-content-count--danger': isOverLimit }"
                >
                  {{ draftForm.content.length }}/1000
                </span>
              </div>
            </div>
            <div class="moment-compose-options">
              <div class="moment-compose-location">
                <Icon icon="material-symbols:location-on-rounded" class="moment-compose-option-icon" />
                <ElInput
                  v-model="draftForm.location"
                  placeholder="位置（可选）"
                  maxlength="100"
                  clearable
                  @input="autoSave"
                />
              </div>
              <div class="moment-compose-visibility" role="group" aria-label="动态可见范围">
                <span class="moment-compose-option-label">可见范围</span>
                <button
                  v-for="option in 可见性选项"
                  :key="option.value"
                  type="button"
                  class="moment-compose-visibility-option"
                  :class="{ active: draftForm.visibility === option.value }"
                  :aria-pressed="draftForm.visibility === option.value"
                  @click="draftForm.visibility = option.value; autoSave()"
                >
                  <Icon :icon="option.icon" />
                  {{ option.label }}
                </button>
              </div>
              <label class="moment-compose-pin">
                <input v-model="draftForm.pinned" type="checkbox" @change="autoSave" />
                <span>置顶</span>
              </label>
            </div>
            <MomentImageComposer
              :expanded="momentImagesExpanded"
              :items="momentImages"
              :loading="momentImagesLoading"
              :uploading="momentImagesUploading"
              :max-count="动态图片上限"
              @toggle="momentImagesExpanded = !momentImagesExpanded"
              @upload-files="handleMomentImageUpload"
              @delete="handleMomentImageDelete"
              @reorder="handleMomentImageReorder"
            />
          </div>
          <div class="moment-compose-footer">
            <div class="moment-compose-actions">
              <ElButton :loading="momentStore.saving" @click="handleSaveDraft">保存草稿</ElButton>
              <ElPopconfirm
                title="确定要清空草稿吗？"
                confirm-button-text="确定"
                cancel-button-text="取消"
                @confirm="handleClearDraft"
              >
                <template #reference>
                  <ElButton>清空</ElButton>
                </template>
              </ElPopconfirm>
              <ElButton type="primary" :disabled="isOverLimit || !draftForm.content.trim()" @click="handlePublish">
                发布
              </ElButton>
            </div>
          </div>
        </div>
      </div>
    </ElSkeleton>
  </ElCard>
</template>

<style scoped>
.moment-compose-card {
  --el-card-bg-color: var(--card-bg-transparent, rgba(255, 255, 255, 0.68));
  --el-card-border-color: rgba(255, 255, 255, 0.45);
  border: 1px solid rgba(255, 255, 255, 0.45) !important;
  border-color: rgba(255, 255, 255, 0.45) !important;
  border-radius: var(--radius-large);
  background: var(--card-bg-transparent, rgba(255, 255, 255, 0.68));
  background-color: var(--card-bg-transparent, rgba(255, 255, 255, 0.68)) !important;
  box-shadow: 0 12px 28px rgba(148, 163, 184, 0.14);
  backdrop-filter: blur(18px);
  transition: background-color 0.2s, border-color 0.2s, box-shadow 0.2s;
}

.moment-compose-card--overlay {
  background: var(--card-bg-transparent, rgba(255, 255, 255, 0.68));
  background-color: var(--card-bg-transparent, rgba(255, 255, 255, 0.68)) !important;
}

.moment-compose-card :deep(.el-card__body) {
  padding: 16px 18px;
}

.moment-compose-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 14px;
  padding-bottom: 14px;
}

.moment-compose-title {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  font-size: 1.125rem;
  font-weight: 700;
  line-height: 1.5;
  color: #102418;
}

.moment-compose-title span:last-child {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.moment-compose-title__bar {
  width: 4px;
  height: 16px;
  border-radius: 2px;
  background: var(--primary);
  flex: 0 0 auto;
}

.moment-compose-main {
  display: flex;
  align-items: flex-start;
  gap: 16px;
}

.moment-compose-avatar {
  flex: 0 0 auto;
}

.moment-compose-avatar__image {
  border: 3px solid rgba(255, 255, 255, 0.82);
}

.moment-compose-form {
  display: flex;
  flex-direction: column;
  gap: 0;
  flex: 1;
  min-width: 0;
}

.moment-compose-fields {
  display: grid;
  gap: 12px;
  padding-bottom: 12px;
}

.moment-compose-form :deep(.el-input),
.moment-compose-form :deep(.el-textarea) {
  --el-input-bg-color: var(--moment-compose-editor-surface);
  --el-fill-color-blank: var(--moment-compose-editor-surface);
  --el-input-hover-border-color: rgb(var(--el-color-primary-rgb) / 0.18);
  --el-input-focus-border-color: rgb(var(--el-color-primary-rgb) / 0.18);
}

.moment-compose-title-input {
  margin-bottom: 0;
}

.moment-compose-editor {
  --moment-compose-editor-surface: var(--el-color-primary-light-9);
  --moment-compose-content-surface: var(--el-color-primary-light-9);
  --moment-compose-editor-divider: var(--line-divider, rgba(0, 0, 0, 0.08));
  --moment-compose-editor-divider-active: var(--line-divider, rgba(0, 0, 0, 0.12));
  display: flex;
  flex-direction: column;
  border: none;
  border-radius: 0.5rem;
  background: var(--moment-compose-editor-surface);
  overflow: hidden;
  transition: background-color 0.18s ease;
}

.moment-compose-editor:hover,
.moment-compose-editor:focus-within {
  background: var(--moment-compose-editor-surface);
}

.moment-compose-editor__divider {
  position: relative;
  height: 1px;
  margin: 0 16px;
  background: var(--moment-compose-editor-surface);
  transition: background-color 0.18s ease;
}

.moment-compose-editor__divider::before {
  content: '';
  position: absolute;
  inset: 0;
  background: var(--moment-compose-editor-divider);
  transition: background-color 0.18s ease;
}

.moment-compose-editor:hover .moment-compose-editor__divider::before,
.moment-compose-editor:focus-within .moment-compose-editor__divider::before {
  background: var(--moment-compose-editor-divider-active);
}

.moment-compose-content-field {
  display: flex;
  flex-direction: column;
  background: var(--moment-compose-content-surface);
}

.moment-compose-content-meta {
  display: flex;
  justify-content: flex-end;
  align-items: center;
  padding: 8px 16px 10px;
  background: var(--moment-compose-content-surface);
  background-color: var(--moment-compose-content-surface) !important;
  color: var(--text-secondary);
  transition:
    background-color 0.18s ease,
    color 0.18s ease;
}

.moment-compose-content-count {
  font-size: 12px;
  line-height: 1;
}

.moment-compose-content-count--danger {
  color: var(--el-color-danger);
}

.moment-compose-form :deep(.el-input__wrapper),
.moment-compose-form :deep(.el-textarea__inner) {
  border: none;
  box-shadow: none !important;
  background: var(--moment-compose-editor-surface);
  background-color: var(--moment-compose-editor-surface) !important;
  transition:
    border-color 0.18s ease,
    background-color 0.18s ease;
}

.moment-compose-form :deep(.el-input__wrapper) {
  min-height: 44px;
  border-radius: 0;
  padding: 0 16px;
}

.moment-compose-form :deep(.el-textarea__inner) {
  border-radius: 0;
  padding: 14px 16px;
  line-height: 1.7;
  overflow-y: hidden;
  background: var(--moment-compose-content-surface);
  background-color: var(--moment-compose-content-surface) !important;
}

.moment-compose-title-input :deep(.el-input__inner) {
  font-size: 17px;
  font-weight: 700;
  line-height: 1.5;
}

.moment-compose-title-input :deep(.el-input__wrapper) {
  background: var(--moment-compose-editor-surface);
  background-color: var(--moment-compose-editor-surface) !important;
  padding-top: 4px;
  padding-bottom: 4px;
}

.moment-compose-form :deep(.el-input__wrapper:hover),
.moment-compose-form :deep(.el-input__wrapper.is-focus) {
  background: var(--moment-compose-editor-surface);
  background-color: var(--moment-compose-editor-surface) !important;
}

.moment-compose-form :deep(.el-textarea__inner:hover),
.moment-compose-form :deep(.el-textarea__inner:focus) {
  background: var(--moment-compose-content-surface);
  background-color: var(--moment-compose-content-surface) !important;
}

.moment-compose-form :deep(.el-input__wrapper:hover),
.moment-compose-form :deep(.el-input__wrapper.is-focus-within),
.moment-compose-form :deep(.el-textarea__inner:hover),
.moment-compose-form :deep(.el-textarea__inner:focus) {
  box-shadow: none;
}

.moment-compose-footer {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  padding-top: 12px;
}

.moment-compose-actions {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}

.moment-compose-footer :deep(.el-button) {
  border-radius: 0.5rem;
}

.moment-compose-card--compact :deep(.el-card__body) {
  padding: 14px;
}

.dark .moment-compose-card {
  --el-card-bg-color: var(--card-bg-transparent, rgba(15, 23, 42, 0.62));
  --el-card-border-color: rgba(148, 163, 184, 0.16);
  border-color: rgba(148, 163, 184, 0.16) !important;
  background: var(--card-bg-transparent, rgba(15, 23, 42, 0.62));
  background-color: var(--card-bg-transparent, rgba(15, 23, 42, 0.62)) !important;
  box-shadow: 0 12px 28px rgba(2, 6, 23, 0.28);
}

.dark .moment-compose-card--overlay {
  background: var(--card-bg-transparent, rgba(15, 23, 42, 0.62));
  background-color: var(--card-bg-transparent, rgba(15, 23, 42, 0.62)) !important;
}

.dark .moment-compose-title {
  color: #eef8f1;
}

.dark .moment-compose-form :deep(.el-input__wrapper),
.dark .moment-compose-form :deep(.el-textarea__inner) {
  background: var(--moment-compose-content-surface);
  background-color: var(--moment-compose-content-surface) !important;
  color: var(--text-secondary);
}

.dark .moment-compose-editor {
  --moment-compose-editor-surface: color-mix(in srgb, var(--el-color-primary) 14%, #121916);
  --moment-compose-content-surface: color-mix(in srgb, var(--el-color-primary) 14%, #121916);
  --moment-compose-editor-divider: var(--line-divider, rgba(255, 255, 255, 0.08));
  --moment-compose-editor-divider-active: var(--line-divider, rgba(255, 255, 255, 0.12));
  background: var(--moment-compose-editor-surface);
}

.dark .moment-compose-editor:hover,
.dark .moment-compose-editor:focus-within {
  background: var(--moment-compose-editor-surface);
}

.dark .moment-compose-content-meta {
  background: var(--moment-compose-content-surface);
  background-color: var(--moment-compose-content-surface) !important;
  color: var(--text-secondary);
}

.dark .moment-compose-form :deep(.el-input),
.dark .moment-compose-form :deep(.el-textarea) {
  --el-input-bg-color: var(--moment-compose-content-surface);
  --el-fill-color-blank: var(--moment-compose-content-surface);
}

.dark .moment-compose-form :deep(.el-input__wrapper:hover),
.dark .moment-compose-form :deep(.el-input__wrapper.is-focus),
.dark .moment-compose-form :deep(.el-textarea__inner:hover),
.dark .moment-compose-form :deep(.el-textarea__inner:focus) {
  background: var(--moment-compose-content-surface);
  background-color: var(--moment-compose-content-surface) !important;
}

/* 位置、置顶与可见范围设置行 */
.moment-compose-options {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 12px;
  margin-top: 10px;
}

.moment-compose-location {
  display: flex;
  align-items: center;
  gap: 6px;
  flex: 1 1 160px;
  min-width: 140px;
}

.moment-compose-option-icon {
  font-size: 1.15rem;
  color: var(--el-color-primary);
  flex-shrink: 0;
}

.moment-compose-location :deep(.el-input__wrapper) {
  box-shadow: 0 0 0 1px var(--line-divider) inset;
  background: transparent;
  border-radius: 8px;
  padding: 2px 10px;
}

.moment-compose-location :deep(.el-input__inner) {
  font-size: 0.8125rem;
  color: var(--text-primary);
}

.moment-compose-visibility {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  flex-wrap: wrap;
}

.moment-compose-option-label {
  font-size: 0.75rem;
  color: var(--text-tertiary);
  margin-right: 2px;
  white-space: nowrap;
}

.moment-compose-visibility-option {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  padding: 4px 9px;
  border: 1.5px solid var(--line-divider);
  border-radius: 9999px;
  background: transparent;
  color: var(--btn-content);
  font-size: 0.75rem;
  line-height: 1.2;
  cursor: pointer;
  transition: border-color 0.15s, color 0.15s, background-color 0.15s;
}

.moment-compose-visibility-option svg {
  font-size: 0.95rem;
}

.moment-compose-visibility-option:hover {
  border-color: var(--el-color-primary);
  color: var(--el-color-primary);
}

.moment-compose-visibility-option.active {
  border-color: var(--el-color-primary);
  background: var(--el-color-primary);
  color: #fff;
}

.moment-compose-pin {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 0.75rem;
  color: var(--text-secondary);
  cursor: pointer;
  user-select: none;
}

.moment-compose-pin input {
  accent-color: var(--el-color-primary);
  width: 14px;
  height: 14px;
}

@media (max-width: 767px) {
  .moment-compose-main,
  .moment-compose-footer {
    flex-direction: column;
    align-items: stretch;
  }

  .moment-compose-header {
    gap: 8px;
  }

  .moment-compose-header :deep(.el-space) {
    flex: 0 0 auto;
  }

  .moment-compose-header :deep(.el-button) {
    margin-left: 0;
    white-space: nowrap;
  }

  .moment-compose-avatar {
    display: none;
  }
}
</style>
