<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import {
  ElButton,
  ElDatePicker,
  ElDialog,
  ElInput,
  ElInputNumber,
  ElMessage,
  ElMessageBox,
  ElSwitch,
  ElTable,
  ElTableColumn,
  ElTag,
} from 'element-plus'
import { Delete, Plus } from '@element-plus/icons-vue'
import '@feathernest/ui/styles/manager.css'
import { 获取API错误消息 } from '@feathernest/api'
import { 获取文件浏览器数据, 上传文件 } from '@feathernest/module-files'
import {
  创建打赏记录,
  删除打赏记录,
  更新打赏记录,
  更新赞赏设置,
  获取赞赏公开数据,
} from '../sponsor/api'
import type { 赞赏公开数据, 赞赏方式, 赞赏记录 } from '../sponsor/types'
import type { components } from '@feathernest/api/generated/system'

type FileTreeItem = components['schemas']['FileFolderTreeNodeRead']

const 加载中 = ref(true)
const 保存中 = ref(false)
const 设置表单 = ref({
  title: '',
  description: '',
  usage: '',
  show_sponsors_list: true,
  show_button_in_post: true,
})
const 赞赏方式列表 = ref<赞赏方式[]>([])
const 打赏列表 = ref<赞赏记录[]>([])

const 启用方式数量 = computed(() => 赞赏方式列表.value.filter((method) => method.enabled).length)

function 空白赞赏方式(): 赞赏方式 {
  return { name: '', icon: '', qr_code: '', link: '', description: '', enabled: true }
}

function 复制赞赏方式(method: 赞赏方式): 赞赏方式 {
  return {
    name: method.name,
    icon: method.icon,
    qr_code: method.qr_code,
    link: method.link,
    description: method.description,
    enabled: method.enabled,
  }
}

function 应用公开数据(data: 赞赏公开数据) {
  设置表单.value = {
    title: data.title,
    description: data.description,
    usage: data.usage,
    show_sponsors_list: data.show_sponsors_list,
    show_button_in_post: data.show_button_in_post,
  }
  赞赏方式列表.value = data.methods.map(复制赞赏方式)
  打赏列表.value = data.sponsors
}

async function 加载数据() {
  加载中.value = true
  try {
    const data = await 获取赞赏公开数据()
    应用公开数据(data)
    console.info('[赞赏管理] 数据已加载', {
      方式数量: data.methods.length,
      打赏数量: data.sponsors.length,
    })
  } catch (error) {
    ElMessage.error(获取API错误消息(error, '加载赞赏数据失败'))
  } finally {
    加载中.value = false
  }
}

function 添加赞赏方式() {
  赞赏方式列表.value.push(空白赞赏方式())
}

function 移除赞赏方式(index: number) {
  赞赏方式列表.value.splice(index, 1)
}

async function 保存设置() {
  if (保存中.value) return
  if (赞赏方式列表.value.some((method) => !method.name.trim())) {
    ElMessage.warning('请填写每个赞赏方式的名称')
    return
  }
  保存中.value = true
  try {
    await 更新赞赏设置({
      ...设置表单.value,
      methods: 赞赏方式列表.value.map(复制赞赏方式),
      updated_at: null,
    })
    ElMessage.success('赞赏设置已保存')
    await 加载数据()
  } catch (error) {
    ElMessage.error(获取API错误消息(error, '保存赞赏设置失败'))
  } finally {
    保存中.value = false
  }
}

// ---------------------------------------------------------------------------
// 二维码图片上传：复用文件管理中的「其他图片」分类，上传后自动填入公开地址。
// ---------------------------------------------------------------------------
const 二维码输入框 = ref<globalThis.HTMLInputElement | null>(null)
const 上传目标索引 = ref<number | null>(null)

function 查找系统文件夹(nodes: FileTreeItem[], systemKey: string): FileTreeItem | null {
  for (const node of nodes) {
    if (node.system_key === systemKey) return node
    const child = 查找系统文件夹(node.children, systemKey)
    if (child) return child
  }
  return null
}

function 触发二维码上传(index: number) {
  上传目标索引.value = index
  二维码输入框.value?.click()
}

