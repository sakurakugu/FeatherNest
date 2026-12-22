<script setup lang="ts">
import { ref, watch } from 'vue'
import {
  ElAlert,
  ElButton,
  ElCollapse,
  ElCollapseItem,
  ElDialog,
  ElEmpty,
  ElInput,
  ElMessage,
  ElPopconfirm,
  ElSelect,
  ElOption,
  ElSkeleton,
  ElSwitch,
  ElTabPane,
  ElTabs,
} from 'element-plus'
import api, { 获取API错误消息 } from '@feathernest/api'
import type { components } from '@feathernest/api/generated/system'
import FolderPickerDialog from '../../components/文件夹选择弹窗.vue'
import WebDAV设置面板 from './WebDAV设置面板.vue'

const props = defineProps<{ folderId?: string | null }>()
type ProtocolSettings = components['schemas']['ProtocolSettingsRead']
type CredentialCreated = components['schemas']['CredentialCreated']
const 显示 = ref(false)
const 加载中 = ref(false)
const 提交中 = ref(false)
const 设置 = ref<ProtocolSettings | null>(null)
const 错误消息 = ref('')
const 存储桶名称 = ref('')
const 入口目录ID = ref<string | null>(null)
const 入口目录路径 = ref('')
const 选择目录 = ref(false)
const 凭证空间ID = ref('')
const 凭证名称 = ref('')
const 只读 = ref(false)
const 新密钥 = ref<CredentialCreated | null>(null)

async function 加载设置() {
  加载中.value = true
  错误消息.value = ''
  try {
    const { data } = await api.get<ProtocolSettings>('/files/protocols')
    设置.value = data
    if (!data.spaces.some((space) => space.id === 凭证空间ID.value)) {
      凭证空间ID.value = data.spaces[0]?.id ?? ''
    }
  } catch (error) {
    错误消息.value = 获取API错误消息(error, '加载文件协议设置失败')
  } finally {
    加载中.value = false
  }
}

watch(显示, (value) => {
  if (value) {
    void 加载设置()
  } else {
    新密钥.value = null
  }
})

async function 创建存储桶映射() {
  if (!存储桶名称.value.trim() || !入口目录ID.value) {
    ElMessage.warning('请填写存储桶名称并选择入口目录')
    return
  }
  提交中.value = true
  try {
    const { data } = await api.post<string>('/files/protocols/spaces', {
      name: 存储桶名称.value.trim(),
      root_folder_id: 入口目录ID.value,
    })
    凭证空间ID.value = data
    存储桶名称.value = ''
    await 加载设置()
    ElMessage.success('存储桶映射已创建')
  } catch (error) {
    ElMessage.error(获取API错误消息(error, '创建存储桶映射失败'))
  } finally {
    提交中.value = false
  }
}

async function 生成访问密钥() {
  if (!凭证空间ID.value || !凭证名称.value.trim()) {
    ElMessage.warning('请选择存储桶并填写密钥名称')
    return
  }
  提交中.value = true
  try {
    const { data } = await api.post<CredentialCreated>('/files/protocols/credentials', {
      space_id: 凭证空间ID.value,
      name: 凭证名称.value.trim(),
      read_only: 只读.value,
    })
    新密钥.value = data
    凭证名称.value = ''
    await 加载设置()
  } catch (error) {
    ElMessage.error(获取API错误消息(error, '生成访问密钥失败'))
  } finally {
    提交中.value = false
  }
}

async function 删除配置(kind: 'spaces' | 'credentials', id: string) {
  提交中.value = true
  try {
    await api.delete(`/files/protocols/${kind}/${id}`)
    if (kind === 'credentials' && 新密钥.value?.credential.id === id) 新密钥.value = null
    if (kind === 'spaces') 新密钥.value = null
    await 加载设置()
    ElMessage.success(kind === 'spaces' ? '存储桶映射已移除' : '访问密钥已吊销')
  } catch (error) {
    ElMessage.error(获取API错误消息(error, '操作失败'))
  } finally {
    提交中.value = false
  }
}

async function 复制(value: string) {
  try {
    await navigator.clipboard.writeText(value)
    ElMessage.success('已复制')
  } catch {
    ElMessage.warning('复制失败，请手动复制')
  }
}

