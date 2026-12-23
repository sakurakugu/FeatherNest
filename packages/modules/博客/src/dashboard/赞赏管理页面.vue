<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { Icon } from '@iconify/vue'
import {
  ElButton,
  ElDatePicker,
  ElForm,
  ElFormItem,
  ElIcon,
  ElInput,
  ElInputNumber,
  ElMessage,
  ElPopconfirm,
  ElSwitch,
} from 'element-plus'
import { ArrowDown, ArrowUp, Delete, Plus, Upload } from '@element-plus/icons-vue'
import {
  BaseDialog,
  PencilEditIcon,
  RefreshButton,
  UniversalAvatar,
  格式化相对时间,
} from '@feathernest/ui'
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
type 页签 = 'methods' | 'records' | 'settings'

const 加载中 = ref(true)
const 当前页签 = ref<页签>('methods')
const 赞赏方式列表 = ref<赞赏方式[]>([])
const 打赏列表 = ref<赞赏记录[]>([])

const 启用方式数量 = computed(() => 赞赏方式列表.value.filter((method) => method.enabled).length)
const 记录网格列 = 'minmax(180px, 1.6fr) 112px 120px 80px 104px'

/* ==========================================================================
   页面设置（标题、描述、开关）
   ========================================================================== */
const 设置表单 = ref({
  title: '',
  description: '',
  usage: '',
  show_sponsors_list: true,
  show_button_in_post: true,
})
/** 最近一次成功保存到后端的设置，修改赞赏方式时用它作为提交底座 */
const 已保存设置 = ref({ ...设置表单.value })
const 已保存快照 = ref('')
const 设置保存中 = ref(false)
const 有未保存修改 = computed(
  () => 已保存快照.value !== '' && JSON.stringify(设置表单.value) !== 已保存快照.value,
)

function 同步设置快照() {
  已保存快照.value = JSON.stringify(设置表单.value)
}

async function 保存设置() {
  if (设置保存中.value) return
  设置保存中.value = true
  try {
    await 更新赞赏设置({
      ...设置表单.value,
      methods: 赞赏方式列表.value.map(复制赞赏方式),
      updated_at: null,
    })
    ElMessage.success('赞赏设置已保存')
    console.info('[赞赏管理] 赞赏设置已保存', { 方式数量: 赞赏方式列表.value.length })
    await 加载数据()
  } catch (error) {
    ElMessage.error(获取API错误消息(error, '保存赞赏设置失败'))
  } finally {
    设置保存中.value = false
  }
}

/* ==========================================================================
   赞赏方式
   ========================================================================== */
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

/** 取名称首字作为无图时的占位标记 */
function 方式标记(name: string): string {
  return name.trim().slice(0, 1).toUpperCase() || '?'
}

const 方式保存中 = ref(false)

async function 提交方式列表(新列表: 赞赏方式[], 成功提示: string): Promise<boolean> {
  if (方式保存中.value) return false
  方式保存中.value = true
  try {
    await 更新赞赏设置({
      ...已保存设置.value,
      methods: 新列表.map(复制赞赏方式),
      updated_at: null,
    })
    赞赏方式列表.value = 新列表.map(复制赞赏方式)
    ElMessage.success(成功提示)
    console.info('[赞赏管理] 赞赏方式已更新', {
      数量: 新列表.length,
      启用: 新列表.filter((item) => item.enabled).length,
    })
    return true
  } catch (error) {
    ElMessage.error(获取API错误消息(error, '保存赞赏方式失败'))
    return false
  } finally {
    方式保存中.value = false
  }
}

function 当前方式副本(): 赞赏方式[] {
  return 赞赏方式列表.value.map(复制赞赏方式)
}

function 切换方式启用(index: number, enabled: boolean) {
  const 新列表 = 当前方式副本()
  if (!新列表[index]) return
  新列表[index].enabled = enabled
  void 提交方式列表(新列表, enabled ? '赞赏方式已启用' : '赞赏方式已停用')
}