async function 处理二维码文件(event: Event) {
  const input = event.target as globalThis.HTMLInputElement
  const file = input.files?.[0]
  const index = 上传目标索引.value
  input.value = ''
  if (!file || index === null || !赞赏方式列表.value[index]) return
  try {
    const explorer = await 获取文件浏览器数据()
    const folder = 查找系统文件夹(explorer.tree, 'other_images')
    if (!folder) {
      throw new Error('未找到「其他图片」分类文件夹')
    }
    const uploaded = await 上传文件(file, folder.id)
    赞赏方式列表.value[index].qr_code = uploaded.url
    ElMessage.success('二维码已上传到「其他图片」并填入地址')
  } catch (error) {
    ElMessage.error(获取API错误消息(error, '上传二维码失败'))
  }
}

// ---------------------------------------------------------------------------
// 打赏记录管理
// ---------------------------------------------------------------------------
const 记录对话框可见 = ref(false)
const 正在编辑记录 = ref<赞赏记录 | null>(null)
const 记录表单 = ref({
  name: '',
  amount: '',
  sponsored_at: null as string | null,
  sort_order: 0,
})
const 记录保存中 = ref(false)

function 打开新增记录() {
  正在编辑记录.value = null
  记录表单.value = { name: '', amount: '', sponsored_at: null, sort_order: 0 }
  记录对话框可见.value = true
}

function 打开编辑记录(record: 赞赏记录) {
  正在编辑记录.value = record
  记录表单.value = {
    name: record.name,
    amount: record.amount ?? '',
    sponsored_at: record.sponsored_at,
    sort_order: record.sort_order,
  }
  记录对话框可见.value = true
}

async function 提交记录() {
  if (记录保存中.value) return
  const name = 记录表单.value.name.trim()
  if (!name) {
    ElMessage.warning('请填写打赏人名称')
    return
  }
  记录保存中.value = true
  const payload = {
    name,
    amount: 记录表单.value.amount.trim() || null,
    sponsored_at: 记录表单.value.sponsored_at,
    sort_order: 记录表单.value.sort_order,
  }
  try {
    if (正在编辑记录.value) {
      await 更新打赏记录(正在编辑记录.value.id, payload)
      ElMessage.success('打赏记录已更新')
    } else {
      await 创建打赏记录(payload)
      ElMessage.success('打赏记录已添加')
    }
    记录对话框可见.value = false
    await 加载数据()
  } catch (error) {
    ElMessage.error(获取API错误消息(error, '保存打赏记录失败'))
  } finally {
    记录保存中.value = false
  }
}

async function 确认删除记录(record: 赞赏记录) {
  try {
    await ElMessageBox.confirm(
      `确定删除「${record.name}」的打赏记录？此操作不可恢复。`,
      '删除打赏记录',
      { confirmButtonText: '删除', cancelButtonText: '取消', type: 'warning' },
    )
  } catch {
    return
  }
  try {
    await 删除打赏记录(record.id)
    ElMessage.success('打赏记录已删除')
    await 加载数据()
  } catch (error) {
    ElMessage.error(获取API错误消息(error, '删除打赏记录失败'))
  }
}

onMounted(() => {
  void 加载数据()
})
</script>

