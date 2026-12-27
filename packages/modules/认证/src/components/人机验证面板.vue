<script setup lang="ts">
import type { AuthCaptchaConfig } from '@feathernest/domain/auth'
import type { AuthCaptchaPanelHandle } from '../使用认证入口'
import { nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'

interface CaptchaProof {
  captcha_token?: string
  captcha_randstr?: string
}

interface TencentCaptchaResult {
  ret?: number
  ticket?: string
  randstr?: string
}

interface TencentCaptchaInstance {
  show: () => void
  destroy?: () => void
}

type AliyunCaptchaResolve = (value: CaptchaProof) => void
type AliyunCaptchaReject = (reason?: unknown) => void

const props = defineProps<{ config: AuthCaptchaConfig | null }>()

const turnstileContainer = ref<HTMLElement | null>(null)
const turnstileToken = ref('')
const turnstileWidgetId = ref<string | null>(null)
const scriptTasks = new Map<string, Promise<void>>()

let tencentInstance: TencentCaptchaInstance | null = null
let aliyunInstance: { show: () => void; destroyCaptcha?: () => void } | null = null
let aliyunResolve: AliyunCaptchaResolve | null = null
let aliyunReject: AliyunCaptchaReject | null = null
let aliyunInitializedKey = ''

function 浏览器窗口(): Record<string, any> {
  return window as unknown as Record<string, any>
}

function 加载脚本(src: string, id: string): Promise<void> {
  const existing = document.getElementById(id) as HTMLScriptElement | null
  if (existing) {
    if (existing.dataset.loaded === 'true') {
      return Promise.resolve()
    }
    const pending = scriptTasks.get(id)
    if (pending) {
      return pending
    }
  }
  const cached = scriptTasks.get(id)
  if (cached) {
    return cached
  }
  const task = new Promise<void>((resolve, reject) => {
    const script = existing ?? document.createElement('script')
    if (!existing) {
      script.id = id
      script.src = src
      script.async = true
    }
    script.addEventListener('load', () => {
      script.dataset.loaded = 'true'
      resolve()
    })
    script.addEventListener('error', () => {
      scriptTasks.delete(id)
      reject(new Error('人机验证组件加载失败，请检查网络后重试'))
    })
    if (!existing) {
      document.head.appendChild(script)
    } else if (script.dataset.loaded === 'true') {
      resolve()
    }
  })
  scriptTasks.set(id, task)
  return task
}

async function 渲染Turnstile() {
  const config = props.config
  if (!config || config.provider !== 'turnstile' || !config.site_key) {
    return
  }
  try {
    await 加载脚本(
      'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit',
      'fn-cf-turnstile-script',
    )
  } catch (error) {
    console.error('[人机验证] Turnstile 脚本加载失败', error)
    return
  }
  await nextTick()
  const turnstile = 浏览器窗口().turnstile
  if (!turnstile || !turnstileContainer.value) {
    return
  }
  turnstileWidgetId.value = turnstile.render(turnstileContainer.value, {
    sitekey: config.site_key,
    callback: (token: string) => {
      turnstileToken.value = token
    },
    'expired-callback': () => {
      turnstileToken.value = ''
    },
    'error-callback': (code: string) => {
      turnstileToken.value = ''
      console.warn('[人机验证] Turnstile 验证失败', code, window.location.hostname)
    },
  })
}

function 执行腾讯验证(): Promise<CaptchaProof> {
  return new Promise((resolve, reject) => {
    const config = props.config
    if (!config || config.provider !== 'tencent' || !config.app_id) {
      reject(new Error('人机验证配置不完整'))
      return
    }
    加载脚本('https://turing.captcha.qcloud.com/TCaptcha.js', 'fn-tencent-captcha-script')
      .then(() => {
        const TencentCaptcha = 浏览器窗口().TencentCaptcha
        if (typeof TencentCaptcha !== 'function') {
          reject(new Error('人机验证组件加载失败，请刷新后重试'))
          return
        }
        tencentInstance = new TencentCaptcha(
          config.app_id,
          (result: TencentCaptchaResult) => {
            if (result && result.ret === 0 && result.ticket) {
              resolve({ captcha_token: result.ticket, captcha_randstr: result.randstr })
            } else {
              reject(new Error('已取消人机验证，请重新完成验证'))
            }
          },
        )
        tencentInstance?.show()
      })
      .catch((error: unknown) => {
        reject(error instanceof Error ? error : new Error('人机验证组件加载失败'))
      })
  })
}

async function 初始化阿里云验证() {
  const config = props.config
  if (!config || config.provider !== 'aliyun' || !config.scene_id || !config.prefix) {
    return
  }
  const key = `${config.scene_id}:${config.prefix}`
  if (aliyunInitializedKey === key) {
    return
  }
  try {
    await 加载脚本('https://o.alicdn.com/captcha-frontend/aliyunCaptcha.js', 'fn-aliyun-captcha-script')
  } catch (error) {
    console.error('[人机验证] 阿里云验证码脚本加载失败', error)
    return
  }
  await nextTick()
  const initAliyunCaptcha = 浏览器窗口().initAliyunCaptcha
  if (typeof initAliyunCaptcha !== 'function') {
    return
  }
  aliyunInitializedKey = key
  initAliyunCaptcha({
    SceneId: config.scene_id,
    prefix: config.prefix,
    mode: 'popup',
    element: '#fn-aliyun-captcha-element',
    button: '#fn-aliyun-captcha-button',
    captchaVerifyCallback: (captchaVerifyParam: string) => {
      const resolve = aliyunResolve
      const reject = aliyunReject
      aliyunResolve = null
      aliyunReject = null
      if (!captchaVerifyParam) {
        reject?.(new Error('人机验证参数缺失，请重试'))
        return Promise.resolve({ captchaResult: false, bizResult: false })
      }
      resolve?.({ captcha_token: captchaVerifyParam })
      return Promise.resolve({ captchaResult: true, bizResult: true })
    },
    onBizResultCallback: () => {},
    getInstance: (instance: { show: () => void; destroyCaptcha?: () => void }) => {
      aliyunInstance = instance
    },
    slideStyle: { width: 360, height: 40 },
    language: 'cn',
    region: 'cn',
    immediate: false,
    autoRefresh: false,
  })
}

function 执行阿里云验证(): Promise<CaptchaProof> {
  return new Promise((resolve, reject) => {
    if (!aliyunInstance) {
      reject(new Error('人机验证组件未就绪，请稍后重试'))
      return
    }
    aliyunResolve = resolve
    aliyunReject = reject
    aliyunInstance.show()
  })
}

async function 执行验证(): Promise<CaptchaProof> {
  const config = props.config
  if (!config) {
    return {}
  }
  if (config.provider === 'turnstile') {
    if (!turnstileToken.value) {
      throw new Error('请先完成人机验证')
    }
    return { captcha_token: turnstileToken.value }
  }
  if (config.provider === 'tencent') {
    return await 执行腾讯验证()
  }
  if (config.provider === 'aliyun') {
    return await 执行阿里云验证()
  }
  return {}
}

function 重置() {
  const config = props.config
  if (!config) {
    return
  }
  if (config.provider === 'turnstile') {
    turnstileToken.value = ''
    const turnstile = 浏览器窗口().turnstile
    if (turnstile && turnstileWidgetId.value) {
      turnstile.reset(turnstileWidgetId.value)
    }
  }
  if (config.provider === 'aliyun') {
    aliyunResolve = null
    aliyunReject = null
  }
}

watch(
  () => props.config,
  async (config) => {
    重置()
    if (config?.provider === 'turnstile') {
      await 渲染Turnstile()
    }
    if (config?.provider === 'aliyun') {
      await 初始化阿里云验证()
    }
  },
  { flush: 'post' },
)

onMounted(() => {
  if (props.config?.provider === 'turnstile') {
    void 渲染Turnstile()
  }
  if (props.config?.provider === 'aliyun') {
    void 初始化阿里云验证()
  }
})

onBeforeUnmount(() => {
  const config = props.config
  if (config?.provider === 'turnstile' && turnstileWidgetId.value) {
    const turnstile = 浏览器窗口().turnstile
    turnstile?.remove?.(turnstileWidgetId.value)
  }
  tencentInstance?.destroy?.()
  aliyunInstance?.destroyCaptcha?.()
  tencentInstance = null
  aliyunInstance = null
})

defineExpose<AuthCaptchaPanelHandle>({ 执行验证, 重置 })
</script>

<template>
  <div v-if="config" class="auth-captcha" :class="`auth-captcha--${config.provider}`">
    <div v-if="config.provider === 'turnstile'" ref="turnstileContainer" class="auth-captcha__turnstile"></div>
    <p v-else class="auth-captcha__hint">登录前会弹出人机验证，请按提示完成验证。</p>
    <div v-if="config.provider === 'aliyun'" class="auth-captcha__aliyun" aria-hidden="true">
      <div id="fn-aliyun-captcha-element"></div>
      <button id="fn-aliyun-captcha-button" type="button" tabindex="-1"></button>
    </div>
  </div>
</template>

<style scoped>
.auth-captcha {
  margin-top: 4px;
}

.auth-captcha__turnstile {
  display: flex;
  justify-content: center;
  min-height: 65px;
}

.auth-captcha__hint {
  margin: 0;
  font-size: 0.8rem;
  line-height: 1.45;
  color: var(--theme-muted, var(--text-tertiary));
}

.auth-captcha__aliyun {
  position: absolute;
  width: 0;
  height: 0;
  overflow: hidden;
  opacity: 0;
  pointer-events: none;
}
</style>
