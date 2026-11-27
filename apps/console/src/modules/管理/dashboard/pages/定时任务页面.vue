<script setup lang="ts">
import { onActivated, onBeforeUnmount, onDeactivated, onMounted, reactive, ref } from 'vue'
import {
  ElButton,
  ElCheckbox,
  ElDialog,
  ElForm,
  ElFormItem,
  ElInput,
  ElInputNumber,
  ElMessage,
  ElMessageBox,
  ElOption,
  ElPagination,
  ElSelect,
  ElSwitch,
  ElTable,
  ElTableColumn,
  ElTag,
} from 'element-plus'
import { RefreshButton, 补足刷新时长 } from '@feathernest/ui'
import { 获取API错误消息 } from '../../../../shared/api'
import { 获取推送渠道 } from '../../api'
import type { PushChannel } from '../../types'
import {
  删除脚本任务,
  执行脚本任务,
  获取脚本任务,
  获取脚本运行时,
  保存脚本任务,
  获取脚本历史,
  获取脚本日志,
  停止脚本运行,
} from '../../scheduled-tasks'
import type { ScriptTask, ScriptTaskPayload, ScriptRun } from '../../scheduled-tasks'

const 任务列表 = ref<ScriptTask[]>([])
const 渠道列表 = ref<PushChannel[]>([])
const 运行时 = ref<Record<string, string | null>>({})
const 加载中 = ref(false)
const 保存中 = ref(false)
const 操作中 = ref(false)
const 编辑打开 = ref(false)
const 编辑ID = ref<string | null>(null)
const 已有变量 = ref<string[]>([])
const 替换变量 = ref(false)
const 变量文本 = ref('{}')
const 历史列表 = ref<ScriptRun[]>([])
const 历史任务 = ref<string>('')
const 页码 = ref(1)
const 历史总数 = ref(0)
const 当前日志 = ref<ScriptRun | null>(null)
const 日志打开 = ref(false)
const 示例 = {
  python: 'import os\nprint("你好，FeatherNest！")\nprint(os.getenv("EXAMPLE", "未设置"))\n',
  node: 'console.log("你好，FeatherNest！")\nconsole.log(process.env.EXAMPLE ?? "未设置")\n',
  shell:
    '#!/usr/bin/env bash\nset -euo pipefail\nprintf "你好，FeatherNest！\\n"\nprintf "%s\\n" "${EXAMPLE:-未设置}"\n',
}
const 表单 = reactive<ScriptTaskPayload>({
  name: '',
  runtime: 'python',
  script: 示例.python,
  cron: '0 9 * * *',
  timezone: 'Asia/Shanghai',
  enabled: false,
  timeout_seconds: 300,
  notify_on: 'failure',
  channel_ids: [],
  environment: null,
})
const 状态名称: Record<string, string> = {
  queued: '排队中',
  running: '执行中',
  success: '成功',
  failed: '失败',
  cancelled: '已停止',
  timed_out: '超时',
  interrupted: '已中断',
}
const 活跃 = (run: ScriptRun) => ['queued', 'running'].includes(run.status)
const 时间 = (value: string | null) =>
  value ? new Date(value).toLocaleString('zh-CN', { hour12: false }) : '—'
const 报错 = (error: unknown) => ElMessage.error(获取API错误消息(error, '操作失败'))

