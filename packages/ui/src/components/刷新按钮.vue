<script setup lang="ts">
import { Refresh } from '@element-plus/icons-vue'
import { ElButton, ElIcon } from 'element-plus'

/**
 * 统一的刷新按钮：单箭头刷新图标，加载时图标持续旋转。
 * 最短转圈时长由调用方的加载函数配合 补足刷新时长 保证，这里只负责展示。
 */
interface Props {
  /** 加载态，由外层的加载函数控制 */
  loading?: boolean
  /** 按钮文案；留空时只显示图标 */
  label?: string
  /** 只显示图标时的悬浮提示 */
  title?: string
  type?: 'primary' | 'success' | 'warning' | 'danger' | 'info'
  plain?: boolean
  size?: 'large' | 'default' | 'small'
  disabled?: boolean
}

withDefaults(defineProps<Props>(), {
  loading: false,
  label: '刷新',
  title: '刷新',
  type: undefined,
  plain: false,
  size: undefined,
  disabled: false,
})

defineEmits<{ click: [] }>()
</script>

<template>
  <ElButton
    class="refresh-button"
    :type="type"
    :plain="plain"
    :size="size"
    :disabled="disabled"
    :loading="loading"
    :title="label ? undefined : title"
    @click="$emit('click')"
  >
    <template #icon>
      <ElIcon><Refresh /></ElIcon>
    </template>
    <template #loading>
      <ElIcon class="is-refreshing"><Refresh /></ElIcon>
    </template>
    <span v-if="label">{{ label }}</span>
  </ElButton>
</template>

<style scoped>
/* 与全局 .is-refreshing 一致；这里再声明一次，保证单独使用本组件时也有旋转 */
.refresh-button .el-icon.is-refreshing {
  animation: refresh-button-spin 0.9s linear infinite;
}

@keyframes refresh-button-spin {
  to {
    transform: rotate(360deg);
  }
}
</style>
