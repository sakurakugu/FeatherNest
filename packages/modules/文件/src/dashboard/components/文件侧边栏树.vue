<script setup lang="ts">
import { nextTick, onMounted, watch, type Ref } from 'vue'
import { Icon } from '@iconify/vue'
import type { TreeInstance } from 'element-plus'
import { ElIcon, ElTree } from 'element-plus'
import { Delete, Folder, FolderOpened, Picture } from '@element-plus/icons-vue'
import { 根目录节点键, 是否为图片分类节点, type 目录树节点 } from '../../core/shared'

type 目录树实例节点 = NonNullable<ReturnType<TreeInstance['getNode']>>

const props = defineProps<{
  正在上传: boolean
  目录树数据: 目录树节点[]
  选中目录树节点键: string
  当前目录Id: string | null
  重命名目录Id: string | null
  新建目录名称: string
  正在提交新建目录: boolean
  重命名目录名称: string
  正在提交重命名目录: boolean
  目录树引用: Ref<TreeInstance | null>
  新建目录输入框: Ref<globalThis.HTMLInputElement | null>
  重命名目录输入框: Ref<globalThis.HTMLInputElement | null>
  是否可拖拽目录树节点: (node: 目录树节点) => boolean
}>()

// 首次进入只展开根节点；后续每次树数据刷新都沿用刷新前的展开状态。
onMounted(() => {
  props.目录树引用.value?.getNode(根目录节点键)?.expand()
})

function 读取展开的节点键(source: 目录树节点[]): Set<string> {
  const tree = props.目录树引用.value
  const 已展开 = new Set<string>()
  if (!tree) return 已展开

  const 遍历 = (nodes: 目录树节点[]) => {
    for (const node of nodes) {
      if (tree.getNode(node.id)?.expanded) {
        已展开.add(node.id)
      }
      if (node.children.length) {
        遍历(node.children)
      }
    }
  }

  遍历(source)
  return 已展开
}

function 恢复展开的节点键(
  source: 目录树节点[],
  已展开: Set<string>,
) {
  const tree = props.目录树引用.value
  if (!tree) return

  // 当前节点必须可见：除保留用户原来的展开状态外，额外展开它的祖先路径。
  let 当前节点: 目录树实例节点 | null = tree.getNode(props.选中目录树节点键)
  while (当前节点?.parent && 当前节点.parent.level > 0) {
    当前节点 = 当前节点.parent
    const 父节点键 = 当前节点.key
    if (父节点键 !== null && 父节点键 !== undefined) {
      已展开.add(String(父节点键))
    }
  }

  const 遍历 = (nodes: 目录树节点[]) => {
    for (const node of nodes) {
      const 树节点 = tree.getNode(node.id)
      if (树节点 && !树节点.isLeaf && 已展开.has(node.id)) {
        树节点.expand()
      }
      if (node.children.length) {
        遍历(node.children)
      }
    }
  }

  遍历(source)
}

// 在树数据被 Element Plus 重建前读取旧的展开状态，重建完成后恢复。
watch(
  () => props.目录树数据,
  async (新数据, 旧数据) => {
    const 已展开 = 读取展开的节点键(旧数据 ?? [])
    await nextTick()
    恢复展开的节点键(新数据, 已展开)
  },
  { flush: 'sync' },
)

const emit = defineEmits<{
  (event: 'create-folder'): void
  (event: 'node-click', data: 目录树节点): void
  (event: 'folder-contextmenu', data: 目录树节点, mouseEvent: globalThis.MouseEvent): void
  (event: 'tree-folder-dragstart', data: 目录树节点, dragEvent: globalThis.DragEvent): void
  (event: 'drag-end'): void
  (event: 'drop-to-folder', folderId: string | null, dragEvent: globalThis.DragEvent): void
  (event: 'update:new-folder-name', value: string): void
  (event: 'update:rename-folder-name', value: string): void
  (event: 'create-keydown', keyboardEvent: globalThis.KeyboardEvent): void
  (event: 'create-blur'): void
  (event: 'rename-keydown', keyboardEvent: globalThis.KeyboardEvent): void
  (event: 'rename-blur'): void
}>()
</script>