<template>
  <div class="manager-page sponsor-manage-page">
    <header class="manager-head">
      <div>
        <h1>赞赏管理</h1>
        <p>
          共 {{ 赞赏方式列表.length }} 种赞赏方式（已启用 {{ 启用方式数量 }} 种）、{{ 打赏列表.length }}
          条打赏记录
        </p>
      </div>
    </header>

    <section class="sponsor-card">
      <div class="sponsor-card__header">
        <div>
          <h2>赞赏页面设置</h2>
          <p>修改后立即在博客「赞助支持」页面生效，无需再改代码配置。</p>
        </div>
        <ElButton type="primary" :loading="保存中" :disabled="加载中" @click="保存设置">
          保存赞赏设置
        </ElButton>
      </div>

      <div class="sponsor-form">
        <label class="sponsor-field">
          <span>标题</span>
          <ElInput v-model="设置表单.title" placeholder="留空显示默认标题：赞助支持" />
        </label>
        <label class="sponsor-field sponsor-field--wide">
          <span>描述</span>
          <ElInput
            v-model="设置表单.description"
            type="textarea"
            :rows="2"
            placeholder="留空显示默认描述"
          />
        </label>
        <label class="sponsor-field sponsor-field--wide">
          <span>用途说明</span>
          <ElInput
            v-model="设置表单.usage"
            type="textarea"
            :rows="2"
            placeholder="例如：您的赞助将用于服务器维护、内容创作和功能开发"
          />
        </label>
        <div class="sponsor-switches">
          <label class="sponsor-switch">
            <ElSwitch v-model="设置表单.show_sponsors_list" />
            <span>显示赞助者列表</span>
          </label>
          <label class="sponsor-switch">
            <ElSwitch v-model="设置表单.show_button_in_post" />
            <span>文章页显示赞赏按钮</span>
          </label>
        </div>
      </div>
    </section>

    <section class="sponsor-card">
      <div class="sponsor-card__header">
        <div>
          <h2>赞赏方式</h2>
          <p>可自由增删支付宝、微信等赞赏方式，并填写二维码图片或外部链接。</p>
        </div>
        <ElButton :icon="Plus" @click="添加赞赏方式">新增赞赏方式</ElButton>
      </div>

      <div v-if="赞赏方式列表.length === 0" class="sponsor-empty">
        还没有赞赏方式，点击右上角「新增赞赏方式」开始添加。
      </div>

      <div v-else class="sponsor-method-list">
        <div
          v-for="(method, index) in 赞赏方式列表"
          :key="index"
          class="sponsor-method"
          :class="{ 'is-disabled': !method.enabled }"
        >
          <div class="sponsor-method__header">
            <strong>方式 {{ index + 1 }}</strong>
            <div class="sponsor-method__actions">
              <label class="sponsor-switch">
                <ElSwitch v-model="method.enabled" />
                <span>启用</span>
              </label>
              <ElButton :icon="Delete" text type="danger" @click="移除赞赏方式(index)">删除</ElButton>
            </div>
          </div>

          <div class="sponsor-method__grid">
            <label class="sponsor-field">
              <span>名称</span>
              <ElInput v-model="method.name" placeholder="例如：支付宝" />
            </label>
            <label class="sponsor-field">
              <span>图标（Iconify 名称）</span>
              <ElInput v-model="method.icon" placeholder="例如：fa6-brands:alipay" />
            </label>
            <label class="sponsor-field sponsor-field--wide">
              <span>说明</span>
              <ElInput v-model="method.description" placeholder="例如：使用 支付宝 扫码赞助" />
            </label>
            <label class="sponsor-field sponsor-field--wide">
              <span>二维码地址</span>
              <div class="sponsor-url-row">
                <ElInput v-model="method.qr_code" placeholder="可上传二维码图片，或直接填图片地址" />
                <ElButton @click="触发二维码上传(index)">上传到「其他图片」</ElButton>
              </div>
            </label>
            <div v-if="method.qr_code" class="sponsor-qr-preview">
              <img :src="method.qr_code" :alt="`${method.name || '赞赏方式'}二维码预览`" />
            </div>
            <label class="sponsor-field sponsor-field--wide">
              <span>外部链接</span>
              <ElInput v-model="method.link" placeholder="无需二维码时填写，例如爱发电主页" />
            </label>
          </div>
        </div>
      </div>
      <input
        ref="二维码输入框"
        class="sponsor-file-input"
        type="file"
        accept="image/*"
        @change="处理二维码文件"
      >
    </section>

    <section class="sponsor-card">
      <div class="sponsor-card__header">
        <div>
          <h2>打赏列表</h2>
          <p>显示在博客赞赏页的赞助者列表，支持手动新增、修改和删除。</p>
        </div>
        <ElButton type="primary" :icon="Plus" @click="打开新增记录">添加打赏记录</ElButton>
      </div>

      <ElTable :data="打赏列表" row-key="id" empty-text="还没有打赏记录" style="width: 100%">
        <ElTableColumn prop="name" label="打赏人" min-width="140" />
        <ElTableColumn prop="amount" label="金额" min-width="110">
          <template #default="{ row }">
            <ElTag v-if="row.amount" type="success" effect="plain">{{ row.amount }}</ElTag>
            <span v-else>-</span>
          </template>
        </ElTableColumn>
        <ElTableColumn prop="sponsored_at" label="日期" width="130">
          <template #default="{ row }">{{ row.sponsored_at || '-' }}</template>
        </ElTableColumn>
        <ElTableColumn prop="sort_order" label="排序" width="90" />
        <ElTableColumn label="操作" width="160">
          <template #default="{ row }">
            <ElButton text type="primary" @click="打开编辑记录(row as 赞赏记录)">编辑</ElButton>
            <ElButton text type="danger" @click="确认删除记录(row as 赞赏记录)">删除</ElButton>
          </template>
        </ElTableColumn>
      </ElTable>
    </section>

    <ElDialog v-model="记录对话框可见" :title="正在编辑记录 ? '编辑打赏记录' : '添加打赏记录'" width="460px">
      <div class="sponsor-dialog-form">
        <label class="sponsor-field">
          <span>打赏人名称</span>
          <ElInput v-model="记录表单.name" maxlength="100" placeholder="例如：热心读者" />
        </label>
        <label class="sponsor-field">
          <span>金额</span>
          <ElInput v-model="记录表单.amount" maxlength="50" placeholder="例如：¥50（可留空）" />
        </label>
        <label class="sponsor-field">
          <span>打赏日期</span>
          <ElDatePicker
            v-model="记录表单.sponsored_at"
            type="date"
            value-format="YYYY-MM-DD"
            placeholder="选择日期（可留空）"
            style="width: 100%"
          />
        </label>
        <label class="sponsor-field">
          <span>排序值（越小越靠前）</span>
          <ElInputNumber v-model="记录表单.sort_order" :step="1" style="width: 100%" />
        </label>
      </div>
      <template #footer>
        <ElButton @click="记录对话框可见 = false">取消</ElButton>
        <ElButton type="primary" :loading="记录保存中" @click="提交记录">保存</ElButton>
      </template>
    </ElDialog>
  </div>
