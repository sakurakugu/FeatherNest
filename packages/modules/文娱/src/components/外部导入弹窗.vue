<script setup lang="ts">
import { useStorage } from '@vueuse/core'
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Refresh,
  Search,
  WarningFilled,
} from '@element-plus/icons-vue'
import {
  ElButton,
  ElCheckbox,
  ElEmpty,
  ElIcon,
  ElInput,
  ElMessage,
  ElOption,
  ElPagination,
  ElSelect,
} from 'element-plus'
import { BaseDialog } from '@feathernest/ui'
import { 获取API错误消息 } from '@feathernest/api'
import { computed, ref, watch } from 'vue'
import { 同步B站追番, 提交外部导入 } from '../api'
import { 获取文娱状态标签 } from '../display'
import type {
  ExternalImportCandidate,
  ExternalImportCommitItem,
  ExternalImportCommitResult,
  ExternalImportDraft,
  ExternalImportExistingMatch,
  ExternalImportMergedItem,
  ExternalImportSyncResult,
  MediaType,
} from '../types'

const props = defineProps<{
  modelValue: boolean
}>()

type 导入来源键 = 'bilibili'
type 导入阶段 = '来源' | 'B站导入' | '完成'

const emit = defineEmits<{
  'update:modelValue': [value: boolean]
  imported: [result: ExternalImportCommitResult]
}>()

const 导入来源列表 = [
  {
    key: 'bilibili' as const,
    name: 'B站追番',
    subtitle: '通过公开 UID 同步追番与追剧',
    description: '已绑定来源的作品自动合并，其余作品先预览审阅再导入。',
  },
]

const 主分类标签: Record<MediaType, string> = {
  game: '游戏',
  novel: '小说',
  book: '书籍',
  anime: '动画',
  comic: '漫画',
  movie: '电影',
  tv: '剧集',
  music: '音乐',
  other: '其他',
}

const 更新字段标签: Record<string, string> = {
  original_title: '原名',
  creator: '创作者',
  summary: '简介',
  release_date: '发行日期',
  genres: '分类',
  tags: '标签',
  cover: '封面',
}

const 新建选项值 = '__new__'
const 每页条数 = 12

const 阶段 = ref<导入阶段>('来源')
const 当前来源 = ref<导入来源键 | null>(null)
const B站UID = useStorage<string>('feathernest:media-import:bilibili-uid', '')
const 同步追番 = ref(true)
const 同步追剧 = ref(true)
const 同步中 = ref(false)
const 同步结果 = ref<ExternalImportSyncResult | null>(null)
const 搜索关键词 = ref('')
const 当前页 = ref(1)
const 已勾选 = ref<Record<string, boolean>>({})
const 合并目标 = ref<Record<string, string>>({})
const 提交中 = ref(false)
const 提交结果 = ref<ExternalImportCommitResult | null>(null)

const 待审阅条目 = computed(() => 同步结果.value?.review_items ?? [])

function 候选键(候选: ExternalImportDraft): string {
  return `${候选.provider}:${候选.external_id}`
}

const 筛选结果 = computed(() => {
  const 关键词 = 搜索关键词.value.trim().toLowerCase()
  if (!关键词) {
    return 待审阅条目.value
  }
  return 待审阅条目.value.filter((候选) => {
    return [候选.title, 候选.original_title ?? '', 候选.external_id].some((文本) =>
      文本.toLowerCase().includes(关键词),
    )
  })
})

const 总页数 = computed(() => Math.max(1, Math.ceil(筛选结果.value.length / 每页条数)))
const 当前页条目 = computed(() => {
  const 开始 = (当前页.value - 1) * 每页条数
  return 筛选结果.value.slice(开始, 开始 + 每页条数)
})
const 已选数量 = computed(() => {
  return 待审阅条目.value.reduce((数量, 候选) => 数量 + (已勾选.value[候选键(候选)] ? 1 : 0), 0)
})
const 当前页已全选 = computed(() => {
  return (
    当前页条目.value.length > 0 &&
    当前页条目.value.every((候选) => Boolean(已勾选.value[候选键(候选)]))
  )
})
const 当前页部分选中 = computed(() => {
  const 已选数 = 当前页条目.value.filter((候选) => 已勾选.value[候选键(候选)]).length
  return 已选数 > 0 && 已选数 < 当前页条目.value.length
})
const 页脚说明 = computed(() => {
  if (同步中.value) {
    return '正在读取 B站追番…'
  }
  if (提交中.value) {
    return '正在写入本地作品…'
  }
  if (!同步结果.value) {
    return '输入 UID 后开始同步'
  }
  if (同步结果.value.review_items.length === 0) {
    return '已有条目已自动合并，没有待审阅的新条目'
  }
  return `已选 ${已选数量.value} / ${待审阅条目.value.length} 条待审阅作品`
})

