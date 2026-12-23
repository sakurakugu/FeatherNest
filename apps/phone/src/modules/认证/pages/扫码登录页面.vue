<script setup lang="ts">
import { 获取API错误消息 } from '@feathernest/api'
import { 查看扫码登录请求, 确认扫码登录, 使用认证存储 } from '@feathernest/domain/auth'
import type { QrLoginTicketInfo } from '@feathernest/domain/auth'
import {
  BarcodeFormat,
  BarcodeScanner,
  LensFacing,
  type PermissionStatus,
} from '@capacitor-mlkit/barcode-scanning'
import { Capacitor } from '@capacitor/core'
import { ArrowLeft, Camera } from '@element-plus/icons-vue'
import { ElMessage } from 'element-plus'
import { computed, onBeforeUnmount, ref } from 'vue'
import { useRouter } from 'vue-router'

const router = useRouter()
const auth = 使用认证存储()

const 是否原生 = Capacitor.isNativePlatform()
const 扫描中 = ref(false)
const 检查中 = ref(false)
const 确认中 = ref(false)
const 错误信息 = ref('')
const 扫码内容 = ref('')
const 票据信息 = ref<QrLoginTicketInfo | null>(null)
const 已完成 = ref(false)

const 请求设备文案 = computed(() => {
  const info = 票据信息.value
  if (!info) return ''
  const parts = [info.requester_device, info.requester_platform, info.requester_ip].filter(Boolean)
  return parts.join(' · ') || '未知设备'
})

function 清理扫码状态() {
  document.body.classList.remove('barcode-scanner-active')
}

async function 停止扫码() {
  扫描中.value = false
  清理扫码状态()
  try {
    await BarcodeScanner.removeAllListeners()
    if (是否原生) {
      await BarcodeScanner.stopScan()
    }
  } catch (error) {
    console.warn('[扫码登录] 停止扫码失败', error)
  }
}

async function 处理扫码结果(value: string) {
  if (检查中.value || 确认中.value) return
  扫码内容.value = value
  检查中.value = true
  错误信息.value = ''
  try {
    票据信息.value = await 查看扫码登录请求(value)
  } catch (error) {
    console.error('[扫码登录] 检查二维码失败', error)
    错误信息.value = 获取API错误消息(error, '二维码无效或已过期')
    票据信息.value = null
  } finally {
    检查中.value = false
  }
}

async function 请求相机权限(): Promise<boolean> {
  try {
    const status: PermissionStatus = await BarcodeScanner.checkPermissions()
    if (status.camera === 'granted' || status.camera === 'limited') {
      return true
    }
    const requested = await BarcodeScanner.requestPermissions()
    if (requested.camera === 'granted' || requested.camera === 'limited') {
      return true
    }
    错误信息.value = '未获得相机权限，请在系统设置中允许栖羽使用相机'
    return false
  } catch (error) {
    console.error('[扫码登录] 请求相机权限失败', error)
    错误信息.value = '无法获取相机权限'
    return false
  }
}

async function 开始扫码() {
  错误信息.value = ''
  票据信息.value = null
  已完成.value = false
  if (!是否原生) {
    错误信息.value = '当前环境不支持相机扫码，请在安卓 App 中使用'
    return
  }
  const supported = await BarcodeScanner.isSupported().catch(() => ({ supported: false }))
  if (!supported.supported) {
    错误信息.value = '当前设备不支持相机扫码'
    return
  }
  if (!(await 请求相机权限())) {
    return
  }
  try {
    document.body.classList.add('barcode-scanner-active')
    扫描中.value = true
    await BarcodeScanner.removeAllListeners()
    await BarcodeScanner.addListener('barcodesScanned', async (event) => {
      const rawValue = event.barcodes?.[0]?.rawValue
      if (!rawValue) return
      await 停止扫码()
      await 处理扫码结果(rawValue)
    })
    await BarcodeScanner.startScan({
      formats: [BarcodeFormat.QrCode],
      lensFacing: LensFacing.Back,
    })
  } catch (error) {
    console.error('[扫码登录] 启动扫码失败', error)
    错误信息.value = '启动相机扫码失败，请重试'
    await 停止扫码()
  }
}

async function 执行确认登录() {
  if (!扫码内容.value || 确认中.value) return
  确认中.value = true
  错误信息.value = ''
  try {
    await 确认扫码登录(扫码内容.value)
    已完成.value = true
    ElMessage.success('网页登录已确认')
    await auth.获取用户().catch(() => undefined)
  } catch (error) {
    console.error('[扫码登录] 确认登录失败', error)
    错误信息.value = 获取API错误消息(error, '确认登录失败，请重新扫码')
    票据信息.value = null
  } finally {
    确认中.value = false
  }
}

function 取消当前票据() {
  票据信息.value = null
  扫码内容.value = ''
  错误信息.value = ''
}

function 返回上一页() {
  void router.back()
}

onBeforeUnmount(() => {
  void 停止扫码()
})
</script>