<template>
  <aside class="explorer-sidebar">
    <div class="sidebar-card__header">
      <h3 class="sidebar-card__title">目录树</h3>
      <div class="sidebar-card__actions">
        <button
          type="button"
          class="sidebar-action-button"
          :disabled="正在上传"
          title="新建文件夹"
          aria-label="新建文件夹"
          @click="emit('create-folder')"
        >
          <Icon icon="codicon:new-folder" class="sidebar-action-button__icon" aria-hidden="true" />
        </button>
      </div>
    </div>

    <div class="explorer-tree">
      <ElTree
        :ref="目录树引用"
        :data="目录树数据"
        node-key="id"
        highlight-current
        :current-node-key="选中目录树节点键"
        :expand-on-click-node="false"
        empty-text="暂无文件夹"
        @node-click="(data: 目录树节点) => emit('node-click', data)"
      >
        <template #default="{ data, node }">
          <div
            class="tree-node"
            :class="{
              'tree-node--draft': data.isDraft,
              'tree-node--editing': 重命名目录Id === data.id,
            }"
            :draggable="是否可拖拽目录树节点(data)"
            @contextmenu="emit('folder-contextmenu', data, $event)"
            @dragstart="emit('tree-folder-dragstart', data, $event)"
            @dragend="emit('drag-end')"
            @dragover.prevent
            @drop="
              data.isArticleImages ||
              data.isMomentImages ||
              data.isMediaAssets ||
              data.isTrash ||
              data.isDraft ||
              data.targetFolderId ||
              重命名目录Id === data.id
                ? null
                : emit('drop-to-folder', data.isRoot ? null : data.id, $event)
            "
          >
            <ElIcon class="tree-node__icon">
              <component
                :is="
                  data.isTrash
                    ? Delete
                    : 是否为图片分类节点(data)
                      ? Picture
                      : (data.isRoot && 当前目录Id === null) ||
                          data.id === 当前目录Id ||
                          (node.expanded && !node.isLeaf)
                        ? FolderOpened
                        : Folder
                "
              />
            </ElIcon>
            <input
              v-if="data.isDraft"
              :ref="新建目录输入框"
              :value="新建目录名称"
              class="tree-node__input"
              :disabled="正在提交新建目录"
              placeholder="新建文件夹"
              @click.stop
              @mousedown.stop
              @input="emit('update:new-folder-name', ($event.target as HTMLInputElement).value)"
              @keydown="emit('create-keydown', $event)"
              @blur="emit('create-blur')"
            />
            <input
              v-else-if="重命名目录Id === data.id"
              :ref="重命名目录输入框"
              :value="重命名目录名称"
              class="tree-node__input"
              :disabled="正在提交重命名目录"
              @click.stop
              @mousedown.stop
              @input="emit('update:rename-folder-name', ($event.target as HTMLInputElement).value)"
              @keydown="emit('rename-keydown', $event)"
              @blur="emit('rename-blur')"
            />
            <span v-else class="tree-node__label">{{ data.name }}</span>
          </div>
        </template>
      </ElTree>
    </div>
  </aside>
</template>

<style scoped>
.explorer-sidebar {
  display: flex;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
  padding: 14px 12px 10px 16px;
}

.sidebar-card__header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 8px;
  padding-bottom: 10px;
  border-bottom: 1px solid var(--manager-line);
}

.sidebar-card__title {
  margin: 0;
  color: var(--manager-ink);
  font-size: 11.5px;
  font-weight: 500;
}

.sidebar-card__actions {
  display: flex;
  align-items: center;
  gap: 2px;
  flex-shrink: 0;
}

.sidebar-action-button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  padding: 0;
  border: none;
  border-radius: 4px;
  background: transparent;
  color: var(--manager-muted);
  cursor: pointer;
  transition:
    background-color 0.14s ease,
    color 0.14s ease;
}

.sidebar-action-button:hover {
  background: var(--manager-hover);
  color: var(--manager-ink);
}

.sidebar-action-button:focus-visible {
  outline: 1px solid var(--el-color-primary);
  outline-offset: 1px;
}

.sidebar-action-button:disabled {
  opacity: 0.44;
  cursor: not-allowed;
}

.sidebar-action-button__icon {
  width: 14px;
  height: 14px;
}

.explorer-tree {
  flex: 1;
  min-height: 0;
  overflow: auto;
  scrollbar-gutter: stable;
}

.explorer-tree :deep(.el-tree) {
  background: transparent;
  color: var(--manager-ink-2);
  font-size: 11.5px;
}

.explorer-tree :deep(.el-tree-node__content) {
  height: 28px;
  border-radius: 4px;
}

.explorer-tree :deep(.el-tree-node__content:hover) {
  background: var(--manager-hover);
}

.explorer-tree :deep(.el-tree-node.is-current > .el-tree-node__content) {
  background: var(--manager-active);
  color: var(--manager-ink);
}

.tree-node {
  display: flex;
  align-items: center;
  gap: 6px;
  width: 100%;
  min-width: 0;
}

.tree-node--draft,
.tree-node--editing {
  padding-right: 4px;
}

.tree-node__icon {
  flex-shrink: 0;
  color: var(--manager-muted);
  font-size: 13px;
}

.tree-node__label {
  min-width: 0;
  overflow: hidden;
  font-size: 11.5px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.tree-node__input {
  width: 100%;
  min-width: 0;
  height: 22px;
  padding: 0 6px;
  border: 1px solid var(--manager-line);
  border-radius: 4px;
  background: var(--manager-bg);
  color: var(--manager-ink);
  font: inherit;
  font-size: 11.5px;
  line-height: 22px;
}

.tree-node__input::placeholder {
  color: var(--manager-placeholder);
}

.tree-node__input:focus {
  outline: none;
  border-color: var(--el-color-primary);
}

.tree-node__input:disabled {
  opacity: 0.7;
  cursor: progress;
}

@media (max-width: 960px) {
  .explorer-sidebar {
    padding: 12px 12px 10px;
    border-bottom: 1px solid var(--manager-line);
  }
}
</style>