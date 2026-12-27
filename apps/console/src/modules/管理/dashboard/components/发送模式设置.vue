<script setup lang="ts">
import { ElButton, ElRadioButton, ElRadioGroup } from 'element-plus'
import type { PushSendMode } from '../../types'

const props = defineProps<{ items?: { id: string; name: string; enabled: boolean }[]; phone?: boolean }>()
const mode = defineModel<PushSendMode>({ required: true })
const order = defineModel<string[]>('order', { default: () => [] })

function channel(id: string) {
  return props.items?.find((item) => item.id === id)
}

function move(index: number, step: number) {
  const next = [...order.value]
  const item = next[index]
  if (!item) return
  next.splice(index, 1)
  next.splice(index + step, 0, item)
  order.value = next
}
</script>

<template>
  <div class="delivery">
    <ElRadioGroup v-model="mode" aria-label="发送模式" size="small">
      <ElRadioButton value="parallel">并发发送</ElRadioButton>
      <ElRadioButton value="sequential">顺序发送</ElRadioButton>
    </ElRadioGroup>
    <p v-if="phone">
      {{ mode === 'parallel'
        ? '同时推送给所有已开启接收的手机，断线后可续收。'
        : '按顺序尝试已开启接收的在线手机。每台最多等待 5 秒，首台确认后停止。需要支持接收确认的客户端。' }}
    </p>
    <p v-else>{{ mode === 'parallel' ? '同时发送到所有选中的可用渠道。' : '从上到下依次尝试，失败或不可用时切换到下一项，首次成功后停止。' }}</p>
    <ol v-if="!phone && mode === 'sequential' && order.length > 1">
      <li v-for="(id, index) in order" :key="id">
        <span>{{ index + 1 }}. {{ channel(id)?.name ?? '已删除' }}
          <small v-if="channel(id)?.enabled === false">已停用</small>
        </span>
        <ElButton link type="primary" :aria-label="`第 ${index + 1} 项上移`" :disabled="index === 0" @click="move(index, -1)">上移</ElButton>
        <ElButton link type="primary" :aria-label="`第 ${index + 1} 项下移`" :disabled="index === order.length - 1" @click="move(index, 1)">下移</ElButton>
      </li>
    </ol>
  </div>
</template>

<style scoped>
.delivery {
  width: 100%;
  font-size: 12px;
  line-height: 1.6;
}
p, small {
  color: var(--manager-muted);
}
p, ol {
  padding: 0;
  margin: 6px 0 0;
}
li {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 5px 0;
  border-bottom: 1px solid var(--manager-line-soft);
}
li span {
  flex: 1;
  overflow-wrap: anywhere;
}
</style>