async function 刷新历史() {
  const data = await 获取脚本历史(历史任务.value || undefined, 页码.value)
  历史列表.value = data.items
  历史总数.value = data.total
}
async function 刷新() {
  if (加载中.value) return
  const 开始时刻 = performance.now()
  加载中.value = true
  try {
    const [tasks, runtimes, channels] = await Promise.all([
      获取脚本任务(),
      获取脚本运行时(),
      获取推送渠道(),
    ])
    任务列表.value = tasks
    运行时.value = runtimes
    渠道列表.value = channels
    await 刷新历史()
  } catch (error) {
    报错(error)
  } finally {
    await 补足刷新时长(开始时刻)
    加载中.value = false
  }
}
function 编辑(task?: ScriptTask) {
  编辑ID.value = task?.id ?? null
  已有变量.value = task?.environment_keys ?? []
  替换变量.value = !task
  变量文本.value = '{}'
  Object.assign(
    表单,
    task
      ? {
          name: task.name,
          runtime: task.runtime,
          script: task.script,
          cron: task.cron,
          timezone: task.timezone,
          enabled: task.enabled,
          timeout_seconds: task.timeout_seconds,
          notify_on: task.notify_on,
          channel_ids: [...task.channel_ids],
          environment: null,
        }
      : {
          name: '',
          runtime: 'python',
          script: 示例.python,
          cron: '0 9 * * *',
          timezone: 'Asia/Shanghai',
          enabled: false,
          timeout_seconds: 300,
          notify_on: 'failure',
          channel_ids: [],
          environment: null,
        },
  )
  编辑打开.value = true
}
async function 保存() {
  保存中.value = true
  try {
    let environment: Record<string, string> | null = null
    if (替换变量.value) {
      const parsed: unknown = JSON.parse(变量文本.value)
      if (
        !parsed ||
        Array.isArray(parsed) ||
        typeof parsed !== 'object' ||
        Object.values(parsed).some((value) => typeof value !== 'string')
      ) {
        throw new Error('环境变量必须是由字符串键值组成的 JSON 对象')
      }
      environment = parsed as Record<string, string>
    }
    await 保存脚本任务(编辑ID.value, { ...表单, environment })
    编辑打开.value = false
    变量文本.value = '{}'
    ElMessage.success('任务已保存')
    await 刷新()
  } catch (error) {
    if (error instanceof SyntaxError) ElMessage.error('环境变量 JSON 格式错误')
    else if (error instanceof Error && error.message.startsWith('环境变量'))
      ElMessage.error(error.message)
    else 报错(error)
  } finally {
    保存中.value = false
  }
}
async function 执行(task: ScriptTask) {
  操作中.value = true
  try {
    await 执行脚本任务(task.id)
    ElMessage.success('已加入执行队列')
    await 刷新历史()
  } catch (error) {
    报错(error)
  } finally {
    操作中.value = false
  }
}
async function 删除(task: ScriptTask) {
  try {
    await ElMessageBox.confirm(`删除“${task.name}”？运行历史将保留。`, '删除任务', {
      type: 'warning',
    })
    await 删除脚本任务(task.id)
    await 刷新()
  } catch (error) {
    if (error !== 'cancel' && error !== 'close') 报错(error)
  }
}
async function 查看日志(run: ScriptRun) {
  try {
    当前日志.value = await 获取脚本日志(run.id)
    日志打开.value = true
  } catch (error) {
    报错(error)
  }
}
async function 停止(run: ScriptRun) {
  try {
    await 停止脚本运行(run.id)
    ElMessage.success('已请求停止')
    await 刷新历史()
  } catch (error) {
    报错(error)
  }
}
async function 筛选历史() {
  页码.value = 1
  try {
    await 刷新历史()
  } catch (error) {
    报错(error)
  }
}
let 轮询: ReturnType<typeof setInterval> | undefined
let 轮询中 = false
function 开始轮询() {
  if (轮询) return
  轮询 = setInterval(async () => {
    if (轮询中) return
    轮询中 = true
    try {
      await 刷新历史()
      if (日志打开.value && 当前日志.value) 当前日志.value = await 获取脚本日志(当前日志.value.id)
      任务列表.value = await 获取脚本任务()
    } catch {
      /* 后续轮询继续尝试，手动刷新会显示错误。 */
    } finally {
      轮询中 = false
    }
  }, 2500)
}
function 停止轮询() {
  clearInterval(轮询)
  轮询 = undefined
}
onMounted(() => {
  void 刷新()
  开始轮询()
})
onActivated(开始轮询)
onDeactivated(停止轮询)
onBeforeUnmount(停止轮询)
</script>