watch(搜索关键词, () => {
  当前页.value = 1
})

watch(总页数, (页数) => {
  if (当前页.value > 页数) {
    当前页.value = 页数
  }
})

function 关闭() {
  emit('update:modelValue', false)
}

function 重置流程() {
  阶段.value = '来源'
  当前来源.value = null
  同步结果.value = null
  提交结果.value = null
  搜索关键词.value = ''
  当前页.value = 1
  已勾选.value = {}
  合并目标.value = {}
  同步中.value = false
  提交中.value = false
}

function 选择来源(来源键: 导入来源键) {
  当前来源.value = 来源键
  同步结果.value = null
  提交结果.value = null
  搜索关键词.value = ''
  当前页.value = 1
  已勾选.value = {}
  合并目标.value = {}
  阶段.value = 'B站导入'
}

function 返回选择来源() {
  if (同步中.value || 提交中.value) {
    return
  }
  当前来源.value = null
  同步结果.value = null
  提交结果.value = null
  搜索关键词.value = ''
  当前页.value = 1
  已勾选.value = {}
  合并目标.value = {}
  阶段.value = '来源'
}

function 初始化审阅状态(候选列表: ExternalImportCandidate[]) {
  const 勾选状态: Record<string, boolean> = {}
  const 合并状态: Record<string, string> = {}
  for (const 候选 of 候选列表) {
    const 键 = 候选键(候选)
    勾选状态[键] = true
    合并状态[键] = 新建选项值
  }
  已勾选.value = 勾选状态
  合并目标.value = 合并状态
  搜索关键词.value = ''
  当前页.value = 1
}

function 设置勾选(候选: ExternalImportDraft, 值: unknown) {
  已勾选.value[候选键(候选)] = Boolean(值)
}

function 设置合并目标(候选: ExternalImportDraft, 值: unknown) {
  合并目标.value[候选键(候选)] = typeof 值 === 'string' && 值 ? 值 : 新建选项值
}

function 切换当前页(值: unknown) {
  const 选中 = Boolean(值)
  for (const 候选 of 当前页条目.value) {
    已勾选.value[候选键(候选)] = 选中
  }
}

function 全选当前筛选() {
  for (const 候选 of 筛选结果.value) {
    已勾选.value[候选键(候选)] = true
  }
}

function 清空选择() {
  for (const 候选 of 待审阅条目.value) {
    已勾选.value[候选键(候选)] = false
  }
}

function 设置当前页(页: number) {
  当前页.value = 页
}

function 字段更新说明(字段列表: string[]): string {
  if (字段列表.length === 0) {
    return '已关联来源，没有需要补全的字段'
  }
  return `已补全：${字段列表.map((字段) => 更新字段标签[字段] || 字段).join('、')}`
}

function 同名选项文案(匹配: ExternalImportExistingMatch): string {
  return `合并到「${匹配.title}」· ${获取文娱状态标签(匹配.media_type, 匹配.status)}`
}

function 合并摘要(条目: ExternalImportMergedItem): string {
  return 字段更新说明(条目.updated_fields)
}

async function 开始同步() {
  const uid = String(B站UID.value ?? '').trim()
  if (!/^\d+$/.test(uid)) {
    ElMessage.warning('请输入纯数字的 B站 UID')
    return
  }
  if (!同步追番.value && !同步追剧.value) {
    ElMessage.warning('至少选择追番或追剧中的一种')
    return
  }
  if (同步中.value || 提交中.value) {
    return
  }

  B站UID.value = uid
  同步中.value = true
  try {
    const 结果 = await 同步B站追番({
      uid,
      include_anime: 同步追番.value,
      include_drama: 同步追剧.value,
    })
    同步结果.value = 结果
    初始化审阅状态(结果.review_items)
    if (结果.total === 0) {
      ElMessage.info('没有读取到 B站追番，请确认 UID 和追番公开状态')
    } else {
      ElMessage.success(
        `已读取 ${结果.total} 条，自动合并 ${结果.merged.length} 条，待审阅 ${结果.review_items.length} 条`,
      )
    }
  } catch (错误) {
    console.error('[文娱导入] 同步 B站追番失败', 错误)
    ElMessage.error(获取API错误消息(错误, '读取 B站追番失败'))
  } finally {
    同步中.value = false
  }
}

