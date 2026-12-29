<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import {
  ElButton, ElForm, ElFormItem, ElIcon, ElInput, ElMessage, ElMessageBox, ElOption, ElSelect,
} from 'element-plus'
import { Coin, Download, Setting, UploadFilled } from '@element-plus/icons-vue'
import { BaseDialog, RefreshButton } from '@feathernest/ui'
import '@feathernest/ui/styles/manager.css'
import { 获取API错误消息 } from '../../../../shared/api'
import {
  下载地址, 创建备份, 删除记录, 更新R2配置, 获取R2配置, 获取备份历史,
  type R2摘要, type R2配置, type 备份记录,
} from '../../backups'

const 记录 = ref<备份记录[]>([])
const 配置 = ref<R2摘要>(null)
const 目标 = ref<备份记录['target']>('local')
const 编辑中 = ref(false)
const 表单 = ref<R2配置>({ account_id: '', access_key_id: '', bucket: '' })
const 加载中 = ref(false)
const 提交中 = ref(false)
const 加载错误 = ref('')
const 当前任务 = computed(() => 记录.value.find((item) => item.status === 'running'))
const 需要配置 = computed(() => 目标.value === 'r2' && !配置.value?.has_secret)
let 计时器: number | undefined
let 已卸载 = false

function 安排刷新() {
  window.clearTimeout(计时器)
  if (!已卸载 && 当前任务.value) 计时器 = window.setTimeout(() => 刷新(true), 2000)
}

async function 刷新(轮询 = false) {
  if (加载中.value) return
  加载中.value = true
  try {
    const 之前任务 = 当前任务.value
    记录.value = await 获取备份历史()
    if (当前任务.value) 目标.value = 当前任务.value.target
    if (之前任务) {
      const 结果 = 记录.value.find((item) => item.id === 之前任务.id)
      if (结果?.status === 'success') ElMessage.success('备份完成')
      if (结果?.status === 'failed') ElMessage.error(结果.message)
    }
    if (!轮询) 配置.value = await 获取R2配置()
    加载错误.value = ''
  } catch (error) {
    加载错误.value = 获取API错误消息(error, '加载失败，请刷新重试')
  } finally {
    加载中.value = false
    安排刷新()
  }
}

function 打开配置() {
  const old = 配置.value
  表单.value = {
    account_id: old?.account_id ?? '',
    jurisdiction: old?.jurisdiction ?? 'default',
    bucket: old?.bucket ?? '',
    prefix: old?.prefix ?? 'feathernest',
    access_key_id: old?.access_key_id ?? '',
    secret_access_key: '',
  }
  编辑中.value = true
}

async function 保存配置(清除 = false) {
  if (清除 && !await 确认('清除已保存的 R2 连接信息？云端备份文件将保留。')) return
  提交中.value = true
  try {
    await 更新R2配置(清除 ? null : 表单.value)
    配置.value = await 获取R2配置()
    编辑中.value = false
    目标.value = 清除 ? 'local' : 'r2'
    ElMessage.success(清除 ? '已清除 R2 配置' : '已保存 R2 配置')
  } catch (error) {
    ElMessage.error(获取API错误消息(error, '更新 R2 配置失败'))
  } finally {
    提交中.value = false
  }
}

async function 开始备份() {
  if (需要配置.value) return 打开配置()
  提交中.value = true
  try {
    const 任务 = await 创建备份(目标.value)
    记录.value.unshift(任务)
    安排刷新()
  } catch (error) {
    ElMessage.error(获取API错误消息(error, '启动备份失败'))
    await 刷新()
  } finally {
    提交中.value = false
  }
}

async function 确认(message: string) {
  return ElMessageBox.confirm(message, '请确认', {
    type: 'warning', confirmButtonText: '确定', cancelButtonText: '取消',
  }).then(() => true, () => false)
}

function 有本地文件(item: 备份记录) {
  return item.target === 'local' && item.status === 'success'
}

async function 删除(item: 备份记录) {
  const 提示 = 有本地文件(item)
    ? '将永久删除服务器上的这份备份和对应记录，确定继续？'
    : '仅移除这条历史记录，已上传的 R2 文件将保留。确定继续？'
  if (!await 确认(提示)) return
  try {
    await 删除记录(item.id)
    记录.value = 记录.value.filter((row) => row.id !== item.id)
  } catch (error) {
    ElMessage.error(获取API错误消息(error, '删除失败'))
  }
}

function 文件大小(bytes: number) {
  const i = Math.min(4, Math.floor(Math.log(bytes) / Math.log(1024)))
  return (bytes / 1024 ** i).toFixed(i ? 1 : 0) + ' ' + ['B', 'KB', 'MB', 'GB', 'TB'][i]
}

