<script setup lang="ts">
import type { Component, ComponentPublicInstance } from 'vue'
import { ElCheckbox, ElIcon, ElTag } from 'element-plus'
import { Document, Folder, VideoPlay } from '@element-plus/icons-vue'
import { 使用长按选择 } from '@feathernest/ui'
import type { 资源展示项 } from '../../core/shared'

const props = withDefaults(
  defineProps<{
    resource: 资源展示项
    showSelector: boolean
    selected: boolean
    isFolder: boolean
    isEditing: boolean
    isCreatingDraft: boolean
    isRenaming: boolean
    canDrag: boolean
    allowDropOnFolder: boolean
    isImage: boolean
    isVideo: boolean
    thumbnailUrl?: string
    displayName: string
    extraDescription?: string
    resourcePath?: string
    primaryTag: string
    purposeTag?: string
    fileSizeText?: string
    fileMimeType?: string
    timeText: string
    fileIcon?: Component
    restoreButtonText?: string
    purgeButtonText?: string
    creatingName?: string
    renamingName?: string
    creatingDisabled?: boolean
    renamingDisabled?: boolean
    setCreatingInputRef?: (element: globalThis.Element | ComponentPublicInstance | null) => void
    setRenamingInputRef?: (element: globalThis.Element | ComponentPublicInstance | null) => void
  }>(),
  {
    thumbnailUrl: '',
    extraDescription: '',
    resourcePath: '',
    purposeTag: '',
    fileSizeText: '',
    fileMimeType: '',
    fileIcon: undefined,
    restoreButtonText: '',
    purgeButtonText: '',
    creatingName: '',
    renamingName: '',
    creatingDisabled: false,
    renamingDisabled: false,
    setCreatingInputRef: undefined,
    setRenamingInputRef: undefined,
  },
)

const emit = defineEmits<{
  'select-change': [selected: boolean]
  'long-press': [resource: 资源展示项]
  'row-click': []
  contextmenu: [event: globalThis.MouseEvent]
  dragstart: [event: globalThis.DragEvent]
  dragend: []
  'drop-folder': [event: globalThis.DragEvent]
  'open-preview': []
  'open-file': []
  restore: []
  purge: []
  'update:creatingName': [value: string]
  'update:renamingName': [value: string]
  'creating-keydown': [event: globalThis.KeyboardEvent]
  'creating-blur': []
  'renaming-keydown': [event: globalThis.KeyboardEvent]
  'renaming-blur': []
}>()

let 按下起点: { x: number; y: number } | null = null
const { startLongPress, cancelLongPress, consumeLongPress } = 使用长按选择<资源展示项>({
  getId: (resource) => `${resource.type}-${resource.id}`,
  onLongPress: (resource) => emit('long-press', resource),
})

function 读取坐标(event: PointerEvent) {
  return { x: event.clientX, y: event.clientY }
}

function 处理按下(event: PointerEvent) {
  if (props.isEditing) {
    return
  }
  按下起点 = 读取坐标(event)
  startLongPress(props.resource, event)
}

function 处理移动(event: PointerEvent) {
  if (!按下起点) {
    return
  }
  const point = 读取坐标(event)
  if (Math.abs(point.x - 按下起点.x) > 8 || Math.abs(point.y - 按下起点.y) > 8) {
    cancelLongPress(props.resource)
  }
}

function 处理抬起() {
  cancelLongPress(props.resource)
  按下起点 = null
}

function 处理行点击() {
  if (consumeLongPress(props.resource)) {
    return
  }
  if (!props.isEditing && props.isFolder) {
    emit('row-click')
  }
}

function 处理名称点击(event: MouseEvent) {
  event.stopPropagation()
  if (consumeLongPress(props.resource)) {
    return
  }
  if (props.isFolder) {
    emit('row-click')
  } else {
    emit('open-file')
  }
}

function 处理预览点击(event: MouseEvent) {
  event.stopPropagation()
  if (consumeLongPress(props.resource)) {
    return
  }
  emit('open-preview')
}
</script>

