<script setup lang="ts">
import api from '@feathernest/api'
import type { components } from '@feathernest/api/generated/todos'
import {
  ElButton,
  ElDatePicker,
  ElFormItem,
  ElMessage,
  ElOption,
  ElRadioButton,
  ElRadioGroup,
  ElSelect,
} from 'element-plus'
import { computed, onMounted, ref } from 'vue'

type Rule = components['schemas']['ReminderRule']
type Settings = components['schemas']['ReminderSettings']
const props = defineProps<{ hasStart: boolean; hasEnd: boolean; dateOnly: boolean }>()
const rules = defineModel<Rule[] | null>('rules', { required: true })
const channels = defineModel<string[] | null>('channels', { required: true })
const options = ref<{ id: string; name: string; enabled: boolean }[]>([])
const settings = ref<Settings>()
const failed = ref(false)
const presets = [
  { minutes: 0, label: '到点' },
  { minutes: 5, label: '5 分钟' },
  { minutes: 10, label: '10 分钟' },
  { minutes: 30, label: '30 分钟' },
  { minutes: 60, label: '1 小时' },
  { minutes: 1440, label: '1 天' },
]
const mode = computed(() =>
  rules.value === null ? 'default' : rules.value.length ? 'custom' : 'off',
)
const hint = computed(() => {
  const config = settings.value
  if (failed.value) return '读取推送设置失败'
  if (!config || mode.value === 'off') return ''
  if (!config.enabled) return '全局待办提醒已关闭'
  if (mode.value === 'custom') return ''
  if (!props.hasEnd) return '填写截止日期后生效'
  if (props.dateOnly) return '截止当天 ' + config.date_only_time
  return config.default_offset_minutes
    ? '截止前 ' + config.default_offset_minutes + ' 分钟'
    : '截止时'
})

onMounted(async () => {
  try {
    const [config, list] = await Promise.all([
      api.get<Settings>('/todos/reminder-settings'),
      api.get<typeof options.value>('/notifications/channels'),
    ])
    settings.value = config.data
    options.value = list.data
  } catch {
    failed.value = true
  }
})

function newRule(
  type: Rule['trigger_type'] = props.hasEnd ? 'end' : props.hasStart ? 'start' : 'custom',
): Rule {
  if (type === 'custom') {
    const next = new Date(Date.now() + 3600000)
    next.setSeconds(0, 0)
    return { trigger_type: type, remind_at: next.toISOString() }
  }
  return { trigger_type: type, offset_minutes: 10 }
}

function setMinutes(rule: Rule, value: string | number) {
  if (!/^[0-9]+$/.test(String(value)) || Number(value) > 525600) {
    ElMessage.warning('提前分钟数应为 0 到 525600 的整数')
    return
  }
  rule.offset_minutes = Number(value)
}

function setMode(value: string | number | boolean | undefined) {
  if (value === 'default') rules.value = null
  if (value === 'off') rules.value = []
  if (value === 'custom') rules.value = [newRule()]
}
</script>

<template>
  <ElFormItem label="消息提醒">
    <div class="reminders">
      <div class="line">
        <ElRadioGroup :model-value="mode" size="small" @change="setMode">
          <ElRadioButton value="default">跟随默认</ElRadioButton>
          <ElRadioButton value="custom">自定义</ElRadioButton>
          <ElRadioButton value="off">关闭</ElRadioButton>
        </ElRadioGroup>
        <small v-if="hint">{{ hint }}</small>
      </div>
      <template v-if="rules?.length">
        <div v-for="(rule, index) in rules" :key="index" class="line">
          <ElSelect
            :model-value="rule.trigger_type"
            aria-label="提醒依据"
            style="width: 110px"
            @change="(type: Rule['trigger_type']) => rules!.splice(index, 1, newRule(type))"
          >
            <ElOption label="开始前" value="start" :disabled="!hasStart" />
            <ElOption label="截止前" value="end" :disabled="!hasEnd" />
            <ElOption label="指定时间" value="custom" />
          </ElSelect>
          <ElDatePicker
            v-if="rule.trigger_type === 'custom'"
            type="datetime"
            format="YYYY-MM-DD HH:mm"
            :model-value="rule.remind_at"
            :clearable="false"
            style="max-width: 200px"
            @update:model-value="(date: Date) => (rule.remind_at = date.toISOString())"
          />
          <template v-else>
            <ElSelect
              :model-value="rule.offset_minutes"
              aria-label="提前分钟数"
              style="width: 145px"
              filterable
              allow-create
              default-first-option
              placeholder="输入分钟数"
              @change="(value: string | number) => setMinutes(rule, value)"
            >
              <ElOption
                v-for="item in presets"
                :key="item.minutes"
                :value="item.minutes"
                :label="item.label"
              />
            </ElSelect>
          </template>
          <ElButton link type="danger" @click="rules.splice(index, 1)">移除</ElButton>
        </div>
        <div class="line">
          <ElButton
            link
            type="primary"
            :disabled="rules.length >= 20"
            @click="rules.push(newRule())"
            >＋ 添加提醒</ElButton
          >
          <small>可输入分钟数，指定时间只提醒一次</small>
        </div>
      </template>
      <ElSelect
        v-if="mode !== 'off' && (options.length || channels?.length)"
        :model-value="channels ?? []"
        multiple
        clearable
        placeholder="使用默认推送渠道"
        aria-label="提醒渠道"
        @update:model-value="(ids: string[]) => (channels = ids.length ? ids : null)"
      >
        <ElOption
          v-for="item in options"
          :key="item.id"
          :value="item.id"
          :label="item.name"
          :disabled="!item.enabled"
        />
      </ElSelect>
    </div>
  </ElFormItem>
</template>

<style scoped>
.reminders {
  display: grid;
  width: 100%;
  gap: 8px;
}
.line {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}
small {
  color: var(--el-text-color-secondary);
}
</style>