<template>
  <section class="page scan-login-page">
    <header class="scan-login-header">
      <button class="scan-login-back" type="button" aria-label="返回" @click="返回上一页">
        <ArrowLeft />
      </button>
      <h1 class="page-title">扫码登录云端</h1>
    </header>

    <p class="scan-login-desc">
      使用本机已登录的栖羽 App 扫描网页登录页上的二维码，确认后即可在网页端登录。
    </p>

    <div v-if="已完成" class="scan-login-result scan-login-result--success">
      <p>已确认登录，请回到网页继续操作。</p>
    </div>

    <div v-else-if="票据信息" class="scan-login-result">
      <p class="scan-login-result__title">确认登录该网页？</p>
      <ul class="scan-login-result__list">
        <li><span>请求设备</span><strong>{{ 请求设备文案 }}</strong></li>
      </ul>
      <p class="scan-login-result__tip">若非本人操作，请点击取消。</p>
      <div class="scan-login-actions">
        <el-button :disabled="确认中" @click="取消当前票据">取消</el-button>
        <el-button type="primary" :loading="确认中" @click="执行确认登录">确认登录</el-button>
      </div>
    </div>

    <div v-else class="scan-login-start">
      <el-button class="scan-login-button" type="primary" :loading="扫描中" :disabled="检查中" @click="开始扫码">
        <Camera aria-hidden="true" />
        <span>{{ 扫描中 ? '正在打开相机…' : '开始扫码' }}</span>
      </el-button>
      <p class="scan-login-tip">扫描后需要在本页点击「确认登录」才会生效。</p>
    </div>

    <p v-if="错误信息" class="scan-login-error" role="alert">{{ 错误信息 }}</p>

    <Teleport to="body">
      <div v-if="扫描中" class="scan-login-scan-overlay">
        <div class="scan-login-scan-frame"></div>
        <p>将网页登录页上的二维码放入框内</p>
        <button class="scan-login-scan-cancel" type="button" @click="停止扫码">取消扫码</button>
      </div>
    </Teleport>
  </section>
</template>

<style scoped>
.scan-login-page {
  display: flex;
  flex-direction: column;
  gap: 16px;
  padding: 14px 16px 24px;
}

.scan-login-header {
  display: flex;
  align-items: center;
  gap: 10px;
}

.scan-login-back {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 38px;
  height: 38px;
  border: 1px solid var(--theme-card-border);
  border-radius: 12px;
  color: var(--text-primary);
  background: var(--theme-card-bg);
}

.scan-login-back :deep(svg) {
  width: 18px;
  height: 18px;
}

.scan-login-desc {
  margin: 0;
  font-size: 0.92rem;
  line-height: 1.6;
  color: var(--text-tertiary);
}

.scan-login-start,
.scan-login-result {
  display: grid;
  gap: 12px;
  padding: 18px;
  border: 1px solid var(--theme-card-border);
  border-radius: 18px;
  background: var(--theme-card-bg);
}

.scan-login-button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  width: 100%;
  min-height: 48px;
  border-radius: 14px;
}

.scan-login-button :deep(svg) {
  width: 18px;
  height: 18px;
}

.scan-login-tip {
  margin: 0;
  font-size: 0.82rem;
  line-height: 1.5;
  color: var(--text-tertiary);
}

.scan-login-result__title {
  margin: 0;
  font-size: 1rem;
  font-weight: 600;
  color: var(--text-primary);
}

.scan-login-result__list {
  display: grid;
  gap: 8px;
  margin: 0;
  padding: 0;
  list-style: none;
  font-size: 0.88rem;
}

.scan-login-result__list li {
  display: flex;
  justify-content: space-between;
  gap: 12px;
}

.scan-login-result__list span {
  color: var(--text-tertiary);
  flex: 0 0 auto;
}

.scan-login-result__list strong {
  font-weight: 500;
  text-align: right;
  word-break: break-all;
  color: var(--text-primary);
}

.scan-login-result__tip {
  margin: 0;
  font-size: 0.82rem;
  color: var(--text-tertiary);
}

.scan-login-actions {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 10px;
}

.scan-login-actions :deep(.el-button) {
  margin: 0;
  min-height: 44px;
  border-radius: 12px;
}

.scan-login-result--success p {
  margin: 0;
  color: var(--text-primary);
}

.scan-login-error {
  margin: 0;
  font-size: 0.88rem;
  line-height: 1.5;
  color: var(--el-color-danger);
}

/* 扫码时隐藏除扫描界面以外的所有元素，让相机预览露出 */
:global(body.barcode-scanner-active > *) {
  visibility: hidden;
}

:global(body.barcode-scanner-active) {
  background: transparent !important;
}

.scan-login-scan-overlay {
  position: fixed;
  inset: 0;
  z-index: 9999;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 18px;
  padding: 24px;
  color: #fff;
  text-shadow: 0 1px 4px rgba(0, 0, 0, 0.6);
  visibility: visible;
}

.scan-login-scan-frame {
  width: min(72vw, 260px);
  aspect-ratio: 1;
  border: 2px solid rgba(255, 255, 255, 0.9);
  border-radius: 18px;
  box-shadow: 0 0 0 2000px rgba(0, 0, 0, 0.35);
}

.scan-login-scan-overlay p {
  margin: 0;
  font-size: 0.92rem;
}

.scan-login-scan-cancel {
  min-height: 42px;
  padding: 0 22px;
  border: 1px solid rgba(255, 255, 255, 0.7);
  border-radius: 999px;
  background: rgba(0, 0, 0, 0.35);
  color: #fff;
  font-size: 0.9rem;
}
</style>