async function 确认导入() {
  if (提交中.value) {
    return
  }
  const 选中 = 待审阅条目.value.filter((候选) => 已勾选.value[候选键(候选)])
  if (选中.length === 0) {
    ElMessage.warning('请先勾选要导入的作品')
    return
  }
  if (选中.length > 2000) {
    ElMessage.warning('单次最多导入 2000 条，请分多次确认')
    return
  }

  const items: ExternalImportCommitItem[] = 选中.map((候选) => {
    const 目标 = 合并目标.value[候选键(候选)]
    return {
      provider: 候选.provider,
      external_id: 候选.external_id,
      title: 候选.title,
      original_title: 候选.original_title,
      media_type: 候选.media_type,
      suggested_status: 候选.suggested_status,
      creator: 候选.creator,
      summary: 候选.summary,
      genres: [...候选.genres],
      tags: [...候选.tags],
      release_date: 候选.release_date,
      cover_url: 候选.cover_url,
      external_url: 候选.external_url,
      target_media_id: 目标 && 目标 !== 新建选项值 ? 目标 : null,
    }
  })

  提交中.value = true
  try {
    const 结果 = await 提交外部导入(items)
    提交结果.value = 结果
    阶段.value = '完成'
    emit('imported', 结果)
    ElMessage.success(`导入完成：新增 ${结果.created_count} 条，合并 ${结果.merged_count} 条`)
  } catch (错误) {
    console.error('[文娱导入] 提交外部导入失败', 错误)
    ElMessage.error(获取API错误消息(错误, '提交外部导入失败'))
  } finally {
    提交中.value = false
  }
}
</script>