onMounted(() => 刷新())
onBeforeUnmount(() => {
  已卸载 = true
  window.clearTimeout(计时器)
})
</script>

<template>
  <section class="backups-panel">
    <header class="backups-header">
      <div class="backups-title">
        <strong>数据备份</strong>
        <span>将 PostgreSQL、MinIO 内容桶和定时任务文件打包为 ZIP</span>
      </div>
      <RefreshButton :loading="加载中 && !当前任务" @click="刷新()" />
    </header>

    <div class="backups-content">
      <p v-if="加载错误" class="failed">{{ 加载错误 }}</p>
      <section>
        <header>
          <h2>保存位置</h2>
          <ElButton text :icon="Setting" :disabled="提交中 || !!当前任务" @click="打开配置">R2 设置</ElButton>
        </header>
        <div class="targets">
          <button
            v-for="项 in (['local', 'r2'] as const)" :key="项" type="button"
            :aria-pressed="目标 === 项" :disabled="提交中 || !!当前任务" @click="目标 = 项"
          >
            <ElIcon><component :is="项 === 'local' ? Coin : UploadFilled" /></ElIcon>
            <span>
              <strong>{{ 项 === 'local' ? '服务器本地' : 'Cloudflare R2' }}</strong>
              <small v-if="项 === 'local'">保留在服务器，可下载到当前电脑</small>
              <small v-else-if="配置?.has_secret">{{ 配置.bucket }}/{{ 配置.prefix }}</small>
              <small v-else>首次使用需设置私有存储桶和访问密钥</small>
            </span>
            <i />
          </button>
        </div>
        <footer>
          <span>备份包未加密，请妥善保管。建议在暂停写入时备份。</span>
          <ElButton type="primary" :loading="提交中 || !!当前任务" :disabled="加载中" @click="开始备份">
            {{ 当前任务 ? '备份中' : 需要配置 ? '配置 R2' : '立即备份' }}
          </ElButton>
        </footer>
      </section>

      <section>
        <header>
          <h2>备份历史</h2>
          <span>共 {{ 记录.length }} 条</span>
        </header>
        <div v-if="!记录.length" class="empty">
          {{ 加载中 ? '正在加载…' : 加载错误 ? '暂时无法读取记录' : '暂无备份，选择保存位置后即可开始' }}
        </div>
        <article v-for="item in 记录" :key="item.id">
          <div class="info">
            <div class="summary">
              <strong>{{ new Date(item.started_at).toLocaleString('zh-CN', { hour12: false }) }}</strong>
              <span>{{ item.target === 'local' ? '服务器本地' : 'Cloudflare R2' }}</span>
              <span :class="item.status">{{ item.message }}</span>
            </div>
            <small v-if="item.status === 'success'">{{ 文件大小(item.size) }} · {{ item.object_count }} 个对象 · {{ item.location }}</small>
            <small v-if="item.status === 'running'">已打包 {{ item.object_count }} 个对象，关闭页面后任务仍会继续</small>
            <details v-if="item.sha256 && item.status === 'success'">
              <summary>SHA-256 校验值</summary>
              <code>{{ item.sha256 }}</code>
            </details>
          </div>
          <div v-if="item.status !== 'running'" class="actions">
            <a v-if="有本地文件(item)" :href="下载地址(item.id)" download>
              <ElIcon><Download /></ElIcon>下载
            </a>
            <ElButton link type="danger" @click="删除(item)">{{ 有本地文件(item) ? '删除' : '移除记录' }}</ElButton>
          </div>
        </article>
      </section>
    </div>

    <BaseDialog v-model="编辑中" width="520px" class="manager-dialog" @closed="表单.secret_access_key = ''">
      <template #header>
        <div class="manager-dialog-header"><i /><strong>Cloudflare R2 设置</strong></div>
      </template>
      <div class="manager-dialog-form">
        <ElForm class="backup-r2-form" label-position="top" @submit.prevent="保存配置()">
          <ElFormItem label="账户 ID">
            <ElInput v-model.trim="表单.account_id" placeholder="Cloudflare 账户的 32 位 ID" />
          </ElFormItem>
          <ElFormItem label="存储桶所在辖区">
            <ElSelect v-model="表单.jurisdiction">
              <ElOption label="默认" value="default" />
              <ElOption label="欧盟" value="eu" />
              <ElOption label="FedRAMP" value="fedramp" />
            </ElSelect>
          </ElFormItem>
          <ElFormItem label="私有存储桶名称">
            <ElInput v-model.trim="表单.bucket" placeholder="使用独立的备份桶" />
          </ElFormItem>
          <ElFormItem label="对象前缀">
            <ElInput v-model.trim="表单.prefix" placeholder="留空保存到桶根目录" />
          </ElFormItem>
          <ElFormItem label="访问密钥 ID（Access Key ID）">
            <ElInput v-model.trim="表单.access_key_id" autocomplete="off" />
          </ElFormItem>
          <ElFormItem label="秘密密钥（Secret Access Key）">
            <ElInput
              v-model.trim="表单.secret_access_key" type="password" show-password autocomplete="new-password"
              :placeholder="配置?.has_secret ? '留空保留现有密钥' : '请填写 R2 秘密密钥'" />
          </ElFormItem>
          <small>请使用仅能读写该桶对象的 R2 密钥。密钥加密保存，备份时检查连接。</small>
        </ElForm>
      </div>
      <template #footer>
        <div class="manager-dialog-footer">
          <ElButton v-if="配置" type="danger" link :disabled="提交中" @click="保存配置(true)">清除配置</ElButton>
          <span />
          <ElButton @click="编辑中 = false">取消</ElButton>
          <ElButton type="primary" :loading="提交中" @click="保存配置()">保存配置</ElButton>
        </div>
      </template>
    </BaseDialog>
  </section>