function 移动方式(index: number, 偏移: -1 | 1) {
  const 目标 = index + 偏移
  if (目标 < 0 || 目标 >= 赞赏方式列表.value.length) return
  const 新列表 = 当前方式副本()
  ;[新列表[index], 新列表[目标]] = [新列表[目标], 新列表[index]]
  void 提交方式列表(新列表, '展示顺序已更新')
}

async function 删除方式(index: number) {
  if (!赞赏方式列表.value[index]) return
  const 新列表 = 当前方式副本()
  新列表.splice(index, 1)
  await 提交方式列表(新列表, '赞赏方式已删除')
}

// 赞赏方式编辑弹窗
const 方式对话框可见 = ref(false)
const 正在编辑方式索引 = ref<number | null>(null)
const 方式表单 = ref<赞赏方式>(空白赞赏方式())

function 打开新增方式() {
  正在编辑方式索引.value = null
  方式表单.value = 空白赞赏方式()
  方式对话框可见.value = true
}

function 打开编辑方式(index: number) {
  const method = 赞赏方式列表.value[index]
  if (!method) return
  正在编辑方式索引.value = index
  方式表单.value = 复制赞赏方式(method)
  方式对话框可见.value = true
}

async function 提交方式() {
  if (方式保存中.value) return
  const 名称 = 方式表单.value.name.trim()
  if (!名称) {
    ElMessage.warning('请填写赞赏方式名称')
    return
  }
  const 新列表 = 当前方式副本()
  const 整理后: 赞赏方式 = { ...复制赞赏方式(方式表单.value), name: 名称 }
  const 是否编辑 = 正在编辑方式索引.value !== null
  if (是否编辑) 新列表[正在编辑方式索引.value as number] = 整理后
  else 新列表.push(整理后)
  const 成功 = await 提交方式列表(新列表, 是否编辑 ? '赞赏方式已更新' : '赞赏方式已添加')
  if (成功) 方式对话框可见.value = false
}

// 二维码图片上传：复用文件管理中的「其他图片」分类，上传后自动填入公开地址。
const 二维码输入框 = ref<globalThis.HTMLInputElement | null>(null)
const 二维码上传中 = ref(false)

function 查找系统文件夹(nodes: FileTreeItem[], systemKey: string): FileTreeItem | null {
  for (const node of nodes) {
    if (node.system_key === systemKey) return node
    const child = 查找系统文件夹(node.children, systemKey)
    if (child) return child
  }
  return null
}

function 触发二维码上传() {
  if (二维码上传中.value) return
  二维码输入框.value?.click()
}

async function 处理二维码文件(event: Event) {
  const input = event.target as globalThis.HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return
  二维码上传中.value = true
  try {
    const explorer = await 获取文件浏览器数据()
    const folder = 查找系统文件夹(explorer.tree, 'other_images')
    if (!folder) {
      throw new Error('未找到「其他图片」分类文件夹')
    }
    const uploaded = await 上传文件(file, folder.id)
    方式表单.value.qr_code = uploaded.url
    ElMessage.success('二维码已上传到「其他图片」并填入地址')
  } catch (error) {
    ElMessage.error(获取API错误消息(error, '上传二维码失败'))
  } finally {
    二维码上传中.value = false
  }
}

/* ==========================================================================
   打赏记录
   ========================================================================== */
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
    console.info('[赞赏管理] 打赏记录已保存', { 记录ID: 正在编辑记录.value?.id ?? '新增' })
    记录对话框可见.value = false
    await 加载数据()
  } catch (error) {
    ElMessage.error(获取API错误消息(error, '保存打赏记录失败'))
  } finally {
    记录保存中.value = false
  }
}

async function 删除记录(record: 赞赏记录) {
  try {
    await 删除打赏记录(record.id)
    ElMessage.success('打赏记录已删除')
    await 加载数据()
  } catch (error) {
    ElMessage.error(获取API错误消息(error, '删除打赏记录失败'))
  }
}

/* ==========================================================================
   数据加载
   ========================================================================== */