<template>
  <BaseDialog
    :model-value="props.modelValue"
    class="manager-dialog media-import-dialog"
    modal-class="manager-dialog-overlay"
    width="980px"
    style="max-width: 96vw"
    :close-on-click-modal="false"
    :close-on-press-escape="!同步中 && !提交中"
    :show-close="!同步中 && !提交中"
    @update:model-value="emit('update:modelValue', $event)"
    @closed="重置流程"
  >
    <template #header>
      <div class="manager-dialog-header">
        <i />
        <strong>导入外部作品</strong>
        <span>同类作品自动合并，新作品先预览审阅再导入</span>
      </div>
    </template>

    <div class="import-dialog-body">
      <div v-if="阶段 === '来源'" class="import-source-panel">
        <div class="import-source-intro">
          <h3>选择导入来源</h3>
          <p>目前支持从 B站账号读取追番与追剧。后续接入其他外部来源时，也会出现在这里。</p>
        </div>
        <div class="import-source-grid">
          <button
            v-for="来源 in 导入来源列表"
            :key="来源.key"
            type="button"
            class="import-source-card"
            @click="选择来源(来源.key)"
          >
            <span class="import-source-symbol">B</span>
            <span class="import-source-copy">
              <strong>{{ 来源.name }}</strong>
              <span>{{ 来源.subtitle }}</span>
              <small>{{ 来源.description }}</small>
            </span>
            <ElIcon class="import-source-arrow"><ArrowRight /></ElIcon>
          </button>
        </div>
      </div>

      <div v-else-if="阶段 === 'B站导入' && 当前来源 === 'bilibili'" class="import-source-panel">
        <div class="import-step-head">
          <ElButton text :icon="ArrowLeft" :disabled="同步中 || 提交中" @click="返回选择来源">
            返回来源选择
          </ElButton>
          <span>B站追番同步</span>
        </div>

        <section class="import-config-card">
          <div class="import-config-line">
            <label class="import-config-label" for="media-import-bilibili-uid">B站 UID</label>
            <ElInput
              id="media-import-bilibili-uid"
              v-model="B站UID"
              maxlength="32"
              clearable
              placeholder="输入你的 B站 UID（纯数字）"
              @keyup.enter="开始同步"
            />
          </div>
          <div class="import-config-line import-config-line--options">
            <span class="import-config-label">同步范围</span>
            <ElCheckbox v-model="同步追番">追番</ElCheckbox>
            <ElCheckbox v-model="同步追剧">追剧</ElCheckbox>
            <ElButton type="primary" :loading="同步中" :disabled="提交中" @click="开始同步">
              <ElIcon v-if="!同步中"><Refresh /></ElIcon>
              <span>{{ 同步中 ? '正在读取…' : 同步结果 ? '重新同步' : '开始同步' }}</span>
            </ElButton>
          </div>
          <p class="import-hint">
            只需要公开 UID，不需要登录，也不会读取你的密码或观看记录。UID
            会记在当前浏览器里；评分始终使用本地评分，新导入的作品保持未评分。
          </p>
          <div class="import-rule-banner">
            <span
              ><b>相同来源自动合并：</b
              >只补全为空的简介、分类、发行日期和封面，不覆盖本地评分、状态及个人标签。</span
            >
            <span
              ><b>其他条目先预览：</b
              >下方勾选确认后才会写入；如果本地有同名作品，可以逐条选择合并或新建。</span
            >
          </div>
        </section>

        <template v-if="同步结果">
          <div class="import-summary-grid">
            <div class="import-summary-card">
              <span>读取</span>
              <strong>{{ 同步结果.total }}</strong>
              <small>条 B站记录</small>
            </div>
            <div class="import-summary-card is-merged">
              <span>自动合并</span>
              <strong>{{ 同步结果.merged.length }}</strong>
              <small>条已有作品</small>
            </div>
            <div class="import-summary-card is-review">
              <span>待审阅</span>
              <strong>{{ 同步结果.review_items.length }}</strong>
              <small>条新作品</small>
            </div>
            <div class="import-summary-card">
              <span>回收站跳过</span>
              <strong>{{ 同步结果.skipped_deleted_count }}</strong>
              <small>条已删除作品</small>
            </div>
          </div>

          <details v-if="同步结果.merged.length" class="import-merged">
            <summary>
              <span>查看已自动合并的 {{ 同步结果.merged.length }} 条作品</span>
              <small>已关联来源，只补全空字段</small>
            </summary>
            <ul class="import-merged-list">
              <li v-for="条目 in 同步结果.merged" :key="条目.media_id">
                <strong>{{ 条目.title }}</strong>
                <span>{{ 合并摘要(条目) }}</span>
              </li>
            </ul>
          </details>

          <section v-if="同步结果.review_items.length" class="import-review">
            <div class="import-review-header">
              <div>
                <h4>待审阅的新作品</h4>
                <p>勾选确认后才会写入。同名提示只是候选，不会自动按标题合并。</p>
              </div>
              <div class="import-review-actions">
                <span>已选 {{ 已选数量 }} / {{ 待审阅条目.length }}</span>
                <ElButton text size="small" @click="全选当前筛选">全选筛选结果</ElButton>
                <ElButton text size="small" @click="清空选择">清空选择</ElButton>
              </div>
            </div>

            <div class="import-review-toolbar">
              <ElInput
                v-model="搜索关键词"
                clearable
                :prefix-icon="Search"
                placeholder="搜索标题或 B站 season id"
              />
              <ElCheckbox
                :model-value="当前页已全选"
                :indeterminate="当前页部分选中"
                @change="切换当前页"
              >
                本页全选
              </ElCheckbox>
            </div>

            <div class="import-review-list">
              <article
                v-for="候选 in 当前页条目"
                :key="候选键(候选)"
                class="import-review-item"
                :class="{
                  'is-selected': Boolean(已勾选[候选键(候选)]),
                  'has-match': 候选.existing_matches.length > 0,
                }"
              >
                <ElCheckbox
                  class="import-review-check"
                  :model-value="Boolean(已勾选[候选键(候选)])"
                  @change="设置勾选(候选, $event)"
                />
                <div class="import-review-cover">
                  <img
                    v-if="候选.cover_url"
                    :src="候选.cover_url"
                    :alt="候选.title"
                    loading="lazy"
                    referrerpolicy="no-referrer"
                  />
                  <span v-else>无封面</span>
                </div>
                <div class="import-review-main">
                  <div class="import-review-title-line">
                    <strong>{{ 候选.title }}</strong>
                    <span class="import-badge">{{ 主分类标签[候选.media_type] }}</span>
                    <span class="import-badge">
                      {{ 获取文娱状态标签(候选.media_type, 候选.suggested_status) }}
                    </span>
                    <a
                      v-if="候选.external_url"
                      class="import-review-link"
                      :href="候选.external_url"
                      target="_blank"
                      rel="noopener noreferrer"
                      @click.stop
                    >
                      B站 ↗
                    </a>
                  </div>
                  <p class="import-review-summary">{{ 候选.summary || '暂无简介' }}</p>
                  <div v-if="候选.genres.length" class="import-review-tags">
                    <span v-for="分类 in 候选.genres.slice(0, 6)" :key="分类">{{ 分类 }}</span>
                    <span v-if="候选.genres.length > 6">+{{ 候选.genres.length - 6 }}</span>
                  </div>
                  <div v-if="候选.existing_matches.length" class="import-review-match">
                    <ElIcon><WarningFilled /></ElIcon>
                    <span>本地有同名作品，可选择合并：</span>
                    <ElSelect
                      class="import-review-target"
                      size="small"
                      :model-value="合并目标[候选键(候选)] || 新建选项值"
                      @change="设置合并目标(候选, $event)"
                    >
                      <ElOption :value="新建选项值" label="作为新作品导入" />
                      <ElOption
                        v-for="匹配 in 候选.existing_matches"
                        :key="匹配.media_id"
                        :value="匹配.media_id"
                        :label="同名选项文案(匹配)"
                      />
                    </ElSelect>
                  </div>
                </div>
              </article>
              <ElEmpty
                v-if="筛选结果.length === 0"
                description="没有符合条件的待审阅作品"
                :image-size="64"
              />
            </div>

            <div v-if="筛选结果.length > 每页条数" class="import-review-pagination">
              <span>第 {{ 当前页 }} / {{ 总页数 }} 页</span>
              <ElPagination
                background
                layout="prev, pager, next"
                :pager-count="5"
                :current-page="当前页"
                :page-size="每页条数"
                :total="筛选结果.length"
                @current-change="设置当前页"
              />
            </div>
          </section>
          <div v-else class="import-no-review">
            本次没有需要审阅的新作品。已有条目已自动合并，可在上方展开查看。
          </div>
        </template>
      </div>

      <div v-else-if="阶段 === '完成' && 提交结果" class="import-done">
        <div class="import-done-icon">
          <ElIcon><Check /></ElIcon>
        </div>
        <h3>导入完成</h3>
        <p>本次已新增 {{ 提交结果.created_count }} 条，合并 {{ 提交结果.merged_count }} 条。</p>
        <div class="import-summary-grid import-summary-grid--done">
          <div class="import-summary-card">
            <span>新增</span>
            <strong>{{ 提交结果.created_count }}</strong>
            <small>条新作品</small>
          </div>
          <div class="import-summary-card is-merged">
            <span>合并</span>
            <strong>{{ 提交结果.merged_count }}</strong>
            <small>条已有作品</small>
          </div>
          <div class="import-summary-card">
            <span>回收站跳过</span>
            <strong>{{ 提交结果.skipped_deleted_count }}</strong>
            <small>条已删除作品</small>
          </div>
        </div>
        <p class="import-hint">
          新导入的作品保持未评分，请稍后在作品列表中按自己的体验评分。导入的作品默认公开，可在编辑中调整展示状态。
        </p>
        <ElButton text @click="返回选择来源">再导入一批</ElButton>
      </div>
    </div>

    <template #footer>
      <div class="manager-dialog-footer">
        <template v-if="阶段 === '来源'">
          <span>选择导入来源后继续</span>
          <ElButton @click="关闭">关闭</ElButton>
        </template>
        <template v-else-if="阶段 === 'B站导入'">
          <span>{{ 页脚说明 }}</span>
          <ElButton :disabled="同步中 || 提交中" @click="关闭">关闭</ElButton>
          <ElButton
            v-if="同步结果?.review_items.length"
            type="primary"
            :loading="提交中"
            :disabled="同步中 || 已选数量 === 0"
            @click="确认导入"
          >
            导入所选（{{ 已选数量 }}）
          </ElButton>
        </template>
        <template v-else>
          <span>导入结果已保存</span>
          <ElButton type="primary" @click="关闭">完成</ElButton>
        </template>
      </div>
    </template>
  </BaseDialog>