</template>

<style scoped>
.backups-panel {
  padding: 15px 17px 16px;
  border: 1px solid var(--manager-line);
  border-radius: 7px;
}
.backups-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  padding-bottom: 11px;
  border-bottom: 1px solid var(--manager-line);
}
.backups-title { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
.backups-title strong { color: var(--manager-ink); font-size: 12.5px; font-weight: 500; }
.backups-title span { color: var(--manager-placeholder); font-size: 11px; line-height: 1.5; }
.backups-content { display: flex; flex-direction: column; }
.backups-content > section { padding: 14px 0; }
.backups-content > section + section { border-top: 1px solid var(--manager-line-soft); }
.backups-content > section:last-child { padding-bottom: 0; }
.backups-content header, .backups-content footer, .backups-content article, .summary, .actions, .backups-content a {
  display: flex;
  align-items: center;
  gap: 12px;
}
.backups-content header, .backups-content footer, .backups-content article { justify-content: space-between; }
.backups-content h2 { margin: 0; font-size: 13px; font-weight: 600; }
.backups-content header { padding-bottom: 10px; }
small, .backups-content footer span, .backups-content header span, .backups-content details, .empty { font-size: 12px; color: var(--manager-muted); }
small { display: block; margin-top: 4px; }
.backups-content .targets { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
.backups-panel .targets button {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 14px;
  border-radius: 6px;
  border: 1px solid var(--manager-line);
  text-align: left;
  overflow-wrap: anywhere;
}
.targets button .el-icon { font-size: 22px; color: var(--manager-ink-2); }
.targets i:last-child { flex: none; width: 14px; height: 14px; border: 1px solid var(--manager-muted); border-radius: 50%; margin-left: auto; }
.targets button[aria-pressed=true] { border-color: var(--el-color-primary); background: var(--el-color-primary-light-9); }
.targets button[aria-pressed=true] i:last-child { border: 4px solid var(--el-color-primary); background: var(--manager-bg); }
.backups-content footer { margin-top: 12px; }
.backups-content article { border-top: 1px solid var(--manager-line-soft); padding: 12px 0; }
.backups-content article:last-child { padding-bottom: 0; }
.info { min-width: 0; overflow-wrap: anywhere; }
.summary { flex-wrap: wrap; gap: 4px 12px; }
.actions { flex: none; }
.backups-content a { gap: 4px; text-decoration: none; }
details { margin-top: 6px; }
summary { cursor: pointer; width: fit-content; }
code { color: var(--manager-ink-2); user-select: all; }
.success { color: var(--manager-success); }
.running, .backups-content a { color: var(--el-color-primary); }
.failed { color: var(--manager-danger); }
.empty { text-align: center; padding: 32px 0; border-top: 1px solid var(--manager-line-soft); }
.backup-r2-form :deep(.el-input__wrapper),
.backup-r2-form :deep(.el-select__wrapper) {
  box-shadow: 0 0 0 1px var(--el-border-color) inset;
}
.backup-r2-form :deep(.el-input__wrapper.is-focus),
.backup-r2-form :deep(.el-select__wrapper.is-focused) {
  box-shadow: 0 0 0 1px var(--el-color-primary) inset;
}
@media (max-width: 680px) {
  .backups-content .targets { grid-template-columns: 1fr; }
  .backups-content article { flex-direction: column; align-items: stretch; }
  .actions { justify-content: flex-end; }
}
</style>
