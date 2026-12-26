<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import {
  ElAlert,
  ElButton,
  ElEmpty,
  ElInput,
  ElMessage,
  ElOption,
  ElPopconfirm,
  ElSelect,
  ElSkeleton,
  ElSwitch,
  ElTag,
} from 'element-plus'
import api, { 获取API错误消息, 解析当前API基地址 } from '@feathernest/api'
import FolderPickerDialog from '../../components/文件夹选择弹窗.vue'

interface Repository {
  id: string
  name: string
  root_folder_id: string | null
  path: string | null
  url: string
  enabled: boolean
  head: string | null
  pending: number
  tokens: { id: string; label: string; read_only: boolean }[]
}
interface Commit {
  oid: string
  date: string
  author: string
  message: string
}

const props = defineProps<{ folderId?: string | null }>()
const prefix = '/files/protocols/git'
const 仓库列表 = ref<Repository[]>([])
const 当前ID = ref('')
const 当前 = computed(() => 仓库列表.value.find((repo) => repo.id === 当前ID.value))
const 地址 = computed(() => {
  const url = new URL(解析当前API基地址() || '/', window.location.href)
  if (['api.sakurakugu.com', 'api.sakurakugu.top'].includes(url.hostname))
    url.hostname = 'www.sakurakugu.com'
  return url.origin + 当前.value?.url
})
const 忙碌 = ref(false)
const 错误 = ref('')
const 选择目录 = ref(false)
const 目录 = ref<{ folderId: string; path: string }>()
const 名称 = ref('')
const 用户名 = ref('')
const 只读 = ref(false)
const 新令牌 = ref<{ username: string; token: string }>()
const 历史 = ref<Commit[] | null>(null)
interface Change {
  name: string
  status: string
  version: string
}
const 展开 = ref('')
const 变更 = ref<Change[]>([])
const 差异 = ref<{ file: string; text: string }>()
function 查看改动(repo: Repository, item: Commit) {
  if (展开.value === item.oid) {
    展开.value = ''
    return
  }
  void 执行(async () => {
    差异.value = undefined
    变更.value = (
      await api.post<Change[]>(`${prefix}/${repo.id}/changes`, { commit: item.oid })
    ).data
    展开.value = item.oid
  })
}
function 查看文件(repo: Repository, file: string) {
  if (差异.value?.file === file) {
    差异.value = undefined
    return
  }
  void 执行(async () => {
    const { data } = await api.post<string>(`${prefix}/${repo.id}/changes`, {
      commit: 展开.value,
      file,
    })
    差异.value = { file, text: data }
  })
}

async function 刷新() {
  仓库列表.value = (await api.get<Repository[]>(prefix)).data
  if (!当前.value)
    当前ID.value =
      仓库列表.value.find((r) => r.root_folder_id === props.folderId)?.id ??
      仓库列表.value[0]?.id ??
      ''
}
async function 执行(action: () => Promise<void>) {
  忙碌.value = true
  错误.value = ''
  try {
    await action()
  } catch (error) {
    错误.value = 获取API错误消息(error, 'Git 操作失败，请稍后重试')
  } finally {
    忙碌.value = false
  }
}
onMounted(() => 执行(刷新))

function 切换() {
  用户名.value = ''
  新令牌.value = undefined
  历史.value = null
  展开.value = ''
  差异.value = undefined
  变更.value = []
  错误.value = ''
}
function 选定(value: { folderId: string | null; path: string }) {
  if (!value.folderId) return ElMessage.warning('请选择具体文件夹')
  目录.value = { folderId: value.folderId, path: value.path }
  选择目录.value = false
}
function 创建() {
  if (!目录.value) return ElMessage.warning('请选择文件夹')
  if (!/^[A-Za-z0-9][A-Za-z0-9_-]{0,62}$/.test(名称.value)) {
    ElMessage.warning('仓库名须以英文字母或数字开头，可含短横线和下划线，最多 63 个字符')
    return
  }
  void 执行(async () => {
    const { data } = await api.post<string>(
      prefix,
      { name: 名称.value, root_folder_id: 目录.value?.folderId },
      { timeout: 180000 },
    )
    切换()
    当前ID.value = data
    名称.value = ''
    目录.value = undefined
    await 刷新()
    ElMessage.success('已启用 Git 版本管理')
  })
}
function 切换状态(repo: Repository) {
  void 执行(async () => {
    await api.put(`${prefix}/${repo.id}/enabled?enabled=${!repo.enabled}`)
    切换()
    await 刷新()
  })
}
function 发放(repo: Repository) {
  const username = 用户名.value.trim()
  if (!username) return ElMessage.warning('请输入 Git 用户名')
  if (username.includes(':')) return ElMessage.warning('用户名不能包含冒号')
  void 执行(async () => {
    const { data } = await api.post<string>(`${prefix}/${repo.id}/tokens`, {
      label: username,
      read_only: 只读.value,
    })
    新令牌.value = { username, token: data }
    用户名.value = ''
    await 刷新()
  })
}
function 吊销(repo: Repository, id: string) {
  void 执行(async () => {
    await api.delete(`${prefix}/${repo.id}/tokens/${id}`)
    新令牌.value = undefined
    await 刷新()
  })
}
async function 查看(repo: Repository) {
  展开.value = ''
  历史.value = (await api.get<Commit[]>(`${prefix}/${repo.id}/history`, { timeout: 180000 })).data
  await 刷新()
}
function 恢复(repo: Repository, commit: string, file?: string) {
  void 执行(async () => {
    await api.post(
      `${prefix}/${repo.id}/restore`,
      { commit, file, head: 历史.value?.[0]?.oid },
      { timeout: 180000 },
    )
    ElMessage.success(file ? '文件已恢复，其他笔记保持不变' : '目录已恢复，原有提交仍保留')
    await 查看(repo)
  })
}
function 导出(repo: Repository) {
  void 执行(async () => {
    const { data } = await api.get<Blob>(`${prefix}/${repo.id}/bundle`, {
      responseType: 'blob',
      timeout: 180000,
    })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(data)
    a.download = repo.name + '.bundle'
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 60000)
  })
}
async function 复制(value: string) {
  try {
    await navigator.clipboard.writeText(value)
    ElMessage.success('已复制')
  } catch {
    ElMessage.warning('复制失败，请手动复制')
  }
}
</script>

