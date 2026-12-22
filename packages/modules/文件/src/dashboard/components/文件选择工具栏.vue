<script setup lang="ts">
import { ElButton } from 'element-plus'

defineProps<{
  已选资源总数: number
  是否已全选当前页: boolean
  正在全选: boolean
  当前选择可移动: boolean
  当前选择可编辑: boolean
  当前选择可下载: boolean
  是否全局搜索模式: boolean
  下载操作按钮文案: string
  已选资源移动文案: string
  已选资源重命名文案: string
  已选资源删除文案: string
}>()

const emit = defineEmits<{
  'toggle-select-page': []
  'clear-selection': []
  download: []
  'open-move': []
  'open-batch-rename': []
  delete: []
}>()
</script>

<template>
  <div v-if="已选资源总数 > 0" class="selection-toolbar">
    <div class="selection-toolbar__summary">
      <span>已选择 {{ 已选资源总数 }} 项</span>
    </div>
    <div class="selection-toolbar__actions">
      <ElButton :loading="正在全选" @click="emit('toggle-select-page')">
        {{ 是否已全选当前页 ? '取消全选' : '全选' }}
      </ElButton>
      <ElButton @click="emit('clear-selection')">退出选择</ElButton>
      <ElButton :disabled="!当前选择可下载" @click="emit('download')">{{
        下载操作按钮文案
      }}</ElButton>
      <ElButton :disabled="!当前选择可移动" @click="emit('open-move')">{{
        已选资源移动文案
      }}</ElButton>
      <ElButton
        v-if="!是否全局搜索模式"
        :disabled="!当前选择可编辑"
        @click="emit('open-batch-rename')"
      >
        {{ 已选资源重命名文案 }}
      </ElButton>
      <ElButton type="danger" :disabled="!当前选择可编辑" @click="emit('delete')">{{
        已选资源删除文案
      }}</ElButton>
    </div>
  </div>
</template>

<style scoped>
.selection-toolbar {
  position: fixed;
  left: 50%;
  bottom: calc(24px + var(--app-safe-area-bottom));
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

.selection-toolbar__summary {
  display: flex;
  align-items: center;
  flex-shrink: 0;
  gap: 8px;
  color: var(--manager-ink);
  font-size: 12px;
  font-weight: 500;
}

.selection-toolbar__actions {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  flex-wrap: wrap;
  gap: 6px;
}

.selection-toolbar__actions :deep(.el-button) {
  border-radius: 5px;
  font-size: 11.5px;
}

@media (max-width: 768px) {
  .selection-toolbar {
    bottom: calc(12px + var(--app-safe-area-bottom));
    width: calc(100vw - 20px);
    padding: 10px;
    flex-direction: column;
    align-items: stretch;
  }

  .selection-toolbar__actions {
    justify-content: stretch;
  }

  .selection-toolbar__actions :deep(.el-button) {
    flex: 1 1 calc(50% - 3px);
    min-width: 0;
    margin-left: 0;
  }
}
</style>