<template>
  <div
    class="resource-row"
    :class="{
      'is-selected': selected,
      'resource-row--folder': isFolder,
      'resource-row--editing': isEditing,
    }"
    :draggable="canDrag && !isEditing"
    @click="处理行点击"
    @pointerdown="处理按下"
    @pointermove="处理移动"
    @pointerup="处理抬起"
    @pointercancel="处理抬起"
    @pointerleave="处理抬起"
    @contextmenu="emit('contextmenu', $event)"
    @dragstart="emit('dragstart', $event)"
    @dragend="emit('dragend')"
    @dragover.prevent
    @drop="isFolder && allowDropOnFolder && !isEditing ? emit('drop-folder', $event) : null"
  >
    <div v-if="showSelector && !isCreatingDraft" class="resource-selector" @click.stop>
      <ElCheckbox
        v-if="!isCreatingDraft"
        :model-value="selected"
        @change="emit('select-change', Boolean($event))"
      />
    </div>

    <div v-if="isFolder" class="resource-row__icon resource-row__icon--folder">
      <ElIcon><component :is="fileIcon || Folder" /></ElIcon>
    </div>
    <div v-else-if="isImage" class="resource-row__preview">
      <img
        :src="thumbnailUrl"
        :alt="displayName"
        loading="lazy"
        decoding="async"
        @click.stop="处理预览点击"
      />
    </div>
    <button
      v-else-if="isVideo"
      type="button"
      class="resource-row__preview resource-row__preview--video"
      @click.stop="处理预览点击"
    >
      <ElIcon><VideoPlay /></ElIcon>
      <span class="resource-row__preview-badge">VIDEO</span>
    </button>
    <div v-else class="resource-row__icon">
      <ElIcon><component :is="fileIcon || Document" /></ElIcon>
    </div>

    <div class="resource-row__body">
      <input
        v-if="isCreatingDraft"
        :ref="setCreatingInputRef"
        :model-value="creatingName"
        class="resource-row__input"
        :disabled="creatingDisabled"
        placeholder="新建文件夹"
        @click.stop
        @mousedown.stop
        @input="emit('update:creatingName', ($event.target as HTMLInputElement).value)"
        @keydown="emit('creating-keydown', $event)"
        @blur="emit('creating-blur')"
      />
      <input
        v-else-if="isRenaming"
        :ref="setRenamingInputRef"
        :model-value="renamingName"
        class="resource-row__input"
        :disabled="renamingDisabled"
        @click.stop
        @mousedown.stop
        @input="emit('update:renamingName', ($event.target as HTMLInputElement).value)"
        @keydown="emit('renaming-keydown', $event)"
        @blur="emit('renaming-blur')"
      />
      <button v-else type="button" class="resource-row__name" @click.stop="处理名称点击">
        {{ displayName }}
      </button>

      <div v-if="!isCreatingDraft && extraDescription" class="resource-row__path">
        {{ extraDescription }}
      </div>
      <div v-if="!isCreatingDraft && resourcePath" class="resource-row__path">
        {{ resourcePath }}
      </div>

      <div class="resource-row__meta">
        <template v-if="isCreatingDraft">
          <ElTag size="small" effect="plain">文件夹</ElTag>
          <span>输入名称后按回车创建，按 Esc 取消</span>
        </template>
        <template v-else>
          <ElTag v-if="purposeTag" size="small" type="success" effect="plain">
            {{ purposeTag }}
          </ElTag>
          <ElTag size="small" effect="plain">{{ primaryTag }}</ElTag>
          <template v-if="!isFolder">
            <span>{{ fileSizeText }}</span>
            <span>{{ fileMimeType }}</span>
          </template>
          <span>{{ timeText }}</span>
        </template>
      </div>
    </div>

    <div v-if="restoreButtonText || purgeButtonText" class="resource-row__actions" @click.stop>
      <button
        v-if="restoreButtonText"
        type="button"
        class="resource-row__action"
        @click="emit('restore')"
      >
        {{ restoreButtonText }}
      </button>
      <button
        v-if="purgeButtonText"
        type="button"
        class="resource-row__action resource-row__action--danger"
        @click="emit('purge')"
      >
        {{ purgeButtonText }}
      </button>
    </div>
  </div>
