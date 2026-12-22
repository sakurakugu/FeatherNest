<script setup lang="ts">
import { ElButton, ElIcon, ElOption, ElSelect } from 'element-plus'
import { Search } from '@element-plus/icons-vue'
import FileProtocolSettings from './文件协议设置.vue'

defineProps<{
  folderId?: string | null
  当前路径名称: string
  当前页资源总数: number
  正在上传: boolean
  是否禁用上传: boolean
  搜索关键词: string
  搜索框占位文案: string
  搜索范围值: string
  当前排序: string
  搜索范围选项: readonly { label: string; value: string }[]
  排序选项: readonly { label: string; value: string }[]
  是否禁用排序: boolean
}>()

const emit = defineEmits<{
  'update:search-keyword': [value: string]
  'update:search-scope': [value: string]
  'update:sort-value': [value: string]
  'upload-files': []
  'upload-folders': []
}>()
</script>

<template>
  <header class="manager-head">
    <div>
      <h1>资源管理器</h1>
      <p>{{ 当前路径名称 }} · 当前目录 {{ 当前页资源总数 }} 项</p>
    </div>
    <div class="manager-head-actions">
      <FileProtocolSettings :folder-id="folderId" />
      <ElButton :loading="正在上传" :disabled="是否禁用上传" @click="emit('upload-folders')">
        上传目录
      </ElButton>
      <ElButton
        type="primary"
        :loading="正在上传"
        :disabled="是否禁用上传"
        @click="emit('upload-files')"
      >
        上传文件
      </ElButton>
    </div>
  </header>

  <div class="manager-toolbar file-toolbar">
    <label class="manager-search">
      <ElIcon><Search /></ElIcon>
      <input
        :value="搜索关键词"
        type="search"
        :placeholder="搜索框占位文案"
        aria-label="搜索资源"
        @input="emit('update:search-keyword', ($event.target as HTMLInputElement).value)"
      />
    </label>
    <ElSelect
      :model-value="搜索范围值"
      class="manager-select"
      @update:model-value="emit('update:search-scope', String($event))"
    >
      <ElOption
        v-for="option in 搜索范围选项"
        :key="option.value"
        :label="option.label"
        :value="option.value"
      />
    </ElSelect>
    <ElSelect
      :model-value="当前排序"
      class="manager-select"
      :disabled="是否禁用排序"
      @update:model-value="emit('update:sort-value', String($event))"
    >
      <ElOption
        v-for="option in 排序选项"
        :key="option.value"
        :label="option.label"
        :value="option.value"
      />
    </ElSelect>
  </div>
</template>

<style scoped>
.file-toolbar {
  flex: none;
  margin-top: 14px;
  margin-bottom: 14px;
}

.manager-select {
  width: 138px;
}

.manager-select :deep(.el-select__wrapper) {
  min-height: 30px;
  border-radius: 5px;
  font-size: 12px;
}

.manager-search {
  margin-left: auto;
}

.manager-search input::-webkit-search-cancel-button {
  cursor: pointer;
}

@media (max-width: 768px) {
  .manager-head {
    flex-wrap: wrap;
    gap: 10px;
  }

  .manager-head-actions {
    width: 100%;
    justify-content: flex-start;
  }

  .file-toolbar {
    flex-wrap: wrap;
    gap: 8px;
  }

  .manager-search {
    width: 100%;
    margin-left: 0;
  }

  .manager-select {
    flex: 1;
    width: auto;
    min-width: 0;
  }
}
</style>