<template>
  <div class="script-tasks">
    <header class="toolbar">
      <div>
        <h2>定时任务</h2>
        <p>编写服务器脚本，按计划执行并查看结果。</p>
      </div>
      <div class="actions">
        <RefreshButton :loading="加载中" @click="刷新" />
        <el-button type="primary" @click="编辑()">新建任务</el-button>
      </div>
    </header>
    <div class="runtime-bar">
      <el-tag
        v-for="(label, key) in { python: 'Python', node: 'Node.js', shell: 'Bash' }"
        :key="key"
        :type="运行时[key] ? 'success' : 'info'"
        >{{ label }} · {{ 运行时[key] ? '可用' : '未安装' }}</el-tag
      >
      <span>同一任务不重叠执行 · 最多同时运行 4 个任务</span>
    </div>
    <el-table :data="任务列表" empty-text="还没有任务，点击右上角新建" style="width: 100%">
      <el-table-column prop="name" label="任务" min-width="160" />
      <el-table-column prop="runtime" label="运行时" width="100" />
      <el-table-column label="计划" min-width="160"
        ><template #default="{ row }"
          ><code>{{ row.cron }}</code
          ><small>{{ row.timezone }}</small></template
        ></el-table-column
      >
      <el-table-column label="状态" width="90"
        ><template #default="{ row }"
          ><el-tag :type="row.enabled ? 'success' : 'info'">{{
            row.enabled ? '启用' : '停用'
          }}</el-tag></template
        ></el-table-column
      >
      <el-table-column label="下次执行" min-width="180"
        ><template #default="{ row }">{{ 时间(row.next_run_at) }}</template></el-table-column
      >
      <el-table-column label="操作" width="240" fixed="right"
        ><template #default="{ row }"
          ><el-button link type="primary" :disabled="操作中" @click="执行(row as ScriptTask)">立即执行</el-button
          ><el-button link @click="编辑(row as ScriptTask)">编辑</el-button
          ><el-button link type="danger" @click="删除(row as ScriptTask)">删除</el-button></template
        ></el-table-column
      >
    </el-table>
    <section class="history">
      <div class="toolbar">
        <h3>运行历史</h3>
        <el-select
          v-model="历史任务"
          clearable
          placeholder="全部任务"
          style="width: 240px"
          @change="筛选历史"
          ><el-option v-for="task in 任务列表" :key="task.id" :label="task.name" :value="task.id"
        /></el-select>
      </div>
      <el-table :data="历史列表" empty-text="暂无运行记录">
        <el-table-column prop="task_name" label="任务" min-width="160" />
        <el-table-column label="触发" width="90"
          ><template #default="{ row }">{{
            row.trigger === 'manual' ? '手动' : '定时'
          }}</template></el-table-column
        >
        <el-table-column label="状态" width="130"
          ><template #default="{ row }"
            ><el-tag
              :type="row.status === 'success' ? 'success' : 活跃(row as ScriptRun) ? 'primary' : 'danger'"
              >{{ row.cancel_requested && 活跃(row as ScriptRun) ? '正在停止' : 状态名称[row.status] }}</el-tag
            ></template
          ></el-table-column
        >
        <el-table-column label="开始 / 入队时间" min-width="180"
          ><template #default="{ row }">{{
            时间(row.started_at || row.created_at)
          }}</template></el-table-column
        >
        <el-table-column label="结束时间" min-width="180"
          ><template #default="{ row }">{{ 时间(row.finished_at) }}</template></el-table-column
        >
        <el-table-column label="退出码" width="90"
          ><template #default="{ row }">{{ row.exit_code ?? '—' }}</template></el-table-column
        >
        <el-table-column label="操作" width="150" fixed="right"
          ><template #default="{ row }"
            ><el-button link type="primary" @click="查看日志(row as ScriptRun)">日志</el-button
            ><el-button
              v-if="活跃(row as ScriptRun)"
              link
              type="danger"
              :disabled="row.cancel_requested"
              @click="停止(row as ScriptRun)"
              >停止</el-button
            ></template
          ></el-table-column
        >
      </el-table>
      <el-pagination
        v-model:current-page="页码"
        :page-size="20"
        :total="历史总数"
        layout="total, prev, pager, next"
        @current-change="刷新历史().catch(报错)"
      />
    </section>

    <el-dialog
      v-model="编辑打开"
      :title="编辑ID ? '编辑任务' : '新建任务'"
      width="850px"
      destroy-on-close
      @closed="变量文本 = '{}'"
    >
      <el-form label-position="top" @submit.prevent="保存">
        <div class="form-grid">
          <el-form-item label="任务名称"
            ><el-input v-model="表单.name" maxlength="100" /></el-form-item
          ><el-form-item label="启用定时执行"><el-switch v-model="表单.enabled" /></el-form-item>
        </div>
        <div class="form-grid">
          <el-form-item label="运行时"
            ><el-select v-model="表单.runtime"
              ><el-option label="Python" value="python" /><el-option
                label="Node.js（CommonJS）"
                value="node" /><el-option
                label="Shell（Bash）"
                value="shell" /></el-select></el-form-item
          ><el-form-item label="超时时间（秒，最多 86400）"
            ><el-input-number v-model="表单.timeout_seconds" :min="1" :max="86400"
          /></el-form-item>
        </div>
        <div class="form-grid">
          <el-form-item label="Cron（分 时 日 月 周）"
            ><el-input v-model="表单.cron" placeholder="0 9 * * *" /><small
              >每天 9 点：0 9 * * *；每 30 分钟：*/30 * * * *</small
            ></el-form-item
          ><el-form-item label="时区"
            ><el-input v-model="表单.timezone" placeholder="Asia/Shanghai"
          /></el-form-item>
        </div>
        <el-form-item label="脚本内容"
          ><el-input
            v-model="表单.script"
            type="textarea"
            :rows="13"
            class="code-input"
            spellcheck="false"
          /><el-button link @click="表单.script = 示例[表单.runtime]"
            >填入当前运行时示例（替换正文）</el-button
          ></el-form-item
        >
        <el-form-item label="环境变量">
          <div class="environment">
            <p>已保存的变量名：{{ 已有变量.join('、') || '无' }}。变量值加密保存，保存后不回显。</p>
            <el-checkbox v-model="替换变量">整体替换环境变量（填写 {} 可清空）</el-checkbox>
            <el-input
              v-if="替换变量"
              v-model="变量文本"
              type="textarea"
              :rows="4"
              class="code-input"
              placeholder='{"EXAMPLE": "示例值"}'
              spellcheck="false"
            />
          </div>
        </el-form-item>
        <div class="form-grid">
          <el-form-item label="结果通知"
            ><el-select v-model="表单.notify_on"
              ><el-option label="仅失败 / 超时 / 中断时" value="failure" /><el-option
                label="每次执行结束"
                value="always" /><el-option
                label="不通知"
                value="never" /></el-select></el-form-item
          ><el-form-item label="通知渠道"
            ><el-select v-model="表单.channel_ids" multiple placeholder="选择已配置渠道"
              ><el-option
                v-for="channel in 渠道列表"
                :key="channel.id"
                :label="channel.name + (channel.enabled ? '' : '（已停用）')"
                :value="channel.id"
                :disabled="!channel.enabled" /></el-select
          ></el-form-item>
        </div>
        <p class="hint">
          脚本在后端服务器的独立临时目录执行，使用服务器已有依赖；支持输出标准日志，退出码 0
          表示成功。脚本具有后端进程的系统权限，请仅运行自己信任的脚本。
        </p>
      </el-form>
      <template #footer
        ><el-button @click="编辑打开 = false">取消</el-button
        ><el-button type="primary" :loading="保存中" @click="保存">保存任务</el-button></template
      >
    </el-dialog>
    <el-dialog v-model="日志打开" :title="`${当前日志?.task_name ?? ''} · 运行日志`" width="900px">
      <template v-if="当前日志">
        <div class="runtime-bar">
          <el-tag>{{ 状态名称[当前日志.status] }}</el-tag
          ><span>退出码：{{ 当前日志.exit_code ?? '—' }} · 日志每 2.5 秒刷新</span
          ><el-button
            v-if="活跃(当前日志)"
            link
            type="danger"
            :disabled="当前日志.cancel_requested"
            @click="停止(当前日志)"
            >停止运行</el-button
          >
        </div>
        <p v-if="当前日志.error" class="error">{{ 当前日志.error }}</p>
        <pre class="log-output">{{ 当前日志.output || '暂无输出' }}</pre>
        <p v-if="当前日志.output_truncated" class="hint">输出已超过上限，仅保留前 100 万字符。</p>
        <p v-for="result in 当前日志.notification_results" :key="result.channel_id">
          通知 · {{ result.name || result.channel_id }}：{{
            result.success ? '发送成功' : result.error || '发送失败'
          }}
        </p>
      </template>
    </el-dialog>
  </div>
