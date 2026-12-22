<script setup lang="ts">
import { CopyDocument, Delete, FolderOpened, Key } from '@element-plus/icons-vue'
import { 获取API错误消息, 解析当前API基地址 } from '@feathernest/api'
import type { WebDAVCredentialInfo } from '@feathernest/domain/auth'
import {
  使用认证存储,
  创建WebDAV凭证,
  更新WebDAV凭证,
  吊销WebDAV凭证,
  获取WebDAV凭证,
} from '@feathernest/domain/auth'
import {
  ElAlert,
  ElButton,
  ElDialog,
  ElEmpty,
  ElIcon,
  ElInput,
  ElMessage,
  ElPopconfirm,
  ElRadio,
  ElRadioGroup,
  ElSkeleton,
} from 'element-plus'
import { computed, onMounted, ref } from 'vue'
import FolderPickerDialog from '../../components/文件夹选择弹窗.vue'

const props = defineProps<{ folderId?: string | null }>()

const auth = 使用认证存储()
const 加载中 = ref(false)
const 凭证列表 = ref<WebDAVCredentialInfo[]>([])
const 用户名输入 = ref('')
const 入口文件夹ID = ref<string | null>(null)
const 入口文件夹路径 = ref('')
const 暴露入口文件夹 = ref(false)
const 选择文件夹 = ref(false)
const 新密码 = ref<string | null>(null)
const 新密码用户名 = ref<string | null>(null)
const 创建中 = ref(false)
const 吊销中ID = ref<string | null>(null)
const 编辑弹窗 = ref(false)
const 编辑凭证 = ref<WebDAVCredentialInfo | null>(null)
const 编辑入口文件夹ID = ref<string | null>(null)
const 编辑入口文件夹路径 = ref('')
const 编辑暴露入口 = ref(false)
const 编辑选择文件夹 = ref(false)
const 更新中 = ref(false)

function 构建WebDAV地址(): string {
  const apiBase = 解析当前API基地址()
  if (/^https?:\/\//i.test(apiBase)) {
    try {
      const apiUrl = new URL(apiBase)
      // API 域有较小的请求体限制，WebDAV 统一走主域路径。
      if (apiUrl.hostname === 'api.sakurakugu.com' || apiUrl.hostname === 'api.sakurakugu.top') {
        return `${apiUrl.protocol}//www.sakurakugu.com/dav/`
      }
      return `${apiUrl.origin}/dav/`
    } catch {
      // 解析失败时回退到当前页面地址
    }
  }
  if (typeof window !== 'undefined') {
    return `${window.location.origin}/dav/`
  }
  return '/dav/'
}

const webdav地址 = computed(() => 构建WebDAV地址())
const 主账号用户名 = computed(() => auth.user?.username || '主账号用户名')

async function 加载凭证() {
  加载中.value = true
  try {
    凭证列表.value = await 获取WebDAV凭证()
  } catch (error) {
    console.error('WebDAV 设置：加载访问密码失败', error)
    ElMessage.error(获取API错误消息(error, '加载 WebDAV 访问密码失败'))
  } finally {
    加载中.value = false
  }
}

function 打开入口文件夹选择() {
  选择文件夹.value = true
}

function 处理入口文件夹选择(payload: { folderId: string | null; path: string }) {
  if (!payload.folderId) {
    ElMessage.warning('请选择一个具体文件夹作为入口文件夹')
    return
  }
  入口文件夹ID.value = payload.folderId
  入口文件夹路径.value = payload.path
  选择文件夹.value = false
}

async function 生成访问密码() {
  const username = 用户名输入.value.trim()
  if (!username) {
    ElMessage.warning('请输入 WebDAV 用户名')
    return
  }
  if (!入口文件夹ID.value) {
    ElMessage.warning('请选择入口文件夹')
    return
  }
  创建中.value = true
  try {
    const result = await 创建WebDAV凭证({
      username,
      root_folder_id: 入口文件夹ID.value,
      root_folder_exposed: 暴露入口文件夹.value,
    })
    新密码.value = result.token
    新密码用户名.value = username
    ElMessage.success('WebDAV 访问密码已生成')
    用户名输入.value = ''
    入口文件夹ID.value = null
    入口文件夹路径.value = ''
    暴露入口文件夹.value = false
    await 加载凭证()
  } catch (error) {
    ElMessage.error(获取API错误消息(error, '生成 WebDAV 访问密码失败'))
  } finally {
    创建中.value = false
  }
}