</template>

<style scoped>
.sponsor-manage-page {
  display: flex;
  flex-direction: column;
  gap: 18px;
  height: 100%;
  overflow-y: auto;
  padding-bottom: 24px;
  scrollbar-gutter: stable;
}

.sponsor-card {
  padding: 20px;
  border: 1px solid var(--manager-line);
  border-radius: 14px;
  background: var(--manager-bg);
}

.sponsor-card__header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 16px;
}

.sponsor-card__header h2 {
  margin: 0 0 4px;
  font-size: 15px;
}

.sponsor-card__header p {
  margin: 0;
  color: var(--manager-muted);
  font-size: 12px;
  line-height: 1.6;
}

.sponsor-form,
.sponsor-method__grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px 16px;
}

.sponsor-field {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
  color: var(--manager-ink-2);
  font-size: 12px;
}

.sponsor-field--wide {
  grid-column: 1 / -1;
}

.sponsor-switches {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 20px;
  grid-column: 1 / -1;
}

.sponsor-switch {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  color: var(--manager-ink-2);
  font-size: 12px;
}

.sponsor-url-row {
  display: flex;
  align-items: center;
  gap: 8px;
}

.sponsor-qr-preview {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 120px;
  height: 120px;
  padding: 6px;
  border: 1px solid var(--manager-line);
  border-radius: 10px;
  background: #fff;
}

.sponsor-qr-preview img {
  max-width: 100%;
  max-height: 100%;
  object-fit: contain;
}

.sponsor-method-list {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.sponsor-method {
  padding: 14px;
  border: 1px solid var(--manager-line);
  border-radius: 12px;
}

.sponsor-method.is-disabled {
  opacity: 0.62;
}

.sponsor-method__header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 12px;
  font-size: 13px;
}

.sponsor-method__actions {
  display: flex;
  align-items: center;
  gap: 10px;
}

.sponsor-empty {
  padding: 24px;
  border: 1px dashed var(--manager-line);
  border-radius: 10px;
  color: var(--manager-muted);
  text-align: center;
  font-size: 12px;
}

.sponsor-file-input {
  display: none;
}

.sponsor-dialog-form {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

@media (max-width: 720px) {
  .sponsor-card__header {
    flex-direction: column;
  }

  .sponsor-form,
  .sponsor-method__grid {
    grid-template-columns: 1fr;
  }

  .sponsor-url-row {
    flex-direction: column;
    align-items: stretch;
  }
}
</style>