function 选定目录(value: { folderId: string | null; path: string }) {
  if (!value.folderId) {
    ElMessage.warning('请选择具体文件夹作为入口')
    return
  }
  入口目录ID.value = value.folderId
  入口目录路径.value = value.path
  选择目录.value = false
}
</script>

<template>
  <ElButton @click="显示 = true">协议访问</ElButton>
  <ElDialog
    v-model="显示"
    title="文件协议访问"
    width="min(760px, calc(100vw - 24px))"
    append-to-body
    destroy-on-close
  >
    <ElTabs class="protocol-tabs">
      <ElTabPane label="WebDAV 同步" name="webdav">
        <div class="protocol-pane">
          <WebDAV设置面板 :folder-id="props.folderId" />
        </div>
      </ElTabPane>
      <ElTabPane label="S3 连接" name="s3">
        <div class="protocol-pane">
          <div class="protocol-settings">
            <ElAlert v-if="错误消息" :title="错误消息" type="error" :closable="false" />
            <ElSkeleton v-if="加载中 && !设置" :rows="5" animated />
            <template v-if="设置">
              <h3>S3 连接</h3>
              <div class="protocol-field">
                <span>Endpoint</span>
                <ElInput :model-value="设置.endpoint" readonly aria-label="S3 Endpoint" />
                <ElButton @click="复制(设置.endpoint)">复制</ElButton>
              </div>
              <p class="protocol-muted">
                区域 {{ 设置.region }}，支持 Signature V4、path-style 与虚拟主机式 Bucket 寻址。
                R2 兼容客户端可按自定义 S3 服务连接。
              </p>
              <ElAlert
                title="对象键按原始 Key 精确保存，目录树可直接访问，冲突键使用扁平投影。删除进入文件回收站，七天未完成的分片上传会自动清理。"
                type="info"
                :closable="false"
              />

              <h3>存储桶映射</h3>
              <div class="protocol-row">
                <ElInput
                  v-model="存储桶名称"
                  placeholder="存储桶名称，例如 personal-files"
                  maxlength="63"
                  aria-label="存储桶名称"
                />
                <ElButton @click="选择目录 = true">选择入口目录</ElButton>
                <ElButton type="primary" :loading="提交中" @click="创建存储桶映射"
                  >创建映射</ElButton
                >
              </div>
              <p v-if="入口目录路径" class="protocol-muted">{{ 入口目录路径 }}</p>
              <ElEmpty
                v-if="!设置.spaces.length"
                description="创建存储桶映射后即可生成访问密钥"
                :image-size="50"
              />
              <section v-for="space in 设置.spaces" :key="space.id" class="protocol-space">
                <div class="protocol-row protocol-heading">
                  <div>
                    <strong>{{ space.name }}</strong>
                    <p class="protocol-muted">
                      {{ space.root_folder_path }}{{ space.available ? '' : '（不可用）' }}
                    </p>
                  </div>
                  <ElPopconfirm
                    title="移除该映射并使其全部访问密钥失效？存在对象历史版本时需要先清理版本，目录中的文件会保留。"
                    @confirm="删除配置('spaces', space.id)"
                  >
                    <template #reference
                      ><ElButton size="small" type="danger" plain :disabled="提交中"
                        >移除映射</ElButton
                      ></template
                    >
                  </ElPopconfirm>
                </div>
                <div
                  v-for="credential in space.credentials"
                  :key="credential.id"
                  class="protocol-row protocol-credential"
                >
                  <div>
                    <span
                      >{{ credential.name }} · {{ credential.read_only ? '只读' : '读写' }}</span
                    >
                    <code>{{ credential.access_key_id }}</code>
                  </div>
                  <ElPopconfirm
                    title="吊销此密钥？使用它的客户端将立即失去访问权限。"
                    @confirm="删除配置('credentials', credential.id)"
                  >
                    <template #reference
                      ><ElButton size="small" :disabled="提交中">吊销</ElButton></template
                    >
                  </ElPopconfirm>
                </div>
              </section>

              <template v-if="设置.spaces.length">
                <h3>生成访问密钥</h3>
                <div class="protocol-row">
                  <ElSelect
                    v-model="凭证空间ID"
                    placeholder="选择存储桶"
                    aria-label="密钥绑定的存储桶"
                  >
                    <ElOption
                      v-for="space in 设置.spaces"
                      :key="space.id"
                      :label="space.name"
                      :value="space.id"
                      :disabled="!space.available"
                    />
                  </ElSelect>
                  <ElInput
                    v-model="凭证名称"
                    placeholder="密钥名称，例如 桌面备份"
                    maxlength="100"
                    aria-label="密钥名称"
                  />
                  <ElSwitch v-model="只读" active-text="只读" />
                  <ElButton :loading="提交中" type="primary" @click="生成访问密钥"
                    >生成密钥</ElButton
                  >
                </div>
              </template>
              <ElAlert
                v-if="新密钥"
                type="success"
                :closable="false"
                title="Secret Access Key 仅在本次显示，请立即保存。"
              >
                <div class="protocol-field">
                  <span>Access Key ID</span>
                  <ElInput
                    :model-value="新密钥.credential.access_key_id"
                    readonly
                    aria-label="Access Key ID"
                  />
                  <ElButton size="small" @click="复制(新密钥.credential.access_key_id)"
                    >复制</ElButton
                  >
                </div>
                <div class="protocol-field">
                  <span>Secret Access Key</span>
                  <ElInput
                    :model-value="新密钥.secret_access_key"
                    type="password"
                    show-password
                    readonly
                    aria-label="Secret Access Key"
                  />
                  <ElButton size="small" @click="复制(新密钥.secret_access_key)">复制</ElButton>
                </div>
              </ElAlert>
              <ElCollapse>
                <ElCollapseItem title="已实现的 S3 能力" name="supported">
                  <ul>
                    <li v-for="item in 设置.supported" :key="item">{{ item }}</li>
                  </ul>
                </ElCollapseItem>
                <ElCollapseItem v-if="设置.pending.length" title="尚未实现的 S3 能力" name="pending">
                  <ul>
                    <li v-for="item in 设置.pending" :key="item">{{ item }}</li>
                  </ul>
                </ElCollapseItem>
              </ElCollapse>
            </template>
          </div>
        </div>
      </ElTabPane>
    </ElTabs>
  </ElDialog>
  <FolderPickerDialog
    v-model="选择目录"
    :initial-folder-id="入口目录ID ?? props.folderId ?? null"
    title="选择 S3 存储桶入口目录"
    @confirm="选定目录"
  />