function 构建凭证地址(credential: WebDAVCredentialInfo): string {
  if (!credential.root_folder_exposed || !credential.root_folder_name) {
    return webdav地址.value
  }
  return `${webdav地址.value}${encodeURIComponent(credential.root_folder_name)}/`
}

function 路径方式文案(exposed: boolean): string {
  return exposed ? '暴露入口文件夹' : '不暴露入口文件夹'
}

function 打开编辑凭证(credential: WebDAVCredentialInfo) {
  编辑凭证.value = credential
  编辑入口文件夹ID.value = credential.root_folder_id
  编辑入口文件夹路径.value = credential.root_folder_path || credential.root_folder_name || ''
  编辑暴露入口.value = credential.root_folder_exposed
  编辑弹窗.value = true
}

function 处理编辑入口文件夹选择(payload: { folderId: string | null; path: string }) {
  if (!payload.folderId) {
    ElMessage.warning('请选择一个具体文件夹作为入口文件夹')
    return
  }
  编辑入口文件夹ID.value = payload.folderId
  编辑入口文件夹路径.value = payload.path
  编辑选择文件夹.value = false
}

async function 提交编辑() {
  const credential = 编辑凭证.value
  if (!credential) return
  if (!编辑入口文件夹ID.value) {
    ElMessage.warning('请选择入口文件夹')
    return
  }
  更新中.value = true
  try {
    await 更新WebDAV凭证(credential.id, {
      root_folder_id: 编辑入口文件夹ID.value,
      root_folder_exposed: 编辑暴露入口.value,
    })
    ElMessage.success('WebDAV 设置已更新')
    编辑弹窗.value = false
    await 加载凭证()
  } catch (error) {
    ElMessage.error(获取API错误消息(error, '修改 WebDAV 设置失败'))
  } finally {
    更新中.value = false
  }
}

async function 吊销凭证(credential: WebDAVCredentialInfo) {
  吊销中ID.value = credential.id
  try {
    await 吊销WebDAV凭证(credential.id)
    ElMessage.success('WebDAV 访问密码已吊销')
    await 加载凭证()
  } catch (error) {
    ElMessage.error(获取API错误消息(error, '吊销 WebDAV 访问密码失败'))
  } finally {
    吊销中ID.value = null
  }
}

async function 复制文本(text: string, successMessage: string) {
  try {
    await navigator.clipboard.writeText(text)
    ElMessage.success(successMessage)
  } catch {
    ElMessage.error('复制失败，请手动选择文本复制')
  }
}

function 复制WebDAV地址() {
  return 复制文本(webdav地址.value, 'WebDAV 地址已复制')
}

function 复制凭证地址(credential: WebDAVCredentialInfo) {
  return 复制文本(构建凭证地址(credential), '该凭证的 WebDAV 地址已复制')
}

function 复制访问密码() {
  if (!新密码.value) return
  return 复制文本(新密码.value, '访问密码已复制')
}

function formatDateTime(value: string | null): string {
  if (!value) {
    return '未记录'
  }
  return new Date(value).toLocaleString('zh-CN', { hour12: false })
}

onMounted(async () => {
  try {
    await auth.需要时恢复用户()
  } catch (error) {
    console.error('WebDAV 设置：恢复当前用户失败', error)
  }
  await 加载凭证()
})
</script>