</template>

<style scoped>
.media-import-dialog :deep(.el-dialog__body) {
  padding: 0;
}

.import-dialog-body {
  max-height: min(76dvh, 780px);
  overflow-y: auto;
  padding: 18px 20px 20px;
  box-sizing: border-box;
}

.import-source-panel {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.import-source-intro h3,
.import-review-header h4 {
  margin: 0;
  color: var(--el-text-color-primary);
  font-size: 15px;
  font-weight: 600;
}

.import-source-intro p,
.import-review-header p {
  margin: 5px 0 0;
  color: var(--el-text-color-secondary);
  font-size: 12px;
  line-height: 1.6;
}

.import-source-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(280px, 1fr));
  gap: 12px;
}

.media-import-dialog .import-source-card {
  display: flex;
  align-items: center;
  gap: 14px;
  width: 100%;
  padding: 18px;
  border: 1px solid var(--el-border-color-light);
  border-radius: 12px;
  background: var(--el-bg-color);
  color: var(--el-text-color-primary);
  text-align: left;
  cursor: pointer;
  transition:
    border-color 0.2s ease,
    box-shadow 0.2s ease,
    transform 0.2s ease;
}

.media-import-dialog .import-source-card:hover,
.media-import-dialog .import-source-card:focus-visible {
  border-color: var(--el-color-primary);
  box-shadow: 0 8px 24px rgb(0 0 0 / 10%);
  outline: none;
  transform: translateY(-2px);
}

