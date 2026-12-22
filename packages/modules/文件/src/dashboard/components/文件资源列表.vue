<script setup lang="ts">
import { computed, ref, watch, type ComponentPublicInstance } from 'vue'
import { defaultRangeExtractor, useVirtualizer } from '@tanstack/vue-virtual'
import { ElButton, ElEmpty } from 'element-plus'
import FilesResourceRow from './文件资源行.vue'
import { 获取资源时间 } from '../../core/shared'
import type { 文件展示项, 资源展示项 } from '../../core/shared'
import {
  获取图片缩略图链接,
  格式化大小,
  格式化时间,
  是否图片,
  是否视频,
  获取资源显示名称,
  获取资源文件大小,
  获取资源媒体类型,
  获取资源图标,
  是否文件夹资源,
  是否文件资源,
  是否回收站资源,
  获取资源附加说明,
  获取资源路径,
  获取资源主标签,
  获取资源用途标签,
  是否可拖拽资源,
} from '../../core/resource'

const props = defineProps<{
  显示多选: boolean
  当前空状态描述: string
  资源列表: 资源展示项[]
  是否全局搜索模式: boolean
  右侧新建文件夹名称: string
  列表重命名名称: string
  正在提交右侧新建文件夹: boolean
  正在提交列表重命名: boolean
  还有下一页: boolean
  正在加载: boolean
  加载失败: boolean
  是否资源已选中: (resource: 资源展示项) => boolean
  是否资源处于右侧编辑态: (resource: 资源展示项) => boolean
  是否资源是右侧新建文件夹草稿: (resource: 资源展示项) => boolean
  是否资源正在右侧重命名: (resource: 资源展示项) => boolean
  设置右侧新建文件夹输入框引用: (
    element: globalThis.Element | ComponentPublicInstance | null,
  ) => void
  设置列表重命名输入框引用: (element: globalThis.Element | ComponentPublicInstance | null) => void
}>()

const emit = defineEmits<{
  'select-change': [payload: { resource: 资源展示项; selected: boolean }]
  'long-press': [resource: 资源展示项]
  'folder-click': [folderId: string]
  contextmenu: [payload: { resource: 资源展示项; mouseEvent: globalThis.MouseEvent }]
  dragstart: [payload: { resource: 资源展示项; dragEvent: globalThis.DragEvent }]
  dragend: []
  'drop-to-folder': [payload: { folderId: string; dragEvent: globalThis.DragEvent }]
  'open-preview': [file: 文件展示项]
  'open-file': [url: string]
  restore: [resource: 资源展示项]
  purge: [resource: 资源展示项]
  'update:creating-name': [value: string]
  'update:renaming-name': [value: string]
  'creating-keydown': [event: globalThis.KeyboardEvent]
  'creating-blur': []
  'renaming-keydown': [event: globalThis.KeyboardEvent]
  'renaming-blur': []
  'load-more': []
}>()

const 列表 = ref<HTMLElement | null>(null)
const 编辑行 = computed(() => props.资源列表.findIndex(props.是否资源处于右侧编辑态))
const 虚拟列表 = useVirtualizer(computed(() => {
  const items = props.资源列表
  const editing = 编辑行.value
  return {
    count: items.length,
    getScrollElement: () => 列表.value?.parentElement ?? null,
    estimateSize: () => props.是否全局搜索模式 ? 84 : 64,
    overscan: 8,
    getItemKey: (index: number) => items[index]!.type + '-' + items[index]!.id,
    rangeExtractor(range: Parameters<typeof defaultRangeExtractor>[0]) {
      const indices = defaultRangeExtractor(range)
      if (editing >= 0 && !indices.includes(editing)) {
        indices.push(editing)
        indices.sort((a, b) => a - b)
      }
      return indices
    },
  }
}))
const 可见行 = computed(() => 虚拟列表.value.getVirtualItems().map((row) => ({
  row,
  resource: props.资源列表[row.index]!,
})))
function 测量行(element: Element | ComponentPublicInstance | null) {
  虚拟列表.value.measureElement(element instanceof HTMLElement ? element : null)
}
watch(列表, (element) => {
  if (element?.parentElement) element.parentElement.scrollTop = 0
}, { flush: 'post' })
watch(编辑行, (index) => {
  if (index >= 0) 虚拟列表.value.scrollToIndex(index, { align: 'auto' })
}, { flush: 'post' })
watch(() => 虚拟列表.value.range?.endIndex, (end) => {
  if (end != null && end >= props.资源列表.length - 10 && props.还有下一页 && !props.正在加载 && !props.加载失败) {
    emit('load-more')
  }
})
</script>