<template>
  <div class="webdav-settings">
    <ElAlert type="info" :closable="false">
      使用支持 WebDAV 的软件（如 Obsidian Remotely
      Save、rclone、RaiDrive）连接下面的地址即可同步，上传的文件会直接出现在「文件」中。
    </ElAlert>

    <div class="webdav-info">
      <div class="webdav-info-row">
        <span class="webdav-info-label">服务器地址</span>
        <ElInput :model-value="webdav地址" readonly aria-label="WebDAV 服务器地址" />
        <ElButton @click="复制WebDAV地址">
          <ElIcon><CopyDocument /></ElIcon>
          <span>复制</span>
        </ElButton>
      </div>
      <div class="webdav-info-row">
        <span class="webdav-info-label">用户名</span>
        <span class="webdav-info-value">
          每个 WebDAV 用户使用独立的用户名，只能访问绑定的入口文件夹；主账号
          {{ 主账号用户名 }} 使用登录密码时可访问全部文件
        </span>
      </div>
      <div class="webdav-info-row">
        <span class="webdav-info-label">密码</span>
        <span class="webdav-info-value">
          填写下方为对应 WebDAV 用户生成的专用访问密码；也可以使用主账号密码直接访问全部文件
        </span>
      </div>
      <div class="webdav-info-row">
        <span class="webdav-info-label">路径方式</span>
        <span class="webdav-info-value">
          不暴露入口文件夹：入口文件夹直接作为 WebDAV 根目录，适合 FlClash
          等只能填写一个地址的客户端；暴露入口文件夹：根目录下多一层「/入口文件夹/」。
        </span>
      </div>
    </div>

    <h3>生成访问密码</h3>
    <div class="webdav-create-row">
      <ElInput
        v-model="用户名输入"
        maxlength="100"
        placeholder="WebDAV 用户名，例如 手机同步"
        aria-label="WebDAV 用户名"
        @keyup.enter="生成访问密码"
      />
      <ElButton @click="打开入口文件夹选择">
        <ElIcon><FolderOpened /></ElIcon>
        <span>{{ 入口文件夹路径 ? `入口：${入口文件夹路径}` : '选择入口文件夹' }}</span>
      </ElButton>
      <ElButton type="primary" :loading="创建中" @click="生成访问密码">
        <ElIcon><Key /></ElIcon>
        <span>生成访问密码</span>
      </ElButton>
    </div>

    <div class="webdav-mode-row">
      <span class="webdav-info-label">路径方式</span>
      <ElRadioGroup v-model="暴露入口文件夹">
        <ElRadio :value="false">不暴露入口文件夹（入口文件夹即根目录）</ElRadio>
        <ElRadio :value="true">暴露入口文件夹（根目录下多一层入口文件夹）</ElRadio>
      </ElRadioGroup>
    </div>

    <ElAlert v-if="新密码" type="success" :closable="false" show-icon>
      <template #title>
        用户 {{ 新密码用户名 }} 的访问密码已生成，仅显示这一次，请立即复制保存
      </template>
      <div class="webdav-token-row">
        <ElInput :model-value="新密码" readonly aria-label="WebDAV 访问密码" />
        <ElButton @click="复制访问密码">
          <ElIcon><CopyDocument /></ElIcon>
          <span>复制密码</span>
        </ElButton>
      </div>
    </ElAlert>

    <ElSkeleton v-if="加载中 && !凭证列表.length" :rows="2" animated />
    <ElEmpty
      v-else-if="!凭证列表.length"
      description="暂无有效访问密码，请先生成一个"
      :image-size="50"
    />
    <div v-else class="webdav-credentials">
      <div v-for="credential in 凭证列表" :key="credential.id" class="webdav-credential-row">
        <div class="webdav-credential-copy">
          <strong class="webdav-credential-name">{{ credential.username }}</strong>
          <span class="webdav-muted">
            入口：{{ credential.root_folder_path || credential.root_folder_name || '未绑定' }} ·
            路径方式：{{ 路径方式文案(credential.root_folder_exposed) }}
          </span>
          <span class="webdav-muted webdav-credential-address">
            地址：{{ 构建凭证地址(credential) }}
          </span>
          <span class="webdav-muted">
            创建于 {{ formatDateTime(credential.created_at) }} · 最近使用
            {{ formatDateTime(credential.last_used_at) }}
          </span>
        </div>
        <div class="webdav-credential-actions">
          <ElButton size="small" plain @click="复制凭证地址(credential)">
            <ElIcon><CopyDocument /></ElIcon>
            <span>复制地址</span>
          </ElButton>
          <ElButton size="small" plain @click="打开编辑凭证(credential)">
            <span>编辑</span>
          </ElButton>
          <ElPopconfirm
            title="确认吊销这个 WebDAV 访问密码？使用它的客户端将无法继续同步。"
            width="260"
            @confirm="吊销凭证(credential)"
          >
            <template #reference>
              <ElButton type="danger" plain size="small" :loading="吊销中ID === credential.id">
                <ElIcon><Delete /></ElIcon>
                <span>吊销</span>
              </ElButton>
            </template>
          </ElPopconfirm>
        </div>
      </div>
    </div>

    <ElDialog
      v-model="编辑弹窗"
      title="修改 WebDAV 凭证"
      width="min(460px, calc(100vw - 24px))"
      append-to-body
    >
      <div class="webdav-edit-body">
        <div class="webdav-edit-row">
          <span class="webdav-info-label">入口文件夹</span>
          <ElButton size="small" plain @click="编辑选择文件夹 = true">
            <ElIcon><FolderOpened /></ElIcon>
            <span>{{ 编辑入口文件夹路径 ? `入口：${编辑入口文件夹路径}` : '选择入口文件夹' }}</span>
          </ElButton>
        </div>
        <div class="webdav-edit-row">
          <span class="webdav-info-label">路径方式</span>
          <ElRadioGroup v-model="编辑暴露入口" size="small">
            <ElRadio :value="false">不暴露入口文件夹（入口文件夹即根目录）</ElRadio>
            <ElRadio :value="true">暴露入口文件夹（根目录下多一层入口文件夹）</ElRadio>
          </ElRadioGroup>
        </div>
      </div>
      <template #footer>
        <ElButton size="small" @click="编辑弹窗 = false">取消</ElButton>
        <ElButton type="primary" size="small" :loading="更新中" @click="提交编辑">保存</ElButton>
      </template>
    </ElDialog>

    <FolderPickerDialog
      v-model="选择文件夹"
      :initial-folder-id="入口文件夹ID ?? props.folderId ?? null"
      title="选择 WebDAV 入口文件夹"
      @confirm="处理入口文件夹选择"
    />
    <FolderPickerDialog
      v-model="编辑选择文件夹"
      :initial-folder-id="编辑入口文件夹ID"
      title="选择 WebDAV 入口文件夹"
      @confirm="处理编辑入口文件夹选择"
    />
  </div>