<template>
  <div class="git-panel">
    <ElAlert v-if="错误" type="error" :title="错误" :closable="false" />
    <h3>为文件夹启用 Git</h3>
    <div class="row">
      <ElInput
        v-model.trim="名称"
        :disabled="忙碌"
        placeholder="仓库名称，例如 MyNotes"
        maxlength="63"
        aria-label="仓库名称"
      />
      <ElButton :disabled="忙碌" @click="选择目录 = true">{{
        目录 ? '更换文件夹' : '选择文件夹'
      }}</ElButton>
      <ElButton type="primary" :loading="忙碌" @click="创建">启用 Git</ElButton>
    </div>
    <p v-if="目录">{{ 目录.path }}</p>
    <p>
      仓库名保留大小写，重名检查不区分大小写。已有文件会生成首次备份。网页、WebDAV 和 S3
      的修改自动提交到 main，推送到 main 也会更新目录。单文件上限 100 MiB，不跟踪空目录。
    </p>
    <ElSkeleton v-if="忙碌 && !当前" :rows="3" animated />
    <ElEmpty v-else-if="!当前" description="暂无 Git 仓库" :image-size="52" />
    <template v-else>
      <div class="row section">
        <ElSelect v-model="当前ID" :disabled="忙碌" aria-label="仓库" @change="切换">
          <ElOption
            v-for="r in 仓库列表"
            :key="r.id"
            :value="r.id"
            :label="r.name + (r.enabled ? '' : '（已停用）')"
          />
        </ElSelect>
        <ElTag :type="当前.enabled ? 'success' : 'info'">{{
          当前.enabled ? '已启用' : '已停用'
        }}</ElTag>
        <ElPopconfirm
          v-if="当前.enabled"
          title="停用会吊销全部令牌并停止记录变更，保留已有文件和历史。继续？"
          width="260"
          @confirm="切换状态(当前!)"
        >
          <template #reference
            ><ElButton :disabled="忙碌" text type="danger">停用</ElButton></template
          >
        </ElPopconfirm>
        <ElButton v-else :disabled="忙碌 || !当前.path" @click="切换状态(当前)">重新启用</ElButton>
      </div>
      <p>
        {{ 当前.path ?? '原文件夹已删除' }} ·
        {{
          当前.pending ? 当前.pending + ' 条变更等待归档' : (当前.head?.slice(0, 10) ?? '暂无提交')
        }}
      </p>
      <template v-if="当前.enabled">
        <div class="row">
          <ElInput :model-value="地址" readonly aria-label="Git 仓库地址" />
          <ElButton @click="复制(地址)">复制地址</ElButton>
        </div>
        <p>
          在 Multi Backup 中选择「其他 Git」，用户名填下方的令牌名称，密码填对应令牌，分支填
          <b>main</b>。需要双向同步时将它设为主同步端。
        </p>
        <h3>访问令牌</h3>
        <p>令牌名称就是 Git 用户名。同一仓库内不能重名，登录时不区分大小写。</p>
        <div class="row">
          <ElInput
            v-model="用户名"
            :disabled="忙碌"
            placeholder="Git 用户名，例如 Obsidian"
            maxlength="100"
            aria-label="Git 用户名（令牌名称）"
          />
          <ElSwitch v-model="只读" active-text="只读" />
          <ElButton :disabled="忙碌 || !用户名.trim()" @click="发放(当前)">生成令牌</ElButton>
        </div>
        <ElAlert
          v-if="新令牌"
          :title="`用户名为 ${新令牌.username}，令牌仅显示一次，请立即保存`"
          type="warning"
          @close="新令牌 = undefined"
        >
          <div class="row">
            <ElInput
              :model-value="新令牌.token"
              type="password"
              show-password
              readonly
              aria-label="Git 访问令牌"
            />
            <ElButton @click="复制(新令牌.token)">复制令牌</ElButton>
          </div>
        </ElAlert>
        <div v-for="t in 当前.tokens" :key="t.id" class="row">
          <span class="grow">{{ t.label }}</span>
          <ElButton text @click="复制(t.label)">复制用户名</ElButton>
          <ElTag type="info">{{ t.read_only ? '只读' : '读写' }}</ElTag>
          <ElPopconfirm title="吊销后该设备将无法访问，继续？" @confirm="吊销(当前!, t.id)">
            <template #reference
              ><ElButton type="danger" text :disabled="忙碌">吊销</ElButton></template
            >
          </ElPopconfirm>
        </div>
      </template>
      <div class="row section">
        <h3 class="grow">main 提交历史</h3>
        <ElButton :disabled="忙碌" @click="执行(() => 查看(当前!))">{{
          历史 ? '刷新' : '查看历史'
        }}</ElButton>
        <ElButton :disabled="忙碌 || (!当前.head && !当前.pending)" @click="导出(当前)"
          >导出完整仓库</ElButton
        >
      </div>
      <p v-if="历史">
        {{ 历史.length ? '显示主分支最近 50 条提交，恢复会新建一次提交。' : '还没有提交。' }}
      </p>
      <div v-for="(item, i) in 历史" :key="item.oid" class="row">
        <div class="grow">
          <div>{{ item.message }}</div>
          <p>
            {{ item.oid.slice(0, 8) }} · {{ item.author }} ·
            {{ new Date(item.date).toLocaleString() }}
          </p>
        </div>
        <ElButton :disabled="忙碌" text @click="查看改动(当前, item)">{{
          展开 === item.oid ? '收起' : '改动'
        }}</ElButton>
        <ElTag v-if="i === 0">当前</ElTag>
        <ElPopconfirm
          v-else-if="当前.enabled"
          title="将整个目录恢复到此版本？此后新增的文件会移入回收站。"
          width="265"
          @confirm="恢复(当前!, item.oid)"
        >
          <template #reference
            ><ElButton :disabled="忙碌" text type="primary">恢复目录</ElButton></template
          >
        </ElPopconfirm>
        <div v-if="展开 === item.oid" class="changes">
          <p v-if="!变更.length">没有文件内容变化</p>
          <div v-for="entry in 变更" :key="entry.name" class="row">
            <ElTag size="small" type="info">{{ entry.status }}</ElTag>
            <span class="grow">{{ entry.name }}</span>
            <ElButton :disabled="忙碌" text @click="查看文件(当前, entry.name)">{{
              差异?.file === entry.name ? '收起' : '差异'
            }}</ElButton>
            <ElPopconfirm
              v-if="当前.enabled && entry.version !== 历史?.[0]?.oid"
              :title="
                entry.status === '删除'
                  ? '恢复删除前的文件内容？同名文件将被覆盖。'
                  : '用这个版本覆盖当前文件？操作会生成新提交。'
              "
              width="260"
              @confirm="恢复(当前!, entry.version, entry.name)"
            >
              <template #reference
                ><ElButton :disabled="忙碌" text type="primary">恢复文件</ElButton></template
              >
            </ElPopconfirm>
            <pre v-if="差异?.file === entry.name">{{ 差异.text }}</pre>
          </div>
        </div>
      </div>
    </template>
    <FolderPickerDialog
      v-model="选择目录"
      :initial-folder-id="目录?.folderId ?? props.folderId ?? null"
      title="选择 Git 仓库文件夹"
      @confirm="选定"
    />
  </div>
</template>

<style scoped>
.changes,
pre {
  flex-basis: 100%;
  min-width: 0;
  background: var(--el-fill-color-lighter);
  padding: 10px;
  border-radius: 6px;
}
pre {
  max-height: 250px;
  overflow: auto;
  white-space: pre-wrap;
  font-size: 12px;
  margin: 0;
}
.git-panel {
  display: grid;
  gap: 12px;
  overflow-wrap: anywhere;
  font-size: 14px;
}
h3,
p {
  margin: 0;
}
h3 {
  font-size: 14px;
}
p {
  color: var(--el-text-color-secondary);
  font-size: 13px;
  line-height: 1.6;
}
.row {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}
.row :deep(.el-button + .el-button) {
  margin-left: 0;
}
.section {
  border-top: 1px solid var(--el-border-color-lighter);
  padding-top: 16px;
  margin-top: 4px;
}
.grow,
.row > .el-input,
.row > .el-select {
  flex: 1;
  min-width: 120px;
}
@media (max-width: 520px) {
  .row > .el-input {
    flex-basis: 100%;
  }
}
</style>
