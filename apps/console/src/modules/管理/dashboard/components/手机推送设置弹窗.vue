<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { ElButton, ElDialog, ElInput, ElMessage, ElOption, ElSelect, ElSwitch } from 'element-plus'
import { 获取API错误消息 } from '../../../../shared/api'
import { 保存手机推送配置, 获取手机推送配置, type 手机推送配置 } from '../../api'
import SendMode from './发送模式设置.vue'

const emit = defineEmits<{ close: [] }>()
const visible = ref(true)
const saving = ref(false)
const errorText = ref('')
const draft = ref<手机推送配置>()
const icons = { bell: '通用铃铛', todo: '待办', alert: '告警', chat: '消息', server: '服务器', mail: '邮件' }
const enabledCount = computed(() => draft.value?.devices.filter((item) => item.enabled).length ?? 0)
const loginTime = new Intl.DateTimeFormat('zh-CN', { dateStyle: 'short', timeStyle: 'short' })
type Device = 手机推送配置['devices'][number]
let original = new Map<string, Device>()
let timer: number | undefined
let loading = false

function moveDevice(index: number, step: number) {
  const devices = draft.value?.devices
  if (!devices || !devices[index + step]) return
  const [item] = devices.splice(index, 1)
  devices.splice(index + step, 0, item!)
}

function changed(item: Device) {
  const before = original.get(item.session_id)
  return before?.enabled !== item.enabled || before.note !== item.note
}

async function refresh() {
  if (loading || saving.value) return
  loading = true
  try {
    const current = await 获取手机推送配置()
    if (saving.value) return
    const edits = new Map(draft.value?.devices.filter(changed).map((item) => [item.session_id, item]))
    original = new Map(current.devices.map((item) => [item.session_id, item]))
    // 定时更新在线状态和登录列表，保留尚未保存的备注与开关。
    const devices = current.devices.map((device) => {
      const edit = edits.get(device.session_id)
      if (edit) return { ...device, enabled: edit.enabled, note: edit.note }
      return { ...device }
    })
    // 刷新时保留当前排序，新登录的设备排在末尾。
    const positions = new Map(draft.value?.devices.map((item, index) => [item.session_id, index]))
    devices.sort((a, b) => (positions.get(a.session_id) ?? Infinity) - (positions.get(b.session_id) ?? Infinity))
    draft.value = { ...(draft.value ?? current), devices }
    errorText.value = ''
  } catch (error) {
    errorText.value = 获取API错误消息(error, '设备列表加载失败')
  } finally {
    loading = false
  }
}

async function save() {
  if (!draft.value || saving.value) return
  saving.value = true
  try {
    const { icon, send_mode, default_enabled, devices } = draft.value
    await 保存手机推送配置({
      icon,
      send_mode,
      default_enabled,
      devices: devices.map(({ session_id, enabled, note }) => ({ session_id, enabled, note })),
    })
    ElMessage.success('手机推送设置已保存')
    visible.value = false
  } catch (error) {
    ElMessage.error(获取API错误消息(error, '手机推送设置保存失败'))
  } finally {
    saving.value = false
  }
}

onMounted(() => {
  void refresh()
  timer = window.setInterval(refresh, 15000)
})
onUnmounted(() => window.clearInterval(timer))
</script>

<template>
  <ElDialog v-model="visible" class="manager-dialog" width="min(620px, 94vw)" @closed="emit('close')">
    <template #header>
      <div class="manager-dialog-header">
        <i />
        <strong>栖羽手机端</strong>
        <span>内部渠道</span>
      </div>
    </template>
    <div class="manager-dialog-form phone-settings">
      <div v-if="errorText" role="alert" class="error">
        {{ errorText }}
        <ElButton link type="primary" @click="refresh">重试</ElButton>
      </div>
      <template v-if="draft">
        <div class="options">
          <label>默认通知图标
            <ElSelect v-model="draft.icon" aria-label="默认通知图标">
              <ElOption v-for="(label, icon) in icons" :key="icon" :value="icon" :label="label" />
            </ElSelect>
          </label>
          <div class="manager-switch-row">
            <div class="manager-switch-copy">
              <strong>新登录设备默认接收推送</strong>
              <span>仅对之后登录的手机生效</span>
            </div>
            <ElSwitch v-model="draft.default_enabled" aria-label="新登录设备默认接收推送" />
          </div>
        </div>
        <div class="manager-form-section">发送模式</div>
        <SendMode v-model="draft.send_mode" phone />
        <div class="manager-form-section">接收设备 · 已开启 {{ enabledCount }} / {{ draft.devices.length }}</div>
        <p v-if="!draft.devices.length">暂无已登录的手机</p>
        <div
