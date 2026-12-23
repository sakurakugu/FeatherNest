<script setup lang="ts">
import { 发起扫码登录, 轮询扫码登录 } from '@feathernest/domain/auth';
import { Refresh } from '@element-plus/icons-vue';
import QRCode from 'qrcode';
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';

// Boolean 属性缺省时 Vue 会按 false 处理，这里显式默认 true，避免面板挂载后不自动生成二维码
const props = withDefaults(defineProps<{ active?: boolean }>(), { active: true })
const emit = defineEmits<{ success: [] }>()

type 面板状态 = 'idle' | 'loading' | 'pending' | 'error'

const 状态 = ref<面板状态>('idle')
const 二维码图片 = ref('')
const 错误信息 = ref('')
let 轮询定时器: ReturnType<typeof setTimeout> | null = null
let 轮询令牌: { qrId: string; pollSecret: string } | null = null
let 已销毁 = false

const 提示文案 = computed(() => {
  if (状态.value === 'loading') return '正在生成二维码…'
  if (状态.value === 'pending') return '请使用手机 App 扫码并确认'
  if (状态.value === 'error') return 错误信息.value || '扫码登录暂不可用'
  return ''
})

function 清理定时器() {
  if (轮询定时器) {
    clearTimeout(轮询定时器)
    轮询定时器 = null
  }
}

function 读取错误状态(error: unknown): number | undefined {
  const candidate = error as { response?: { status?: number } } | undefined
  return candidate?.response?.status
}

function 安排下一次轮询() {
  if (已销毁) return
  轮询定时器 = setTimeout(() => {
    void 执行轮询()
  }, 2000)
}

async function 执行轮询() {
  const 当前令牌 = 轮询令牌
  if (!当前令牌 || 已销毁) return
  try {
    const result = await 轮询扫码登录(当前令牌.qrId, 当前令牌.pollSecret)
    if (已销毁 || 轮询令牌 !== 当前令牌) return
    if (result.status === 'confirmed') {
      清理定时器()
      轮询令牌 = null
      状态.value = 'idle'
      emit('success')
      return
    }
  } catch (error) {
    if (已销毁 || 轮询令牌 !== 当前令牌) return
    const status = 读取错误状态(error)
    if (status === 404 || status === 410) {
      清理定时器()
      轮询令牌 = null
      状态.value = 'error'
      错误信息.value = '二维码已失效，请点击刷新'
      return
    }
  }
  安排下一次轮询()
}

async function 刷新二维码() {
  清理定时器()
  轮询令牌 = null
  错误信息.value = ''
  状态.value = 'loading'
  try {
    const ticket = await 发起扫码登录()
    if (已销毁) return
    二维码图片.value = await QRCode.toDataURL(ticket.qr_content, {
      width: 220,
      margin: 1,
      errorCorrectionLevel: 'M',
    })
    if (已销毁) return
    轮询令牌 = { qrId: ticket.qr_id, pollSecret: ticket.poll_secret }
    状态.value = 'pending'
    安排下一次轮询()
  } catch (error) {
    console.error('[扫码登录] 生成二维码失败', error)
    状态.value = 'error'
    错误信息.value = '二维码生成失败，请稍后重试'
  }
}

function 停止() {
  清理定时器()
  轮询令牌 = null
}

async function 启动() {
  if (状态.value === 'pending' || 状态.value === 'loading') return
  await 刷新二维码()
}

defineExpose({ 启动, 停止 })

onMounted(() => {
  if (props.active) {
    void 刷新二维码()
  }
})

onBeforeUnmount(() => {
  已销毁 = true
  清理定时器()
})
</script>

<template>
  <div class="qr-login-panel">
    <div class="qr-login-panel__frame">
      <img
        v-if="二维码图片"
        class="qr-login-panel__image"
        :class="{ 'qr-login-panel__image--blurred': 状态 === 'error' }"
        :src="二维码图片"
        alt="扫码登录二维码"
      />
      <div v-else class="qr-login-panel__placeholder">
        <span v-if="状态 === 'loading'" class="qr-login-panel__spinner" aria-hidden="true"></span>
        <span v-else>暂不可用</span>
      </div>
      <button
        v-if="状态 === 'error'"
        class="qr-login-panel__refresh"
        type="button"
        aria-label="刷新二维码"
        title="刷新二维码"
        @click="刷新二维码"
      >
        <Refresh aria-hidden="true" />
      </button>
    </div>
    <p class="qr-login-panel__hint">{{ 提示文案 }}</p>
  </div>
</template>

<style scoped>
.qr-login-panel {
  display: grid;
  justify-items: center;
  gap: 10px;
  padding: 14px 12px 4px;
}

.qr-login-panel__frame {
  position: relative;
  display: grid;
  place-items: center;
  width: 196px;
  height: 196px;
  padding: 8px;
  border: 1px solid var(--theme-card-border);
  border-radius: 8px;
  background: var(--theme-panel-soft, rgba(255, 255, 255, 0.75));
}

.qr-login-panel__image {
  width: 100%;
  height: 100%;
  object-fit: contain;
  border-radius: 6px;
  background: #fff;
  transition: filter 160ms ease, opacity 160ms ease;
}

.qr-login-panel__image--blurred {
  filter: blur(4px);
  opacity: 0.55;
}

.qr-login-panel__placeholder {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  height: 100%;
  font-size: 0.85rem;
  color: var(--theme-muted, var(--text-tertiary));
}

.qr-login-panel__spinner {
  width: 26px;
  height: 26px;
  border: 3px solid var(--theme-card-border);
  border-top-color: var(--el-color-primary);
  border-radius: 50%;
  animation: qr-login-spin 0.9s linear infinite;
}

.qr-login-panel__refresh {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  margin: auto;
  width: 44px;
  height: 44px;
  padding: 0;
  border: 0;
  border-radius: 8px;
  color: var(--el-color-primary);
  background: transparent;
  cursor: pointer;
}

.qr-login-panel__refresh svg {
  width: 42px;
  height: 42px;
}

.qr-login-panel__refresh:hover {
  transform: rotate(45deg);
  transition: transform 180ms ease;
}

.qr-login-panel__hint {
  margin: 0;
  text-align: center;
  font-size: 0.85rem;
  line-height: 1.5;
  color: var(--theme-muted, var(--text-tertiary));
}

@keyframes qr-login-spin {
  to {
    transform: rotate(360deg);
  }
}
</style>