.import-source-symbol {
  display: grid;
  flex: none;
  place-items: center;
  width: 44px;
  height: 44px;
  border-radius: 12px;
  background: #fb7299;
  color: #fff;
  font-size: 20px;
  font-weight: 700;
}

.import-source-copy {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}

.import-source-copy strong {
  font-size: 14px;
  font-weight: 600;
}

.import-source-copy span {
  color: var(--el-text-color-regular);
  font-size: 12px;
}

.import-source-copy small {
  color: var(--el-text-color-secondary);
  font-size: 11px;
  line-height: 1.5;
}

.import-source-arrow {
  flex: none;
  color: var(--el-text-color-placeholder);
}

.import-step-head {
  display: flex;
  align-items: center;
  gap: 10px;
}

.import-step-head > span {
  color: var(--el-text-color-primary);
  font-size: 15px;
  font-weight: 600;
}

.import-config-card {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 16px;
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 10px;
  background: var(--el-fill-color-lighter);
}

.import-config-line {
  display: flex;
  align-items: center;
  gap: 12px;
}

.import-config-line .el-input {
  max-width: 340px;
}

.import-config-line--options {
  flex-wrap: wrap;
}

.import-config-line--options .el-button {
  margin-left: auto;
}

.import-config-label {
  flex: none;
  min-width: 60px;
  color: var(--el-text-color-regular);
  font-size: 12px;
  font-weight: 600;
}

.import-hint {
  margin: 0;
  color: var(--el-text-color-secondary);
  font-size: 11px;
  line-height: 1.65;
}

.import-rule-banner {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 10px 12px;
  border-left: 3px solid var(--el-color-primary-light-5);
  border-radius: 4px;
  background: var(--el-color-primary-light-9);
  color: var(--el-text-color-regular);
  font-size: 11px;
  line-height: 1.65;
}

.import-rule-banner b {
  color: var(--el-text-color-primary);
  font-weight: 600;
}

.import-summary-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 10px;
}

.import-summary-grid--done {
  grid-template-columns: repeat(3, minmax(0, 1fr));
}

.import-summary-card {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 12px 14px;
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 8px;
  background: var(--el-bg-color);
}

.import-summary-card span,
.import-summary-card small {
  color: var(--el-text-color-secondary);
  font-size: 11px;
}

.import-summary-card strong {
  color: var(--el-text-color-primary);
  font-size: 22px;
  line-height: 1.25;
}

.import-summary-card.is-merged strong {
  color: var(--el-color-success);
}

.import-summary-card.is-review strong {
  color: var(--el-color-primary);
}

.import-merged {
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 8px;
  background: var(--el-bg-color);
}

.import-merged summary {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 11px 14px;
  color: var(--el-text-color-regular);
  font-size: 12px;
  cursor: pointer;
}

.import-merged summary small {
  color: var(--el-text-color-secondary);
  font-size: 11px;
}