function 应用公开数据(data: 赞赏公开数据) {
  设置表单.value = {
    title: data.title,
    description: data.description,
    usage: data.usage,
    show_sponsors_list: data.show_sponsors_list,
    show_button_in_post: data.show_button_in_post,
  }
  已保存设置.value = { ...设置表单.value }
  赞赏方式列表.value = data.methods.map(复制赞赏方式)
  打赏列表.value = data.sponsors
  同步设置快照()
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
      <div class="manager-head-actions">
        <RefreshButton
          :loading="加载中"
          :disabled="方式保存中 || 设置保存中 || 记录保存中"
          label="刷新"
          @click="加载数据"
        />
        <ElButton
          v-if="当前页签 === 'methods'"
          type="primary"
          class="manager-create"
          :disabled="加载中"
          @click="打开新增方式"
        >
          <ElIcon><Plus /></ElIcon>
          <span>新增赞赏方式</span>
        </ElButton>
        <ElButton
          v-else-if="当前页签 === 'records'"
          type="primary"
          class="manager-create"
          :disabled="加载中"
          @click="打开新增记录"
        >
          <ElIcon><Plus /></ElIcon>
          <span>添加打赏记录</span>
        </ElButton>
        <template v-else>
          <span v-if="!加载中" class="manager-muted">
            {{ 有未保存修改 ? '有未保存的修改' : '已保存' }}
          </span>
          <ElButton
            type="primary"
            class="manager-create"
            :loading="设置保存中"
            :disabled="加载中 || !有未保存修改"
            @click="保存设置"
          >
            保存设置
          </ElButton>
        </template>
      </div>
    </header>

    <div class="manager-tabs-row">
      <nav class="manager-tabs" aria-label="赞赏管理分类">
        <button
          type="button"
          class="manager-tab"
          :class="{ 'is-active': 当前页签 === 'methods' }"
          :aria-pressed="当前页签 === 'methods'"
          @click="当前页签 = 'methods'"
        >
          赞赏方式
          <small>{{ 赞赏方式列表.length }}</small>
        </button>
        <button
          type="button"
          class="manager-tab"
          :class="{ 'is-active': 当前页签 === 'records' }"
          :aria-pressed="当前页签 === 'records'"
          @click="当前页签 = 'records'"
        >
          打赏记录
          <small>{{ 打赏列表.length }}</small>
        </button>
        <button
          type="button"
          class="manager-tab"
          :class="{ 'is-active': 当前页签 === 'settings' }"
          :aria-pressed="当前页签 === 'settings'"
          @click="当前页签 = 'settings'"
        >
          页面设置
          <small v-if="有未保存修改">未保存</small>
        </button>
      </nav>
    </div>

    <div v-loading="加载中" class="manager-list-body sponsor-list-body">
      <!-- 赞赏方式 -->
      <template v-if="当前页签 === 'methods'">
        <div v-if="赞赏方式列表.length === 0" class="manager-empty">
          还没有赞赏方式，点击右上角「新增赞赏方式」添加支付宝、微信等收款入口
        </div>
        <div v-else class="method-grid">
          <article
            v-for="(method, index) in 赞赏方式列表"
            :key="index"
            class="method-card"
            :class="{ 'is-disabled': !method.enabled }"
          >
            <div class="method-body">
              <div class="method-qr" :class="{ 'is-empty': !method.qr_code }">
                <img
                  v-if="method.qr_code"
                  :src="method.qr_code"
                  :alt="`${method.name || '赞赏方式'}二维码预览`"
                >
                <template v-else>
                  <Icon v-if="method.icon" :icon="method.icon" class="method-qr__icon" />
                  <span v-else class="method-qr__mark">{{ 方式标记(method.name) }}</span>
                </template>
              </div>
              <div class="method-info">
                <div class="method-title">
                  <Icon
                    v-if="method.icon && method.qr_code"
                    :icon="method.icon"
                    class="method-title__icon"
                  />
                  <strong class="manager-truncate">{{ method.name || '未命名方式' }}</strong>
                </div>
                <p class="method-desc">{{ method.description || '未填写说明' }}</p>
                <span v-if="method.link" class="method-link" :title="method.link">
                  {{ method.link }}
                </span>
                <span class="manager-status method-state">
                  <i :class="method.enabled ? 'manager-dot--success' : 'manager-dot--muted'" />
                  {{ method.enabled ? '启用中' : '已停用' }}
                </span>
              </div>
            </div>
            <footer class="method-footer">
              <ElSwitch
                :model-value="method.enabled"
                :loading="方式保存中"
                :disabled="方式保存中"
                aria-label="启用该赞赏方式"
                @update:model-value="(value) => 切换方式启用(index, Boolean(value))"
              />
              <div class="manager-ops">
                <button
                  type="button"
                  title="上移"
                  aria-label="上移赞赏方式"
                  :disabled="index === 0 || 方式保存中"
                  @click="移动方式(index, -1)"
                >
                  <ElIcon><ArrowUp /></ElIcon>
                </button>
                <button
                  type="button"
                  title="下移"
                  aria-label="下移赞赏方式"
                  :disabled="index === 赞赏方式列表.length - 1 || 方式保存中"
                  @click="移动方式(index, 1)"
                >
                  <ElIcon><ArrowDown /></ElIcon>
                </button>
                <button
                  type="button"
                  title="编辑赞赏方式"
                  aria-label="编辑赞赏方式"
                  :disabled="方式保存中"
                  @click="打开编辑方式(index)"
                >
                  <ElIcon><PencilEditIcon /></ElIcon>
                </button>
                <ElPopconfirm
                  title="确定删除这个赞赏方式？"
                  width="220"
                  @confirm="删除方式(index)"
                >
                  <template #reference>
                    <button
                      type="button"
                      class="manager-delete"
                      title="删除赞赏方式"
                      aria-label="删除赞赏方式"
                      :disabled="方式保存中"
                    >
                      <ElIcon><Delete /></ElIcon>
                    </button>
                  </template>
                </ElPopconfirm>
              </div>
            </footer>
          </article>
        </div>
      </template>

      <!-- 打赏记录 -->
      <template v-else-if="当前页签 === 'records'">
        <div v-if="打赏列表.length === 0" class="manager-empty">
          还没有打赏记录，点击右上角「添加打赏记录」录入第一位赞助者
        </div>
        <div
          v-else
          class="manager-table"
          role="table"
          aria-label="打赏记录"
          :style="{ minWidth: '620px', '--manager-grid-columns': 记录网格列 }"
        >
          <div class="manager-row manager-row-head" role="row">
            <div role="columnheader">打赏人</div>
            <div role="columnheader">金额</div>
            <div role="columnheader">日期</div>
            <div role="columnheader">排序</div>
            <div class="manager-column-actions manager-fixed-actions" role="columnheader">
              <span>操作</span>
            </div>
          </div>
          <div v-for="record in 打赏列表" :key="record.id" class="manager-row" role="row">
            <div class="manager-cell record-person" role="cell">
              <UniversalAvatar
                :text="record.name"
                :size="28"
                :alt="`${record.name} 的头像`"
                background="var(--manager-hover)"
                color="var(--manager-ink-2)"
                :font-size="11"
                :font-weight="600"
              />
              <div class="record-person__copy">
                <strong class="manager-truncate">{{ record.name }}</strong>
                <span class="manager-muted">{{ 格式化相对时间(record.created_at) }}添加</span>
              </div>
            </div>
            <div class="manager-cell" role="cell">
              <span v-if="record.amount" class="soft-tag is-success">{{ record.amount }}</span>
              <span v-else class="manager-muted">—</span>
            </div>
            <div class="manager-cell manager-date" role="cell">
              {{ record.sponsored_at || '—' }}
            </div>
            <div class="manager-cell manager-muted" role="cell">{{ record.sort_order }}</div>
            <div class="manager-cell manager-fixed-actions" role="cell">
              <div class="manager-ops">
                <button
                  type="button"
                  title="编辑打赏记录"
                  aria-label="编辑打赏记录"
                  @click="打开编辑记录(record)"
                >
                  <ElIcon><PencilEditIcon /></ElIcon>
                </button>
                <ElPopconfirm
                  title="确定删除这条打赏记录？"
                  width="230"
                  @confirm="删除记录(record)"
                >
                  <template #reference>
                    <button
                      type="button"
                      class="manager-delete"
                      title="删除打赏记录"
                      aria-label="删除打赏记录"
                    >
                      <ElIcon><Delete /></ElIcon>
                    </button>
                  </template>
                </ElPopconfirm>
              </div>
            </div>
          </div>
        </div>
      </template>

      <!-- 页面设置 -->
      <div v-else class="settings-wrap">
        <section class="settings-panel">
          <header>
            <h2>页面文案</h2>
            <span class="manager-muted">留空时博客使用默认文案，保存后立即生效</span>
          </header>
          <ElForm label-position="top" :model="设置表单" class="settings-form">
            <div class="form-grid">
              <ElFormItem label="标题" class="span-2">
                <ElInput v-model="设置表单.title" placeholder="默认：赞助支持" />
              </ElFormItem>
              <ElFormItem label="描述">
                <ElInput
                  v-model="设置表单.description"
                  type="textarea"
                  :rows="2"
                  placeholder="显示在标题下方的一句说明"
                />
              </ElFormItem>
              <ElFormItem label="用途说明">
                <ElInput
                  v-model="设置表单.usage"
                  type="textarea"
                  :rows="2"
                  placeholder="例如：您的赞助将用于服务器维护、内容创作和功能开发"
                />
              </ElFormItem>
            </div>
          </ElForm>

          <div class="switch-grid">
            <div class="manager-switch-row">
              <div class="manager-switch-copy">
                <strong>显示赞助者列表</strong>
                <span>在博客赞赏页展示打赏记录名单</span>
              </div>
              <ElSwitch v-model="设置表单.show_sponsors_list" />
            </div>
            <div class="manager-switch-row">
              <div class="manager-switch-copy">
                <strong>文章页显示赞赏按钮</strong>
                <span>在文章末尾展示赞助入口按钮</span>
              </div>
              <ElSwitch v-model="设置表单.show_button_in_post" />
            </div>
          </div>
        </section>
      </div>
    </div>

    <!-- 赞赏方式编辑弹窗 -->
    <BaseDialog
      v-model="方式对话框可见"
      class="manager-dialog sponsor-method-dialog"
      modal-class="manager-dialog-overlay"
      width="560px"
      style="max-width: 94vw"
      :close-on-click-modal="!方式保存中"
      :close-on-press-escape="!方式保存中"
      :show-close="!方式保存中"
    >
      <template #header>
        <div class="manager-dialog-header">
          <i />
          <strong>{{ 正在编辑方式索引 !== null ? '编辑赞赏方式' : '新增赞赏方式' }}</strong>
          <span>保存后立即同步到博客赞赏页</span>
        </div>
      </template>
      <ElForm
        class="manager-dialog-form"
        label-position="top"
        require-asterisk-position="right"
        :disabled="方式保存中"
        @submit.prevent="提交方式"
      >
        <ElFormItem label="名称" required>
          <ElInput v-model="方式表单.name" maxlength="100" placeholder="例如：支付宝" />
        </ElFormItem>
        <ElFormItem label="图标（Iconify 名称）">
          <ElInput v-model="方式表单.icon" placeholder="例如：fa6-brands:alipay" />
        </ElFormItem>
        <ElFormItem label="说明">
          <ElInput v-model="方式表单.description" placeholder="例如：使用支付宝扫码赞助" />
        </ElFormItem>
        <ElFormItem label="二维码地址">
          <div class="url-row">
            <ElInput
              v-model="方式表单.qr_code"
              placeholder="可上传二维码图片，或直接填写图片地址"
            />
            <ElButton :icon="Upload" :loading="二维码上传中" @click="触发二维码上传">
              上传
            </ElButton>
            <ElButton v-if="方式表单.qr_code" text @click="方式表单.qr_code = ''">清除</ElButton>
          </div>
        </ElFormItem>
        <ElFormItem label="外部链接">
          <ElInput v-model="方式表单.link" placeholder="无需二维码时填写，例如爱发电主页" />
        </ElFormItem>
        <ElFormItem label="状态">
          <ElSwitch
            v-model="方式表单.enabled"
            active-text="启用"
            inactive-text="停用"
            aria-label="启用该赞赏方式"
          />
        </ElFormItem>
      </ElForm>
      <template #footer>
        <div class="manager-dialog-footer">
          <span>名称为必填项</span>
          <ElButton text :disabled="方式保存中" @click="方式对话框可见 = false">取消</ElButton>
          <ElButton
            type="primary"
            :loading="方式保存中"
            :disabled="!方式表单.name.trim()"
            @click="提交方式"
          >
            {{ 正在编辑方式索引 !== null ? '保存修改' : '添加方式' }}
          </ElButton>
        </div>
      </template>
    </BaseDialog>

    <!-- 打赏记录编辑弹窗 -->
    <BaseDialog
      v-model="记录对话框可见"
      class="manager-dialog sponsor-record-dialog"
      modal-class="manager-dialog-overlay"
      width="460px"
      style="max-width: 94vw"
      :close-on-click-modal="!记录保存中"
      :close-on-press-escape="!记录保存中"
      :show-close="!记录保存中"
    >
      <template #header>
        <div class="manager-dialog-header">
          <i />
          <strong>{{ 正在编辑记录 ? '编辑打赏记录' : '添加打赏记录' }}</strong>
          <span>保存后立即更新到博客赞赏页</span>
        </div>
      </template>
      <ElForm
        class="manager-dialog-form"
        label-position="top"
        require-asterisk-position="right"
        :disabled="记录保存中"
        @submit.prevent="提交记录"
      >
        <ElFormItem label="打赏人名称" required>
          <ElInput v-model="记录表单.name" maxlength="100" placeholder="例如：热心读者" />
        </ElFormItem>
        <ElFormItem label="金额">
          <ElInput
            v-model="记录表单.amount"
            maxlength="50"
            placeholder="例如：¥50（可留空）"
          />
        </ElFormItem>
        <ElFormItem label="打赏日期">
          <ElDatePicker
            v-model="记录表单.sponsored_at"
            type="date"
            value-format="YYYY-MM-DD"
            placeholder="选择日期（可留空）"
            style="width: 100%"
          />
        </ElFormItem>
        <ElFormItem label="排序值（越小越靠前）">
          <ElInputNumber v-model="记录表单.sort_order" :step="1" style="width: 100%" />
        </ElFormItem>
      </ElForm>
      <template #footer>
        <div class="manager-dialog-footer">
          <span>{{ 正在编辑记录 ? '修改后立即生效' : '新记录会显示在赞助者列表中' }}</span>
          <ElButton text :disabled="记录保存中" @click="记录对话框可见 = false">取消</ElButton>
          <ElButton
            type="primary"
            :loading="记录保存中"
            :disabled="!记录表单.name.trim()"
            @click="提交记录"
          >
            {{ 正在编辑记录 ? '保存修改' : '添加记录' }}
          </ElButton>
        </div>
      </template>
    </BaseDialog>

    <input
      ref="二维码输入框"
      class="sponsor-file-input"
      type="file"
      accept="image/*"
      @change="处理二维码文件"
    >
  </div>
</template>

<style scoped>
.sponsor-list-body {
  padding: 14px 0 24px;
  scrollbar-gutter: stable;
}

/* 赞赏方式卡片 */
.method-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(272px, 100%), 1fr));
  gap: 12px;
}

