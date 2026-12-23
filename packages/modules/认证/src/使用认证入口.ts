import {
  获取认证能力,
  是否启用开发者登录,
  使用认证存储,
  DEFAULT_AUTH_CAPABILITIES,
} from '@feathernest/domain/auth'
import type { AuthCapabilities, AuthCaptchaProof } from '@feathernest/domain/auth'
import { 解析当前API基地址 } from '@feathernest/api'
import { onMounted, reactive, ref, type Ref } from 'vue'

export interface AuthEntryRedirectHandler {
  getRedirectPath: () => string
  navigate: (path: string) => Promise<unknown>
}

export interface AuthEntryMessages {
  developerLoginFailed?: string
  loginFailed?: string
  redirectFailed?: string
}

export interface AuthCaptchaPanelHandle {
  执行验证: () => Promise<AuthCaptchaProof>
  重置: () => void
}

export interface UseAuthEntryOptions {
  messages?: AuthEntryMessages
  redirectHandler: AuthEntryRedirectHandler
  captchaRef?: Ref<AuthCaptchaPanelHandle | null>
}

export function 使用认证入口(options: UseAuthEntryOptions) {
  const auth = 使用认证存储()
  const errorMessage = ref('')
  const loading = ref(false)
  const isDevMode = 是否启用开发者登录()
  const loginForm = reactive({ username: '', password: '' })
  const capabilities = ref<AuthCapabilities>({ ...DEFAULT_AUTH_CAPABILITIES })
  const capabilitiesLoaded = ref(false)
  const messages = {
    developerLoginFailed: '开发者登录失败',
    loginFailed: '登录失败，请检查用户名和密码',
    redirectFailed: '登录成功，但进入页面失败，请刷新后重试',
    ...options.messages,
  }
  const clearError = () => {
    errorMessage.value = ''
  }
  const navigate = async () => options.redirectHandler.navigate(options.redirectHandler.getRedirectPath())

  async function 完成登录后跳转() {
    try {
      await navigate()
    } catch {
      errorMessage.value = messages.redirectFailed
    } finally {
      loading.value = false
    }
  }

  async function handleLogin() {
    clearError()
    let captchaProof: AuthCaptchaProof = {}
    if (capabilities.value.captcha) {
      const panel = options.captchaRef?.value
      if (!panel) {
        errorMessage.value = '人机验证组件未就绪，请刷新页面重试'
        return
      }
      try {
        captchaProof = await panel.执行验证()
      } catch (error: any) {
        errorMessage.value = error?.message || '人机验证未通过，请重试'
        panel.重置()
        return
      }
    }
    loading.value = true
    try {
      await auth.登录(loginForm.username, loginForm.password, captchaProof)
    } catch (error: any) {
      errorMessage.value = error?.response?.data?.detail || messages.loginFailed
      loading.value = false
      options.captchaRef?.value?.重置()
      return
    }
    await 完成登录后跳转()
  }

  async function handleDeveloperLogin() {
    clearError()
    loading.value = true
    try {
      await auth.开发者登录()
    } catch (error: any) {
      errorMessage.value = error?.response?.data?.detail || messages.developerLoginFailed
      loading.value = false
      return
    }
    await 完成登录后跳转()
  }

  function 构建OIDC登录地址(): string {
    const oidc = capabilities.value.oidc
    if (!oidc) return ''
    const base = 解析当前API基地址().replace(/\/+$/, '')
    const url = new URL(`${base}${oidc.authorize_path}`, window.location.href)
    const redirectPath = options.redirectHandler.getRedirectPath()
    if (redirectPath) {
      url.searchParams.set('redirect', redirectPath)
    }
    return url.toString()
  }

  function handleOidcLogin() {
    const url = 构建OIDC登录地址()
    if (!url) return
    window.location.href = url
  }

  async function handleQrLoginSuccess() {
    clearError()
    loading.value = true
    try {
      await auth.获取用户()
    } catch (error: any) {
      errorMessage.value = error?.response?.data?.detail || messages.loginFailed
      loading.value = false
      return
    }
    await 完成登录后跳转()
  }

  async function 加载认证能力() {
    try {
      capabilities.value = await 获取认证能力()
    } catch (error) {
      console.warn('[认证入口] 获取认证能力失败，按默认关闭处理', error)
      capabilities.value = { ...DEFAULT_AUTH_CAPABILITIES }
    } finally {
      capabilitiesLoaded.value = true
    }
  }

  onMounted(() => {
    void 加载认证能力()
  })

  return {
    errorMessage,
    isDevMode,
    loading,
    loginForm,
    capabilities,
    capabilitiesLoaded,
    clearError,
    handleDeveloperLogin,
    handleLogin,
    handleOidcLogin,
    handleQrLoginSuccess,
    加载认证能力,
  }
}
