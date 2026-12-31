<script setup lang="ts">
import api from '@feathernest/api'
import type { components } from '@feathernest/api/generated/todos'
import {
  ElButton,
  ElDialog,
  ElForm,
  ElFormItem,
  ElInputNumber,
  ElMessage,
  ElOption,
  ElSelect,
  ElSwitch,
  ElTimePicker,
} from 'element-plus'
import { ref } from 'vue'
import { 获取API错误消息 } from '../../../../shared/api'
import type { PushChannel } from '../../types'
import SendMode from './发送模式设置.vue'

const props = defineProps<{ channels: PushChannel[] }>()
const draft = ref<components['schemas']['ReminderSettings']>()
const busy = ref(false)
const path = '/todos/reminder-settings'

async function open() {
  busy.value = true
  try {
    const { data } = await api.get<components['schemas']['ReminderSettings']>(path)
    data.channel_ids = data.channel_ids.filter((id) =>
      props.channels.some((item) => item.id === id),
    )
    draft.value = data
  } catch (error) {
    ElMessage.error(获取API错误消息(error, '读取待办提醒设置失败'))
  } finally {
    busy.value = false
  }
}

async function save() {
  busy.value = true
  try {
    await api.put(path, draft.value)
    draft.value = undefined
    ElMessage.success('待办提醒设置已保存')
  } catch (error) {
    ElMessage.error(获取API错误消息(error, '保存待办提醒设置失败'))
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <ElButton plain :disabled="busy || !channels.length" @click="open">待办提醒</ElButton>
  <ElDialog
    v-if="draft"
    :model-value="true"
    append-to-body
    title="待办提醒"
    width="min(480px, 94vw)"
    @close="draft = undefined"
  >
    <ElForm label-position="top" :disabled="busy">
      <ElFormItem label="启用待办提醒"><ElSwitch v-model="draft.enabled" /></ElFormItem>
      <ElFormItem label="默认提前分钟数（0 表示截止时）">
        <ElInputNumber
          v-model="draft.default_offset_minutes"
          :min="0"
          :max="525600"
          :precision="0"
          :value-on-clear="10"
        />
      </ElFormItem>
      <ElFormItem label="仅填日期时的提醒时间">
        <ElTimePicker
          v-model="draft.date_only_time"
          value-format="HH:mm"
          format="HH:mm"
          :clearable="false"
        />
      </ElFormItem>
      <ElFormItem label="默认推送渠道">
        <ElSelect
          v-model="draft.channel_ids"
          multiple
          clearable
          placeholder="未选择时只发送指定渠道的待办"
        >
          <ElOption
            v-for="item in channels"
            :key="item.id"
            :value="item.id"
            :label="item.name"
            :disabled="!item.enabled"
          />
        </ElSelect>
      </ElFormItem>
      <ElFormItem label="发送模式">
        <SendMode v-model="draft.send_mode" v-model:order="draft.channel_ids" :items="channels" />
      </ElFormItem>
      <ElFormItem label="补发有效期（分钟）">
        <ElInputNumber
          v-model="draft.grace_minutes"
          :min="1"
          :max="1440"
          :precision="0"
          :value-on-clear="30"
        />
      </ElFormItem>
      <ElFormItem label="失败重试次数（依次等待 1、3、5 分钟）">
        <ElInputNumber
          v-model="draft.max_retries"
          :min="0"
          :max="3"
          :precision="0"
          :value-on-clear="3"
        />
      </ElFormItem>
    </ElForm>
    <template #footer>
      <ElButton :disabled="busy" @click="draft = undefined">取消</ElButton>
      <ElButton type="primary" :loading="busy" @click="save">保存</ElButton>
    </template>
  </ElDialog>
</template>