</template>

<style scoped>
.script-tasks {
  padding: 24px;
  max-width: 1600px;
  margin: 0 auto;
}
.toolbar,
.actions,
.runtime-bar {
  display: flex;
  align-items: center;
  gap: 12px;
}
.toolbar {
  justify-content: space-between;
  margin-bottom: 20px;
  flex-wrap: wrap;
}
h2,
h3 {
  margin: 0;
}
.toolbar p,
.hint,
small,
.environment p,
.runtime-bar span {
  color: var(--el-text-color-secondary);
  font-size: 13px;
}
.runtime-bar {
  margin-bottom: 20px;
  flex-wrap: wrap;
}
small {
  display: block;
  margin-top: 4px;
}
.history {
  margin-top: 40px;
}
.el-pagination {
  margin-top: 20px;
  justify-content: flex-end;
}
.form-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 20px;
}
.form-grid .el-select,
.environment {
  width: 100%;
}
.code-input :deep(textarea),
.log-output {
  font-family: Consolas, 'Courier New', monospace;
}
.log-output {
  padding: 18px;
  background: var(--el-fill-color-darker);
  border-radius: 8px;
  min-height: 260px;
  max-height: 55vh;
  overflow: auto;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  font-size: 13px;
  line-height: 1.6;
}
.error {
  color: var(--el-color-danger);
}
@media (max-width: 700px) {
  .script-tasks {
    padding: 16px;
  }
  .form-grid {
    grid-template-columns: 1fr;
    gap: 0;
  }
}
</style>