.method-card {
  display: flex;
  flex-direction: column;
  min-width: 0;
  padding: 14px;
  border: 1px solid var(--manager-line);
  border-radius: 8px;
  background: var(--manager-bg);
  transition: border-color 0.14s;
}

.method-card:hover {
  border-color: var(--el-border-color-dark, #d4d7de);
}

.method-card.is-disabled {
  background: var(--manager-hover);
}

.method-card.is-disabled .method-body {
  opacity: 0.62;
}

.method-body {
  display: flex;
  gap: 12px;
  min-width: 0;
  transition: opacity 0.14s;
}

.method-qr {
  display: grid;
  place-items: center;
  flex: none;
  width: 76px;
  height: 76px;
  padding: 5px;
  overflow: hidden;
  border: 1px solid var(--manager-line);
  border-radius: 7px;
  background: #fff;
}

.method-qr.is-empty {
  border-style: dashed;
  background: var(--manager-hover);
}

.method-qr img {
  width: 100%;
  height: 100%;
  object-fit: contain;
}

.method-qr__icon {
  color: var(--manager-ink-2);
  font-size: 26px;
}

.method-qr__mark {
  display: grid;
  place-items: center;
  width: 30px;
  height: 30px;
  border-radius: 7px;
  background: var(--manager-bg);
  color: var(--manager-muted);
  font-size: 13px;
  font-weight: 600;
}

.method-info {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
  flex: 1;
}

.method-title {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}

.method-title__icon {
  flex: none;
  color: var(--manager-ink-2);
  font-size: 15px;
}

.method-title strong {
  min-width: 0;
  color: var(--manager-ink);
  font-size: 13px;
  font-weight: 500;
}

.method-desc {
  display: -webkit-box;
  overflow: hidden;
  margin: 0;
  color: var(--manager-muted);
  font-size: 11.5px;
  line-height: 1.6;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
}

.method-link {
  overflow: hidden;
  color: var(--manager-muted);
  font-size: 11px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.method-state {
  margin-top: 2px;
  font-size: 11px;
}

.method-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-top: 12px;
  padding-top: 10px;
  border-top: 1px solid var(--manager-line);
}

.method-footer .el-switch {
  flex: none;
}

/* 打赏记录 */
.record-person {
  display: flex;
  align-items: center;
  gap: 9px;
  min-width: 0;
}

.record-person__copy {
  display: flex;
  flex-direction: column;
  gap: 1px;
  min-width: 0;
}

.record-person__copy strong {
  color: var(--manager-ink);
  font-size: 12.5px;
  font-weight: 500;
}

.record-person__copy .manager-muted {
  font-size: 10.5px;
}

.soft-tag {
  display: inline-flex;
  align-items: center;
  max-width: 100%;
  padding: 2px 8px;
  overflow: hidden;
  border-radius: 4px;
  font-size: 11.5px;
  line-height: 1.5;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.soft-tag.is-success {
  background: color-mix(in srgb, var(--manager-success) 12%, transparent);
  color: var(--manager-success);
}

/* 页面设置 */
.settings-wrap {
  max-width: 860px;
}

.settings-panel {
  padding: 18px 20px;
  border: 1px solid var(--manager-line);
  border-radius: 8px;
}

.settings-panel > header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 18px;
  padding-bottom: 14px;
  border-bottom: 1px solid var(--manager-line);
}

.settings-panel > header h2 {
  flex: none;
  margin: 0;
  color: var(--manager-ink);
  font-size: 14px;
  font-weight: 600;
}

.settings-panel > header .manager-muted {
  min-width: 0;
  overflow: hidden;
  font-size: 11.5px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.form-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0 16px;
}

.span-2 {
  grid-column: 1 / -1;
}

.settings-form :deep(.el-form-item) {
  margin-bottom: 16px;
}

.settings-form :deep(.el-form-item__label) {
  margin-bottom: 6px;
  color: var(--manager-ink-2);
  font-size: 12px;
  line-height: 1.5;
}

:deep(.el-input__wrapper),
:deep(.el-select__wrapper),
:deep(.el-textarea__inner) {
  border-radius: 5px;
  font-size: 12px;
}

:deep(.el-input-number) {
  width: 100%;
}

.switch-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
  margin-top: 4px;
}

.switch-grid .el-switch {
  flex: none;
}

/* 弹窗 */
.url-row {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  min-width: 0;
}

.url-row > :deep(.el-input) {
  flex: 1;
  min-width: 0;
}

.url-row .el-button {
  flex: none;
  margin-left: 0;
  border-radius: 5px;
  font-size: 12px;
}

.sponsor-file-input {
  display: none;
}

@media (max-width: 720px) {
  .manager-head-actions {
    flex-wrap: wrap;
    justify-content: flex-end;
  }

  .form-grid,
  .switch-grid {
    grid-template-columns: 1fr;
  }

  .settings-panel {
    padding: 14px;
  }

  .settings-panel > header {
    flex-wrap: wrap;
    gap: 6px 12px;
  }

  .settings-panel > header .manager-muted {
    flex-basis: 100%;
    white-space: normal;
  }
}
</style>