.import-merged-list {
  display: flex;
  flex-direction: column;
  max-height: 190px;
  margin: 0;
  padding: 0 14px 10px;
  overflow-y: auto;
  list-style: none;
}

.import-merged-list li {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  gap: 6px 12px;
  padding: 6px 0;
  border-top: 1px dashed var(--el-border-color-lighter);
  font-size: 12px;
}

.import-merged-list li span {
  color: var(--el-text-color-secondary);
  font-size: 11px;
}

.import-review {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.import-review-header {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 10px;
}

.import-review-actions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 4px;
  color: var(--el-text-color-secondary);
  font-size: 11px;
}

.import-review-toolbar {
  display: flex;
  align-items: center;
  gap: 12px;
}

.import-review-toolbar .el-input {
  max-width: 340px;
}

.import-review-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.import-review-item {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 10px;
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 8px;
  background: var(--el-bg-color);
  transition:
    border-color 0.2s ease,
    background-color 0.2s ease;
}

.import-review-item.is-selected {
  border-color: var(--el-color-primary-light-5);
  background: var(--el-color-primary-light-9);
}

.import-review-item.has-match {
  border-left: 3px solid var(--el-color-warning);
}

.import-review-check {
  flex: none;
  height: 22px;
}

.import-review-cover {
  display: grid;
  flex: none;
  place-items: center;
  width: 48px;
  height: 64px;
  overflow: hidden;
  border-radius: 5px;
  background: var(--el-fill-color);
  color: var(--el-text-color-placeholder);
  font-size: 10px;
}

.import-review-cover img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.import-review-main {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 5px;
  min-width: 0;
}

.import-review-title-line {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
}

.import-review-title-line strong {
  overflow: hidden;
  color: var(--el-text-color-primary);
  font-size: 13px;
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.import-badge {
  flex: none;
  padding: 1px 6px;
  border-radius: 4px;
  background: var(--el-fill-color);
  color: var(--el-text-color-secondary);
  font-size: 10px;
  line-height: 1.6;
}

.import-review-link {
  flex: none;
  margin-left: auto;
  color: #fb7299;
  font-size: 11px;
  text-decoration: none;
}

.import-review-link:hover {
  text-decoration: underline;
}

.import-review-summary {
  display: -webkit-box;
  margin: 0;
  overflow: hidden;
  color: var(--el-text-color-regular);
  font-size: 11px;
  line-height: 1.55;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
}

.import-review-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}

.import-review-tags span {
  padding: 0 5px;
  border-radius: 3px;
  background: var(--el-color-primary-light-9);
  color: var(--el-color-primary);
  font-size: 10px;
  line-height: 1.7;
}

.import-review-match {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
  padding: 6px 8px;
  border-radius: 5px;
  background: var(--el-color-warning-light-9);
  color: var(--el-color-warning-dark-2);
  font-size: 11px;
}

.import-review-target {
  width: min(100%, 330px);
}

.import-review-pagination {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 10px;
  color: var(--el-text-color-secondary);
  font-size: 11px;
}

.import-no-review {
  padding: 22px 16px;
  border: 1px dashed var(--el-border-color);
  border-radius: 8px;
  color: var(--el-text-color-secondary);
  font-size: 12px;
  text-align: center;
}

.import-done {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 12px;
  padding: 18px 0 8px;
  text-align: center;
}

.import-done-icon {
  display: grid;
  place-items: center;
  width: 52px;
  height: 52px;
  border-radius: 50%;
  background: var(--el-color-success-light-9);
  color: var(--el-color-success);
  font-size: 26px;
}

.import-done h3 {
  margin: 0;
  color: var(--el-text-color-primary);
  font-size: 18px;
}

.import-done > p {
  margin: 0;
  color: var(--el-text-color-regular);
  font-size: 12px;
}

.import-done .import-summary-grid {
  width: 100%;
}

@media (max-width: 640px) {
  .import-dialog-body {
    padding: 14px;
  }

  .import-config-line,
  .import-review-toolbar {
    align-items: stretch;
    flex-direction: column;
  }

  .import-config-line .el-input,
  .import-review-toolbar .el-input {
    max-width: none;
  }

  .import-config-line--options .el-button {
    margin-left: 0;
  }

  .import-summary-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .import-summary-grid--done {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }

  .import-source-copy small {
    display: none;
  }
}
</style>