v-for="(device, index) in draft.devices" :key="device.session_id" class="device"
          :class="{ ordered: draft.send_mode === 'sequential' }">
          <div class="manager-switch-copy">
            <strong><template v-if="draft.send_mode === 'sequential'">{{ index + 1 }}. </template>{{ device.device_name }}</strong>
            <span>{{ loginTime.format(new Date(device.created_at)) }} 登录</span>
          </div>
          <ElInput
            v-model="device.note"
            :aria-label="device.device_name + ' 备注'"
            placeholder="设备备注"
            maxlength="60"
            clearable
          />
          <span class="status" :class="{ online: device.online }">{{ device.online ? '在线' : '离线' }}</span>
          <ElSwitch v-model="device.enabled" :aria-label="device.device_name + ' 接收推送'" />
          <div v-if="draft.send_mode === 'sequential'" class="device-order">
            <ElButton link type="primary" :aria-label="'第 ' + (index + 1) + ' 台上移'" :disabled="index === 0" @click="moveDevice(index, -1)">上移</ElButton>
            <ElButton link type="primary" :aria-label="'第 ' + (index + 1) + ' 台下移'" :disabled="index === draft.devices.length - 1" @click="moveDevice(index, 1)">下移</ElButton>
          </div>
        </div>
      </template>
      <p v-else-if="!errorText">正在加载接收设备…</p>
    </div>
    <template #footer>
      <div class="manager-dialog-footer">
        <span>在线表示手机已连接推送服务</span>
        <ElButton @click="visible = false">取消</ElButton>
        <ElButton type="primary" :loading="saving" :disabled="!draft || !!errorText" @click="save">保存</ElButton>
      </div>
    </template>
  </ElDialog>
</template>

<style scoped>
.phone-settings {
  font-size: 12px;
  color: var(--manager-ink-2);
}
.options, .device {
  display: grid;
  align-items: center;
  gap: 16px;
}
.options {
  grid-template-columns: 2fr 3fr;
  margin-bottom: 20px;
}
.options label {
  display: grid;
  gap: 6px;
}
.device {
  grid-template-columns: minmax(0, 1.2fr) minmax(0, 1fr) auto auto;
  padding: 12px 0;
  overflow-wrap: anywhere;
}
.device.ordered {
  grid-template-columns: minmax(0, 1.3fr) minmax(0, 1fr) auto auto auto;
  gap: 10px;
}
.device-order {
  display: flex;
  white-space: nowrap;
}
.device + .device {
  border-top: 1px solid var(--manager-line-soft);
}
.status {
  color: var(--manager-muted);
}
.status::before {
  display: inline-block;
  width: 6px;
  height: 6px;
  margin-right: 6px;
  border-radius: 50%;
  background: currentColor;
  vertical-align: 2px;
  content: '';
}
.online {
  color: var(--el-color-success);
}
.error {
  color: var(--el-color-danger);
}
@media (max-width: 540px) {
  .options { grid-template-columns: 1fr; }
  .device.ordered, .device { grid-template-columns: minmax(0, 1fr) auto auto; gap: 8px; }
  .device .el-input { grid-column: 1 / -1; grid-row: 2; }
  .device.ordered .el-input { grid-column: 1 / 3; }
  .device-order { grid-row: 2; grid-column: 3; }
}
</style>