</template>

<style scoped>
.protocol-tabs :deep(.el-tabs__header) {
  margin: 0;
}

.protocol-pane {
  max-height: min(70vh, 620px);
  overflow-y: auto;
  padding: 14px 2px 2px;
}

.protocol-settings {
  display: grid;
  gap: 14px;
}
.protocol-settings h3 {
  margin: 6px 0 0;
  font-size: 14px;
}
.protocol-row {
  display: flex;
  align-items: center;
  gap: 10px;
}
.protocol-row > .el-input,
.protocol-row > .el-select {
  flex: 1;
  min-width: 0;
}
.protocol-heading {
  justify-content: space-between;
}
.protocol-field {
  display: grid;
  grid-template-columns: 125px minmax(0, 1fr) auto;
  align-items: center;
  gap: 8px;
  margin-top: 8px;
}
.protocol-muted {
  margin: 5px 0 0;
  color: var(--el-text-color-secondary);
  font-size: 12px;
  overflow-wrap: anywhere;
}
.protocol-space {
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 6px;
  padding: 12px;
}
.protocol-credential {
  justify-content: space-between;
  border-top: 1px solid var(--el-border-color-lighter);
  margin-top: 10px;
  padding-top: 10px;
}
.protocol-credential code {
  display: block;
  margin-top: 4px;
  overflow-wrap: anywhere;
}
@media (max-width: 600px) {
  .protocol-row {
    flex-wrap: wrap;
  }
  .protocol-row > .el-input,
  .protocol-row > .el-select {
    flex-basis: 100%;
  }
  .protocol-field {
    grid-template-columns: minmax(0, 1fr) auto;
  }
  .protocol-field > span {
    grid-column: 1 / -1;
  }
}
</style>