</template>

<style scoped>
.webdav-settings {
  display: grid;
  gap: 14px;
}

.webdav-settings h3 {
  margin: 6px 0 0;
  font-size: 14px;
}

.webdav-info {
  display: grid;
  gap: 8px;
}

.webdav-info-row {
  display: grid;
  grid-template-columns: 76px minmax(0, 1fr) auto;
  align-items: center;
  gap: 8px;
}

.webdav-info-label {
  color: var(--el-text-color-placeholder);
  font-size: 11px;
}

.webdav-info-value {
  color: var(--el-text-color-regular);
  font-size: 11.5px;
  line-height: 1.5;
}

.webdav-create-row {
  display: grid;
  grid-template-columns: minmax(180px, 1fr) auto auto;
  gap: 8px;
}

.webdav-token-row {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 8px;
}

.webdav-credentials {
  display: grid;
  gap: 4px;
}

.webdav-credential-row {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px 0;
  border-top: 1px solid var(--el-border-color-lighter);
}

.webdav-credential-copy {
  display: grid;
  flex: 1;
  gap: 2px;
  min-width: 0;
  font-size: 11px;
}

.webdav-credential-name {
  overflow: hidden;
  color: var(--el-text-color-primary);
  font-size: 12px;
  font-weight: 500;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.webdav-muted {
  color: var(--el-text-color-secondary);
  font-size: 11.5px;
  overflow-wrap: anywhere;
}

.webdav-credential-address {
  word-break: break-all;
}

.webdav-credential-actions {
  display: flex;
  flex: none;
  flex-wrap: wrap;
  align-items: center;
  justify-content: flex-end;
  gap: 6px;
}

.webdav-mode-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.webdav-edit-body {
  display: grid;
  gap: 12px;
}

.webdav-edit-row {
  display: grid;
  gap: 6px;
}

@media (max-width: 600px) {
  .webdav-info-row {
    grid-template-columns: 1fr;
  }

  .webdav-create-row {
    grid-template-columns: 1fr;
  }

  .webdav-credential-row {
    flex-wrap: wrap;
  }

  .webdav-credential-actions {
    width: 100%;
    justify-content: flex-start;
  }
}
</style>