</template>

<style scoped>
.resource-row {
  position: relative;
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
  padding: 9px 8px;
  border-bottom: 1px solid var(--manager-line);
  background: transparent;
  -webkit-touch-callout: none;
  user-select: none;
  transition: background-color 0.14s ease;
}

.resource-row--folder {
  cursor: pointer;
}

.resource-row--editing {
  cursor: default;
}

.resource-row:hover {
  background: var(--manager-hover);
}

.resource-row.is-selected {
  background: color-mix(in srgb, var(--el-color-primary) 7%, transparent);
}

.resource-selector {
  display: flex;
  align-items: center;
  align-self: center;
  flex-shrink: 0;
}

.resource-row__preview,
.resource-row__icon {
  width: 40px;
  height: 40px;
  overflow: hidden;
  flex-shrink: 0;
  border: 1px solid var(--manager-line);
  border-radius: 5px;
  background: var(--manager-hover);
}

.resource-row__preview img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
  cursor: zoom-in;
}

.resource-row__preview--video {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 2px;
  padding: 0;
  border: 1px solid var(--manager-line);
  color: var(--manager-ink-2);
  background:
    linear-gradient(160deg, color-mix(in srgb, var(--manager-ink) 78%, transparent), transparent),
    var(--manager-active);
  cursor: pointer;
}

.resource-row__preview--video .el-icon {
  font-size: 16px;
}

.resource-row__preview-badge {
  font-size: 7px;
  font-weight: 600;
  letter-spacing: 0.06em;
}

.resource-row__icon {
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--manager-muted);
  font-size: 18px;
}

.resource-row__icon--folder {
  color: var(--el-color-primary);
}

.resource-row__body {
  min-width: 0;
  flex: 1;
}

.resource-row__name {
  display: inline-block;
  max-width: 100%;
  padding: 0;
  border: none;
  background: transparent;
  color: var(--manager-ink);
  font: inherit;
  font-size: 12.5px;
  font-weight: 500;
  text-align: left;
  cursor: pointer;
}

.resource-row__name:hover {
  color: var(--el-color-primary);
}

.resource-row__input {
  width: min(420px, 100%);
  max-width: 100%;
  height: 26px;
  padding: 0 7px;
  border: 1px solid var(--manager-line);
  border-radius: 4px;
  background: var(--manager-bg);
  color: var(--manager-ink);
  font: inherit;
  font-size: 12px;
  line-height: 26px;
}

.resource-row__input::placeholder {
  color: var(--manager-placeholder);
}

.resource-row__input:focus {
  outline: none;
  border-color: var(--el-color-primary);
}

.resource-row__input:disabled {
  opacity: 0.7;
  cursor: progress;
}

.resource-row__path {
  margin-top: 2px;
  overflow: hidden;
  color: var(--manager-placeholder);
  font-size: 10.5px;
  line-height: 1.45;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.resource-row__meta {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 3px;
  color: var(--manager-muted);
  font-size: 10.5px;
}

.resource-row__meta :deep(.el-tag) {
  height: 18px;
  padding: 0 5px;
  border-radius: 3px;
  font-size: 9.5px;
  line-height: 18px;
}

.resource-row__actions {
  display: flex;
  align-items: center;
  flex-shrink: 0;
  gap: 4px;
}

.resource-row__action {
  height: 24px;
  padding: 0 7px;
  border: 1px solid var(--manager-line);
  border-radius: 4px;
  background: var(--manager-bg);
  color: var(--manager-ink-2);
  font-size: 10.5px;
  cursor: pointer;
}

.resource-row__action:hover {
  border-color: var(--el-border-color-dark, #d4d7de);
  color: var(--manager-ink);
}

.resource-row__action--danger {
  color: var(--el-color-danger);
}

.resource-row__action--danger:hover {
  border-color: color-mix(in srgb, var(--el-color-danger) 32%, transparent);
  color: var(--el-color-danger);
}

@media (max-width: 768px) {
  .resource-row {
    align-items: flex-start;
    flex-wrap: wrap;
  }

  .resource-row__actions {
    width: 100%;
    justify-content: flex-end;
  }
}
</style>