<template>
  <div v-if="加载失败 && !资源列表.length" class="empty-state">
    <ElButton :loading="正在加载" @click="emit('load-more')">重新加载</ElButton>
  </div>
  <div v-else-if="资源列表.length === 0" class="empty-state empty-state--inner">
    <ElEmpty :description="正在加载 ? '正在加载…' : 当前空状态描述" />
  </div>

  <section v-else ref="列表" class="resource-section">
    <div class="resource-list" :style="{ height: 虚拟列表.getTotalSize() + 'px' }">
      <div
        v-for="{ row, resource } in 可见行"
        :key="row.key.toString()"
        :ref="测量行"
        :data-index="row.index"
        class="resource-list__item"
        :style="{ transform: 'translateY(' + row.start + 'px)' }"
      >
        <FilesResourceRow
          :resource="resource"
          :show-selector="显示多选"
          :selected="是否资源已选中(resource)"
          :is-folder="
            是否文件夹资源(resource) || (是否回收站资源(resource) && resource.item.type === 'folder')
          "
          :is-editing="是否资源处于右侧编辑态(resource)"
          :is-creating-draft="是否资源是右侧新建文件夹草稿(resource)"
          :is-renaming="是否资源正在右侧重命名(resource)"
          :can-drag="是否可拖拽资源(resource, 是否全局搜索模式)"
          :allow-drop-on-folder="!是否全局搜索模式"
          :is-image="是否文件资源(resource) && 是否图片(resource.item)"
          :is-video="是否文件资源(resource) && 是否视频(resource.item)"
          :thumbnail-url="是否文件资源(resource) ? 获取图片缩略图链接(resource.item) : ''"
          :display-name="获取资源显示名称(resource)"
          :extra-description="获取资源附加说明(resource)"
          :resource-path="获取资源路径(resource, 是否全局搜索模式)"
          :primary-tag="获取资源主标签(resource)"
          :purpose-tag="获取资源用途标签(resource)"
          :file-size-text="
            获取资源文件大小(resource) > 0 ? 格式化大小(获取资源文件大小(resource)) : ''
          "
          :file-mime-type="获取资源媒体类型(resource)"
          :time-text="格式化时间(获取资源时间(resource))"
          :file-icon="获取资源图标(resource)"
          :restore-button-text="是否回收站资源(resource) ? '恢复' : ''"
          :purge-button-text="是否回收站资源(resource) ? '彻底删除' : ''"
          :creating-name="右侧新建文件夹名称"
          :renaming-name="列表重命名名称"
          :creating-disabled="正在提交右侧新建文件夹"
          :renaming-disabled="正在提交列表重命名"
          :set-creating-input-ref="设置右侧新建文件夹输入框引用"
          :set-renaming-input-ref="设置列表重命名输入框引用"
          @select-change="emit('select-change', { resource, selected: $event })"
          @long-press="emit('long-press', $event)"
          @row-click="是否文件夹资源(resource) ? emit('folder-click', resource.item.id) : null"
          @contextmenu="emit('contextmenu', { resource, mouseEvent: $event })"
          @dragstart="emit('dragstart', { resource, dragEvent: $event })"
          @dragend="emit('dragend')"
          @drop-folder="
            是否文件夹资源(resource)
              ? emit('drop-to-folder', { folderId: resource.item.id, dragEvent: $event })
              : null
          "
          @open-preview="是否文件资源(resource) ? emit('open-preview', resource.item) : null"
          @open-file="是否文件资源(resource) ? emit('open-file', resource.item.url) : null"
          @restore="emit('restore', resource)"
          @purge="emit('purge', resource)"
          @update:creating-name="emit('update:creating-name', $event)"
          @update:renaming-name="emit('update:renaming-name', $event)"
          @creating-keydown="emit('creating-keydown', $event)"
          @creating-blur="emit('creating-blur')"
          @renaming-keydown="emit('renaming-keydown', $event)"
          @renaming-blur="emit('renaming-blur')"
        />
      </div>
    </div>
    <div v-if="还有下一页" class="resource-list__load-more">
      <ElButton :loading="正在加载" @click="emit('load-more')">
        {{ 加载失败 ? '重新加载' : '继续加载' }}
      </ElButton>
    </div>
  </section>
</template>

<style scoped>
.resource-section {
  overflow-anchor: none;
  margin-top: 10px;
  border-top: 1px solid var(--manager-line);
}

.resource-list {
  position: relative;
}

.resource-list__item {
  position: absolute;
  top: 0;
  left: 0;
  width: 100%;
}

.resource-list__load-more {
  display: flex;
  align-items: center;
  justify-content: center;
  flex-wrap: wrap;
  gap: 10px;
  padding: 12px 0 8px;
}

.empty-state {
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 220px;
}

.empty-state--inner {
  min-height: 160px;
  color: var(--manager-muted);
}

.empty-state--inner :deep(.el-empty__description p) {
  color: var(--manager-muted);
  font-size: 12px;
}
</style>
